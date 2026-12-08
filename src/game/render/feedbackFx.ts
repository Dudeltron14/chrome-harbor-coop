import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { playGameSfx } from '../audio/sfxPlayer';
import type { AgentState, ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SimSnapshot } from '../sim/simulation';
import type { ItemRig, VehicleRig } from './entityMeshes';

/**
 * Game-feel feedback layer (render only, never touches the sim):
 *  - carried bulk cargo is held in front of the chest by its bottom corners; trunk cargo sits in the van doorway
 *  - pickup cue: the load lifts into the hands with a ground ring flash and a floating tag
 *  - loading cue: a glowing slot outline in the open hold shows where the load goes; on load the cargo arcs in,
 *    settles with a squash, the slot flashes and the cargo stays lit while the doors are open
 *  - payout popup: big cash count-up, a burst of bills that fly into the CLEAN/DIRTY wallet row, which pulses
 *  - speed: soft dust trail from the rear tyres that grows with speed, exhaust puffs, drift smoke, and a radial
 *    speed blur with streaks at the frame edges (a post pass)
 * All timing runs on sim seconds, so paused harness captures and recordings show the same beats as live play.
 */

const MAX_PUFFS = 420;
const PUFF_RANGE_SQ = 80 * 80;
const PAYOUT_SHOW_SEC = 3.6;
const PAYOUT_COUNT_SEC = 0.8;
const TAG_LIFE_SEC = 1.6;
const LOAD_TWEEN_SEC = 0.5;
const PICKUP_TWEEN_SEC = 0.32;
const RING_LIFE_SEC = 0.55;
const SLOT_FLASH_SEC = 0.9;
const BILL_COUNT = 14;
/** Bulk carry: load centre this far in front of the body, its pallet feet this high (matches the arm pose). */
const BULK_CARRY_FWD = 0.62;
const BULK_CARRY_UP = 1.06;

interface Tween {
  from: THREE.Vector3;
  t0: number;
  dur: number;
  arc: number;
}

interface ItemMemo {
  holderId: string | null;
  trunkId: string | null;
  world: THREE.Vector3;
}

interface FloatTag {
  el: HTMLDivElement;
  world: THREE.Vector3;
  t0: number;
}

interface Bill {
  el: HTMLDivElement;
  vx: number;
  vy: number;
  spin: number;
  delay: number;
}

/** Soft round puff sprite (procedural canvas texture: lumpy radial falloff). */
function makePuffTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  const blob = (x: number, y: number, r: number, a: number) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,255,255,${a})`);
    grd.addColorStop(0.55, `rgba(255,255,255,${a * 0.55})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  };
  blob(32, 32, 30, 0.85);
  blob(24, 27, 16, 0.35);
  blob(40, 36, 15, 0.3);
  blob(34, 22, 12, 0.25);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class PuffField {
  readonly mesh: THREE.InstancedMesh;
  private pos = new Float32Array(MAX_PUFFS * 3);
  private vel = new Float32Array(MAX_PUFFS * 3);
  private age = new Float32Array(MAX_PUFFS);
  private life = new Float32Array(MAX_PUFFS);
  private s0 = new Float32Array(MAX_PUFFS);
  private s1 = new Float32Array(MAX_PUFFS);
  private a0 = new Float32Array(MAX_PUFFS);
  private spin = new Float32Array(MAX_PUFFS);
  private rise = new Float32Array(MAX_PUFFS);
  private alpha: THREE.InstancedBufferAttribute;
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private roll = new THREE.Quaternion();
  private fwd = new THREE.Vector3(0, 0, 1);
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    // Camera-facing soft sprites, lit (so dusk dust is not glowing) with a small emissive floor; per-instance
    // alpha lets each puff fade out instead of popping.
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x2e2a28,
      map: makePuffTexture(),
      transparent: true,
      depthWrite: false,
    });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute float instAlpha;\nvarying float vInstAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vInstAlpha = instAlpha;');
      sh.fragmentShader = 'varying float vInstAlpha;\n' + sh.fragmentShader.replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n  diffuseColor.a *= vInstAlpha;');
    };
    const geo = new THREE.PlaneGeometry(2, 2);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('instAlpha', this.alpha);
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PUFFS);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 5;
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.age[i] = 1;
      this.life[i] = 0;
      this.mesh.setColorAt(i, white);
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    }
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, color: THREE.Color, alpha: number, preAge = 0, rise = 0.35): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX_PUFFS;
    this.pos[i * 3] = x + vx * preAge;
    this.pos[i * 3 + 1] = y + vy * preAge;
    this.pos[i * 3 + 2] = z + vz * preAge;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.age[i] = preAge;
    this.life[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.a0[i] = alpha;
    this.rise[i] = rise;
    this.spin[i] = Math.random() * Math.PI * 2;
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Advance the particles (sim seconds). */
  step(dt: number): void {
    const drag = Math.exp(-2.6 * dt);
    for (let i = 0; i < MAX_PUFFS; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.life[i] = 0;
        continue;
      }
      const k = i * 3;
      this.vel[k] *= drag;
      this.vel[k + 2] *= drag;
      this.vel[k + 1] = this.vel[k + 1] * drag + this.rise[i] * dt; // warm air drifts up
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
    }
  }

  /** Build the camera-facing instance matrices for the current lens. */
  compose(camera: THREE.Camera): void {
    camera.getWorldQuaternion(this.q);
    const alpha = this.alpha.array as Float32Array;
    for (let i = 0; i < MAX_PUFFS; i++) {
      const life = this.life[i];
      if (life <= 0) {
        if (alpha[i] !== 0) {
          alpha[i] = 0;
          this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        }
        continue;
      }
      const t = this.age[i] / life;
      // swell quickly, keep growing slowly; fade in fast, fade out over the back half
      const grow = 1 - (1 - t) * (1 - t);
      const size = this.s0[i] + (this.s1[i] - this.s0[i]) * grow;
      alpha[i] = this.a0[i] * Math.min(1, t / 0.08) * (t > 0.4 ? Math.max(0, (1 - t) / 0.6) : 1);
      const k = i * 3;
      this.roll.setFromAxisAngle(this.fwd, this.spin[i] + t * 0.8);
      this.p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
      this.s.set(size, size, size);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.roll.premultiply(this.q), this.s));
    }
    this.alpha.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const EXHAUST = new THREE.Color(0xd9d3cc);
const BOOST_SMOKE = new THREE.Color(0xb3aba2);
const TYRE_SMOKE = new THREE.Color(0xf4f1ec);
const ROAD_DUST = new THREE.Color(0xe6dac4);

/**
 * Speed post pass: a radial zoom blur that only touches the frame edges (the car and the road ahead stay sharp)
 * plus faint streaks racing outward from the vanishing point. `strength` / `streak` are 0 when parked.
 */
const SpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    center: { value: new THREE.Vector2(0.5, 0.55) },
    strength: { value: 0 },
    streak: { value: 0 },
    time: { value: 0 },
    aspect: { value: 16 / 9 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform sampler2D tDiffuse; uniform vec2 center; uniform float strength, streak, time, aspect;
    float h11(float n){ return fract(sin(n * 91.345) * 47453.5453); }
    void main(){
      vec2 d = vUv - center;
      vec2 da = d * vec2(aspect, 1.0);
      float r = length(da);
      float mask = smoothstep(0.28, 0.85, r);
      float amt = strength * mask;
      vec3 col = vec3(0.0);
      for (int i = 0; i < 10; i++) {
        float t = float(i) / 9.0;
        col += texture2D(tDiffuse, vUv - d * amt * t).rgb;
      }
      col /= 10.0;
      // streaks: thin radial dashes in random angular lanes, rushing outward
      float a = atan(da.y, da.x) / 6.2831853 + 0.5;
      float lanes = 150.0;
      float lane = floor(a * lanes);
      float fa = fract(a * lanes);
      float on = step(0.78, h11(lane));
      float w = pow(max(0.0, 1.0 - abs(fa - 0.5) * 2.6), 2.0);
      float phase = fract(h11(lane + 17.0) + time * (0.8 + h11(lane + 5.0) * 0.9));
      float head = 0.22 + phase * 0.95;
      float len = 0.1 + 0.2 * h11(lane + 3.0);
      float seg = smoothstep(head - len, head, r) * (1.0 - smoothstep(head, head + 0.015, r));
      col += vec3(1.0, 0.96, 0.88) * on * w * seg * streak * smoothstep(0.3, 0.75, r) * 0.42;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

function easeOutCubic(t: number): number {
  const u = 1 - Math.min(1, Math.max(0, t));
  return 1 - u * u * u;
}

function easeInOut(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Stochastic emission count for `rate` puffs/sec over `dt` (so slow rates still emit over time). */
function emitCount(rate: number, dt: number): number {
  const exact = rate * dt;
  const whole = Math.floor(exact);
  return whole + (Math.random() < exact - whole ? 1 : 0);
}

/** 0..1 speed of a vehicle relative to its own top speed (0 below a crawl). */
export function vehicleSpeedK(v: VehicleState): number {
  const top = Math.max(12, (VEHICLE_ARCHETYPES[v.archetype]?.maxSpeed ?? 24) * 0.92);
  return Math.min(1, Math.max(0, (Math.abs(v.speed) - 3) / (top - 3)));
}

/** Outline of a box (12 thick edges) so a cargo slot reads at game resolution, unlike 1 px GL lines. */
function makeSlotFrame(size: THREE.Vector3, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const t = 0.035;
  const hx = size.x / 2;
  const hy = size.y / 2;
  const hz = size.z / 2;
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x, y, z);
    m.renderOrder = 7;
    g.add(m);
  };
  for (const y of [-hy, hy]) for (const z of [-hz, hz]) add(size.x + t, t, t, 0, y, z);
  for (const x of [-hx, hx]) for (const z of [-hz, hz]) add(t, size.y + t, t, x, 0, z);
  for (const x of [-hx, hx]) for (const y of [-hy, hy]) add(t, t, size.z + t, x, y, 0);
  return g;
}

export class FeedbackFx {
  /** Add to the post pipeline (after bloom, before the grade). */
  public readonly speedPass: ShaderPass;
  private scene: THREE.Scene;
  private puffs = new PuffField();
  private layer: HTMLDivElement;
  private payoutEl: HTMLDivElement;
  private walletDeltaEl: HTMLDivElement;
  private lastSimSec: number | null = null;
  private prevCash: { clean: number; dirty: number } | null = null;
  private payout: { amount: number; from: number; t0: number; kicker: string; sub: string; dirty: boolean } | null = null;
  private bills: Bill[] = [];
  private items = new Map<string, ItemMemo>();
  private tweens = new Map<string, Tween>();
  private tags: FloatTag[] = [];
  private vehMemo = new Map<string, { speed: number; grounded: boolean }>();
  private rings: { mesh: THREE.Mesh; t0: number }[] = [];
  private ringMat = new THREE.MeshBasicMaterial({ color: 0x4ff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private slotMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false, fog: false });
  private slotFrames = new Map<string, THREE.Group>();
  private slotShown: THREE.Group | null = null;
  private slotFlash: { itemId: string; t0: number } | null = null;
  private lit = new Map<string, number>();
  private speedK = 0;
  private speedBoost = 0;
  private localCar: { pos: THREE.Vector3; yaw: number } | null = null;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, container: HTMLElement) {
    this.scene = scene;
    scene.add(this.puffs.mesh);
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(ringGeo, this.ringMat.clone());
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);
      this.rings.push({ mesh, t0: -99 });
    }
    this.speedPass = new ShaderPass(SpeedBlurShader);
    this.speedPass.enabled = false;
    injectStyles();
    this.layer = document.createElement('div');
    this.layer.className = 'hh-fx-layer';
    this.payoutEl = document.createElement('div');
    this.payoutEl.className = 'hh-payout';
    this.payoutEl.style.display = 'none';
    this.walletDeltaEl = document.createElement('div');
    this.walletDeltaEl.className = 'hh-wallet-delta';
    this.walletDeltaEl.style.display = 'none';
    // bills first, so they fly out from behind the big figure instead of covering it
    for (let i = 0; i < BILL_COUNT; i++) {
      const el = document.createElement('div');
      el.className = 'hh-bill';
      el.innerHTML = '<span>$</span>';
      el.style.display = 'none';
      this.layer.appendChild(el);
      this.bills.push({ el, vx: 0, vy: 0, spin: 0, delay: 0 });
    }
    this.layer.append(this.payoutEl, this.walletDeltaEl);
    container.appendChild(this.layer);
  }

  public setVisible(visible: boolean): void {
    this.layer.style.display = visible ? '' : 'none';
  }

  /**
   * Call once per render after vehicles/agents/items were synced from the snapshot (before the camera moves).
   */
  public update(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, vehicleRigs: Map<string, VehicleRig>, camPos: THREE.Vector3): void {
    const dt = this.lastSimSec === null ? 0 : Math.min(0.3, Math.max(0, simSec - this.lastSimSec));
    this.lastSimSec = simSec;
    this.syncCargo(snap, simSec, itemRigs, vehicleRigs);
    this.updateSlotPreview(snap, simSec, itemRigs, vehicleRigs);
    if (dt > 0) {
      this.emitVehiclePuffs(snap.vehicles, vehicleRigs, dt, camPos);
      this.puffs.step(dt);
    }
    const car = snap.localAgent.vehicleId ? snap.vehicles.find((v) => v.id === snap.localAgent.vehicleId) : undefined;
    const target = car ? vehicleSpeedK(car) : 0;
    const k = dt > 0 ? 1 - Math.exp(-2.5 * dt) : 1;
    this.speedK += (target - this.speedK) * k;
    this.speedBoost += ((car?.boosting ? 1 : 0) - this.speedBoost) * k;
    this.localCar = car ? { pos: new THREE.Vector3(car.pos.x, car.pos.y, car.pos.z), yaw: car.yaw } : null;
    this.detectPayout(snap, simSec);
  }

  /** Call after the camera has its final pose for the frame: puffs face the lens, tags/payout/speed pass. */
  public updateOverlay(camera: THREE.Camera, simSec: number): void {
    const host = this.layer.parentElement;
    const W = host?.clientWidth || window.innerWidth;
    const H = host?.clientHeight || window.innerHeight;
    camera.updateMatrixWorld();
    this.puffs.compose(camera);
    this.updateRings(simSec);
    this.updateSpeedPass(camera, simSec, W / Math.max(1, H));

    this.tags = this.tags.filter((tag) => {
      const t = (simSec - tag.t0) / TAG_LIFE_SEC;
      if (t >= 1 || t < -0.01) {
        tag.el.remove();
        return false;
      }
      const ndc = this.tmp.copy(tag.world).addScaledVector(this.up, 0.7 * easeOutCubic(t)).project(camera);
      if (ndc.z > 1 || Math.abs(ndc.x) > 1.2 || Math.abs(ndc.y) > 1.2) {
        tag.el.style.opacity = '0';
        return true;
      }
      tag.el.style.left = `${((ndc.x * 0.5 + 0.5) * W).toFixed(0)}px`;
      tag.el.style.top = `${((-ndc.y * 0.5 + 0.5) * H).toFixed(0)}px`;
      tag.el.style.opacity = (t < 0.1 ? t / 0.1 : t > 0.65 ? (1 - t) / 0.35 : 1).toFixed(2);
      const pop = t < 0.12 ? 0.6 + 0.5 * Math.sin((t / 0.12) * Math.PI * 0.7) : 1;
      tag.el.style.transform = `translate(-50%, -100%) scale(${pop.toFixed(3)})`;
      return true;
    });

    this.updatePayout(simSec, W, H);
  }

  // ---- speed ---------------------------------------------------------------------------------------------

  private updateSpeedPass(camera: THREE.Camera, simSec: number, aspect: number): void {
    const k = this.speedK;
    const u = this.speedPass.uniforms;
    const blur = Math.max(0, k - 0.25) / 0.75;
    u.strength.value = 0.09 * blur * blur + 0.03 * this.speedBoost;
    u.streak.value = Math.min(1, Math.max(0, (k - 0.35) / 0.5)) + 0.4 * this.speedBoost;
    u.time.value = simSec * 1.4;
    u.aspect.value = aspect;
    this.speedPass.enabled = u.strength.value > 0.002 || u.streak.value > 0.01;
    const car = this.localCar;
    if (car && this.speedPass.enabled) {
      // vanishing point: a spot far up the road ahead of the car
      const p = this.tmp.set(car.pos.x + Math.sin(car.yaw) * 60, car.pos.y + 1, car.pos.z + Math.cos(car.yaw) * 60).project(camera);
      const c = u.center.value as THREE.Vector2;
      if (p.z < 1) c.set(Math.min(0.8, Math.max(0.2, p.x * 0.5 + 0.5)), Math.min(0.8, Math.max(0.3, p.y * 0.5 + 0.5)));
      else c.set(0.5, 0.55);
    }
  }

  // ---- cargo ---------------------------------------------------------------------------------------------

  private syncCargo(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, vehicleRigs: Map<string, VehicleRig>): void {
    const localId = snap.localAgent.id;
    const agents = new Map<string, AgentState>(snap.agents.map((a) => [a.id, a]));
    const vehicles = new Map<string, VehicleState>(snap.vehicles.map((v) => [v.id, v]));
    const seen = new Set<string>();

    for (const item of snap.items) {
      const rig = itemRigs.get(item.id);
      if (!rig) continue;
      seen.add(item.id);
      const memo = this.items.get(item.id);
      if (item.consumed) {
        this.items.delete(item.id);
        this.tweens.delete(item.id);
        continue;
      }

      if (memo) this.detectCargoEvents(item, memo, localId, simSec, vehicles, rig, vehicleRigs);

      // Target pose (world) for this item this frame
      let visible = rig.root.visible;
      let placed = false;
      let glow = 0;
      if (item.inVehicleTrunkId) {
        const vrig = vehicleRigs.get(item.inVehicleTrunkId);
        const veh = vehicles.get(item.inVehicleTrunkId);
        if (vrig && veh) {
          this.trunkSlotWorld(vrig, Math.max(0, veh.trunkSlots.indexOf(item.id)), veh.trunkSlots.length, rig.bounds, this.tmp);
          vrig.cargoAnchor.getWorldQuaternion(this.quat);
          rig.root.position.copy(this.tmp);
          rig.root.quaternion.copy(this.quat);
          const open = trunkIsOpen(vrig);
          visible = vrig.root.visible && open;
          placed = true;
          // A cargo light in the dark hold: the load stays a touch lit while the doors are open
          if (open) glow = 0.1;
        }
      } else if (item.holderId) {
        const holder = agents.get(item.holderId);
        if (holder && holder.vehicleId) {
          visible = false; // riding along in the cab: nothing to draw
        } else if (holder && item.category === 'bulk') {
          // Held in front of the chest by its bottom corners (the arm pose in syncAgentRig grips them there);
          // the load rides the same walk bob as the body so the hands stay on it.
          const fx = Math.sin(holder.yaw);
          const fz = Math.cos(holder.yaw);
          const moving = Math.min(1, Math.max(0, (Math.hypot(holder.vel.x, holder.vel.z) - 0.2) / 2));
          const bob = Math.abs(Math.cos(holder.walkPhase)) * 0.045 * moving;
          rig.root.position.set(holder.pos.x + fx * BULK_CARRY_FWD, holder.pos.y + BULK_CARRY_UP + bob, holder.pos.z + fz * BULK_CARRY_FWD);
          rig.root.quaternion.setFromAxisAngle(this.up, holder.yaw);
          visible = holder.alive;
          placed = true;
        }
      }

      const tween = this.tweens.get(item.id);
      if (tween) {
        const t = (simSec - tween.t0) / tween.dur;
        if (t >= 1 || t < 0) {
          this.tweens.delete(item.id);
          rig.root.scale.set(1, 1, 1);
        } else {
          const k = easeOutCubic(t);
          rig.root.position.lerpVectors(tween.from, rig.root.position, k).addScaledVector(this.up, Math.sin(t * Math.PI) * tween.arc);
          visible = true;
          // squash on landing, a little rebound after
          const sq = t > 0.7 ? 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.1 : 1;
          rig.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        }
      } else if (rig.root.scale.y !== 1) {
        rig.root.scale.set(1, 1, 1);
      }
      if (this.slotFlash && this.slotFlash.itemId === item.id) {
        const ft = (simSec - this.slotFlash.t0) / SLOT_FLASH_SEC;
        if (ft >= 0 && ft < 1) glow = Math.max(glow, 0.38 * (1 - ft) * (1 - ft));
      }
      this.setGlow(item.id, rig, glow);
      if (!placed) {
        // syncItemRig owns position and rotation.y; clear any pitch/roll left from riding in a trunk
        rig.root.rotation.x = 0;
        rig.root.rotation.z = 0;
      }
      rig.root.visible = visible;

      if (memo) {
        memo.holderId = item.holderId;
        memo.trunkId = item.inVehicleTrunkId;
        memo.world.copy(rig.root.position);
      } else {
        this.items.set(item.id, { holderId: item.holderId, trunkId: item.inVehicleTrunkId, world: rig.root.position.clone() });
      }
    }
    for (const id of this.items.keys()) if (!seen.has(id)) this.items.delete(id);
  }

  /** Warm emissive lift on a cargo model (per-item materials), only touched when it changes. */
  private setGlow(id: string, rig: ItemRig, glow: number): void {
    const prev = this.lit.get(id) ?? 0;
    if (Math.abs(prev - glow) < 0.01) return;
    this.lit.set(id, glow);
    rig.root.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        mat.emissive.setRGB(1, 0.72, 0.38);
        mat.emissiveIntensity = glow;
      }
    });
  }

  private detectCargoEvents(item: ItemEntity, memo: ItemMemo, localId: string, simSec: number, vehicles: Map<string, VehicleState>, rig: ItemRig, vehicleRigs: Map<string, VehicleRig>): void {
    const short = shortLabel(item.label);
    if (!memo.trunkId && item.inVehicleTrunkId) {
      // Loaded into a trunk / van hold: the load arcs in and settles into the lit slot
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: LOAD_TWEEN_SEC, arc: 0.35 });
      if (memo.holderId === localId) {
        const veh = vehicles.get(item.inVehicleTrunkId);
        const cap = veh ? VEHICLE_ARCHETYPES[veh.archetype]?.trunkCapacity ?? 0 : 0;
        const n = veh ? veh.trunkSlots.length : 0;
        const vrig = vehicleRigs.get(item.inVehicleTrunkId);
        const at = vrig && veh ? this.trunkSlotWorld(vrig, Math.max(0, veh.trunkSlots.indexOf(item.id)), n, rig.bounds, new THREE.Vector3()) : memo.world;
        this.spawnTag(at, cap ? `LOADED ${n}/${cap}` : 'LOADED', 'load', simSec, rig.bounds.max.y + 0.35);
        this.slotFlash = { itemId: item.id, t0: simSec };
        playGameSfx('trunk_load');
      }
    } else if (memo.trunkId && !item.inVehicleTrunkId && item.holderId === localId) {
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: PICKUP_TWEEN_SEC, arc: 0.3 });
      this.spawnTag(memo.world, `UNLOADED · ${short}`, 'pickup', simSec, 1.2);
      playGameSfx('item_pickup');
    } else if (!memo.holderId && !memo.trunkId && item.holderId === localId) {
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: PICKUP_TWEEN_SEC, arc: 0.3 });
      this.spawnTag(memo.world, `PICKED UP · ${short}`, 'pickup', simSec, 1.9);
      this.spawnRing(memo.world, item.category === 'bulk' ? 1.1 : 0.6, simSec);
      playGameSfx('item_pickup');
    }
  }

  /** Slot position for slot `i` of `n` loaded items in a vehicle's cargo space (seated by the item's bounds). */
  private trunkSlotWorld(vrig: VehicleRig, i: number, n: number, b: THREE.Box3, out: THREE.Vector3): THREE.Vector3 {
    n = Math.max(1, n);
    if (vrig.cargoStyle === 'doors') {
      const row = Math.floor(i / 2);
      const inRow = Math.min(2, n - row * 2);
      const half = (b.max.x - b.min.x) * 0.5;
      const x = inRow === 1 ? 0 : (i % 2 === 0 ? -1 : 1) * (half + 0.02);
      out.set(x, -b.min.y, -b.min.z + row * (b.max.z - b.min.z + 0.05));
    } else {
      out.set((i - (n - 1) / 2) * 0.42, 0.04 - b.max.y, -b.min.z);
    }
    vrig.cargoAnchor.updateWorldMatrix(true, false);
    return vrig.cargoAnchor.localToWorld(out);
  }

  /**
   * While the local player carries cargo near a vehicle whose hold is open and has room, a pulsing outline shows
   * the slot the load will drop into. After a load the same outline flashes on the filled slot and fades.
   */
  private updateSlotPreview(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, vehicleRigs: Map<string, VehicleRig>): void {
    let frame: THREE.Group | null = null;
    let opacity = 0;
    const me = snap.localAgent;
    const heldId = me.vehicleId ? null : me.slots[me.activeSlot];
    const held = heldId ? snap.items.find((i) => i.id === heldId) : undefined;
    const flash = this.slotFlash && simSec - this.slotFlash.t0 < SLOT_FLASH_SEC ? this.slotFlash : null;
    if (flash) {
      const item = snap.items.find((i) => i.id === flash.itemId);
      const rig = itemRigs.get(flash.itemId);
      const veh = item?.inVehicleTrunkId ? snap.vehicles.find((v) => v.id === item.inVehicleTrunkId) : undefined;
      const vrig = veh ? vehicleRigs.get(veh.id) : undefined;
      if (item && rig && veh && vrig) {
        frame = this.slotFrame(rig.bounds);
        this.placeFrame(frame, vrig, veh.trunkSlots.indexOf(item.id), veh.trunkSlots.length, rig.bounds);
        const t = (simSec - flash.t0) / SLOT_FLASH_SEC;
        opacity = t < 0.5 ? 1 : (1 - t) / 0.5;
        const s = 1 + 0.08 * easeOutCubic(t);
        frame.scale.set(s, s, s);
        this.slotMat.color.setHex(0xfff1b0);
      }
    } else if (held && heldId) {
      const rig = itemRigs.get(heldId);
      for (const v of snap.vehicles) {
        const vrig = vehicleRigs.get(v.id);
        if (!rig || !vrig || !v.trunkOpen || !trunkIsOpen(vrig)) continue;
        const spec = VEHICLE_ARCHETYPES[v.archetype];
        if (!spec || v.trunkSlots.length >= spec.trunkCapacity || (held.category === 'bulk' && !spec.canHoldBulk)) continue;
        const d = Math.hypot(v.pos.x - me.pos.x, v.pos.z - me.pos.z);
        if (d > (spec.length ?? 5) * 0.5 + 3.5) continue;
        frame = this.slotFrame(rig.bounds);
        this.placeFrame(frame, vrig, v.trunkSlots.length, v.trunkSlots.length + 1, rig.bounds);
        frame.scale.set(1, 1, 1);
        opacity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(simSec * 6));
        this.slotMat.color.setHex(0xffd23f);
        break;
      }
    }
    if (this.slotShown && this.slotShown !== frame) this.slotShown.visible = false;
    this.slotShown = frame;
    if (frame) frame.visible = opacity > 0.01;
    this.slotMat.opacity = opacity;
  }

  private slotFrame(b: THREE.Box3): THREE.Group {
    const size = b.getSize(new THREE.Vector3()).addScalar(0.06);
    const key = `${size.x.toFixed(2)}|${size.y.toFixed(2)}|${size.z.toFixed(2)}`;
    let g = this.slotFrames.get(key);
    if (!g) {
      g = makeSlotFrame(size, this.slotMat);
      g.visible = false;
      this.scene.add(g);
      this.slotFrames.set(key, g);
    }
    return g;
  }

  private placeFrame(frame: THREE.Group, vrig: VehicleRig, i: number, n: number, b: THREE.Box3): void {
    // trunkSlotWorld gives the item pivot; the frame is centred on the bounds
    this.trunkSlotWorld(vrig, Math.max(0, i), n, b, frame.position);
    vrig.cargoAnchor.getWorldQuaternion(frame.quaternion);
    const c = b.getCenter(this.tmp2).applyQuaternion(frame.quaternion);
    frame.position.add(c);
  }

  private spawnTag(world: THREE.Vector3, text: string, tone: 'pickup' | 'load', simSec: number, lift: number): void {
    const el = document.createElement('div');
    el.className = `hh-tag hh-tag-${tone}`;
    el.textContent = text;
    el.style.opacity = '0';
    this.layer.appendChild(el);
    this.tags.push({ el, world: world.clone().add(this.tmp2.set(0, lift, 0)), t0: simSec });
    while (this.tags.length > 3) this.tags.shift()!.el.remove();
  }

  private spawnRing(at: THREE.Vector3, radius: number, simSec: number): void {
    const ring = this.rings.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    ring.t0 = simSec;
    ring.mesh.position.set(at.x, at.y - 0.12, at.z);
    ring.mesh.userData.radius = radius;
  }

  private updateRings(simSec: number): void {
    for (const r of this.rings) {
      const t = (simSec - r.t0) / RING_LIFE_SEC;
      if (t < 0 || t >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const s = (r.mesh.userData.radius as number) * (0.45 + 0.9 * easeOutCubic(t));
      r.mesh.scale.set(s, 1, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t) * (1 - t);
      r.mesh.visible = true;
    }
  }

  // ---- payout --------------------------------------------------------------------------------------------

  private detectPayout(snap: SimSnapshot, simSec: number): void {
    const clean = snap.career.cleanCash;
    const dirty = snap.career.dirtyCash;
    const prev = this.prevCash;
    this.prevCash = { clean, dirty };
    if (!prev) return;
    const gain = clean + dirty - (prev.clean + prev.dirty);
    if (gain < 1) return;
    const dClean = clean - prev.clean;
    const dDirty = dirty - prev.dirty;
    const isDirty = dDirty > dClean;
    const kind = dClean > 0 && dDirty > 0 ? 'CLEAN + DIRTY CASH' : isDirty ? 'DIRTY CASH' : 'CLEAN CASH';
    const ev = snap.hud.eventLog.find((e) => e.age < 1.5 && e.text.includes('+$'));
    let kicker = 'PAYDAY';
    let detail = '';
    if (ev) {
      const head = ev.text.split(/[!:]|\+\$/)[0].trim();
      if (head && head.length <= 34) kicker = head.toUpperCase();
      const paren = ev.text.match(/\(([^)]{1,40})\)/);
      if (paren) detail = paren[1].toUpperCase();
    }
    const sub = detail ? `${kind} · ${detail}` : kind;
    // A second payout while the first is still up adds onto it and keeps counting from what is shown
    const live = this.payout && simSec - this.payout.t0 < PAYOUT_SHOW_SEC - 0.6 ? this.payout : null;
    const from = live ? live.amount : 0;
    this.payout = { amount: from + gain, from, t0: simSec, kicker: live ? live.kicker : kicker, sub, dirty: isDirty };
    this.payoutEl.innerHTML = `
      <div class="hh-pay-kicker"><span class="hh-pay-stripes"></span><span class="hh-pay-kick-text">${esc(this.payout.kicker)}</span><span class="hh-pay-stripes"></span></div>
      <div class="hh-pay-amt ${isDirty ? 'hh-pay-dirty' : ''}">+$${from.toLocaleString()}</div>
      <div class="hh-pay-sub">${esc(sub)}</div>`;
    this.walletDeltaEl.className = `hh-wallet-delta ${isDirty ? 'hh-wd-dirty' : ''}`;
    this.walletDeltaEl.textContent = `+$${(from + gain).toLocaleString()}`;
    // Bills burst out of the figure and stream into the wallet row
    this.bills.forEach((b, i) => {
      // fan out sideways and down from behind the figure, alternating left/right
      const side = i % 2 === 0 ? -1 : 1;
      const fan = -0.6 + (Math.floor(i / 2) / (BILL_COUNT / 2 - 1)) * 1.1 + (Math.random() - 0.5) * 0.15;
      const a = side > 0 ? fan : Math.PI - fan;
      const sp = 950 + Math.random() * 450;
      b.vx = Math.cos(a) * sp;
      b.vy = Math.sin(a) * sp;
      b.spin = (Math.random() - 0.5) * 900;
      b.delay = i * 0.02;
      b.el.className = `hh-bill ${isDirty ? 'hh-bill-dirty' : ''}`;
    });
    playGameSfx('payout_register');
  }

  private updatePayout(simSec: number, W: number, H: number): void {
    const p = this.payout;
    const walletRow = this.walletRow(p?.dirty ?? false);
    if (!p) {
      this.payoutEl.style.display = 'none';
      this.walletDeltaEl.style.display = 'none';
      for (const b of this.bills) b.el.style.display = 'none';
      return;
    }
    const age = simSec - p.t0;
    if (age > PAYOUT_SHOW_SEC || age < -0.01) {
      this.payout = null;
      this.payoutEl.style.display = 'none';
      this.walletDeltaEl.style.display = 'none';
      for (const b of this.bills) b.el.style.display = 'none';
      return;
    }
    const countT = age / PAYOUT_COUNT_SEC;
    const shown = countT >= 1 ? p.amount : Math.round(p.from + (p.amount - p.from) * easeOutCubic(countT));
    const amt = this.payoutEl.querySelector('.hh-pay-amt') as HTMLDivElement | null;
    if (amt) {
      amt.textContent = `+$${shown.toLocaleString()}`;
      // the figure lands with a stamp when the count finishes
      const stamp = countT >= 1 && countT < 1.35 ? 1 + 0.1 * Math.sin(((countT - 1) / 0.35) * Math.PI) : 1;
      amt.style.transform = `scale(${stamp.toFixed(3)})`;
    }
    this.payoutEl.style.display = 'flex';
    const fadeIn = Math.min(1, age / 0.12);
    const fadeOut = Math.min(1, (PAYOUT_SHOW_SEC - age) / 0.6);
    this.payoutEl.style.opacity = Math.min(fadeIn, fadeOut).toFixed(2);
    // punch in (overshoot), settle, then drift up a touch as it leaves
    const pop = age < 0.28 ? 0.7 + 0.42 * Math.sin((age / 0.28) * Math.PI * 0.75) : 1;
    const lift = fadeOut < 1 ? (1 - fadeOut) * -18 : 0;
    this.payoutEl.style.transform = `translate(-50%, ${lift.toFixed(1)}px) scale(${pop.toFixed(3)})`;

    // Bill burst -> wallet
    const layerRect = this.layer.getBoundingClientRect();
    const srcX = W * 0.5;
    const srcY = H * 0.21 + 58;
    let dstX = W - 90;
    let dstY = 75;
    if (walletRow) {
      const r = walletRow.getBoundingClientRect();
      dstX = r.left - layerRect.left + r.width * 0.62;
      dstY = r.top - layerRect.top + r.height * 0.5;
    }
    const BURST = 0.3;
    const FLY = 0.55;
    for (const b of this.bills) {
      const t = age - b.delay;
      if (t < 0 || t > BURST + FLY) {
        b.el.style.display = 'none';
        continue;
      }
      // burst out with drag, then home in on the wallet along an eased path
      const bt = Math.min(t, BURST);
      const drag = (1 - Math.exp(-5 * bt)) / 5;
      const bx = srcX + b.vx * drag;
      const by = srcY + b.vy * drag + 260 * bt * bt;
      let x = bx;
      let y = by;
      let scale = 1;
      if (t > BURST) {
        const f = easeInOut((t - BURST) / FLY);
        x = bx + (dstX - bx) * f;
        y = by + (dstY - by) * f - Math.sin(f * Math.PI) * 40;
        scale = 1 - 0.55 * f;
      }
      b.el.style.display = 'block';
      b.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${(b.spin * t).toFixed(0)}deg) scale(${scale.toFixed(2)})`;
    }

    // Wallet row pulse once the first bills land, and the amount pinned beside the figure it went into
    const landT = age - (BURST + FLY);
    if (walletRow && landT > 0) {
      const pulse = landT < 0.9 ? Math.sin(Math.min(1, landT / 0.9) * Math.PI) : 0;
      const tint = p.dirty ? '255, 210, 63' : '79, 240, 176';
      walletRow.style.transition = 'none';
      walletRow.style.background = `rgba(${tint}, ${(0.28 * pulse).toFixed(3)})`;
      walletRow.style.boxShadow = `0 0 ${(14 * pulse).toFixed(1)}px rgba(${tint}, ${(0.85 * pulse).toFixed(3)})`;
      walletRow.style.transform = `scale(${(1 + 0.07 * pulse).toFixed(3)})`;
      walletRow.style.transformOrigin = '100% 50%';
      const r = walletRow.getBoundingClientRect();
      const chipT = landT - (BILL_COUNT - 1) * 0.02; // after the last bill is in
      const op = Math.max(0, Math.min(1, chipT / 0.15)) * Math.min(1, (PAYOUT_SHOW_SEC - age) / 0.5);
      this.walletDeltaEl.style.display = 'block';
      this.walletDeltaEl.style.opacity = op.toFixed(2);
      this.walletDeltaEl.style.left = `${(r.left - layerRect.left - 8).toFixed(0)}px`;
      this.walletDeltaEl.style.top = `${(r.top - layerRect.top + r.height * 0.5).toFixed(0)}px`;
      this.walletDeltaEl.style.transform = `translate(-100%, -50%) translateX(${(-14 * (1 - Math.min(1, Math.max(0, chipT) / 0.2))).toFixed(1)}px)`;
    } else {
      this.walletDeltaEl.style.display = 'none';
    }
  }

  /** The HUD wallet's CLEAN or DIRTY row (rebuilt by the HUD every frame, so styles are re-applied each frame). */
  private walletRow(dirty: boolean): HTMLElement | null {
    const host = this.layer.parentElement ?? document;
    const cash = host.querySelector(dirty ? '.sr-cash-dirty' : '.sr-cash-clean');
    return (cash?.closest('.sr-lcd-row') as HTMLElement | null) ?? null;
  }

  // ---- vehicle puffs -------------------------------------------------------------------------------------

  private emitVehiclePuffs(vehicles: VehicleState[], vehicleRigs: Map<string, VehicleRig>, dt: number, camPos: THREE.Vector3): void {
    for (const v of vehicles) {
      const rig = vehicleRigs.get(v.id);
      const memo = this.vehMemo.get(v.id) ?? { speed: Math.abs(v.speed), grounded: v.grounded };
      const speed = Math.abs(v.speed);
      const accel = (speed - memo.speed) / dt;
      const landed = v.grounded && !memo.grounded;
      memo.speed = speed;
      memo.grounded = v.grounded;
      this.vehMemo.set(v.id, memo);
      if (!rig || !rig.root.visible) continue;
      const dx = v.pos.x - camPos.x;
      const dz = v.pos.z - camPos.z;
      if (dx * dx + dz * dz > PUFF_RANGE_SQ) continue;
      const running = v.driverId !== null && !v.disabled;
      rig.bodyGroup.updateWorldMatrix(true, false);
      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      const sk = vehicleSpeedK(v);

      if (running) {
        // Exhaust: a lazy idle trickle, a fat burst on hard throttle, a dark plume while boosting
        const rate = 5 + Math.min(10, Math.max(0, accel)) * 2.6 + (v.boosting ? 26 : 0);
        const n = emitCount(rate, dt);
        for (let k = 0; k < n; k++) {
          const pre = Math.random() * dt;
          const tip = rig.bodyGroup.localToWorld(this.tmp.copy(rig.exhaustLocal));
          // spawned earlier in the slice, the car was further back along its path
          tip.x -= v.vel.x * pre;
          tip.z -= v.vel.z * pre;
          this.puffs.emit(
            tip.x, tip.y, tip.z,
            -fx * 1.1 + v.vel.x * 0.1 + (Math.random() - 0.5) * 0.4,
            0.3 + Math.random() * 0.3,
            -fz * 1.1 + v.vel.z * 0.1 + (Math.random() - 0.5) * 0.4,
            0.8 + Math.random() * 0.5,
            0.12, v.boosting ? 0.75 : 0.5,
            v.boosting ? BOOST_SMOKE : EXHAUST,
            v.boosting ? 0.55 : 0.4,
            pre
          );
        }
      }

      if (!v.grounded) continue;
      // Rear tyres: white smoke while drifting, a dust trail kicked up behind the wheels that thickens, grows
      // and lengthens with speed, and a burst on landing a jump.
      let rate = 0;
      let color = ROAD_DUST;
      let s0 = 0.18;
      let s1 = 0.6;
      let life = 0.65;
      let alpha = 0.5;
      if (v.drifting && speed > 4) {
        rate = 40;
        color = TYRE_SMOKE;
        s0 = 0.3;
        s1 = 1.5;
        life = 1.4;
        alpha = 0.6;
      } else if (sk > 0.12) {
        const k = (sk - 0.12) / 0.88;
        rate = 10 + 46 * k;
        s0 = 0.18 + 0.12 * k;
        s1 = 0.55 + 1.0 * k;
        life = 0.6 + 0.7 * k;
        alpha = 0.4 + 0.35 * k;
      }
      const n = emitCount(rate, dt) + (landed && speed > 5 ? 14 : 0);
      for (let k = 0; k < n; k++) {
        const pre = Math.random() * dt;
        const wheel = rig.rearWheelLocal[k % rig.rearWheelLocal.length];
        const p = rig.bodyGroup.localToWorld(this.tmp.copy(wheel));
        p.x -= v.vel.x * pre;
        p.z -= v.vel.z * pre;
        // kicked back off the tread and out to the side, then left hanging in the air behind the car
        const side = k % 2 === 0 ? -1 : 1;
        const sx = Math.cos(v.yaw) * side;
        const sz = -Math.sin(v.yaw) * side;
        const kick = 1.2 + speed * 0.12;
        const spread = 0.5 + 1.4 * sk;
        this.puffs.emit(
          p.x, Math.max(p.y, v.pos.y + 0.12), p.z,
          -fx * kick + sx * spread * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.6,
          0.25 + Math.random() * 0.45,
          -fz * kick + sz * spread * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.6,
          life * (0.8 + Math.random() * 0.4),
          s0, s1 * (0.8 + Math.random() * 0.4),
          color,
          alpha,
          pre,
          0.2
        );
      }
    }
  }
}

function trunkIsOpen(vrig: VehicleRig): boolean {
  return vrig.cargoStyle === 'doors' ? vrig.rearDoors.some((d) => Math.abs(d.rotation.y) > 0.8) : vrig.trunkPivot.rotation.x < -0.35;
}

function shortLabel(label: string): string {
  return label
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/^Neon\s+/i, '')
    .trim()
    .toUpperCase();
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function injectStyles(): void {
  if (document.getElementById('hh-fx-styles')) return;
  const style = document.createElement('style');
  style.id = 'hh-fx-styles';
  style.textContent = `
    .hh-fx-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 4;
      --fx-display: 'Arial Black', 'Helvetica Neue', Impact, sans-serif;
      --fx-label: 'Bahnschrift', 'DIN Alternate', 'Arial Narrow', 'Roboto Condensed', sans-serif; }
    .hh-tag { position: absolute; transform: translate(-50%, -100%); white-space: nowrap; padding: 4px 10px 3px;
      font: italic 900 14px/1 var(--fx-display); letter-spacing: 0.06em; color: #160b24; transform-origin: 50% 100%;
      box-shadow: 3px 3px 0 rgba(22, 11, 36, 0.55); }
    .hh-tag-pickup { background: #4ff0b0; }
    .hh-tag-load { background: #ffd23f; }
    .hh-payout { position: absolute; left: 50%; top: 21%; display: none; flex-direction: column; align-items: center;
      transform-origin: 50% 60%; }
    .hh-pay-kicker { display: flex; align-items: stretch; background: #160b24; box-shadow: 4px 4px 0 rgba(5, 2, 10, 0.55); }
    .hh-pay-stripes { width: 16px; background: repeating-linear-gradient(-45deg, #160b24 0 4px, #ff4f9a 4px 8px); }
    .hh-pay-kick-text { padding: 5px 12px 4px; font: 700 14px/1 var(--fx-label); letter-spacing: 0.16em; color: #ffd23f; }
    .hh-pay-amt { margin-top: 2px; font: italic 900 64px/1.05 var(--fx-display); letter-spacing: 0.02em; padding: 0 8px;
      background: linear-gradient(180deg, #ffffff 0%, #eafff4 30%, #4ff0b0 50%, #0f7a55 53%, #7dffc9 70%, #f4fff9 100%);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; color: #4ff0b0;
      filter: drop-shadow(3px 3px 0 #160b24) drop-shadow(0 0 10px rgba(79, 240, 176, 0.45)); }
    .hh-pay-amt.hh-pay-dirty { background: linear-gradient(180deg, #ffffff 0%, #fff6d6 30%, #ffd23f 50%, #9a5a00 53%, #ffe27a 70%, #fffbea 100%);
      -webkit-background-clip: text; background-clip: text; filter: drop-shadow(3px 3px 0 #160b24) drop-shadow(0 0 10px rgba(255, 210, 63, 0.45)); }
    .hh-pay-sub { margin-top: 2px; padding: 3px 10px 2px; background: rgba(22, 11, 36, 0.82); font: 700 12px/1 var(--fx-label);
      letter-spacing: 0.18em; color: #f6efe2; }
    .hh-bill { position: absolute; left: 0; top: 0; width: 30px; height: 15px; display: none;
      background: linear-gradient(180deg, #8dffcf 0%, #34c98e 45%, #1b8a5e 100%); border: 1.5px solid #0b4a33;
      box-shadow: 2px 2px 0 rgba(22, 11, 36, 0.5); }
    .hh-bill span { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -52%); width: 11px; height: 11px;
      border-radius: 50%; background: #dfffee; color: #0b4a33; font: 900 9px/11px var(--fx-display); text-align: center; }
    .hh-bill.hh-bill-dirty { background: linear-gradient(180deg, #fff0a8 0%, #ffd23f 45%, #b77d00 100%); border-color: #5c3d00; }
    .hh-bill.hh-bill-dirty span { background: #fff8db; color: #5c3d00; }
    .hh-wallet-delta { position: absolute; transform: translate(-100%, -50%); padding: 3px 8px 2px; white-space: nowrap;
      font: italic 900 15px/1 var(--fx-display); color: #160b24; background: #4ff0b0; box-shadow: 3px 3px 0 rgba(22, 11, 36, 0.55); }
    .hh-wallet-delta.hh-wd-dirty { background: #ffd23f; }
  `;
  document.head.appendChild(style);
}
