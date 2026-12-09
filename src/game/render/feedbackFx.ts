import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { playGameSfx } from '../audio/sfxPlayer';
import type { AgentState, ItemEntity, VehicleState } from '../data/types';
import { CITY_CONFIG } from '../data/cityConfig';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SimSnapshot } from '../sim/simulation';
import type { ItemRig, VehicleRig } from './entityMeshes';

/**
 * Game-feel feedback layer (render only, never touches the sim):
 *  - carried bulk cargo is held in front of the body, the hands gripping its sides; trunk cargo stands in the van
 *    doorway against the lit hold, in fixed left/right lanes so the player at the bumper never hides it
 *  - one toast language for every cue (pickup, loaded, payout): the same kicker strip + figure + sub chip, always in
 *    the same reserved slot under the compass
 *  - loading cue: a glowing slot outline in the open hold shows where the load goes; on load the cargo arcs in,
 *    thuds down with a squash and a puff of dust, and the cargo lamp over the doors flares
 *  - delivery: the load slides out onto the apron, lands with a dust ring, a shockwave over the drop zone, a light
 *    flash and a burst of bills in the world; on screen the cash counts up and bills fly into the wallet row
 *  - speed: exhaust puffs and a road-grit trail off the rear tyres that ride the car's slipstream, plus a blur and
 *    streaks confined to the outer edge of the frame and biased toward the road (a post pass)
 * All timing runs on sim seconds, so paused harness captures and recordings show the same beats as live play.
 */

const MAX_PUFFS = 420;
const PUFF_RANGE_SQ = 80 * 80;
const PAYOUT_SHOW_SEC = 3.2; // payout state (bills, wallet glow, arrival chip)
const PAYOUT_HEADLINE_SEC = 2.0; // the centre headline hands over to the wallet as the bills land
const PAYOUT_COUNT_SEC = 0.8;
const TOAST_SEC = 1.9;
const LOAD_TWEEN_SEC = 0.5;
const PICKUP_TWEEN_SEC = 0.32;
const RING_LIFE_SEC = 0.55;
const SLOT_FLASH_SEC = 1.8;
const BILL_COUNT = 14;
const WORLD_BILLS = 8;
const DROP_SEC = 1.6; // a beat in the hold as the doors open, then out and round onto the bay
const DROP_STAY_SEC = 6;
/** Bulk carry: load centre this far in front of the body, its pivot this high (matches the arm pose). */
const BULK_CARRY_FWD = 0.54;
const BULK_CARRY_UP = 0.52; // held low against the thighs, hanging from straight arms, not up at the chest

interface Tween {
  from: THREE.Vector3;
  t0: number;
  dur: number;
  arc: number;
  /** Pistol rotation at the start of an unload into the hand. */
  fromRotation?: THREE.Quaternion;
  /** Puff of dust on the sill when the load lands (trunk loads only). */
  thud: boolean;
}

interface ItemMemo {
  holderId: string | null;
  trunkId: string | null;
  world: THREE.Vector3;
  rotation?: THREE.Quaternion;
  rig: ItemRig;
}

interface Drop {
  obj: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t0: number;
  landed: boolean;
  zone: { x: number; y: number; z: number; r: number } | null;
  /** Unloaded from a vehicle: from/to ride along with it (offsets from `base`) until the load touches down. */
  vehId: string | null;
  base: THREE.Vector3;
}

interface PendingDrop {
  rig: ItemRig;
  from: THREE.Vector3;
  quat: THREE.Quaternion;
  to: THREE.Vector3;
  vehId: string | null;
  base: THREE.Vector3;
}

interface WorldBill {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  t0: number;
  floorY: number;
}

interface ToastSpec {
  tone: 'pickup' | 'load' | 'cash' | 'dirty';
  kicker: string;
  main: string;
  sub?: string;
  xl?: boolean;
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
  private drag = new Float32Array(MAX_PUFFS);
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

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, color: THREE.Color, alpha: number, preAge = 0, rise = 0.35, drag = 2.6): void {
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
    this.drag[i] = drag;
    this.spin[i] = Math.random() * Math.PI * 2;
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Advance the particles (sim seconds). */
  step(dt: number): void {
    for (let i = 0; i < MAX_PUFFS; i++) {
      if (this.life[i] <= 0) continue;
      const drag = Math.exp(-this.drag[i] * dt);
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
 * Speed post pass: a radial zoom blur confined to the outer band of the frame (the car, the road ahead and the
 * buildings either side of it stay sharp) plus a few streaks of smeared road light that rush outward along the
 * ground and the side edges. Streak count, length and pace all scale with `streak`; both are 0 when parked.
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
      // zoom blur radiating from the vanishing point: sharp around it, growing toward the frame edges, so the
      // world reads as rushing past rather than as a smeared low-res border. The car (lower centre) stays crisp.
      // only the outer ~28% of the frame streaks (toward the vanishing point); building edges and signs nearer
      // the centre stay sharp, and the car (lower centre) stays crisp.
      vec2 e = abs(vUv - 0.5) * 2.0;
      float edge = max(e.x, e.y * 0.9);
      float carMask = 1.0 - smoothstep(0.16, 0.34, length((vUv - vec2(0.5, 0.2)) * vec2(aspect * 0.55, 1.0)));
      float mask = smoothstep(0.72, 1.0, edge) * (1.0 - carMask);
      float amt = strength * mask;
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      vec3 col = base;
      if (amt > 0.0005) {
        col = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 12; i++) {
          float t = float(i) / 11.0;
          float w = 1.0 - 0.6 * t;
          col += texture2D(tDiffuse, vUv - d * amt * t).rgb * w;
          wsum += w;
        }
        col /= wsum;
      }
      // streaks: thin radial dashes in random angular lanes; more lanes light up, longer and faster, with speed.
      // Lanes pointing at the sky are suppressed so the streaks read as road and kerb rushing past.
      if (streak > 0.001) {
        float a = atan(da.y, da.x) / 6.2831853 + 0.5;
        float lanes = 180.0;
        float lane = floor(a * lanes);
        float fa = fract(a * lanes);
        float density = 0.08 + 0.3 * streak;
        float on = step(1.0 - density, h11(lane));
        float dirY = da.y / max(r, 0.001);
        float ground = smoothstep(0.2, -0.25, dirY); // road and the lower side edges; never the sky
        float rim = smoothstep(0.5, 0.85, max(abs(vUv.x - 0.5) * 2.0, (0.5 - vUv.y) * 2.0)); // screen edges only, clear of the car and road centre
        float w = pow(max(0.0, 1.0 - abs(fa - 0.5) * 2.4), 2.0);
        float phase = fract(h11(lane + 17.0) + time * (0.5 + h11(lane + 5.0) * 0.7) * (0.6 + streak));
        float head = 0.3 + phase * 0.9;
        float len = (0.04 + 0.12 * h11(lane + 3.0)) * (0.5 + streak);
        float seg = smoothstep(head - len, head, r) * (1.0 - smoothstep(head, head + 0.012, r));
        // streaks take the colour of what they smear (kerb paint, lamps, neon), so they read as motion, not rain
        vec3 tint = col * 2.8 + vec3(0.12, 0.1, 0.08);
        // (screen-space dashes read as sleet; world-space speed lines beside the road carry the speed now)
        float k = on * w * seg * streak * ground * rim * smoothstep(0.3, 0.75, r) * 0.0;
        col = mix(col, tint, clamp(k, 0.0, 1.0));
      }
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
  private toastEl: HTMLDivElement;
  private toast: { t0: number; dur: number } | null = null;
  private walletDeltaEl: HTMLDivElement;
  private lastSimSec: number | null = null;
  private prevCash: { clean: number; dirty: number; wallet: number; onYouDirty: number } | null = null;
  /** `safe`: the money went into the Bank or hideout stash, so it lands on the SAFE line, not the cash on you */
  private payout: { amount: number; from: number; t0: number; kicker: string; sub: string; dirty: boolean; safe: boolean } | null = null;
  private bills: Bill[] = [];
  private items = new Map<string, ItemMemo>();
  private tweens = new Map<string, Tween>();
  private vehMemo = new Map<string, { speed: number; grounded: boolean }>();
  private rings: { mesh: THREE.Mesh; t0: number; life: number; peak: number }[] = [];
  private ringMat = new THREE.MeshBasicMaterial({ color: 0x4ff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private slotMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false, fog: false });
  private slotFrames = new Map<string, THREE.Group>();
  private slotShown: THREE.Group | null = null;
  private slotFlash: { itemId: string; t0: number } | null = null;
  private lit = new Map<string, number>();
  /** One warm point light, shared: the cargo lamp over open barn doors, or the flash of a delivery. */
  private fxLight = new THREE.PointLight(0xffd9a0, 0, 7, 2);
  private litHold: THREE.MeshBasicMaterial | null = null;
  private pendingDrop: PendingDrop | null = null;
  private drops: Drop[] = [];
  private zoneMesh: THREE.Mesh;
  private bayMesh = new THREE.Group();
  private worldBills: WorldBill[] = [];
  private flash: { at: THREE.Vector3; t0: number } | null = null;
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
    const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(ringGeo, this.ringMat.clone());
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);
      this.rings.push({ mesh, t0: -99, life: RING_LIFE_SEC, peak: 0.9 });
    }
    // drop-zone flare: the pad's own ring lights up gold and fades back when a load is delivered
    const zoneGeo = new THREE.RingGeometry(0.72, 0.9, 48);
    zoneGeo.rotateX(-Math.PI / 2);
    this.zoneMesh = new THREE.Mesh(zoneGeo, new THREE.MeshBasicMaterial({ color: 0x4ff0b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.zoneMesh.visible = false;
    this.zoneMesh.renderOrder = 6;
    // painted drop-bay outline: where a van's load is set down at the dock (shown while the load stays)
    const bayMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false });
    for (const [bw, bd, ox, oz] of [
      [1.5, 0.07, 0, -0.75],
      [1.5, 0.07, 0, 0.75],
      [0.07, 1.5, -0.75, 0],
      [0.07, 1.5, 0.75, 0],
    ] as const) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.01, bd), bayMat);
      edge.position.set(ox, 0, oz);
      this.bayMesh.add(edge);
    }
    this.bayMesh.visible = false;
    scene.add(this.bayMesh);
    scene.add(this.zoneMesh);
    const billGeo = new THREE.BoxGeometry(0.3, 0.012, 0.14);
    const billMat = new THREE.MeshStandardMaterial({ color: 0x6fe0a8, emissive: 0x1d7a50, emissiveIntensity: 0.6, roughness: 0.7, metalness: 0, flatShading: true });
    for (let i = 0; i < WORLD_BILLS; i++) {
      const mesh = new THREE.Mesh(billGeo, billMat);
      mesh.visible = false;
      scene.add(mesh);
      this.worldBills.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), t0: -99, floorY: 0 });
    }
    this.fxLight.castShadow = false;
    scene.add(this.fxLight);
    this.speedPass = new ShaderPass(SpeedBlurShader);
    this.speedPass.enabled = false;
    injectStyles();
    this.layer = document.createElement('div');
    this.layer.className = 'hh-fx-layer';
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hh-toast';
    this.toastEl.style.display = 'none';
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
    this.layer.append(this.toastEl, this.walletDeltaEl);
    container.appendChild(this.layer);
  }

  /**
   * Cash the wallet should not show yet: a payout lands in the wallet when its bills arrive (then ticks up
   * over 0.5 s), not the instant the sim credits it, so the money has a moment of landing.
   */
  public pendingCash(simSec: number): { clean: number; dirty: number } {
    const q = this.deferredPayout;
    if (q) return q.safe ? { clean: 0, dirty: 0 } : q.dirty ? { clean: 0, dirty: q.gain } : { clean: q.gain, dirty: 0 };
    const p = this.payout;
    if (!p || p.safe) return { clean: 0, dirty: 0 };
    const land = simSec - p.t0 - PAYOUT_COUNT_SEC - 0.85; // count-up, then burst + fly time of the bills (see updatePayout)
    const left = land <= 0 ? 1 : land >= 0.5 ? 0 : 1 - easeOutCubic(land / 0.5);
    const pending = Math.round(p.amount * left);
    return p.dirty ? { clean: 0, dirty: pending } : { clean: pending, dirty: 0 };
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
      this.stepWorldBills(simSec, dt);
      this.puffs.step(dt);
    }
    const car = snap.localAgent.vehicleId ? snap.vehicles.find((v) => v.id === snap.localAgent.vehicleId) : undefined;
    const target = car ? vehicleSpeedK(car) : 0;
    const k = dt > 0 ? 1 - Math.exp(-2.5 * dt) : 1;
    this.speedK += (target - this.speedK) * k;
    this.speedBoost += ((car?.boosting ? 1 : 0) - this.speedBoost) * k;
    this.localCar = car ? { pos: new THREE.Vector3(car.pos.x, car.pos.y, car.pos.z), yaw: car.yaw } : null;
    this.detectPayout(snap, simSec);
    // an unloaded delivery pays out as the load touches down, not while it is still in the hold
    const q = this.deferredPayout;
    if (q && simSec >= q.at) {
      this.deferredPayout = null;
      this.startPayout(q.gain, q.kicker, q.kind, q.detail, q.dirty, q.safe, simSec);
      this.payoutFromDrop = true;
    }
    this.updateDrops(snap, simSec);
    this.updateLight(snap, simSec, vehicleRigs);
  }

  /** Call after the camera has its final pose for the frame: puffs face the lens, toast/payout/speed pass. */
  public updateOverlay(camera: THREE.Camera, simSec: number): void {
    const host = this.layer.parentElement;
    const W = host?.clientWidth || window.innerWidth;
    const H = host?.clientHeight || window.innerHeight;
    camera.updateMatrixWorld();
    this.puffs.compose(camera);
    this.updateRings(simSec);
    this.updateSpeedPass(camera, simSec, W / Math.max(1, H));
    this.updateToast(simSec);
    this.updatePayout(simSec, W, H);
  }

  // ---- speed ---------------------------------------------------------------------------------------------

  private updateSpeedPass(_camera: THREE.Camera, _simSec: number, _aspect: number): void {
    // No screen-space speed effects (no streaks, lines or blur): speed reads through the chase camera, as in GTA.
    this.speedPass.enabled = false;
  }


  // ---- toast ---------------------------------------------------------------------------------------------

  /**
   * Every cue speaks the same toast: a dark kicker strip with accent stripes, the figure under it and an
   * optional sub chip, always in the reserved slot under the compass. A new toast replaces the old one; small
   * cues never cut a payout short.
   */
  private showToast(spec: ToastSpec, simSec: number, dur = TOAST_SEC): void {
    if (!spec.xl && this.payout && simSec - this.payout.t0 < PAYOUT_SHOW_SEC) return;
    this.toastEl.className = `hh-toast hh-toast-${spec.tone}${spec.xl ? ' hh-toast-xl' : ''}`;
    this.toastEl.innerHTML = `
      <div class="hh-toast-kicker"><span class="hh-toast-stripes"></span><span class="hh-toast-kick-text">${esc(spec.kicker)}</span><span class="hh-toast-stripes"></span></div>
      <div class="hh-toast-main">${esc(spec.main)}</div>
      ${spec.sub ? `<div class="hh-toast-sub">${spec.sub}</div>` : ''}`;
    this.toast = { t0: simSec, dur };
  }

  private updateToast(simSec: number): void {
    const t = this.toast;
    const age = t ? simSec - t.t0 : -1;
    // Key moments get the stage: the other HUD panels step back while a cue is up (the wallet stays, bills land there).
    const moment = !!(t && age >= 0 && age <= t.dur); // ends with the headline, so the wallet's landing shows at full brightness
    document.body.classList.toggle('hh-moment', moment);
    if (!t || age > t.dur || age < -0.01) {
      this.toast = null;
      this.toastEl.style.display = 'none';
      return;
    }
    this.toastEl.style.display = 'flex';
    const fadeIn = Math.min(1, age / 0.1);
    const fadeOut = Math.min(1, (t.dur - age) / 0.45);
    this.toastEl.style.opacity = Math.min(fadeIn, fadeOut).toFixed(2);
    // punch in (overshoot), settle, then drift up a touch as it leaves
    const pop = age < 0.24 ? 0.72 + 0.4 * Math.sin((age / 0.24) * Math.PI * 0.75) : 1;
    const lift = fadeOut < 1 ? (1 - fadeOut) * -14 : 0;
    this.toastEl.style.transform = `translate(-50%, ${lift.toFixed(1)}px) scale(${pop.toFixed(3)})`;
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
        if (memo) this.noteConsumed(memo, localId, agents, vehicles);
        this.items.delete(item.id);
        this.tweens.delete(item.id);
        continue;
      }

      if (memo) this.detectCargoEvents(item, memo, localId, simSec, vehicles);

      // Target pose (world) for this item this frame
      let visible = rig.root.visible;
      let placed = false;
      let glow = 0;
      const holder = item.holderId ? agents.get(item.holderId) : undefined;
      const inHand = item.kind === 'sidearm' && holder?.slots[holder.activeSlot] === item.id && !holder.vehicleId && visible;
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
          // under the cargo lamp the load stays a touch lit while the doors are open
          if (open) glow = 0.05;
        }
      } else if (item.holderId) {
        if (inHand) {
          // GunFx already supplied the live hand pose for the end of the pickup animation.
          placed = true;
        } else if (holder && holder.vehicleId) {
          visible = false; // riding along in the cab: nothing to draw
        } else if (holder && item.category === 'bulk') {
          // Held in front of the body, the hands gripping its sides (the arm pose in syncAgentRig puts them in
          // the pallet's fork pockets); the load rides the same walk bob as the body so the hands stay on it.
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
        const hiddenHeldPistol = item.kind === 'sidearm' && !!holder && !visible;
        if (t >= 1 || t < 0 || hiddenHeldPistol || (tween.fromRotation && !inHand)) {
          this.tweens.delete(item.id);
          rig.root.scale.set(1, 1, 1);
        } else if (tween.fromRotation) {
          // Follow the live hand pose so raising the pistol during retrieval keeps the same transfer.
          const k = t * t * (3 - 2 * t);
          rig.root.position.lerpVectors(tween.from, rig.root.position, k).addScaledVector(this.up, Math.sin(k * Math.PI) * tween.arc);
          rig.root.quaternion.slerp(tween.fromRotation, 1 - k);
        } else {
          const k = easeOutCubic(t);
          rig.root.position.lerpVectors(tween.from, rig.root.position, k).addScaledVector(this.up, Math.sin(t * Math.PI) * tween.arc);
          visible = true;
          // squash on landing, a little rebound after
          const sq = t > 0.7 ? 1 - Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.12 : 1;
          rig.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
          if (tween.thud && t > 0.7) {
            tween.thud = false;
            this.dustBurst(rig.root.position.x, rig.root.position.y + rig.bounds.min.y + 0.05, rig.root.position.z, 8, 0.7, 0.18, 0.5);
          }
        }
      } else if (rig.root.scale.y !== 1) {
        rig.root.scale.set(1, 1, 1);
      }
      if (this.slotFlash && this.slotFlash.itemId === item.id) {
        const ft = (simSec - this.slotFlash.t0) / SLOT_FLASH_SEC;
        if (ft >= 0 && ft < 1) glow = Math.max(glow, 0.12 * (1 - ft)); // a warm lift, never blown out to white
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
        memo.rotation?.copy(rig.root.quaternion);
        memo.rig = rig;
      } else {
        this.items.set(item.id, { holderId: item.holderId, trunkId: item.inVehicleTrunkId, world: rig.root.position.clone(), rotation: item.kind === 'sidearm' ? rig.root.quaternion.clone() : undefined, rig });
      }
    }
    for (const [id, memo] of this.items) {
      if (seen.has(id)) continue;
      this.noteConsumed(memo, localId, agents, vehicles);
      this.items.delete(id);
    }
  }

  /**
   * A load the local player carried or hauled just left the world: remember where it was, so if a payout lands
   * this same frame it is set down on the apron (behind the van, or in front of the courier) instead of vanishing.
   */
  private noteConsumed(memo: ItemMemo, localId: string, agents: Map<string, AgentState>, vehicles: Map<string, VehicleState>): void {
    const veh = memo.trunkId ? vehicles.get(memo.trunkId) : undefined;
    const holder = memo.holderId === localId ? agents.get(localId) : undefined;
    if (!veh && !holder) return;
    const lift = -memo.rig.bounds.min.y;
    const to = new THREE.Vector3();
    if (veh) {
      // out of the doors and round onto the apron beside the van's flank (kerb side), where the chase lens sees it
      // `back` < 0 runs forward along the flank: set it down beside the cab on the kerb side, mid-frame for the
      // chase lens instead of under it
      // straight out of the open rear doors and set down just behind the van (a little kerb-side), in the chase frame
      const back = -1.3; // (negative: forward along the flank, so it lands mid-frame beside the van)
      const side = 3.4; // well clear of the swung-open rear door
      to.set(
        memo.world.x - Math.sin(veh.yaw) * back - Math.cos(veh.yaw) * side,
        veh.pos.y + lift,
        memo.world.z - Math.cos(veh.yaw) * back + Math.sin(veh.yaw) * side
      );
    } else if (holder) {
      to.set(holder.pos.x + Math.sin(holder.yaw) * 1.1, holder.pos.y + lift, holder.pos.z + Math.cos(holder.yaw) * 1.1);
    }
    this.setGlow('__drop', memo.rig, 0);
    this.lit.delete('__drop');
    const base = veh ? new THREE.Vector3(veh.pos.x, veh.pos.y, veh.pos.z) : new THREE.Vector3();
    const from = veh
      ? memo.world.clone() // from where it sat on the hold floor
      : memo.world.clone();
    this.pendingDrop = { rig: memo.rig, from, quat: memo.rig.root.quaternion.clone(), to, vehId: veh ? veh.id : null, base };
  }

  /** Warm emissive lift on a cargo model (per-item materials), only touched when it changes. */
  private setGlow(id: string, rig: ItemRig, glow: number): void {
    const prev = this.lit.get(id) ?? -1;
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

  private detectCargoEvents(item: ItemEntity, memo: ItemMemo, localId: string, simSec: number, vehicles: Map<string, VehicleState>): void {
    const short = shortLabel(item.label);
    if (!memo.trunkId && item.inVehicleTrunkId) {
      // Loaded into a trunk / van hold: the load arcs in and thuds down in its lane
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: LOAD_TWEEN_SEC, arc: 0.35, thud: true });
      if (memo.holderId === localId) {
        const veh = vehicles.get(item.inVehicleTrunkId);
        const cap = veh ? VEHICLE_ARCHETYPES[veh.archetype]?.trunkCapacity ?? 0 : 0;
        const n = veh ? veh.trunkSlots.length : 0;
        const pips = cap ? Array.from({ length: cap }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('') : '';
        this.showToast({ tone: 'load', kicker: 'LOADED', main: short, sub: cap ? `<span class="hh-pips">${pips}</span>${n} ABOARD · ROOM FOR ${cap}` : undefined }, simSec);
        this.slotFlash = { itemId: item.id, t0: simSec };
        playGameSfx('trunk_load');
      }
    } else if (memo.trunkId && !item.inVehicleTrunkId && item.holderId === localId) {
      this.tweens.set(item.id, { from: memo.world.clone(), fromRotation: memo.rotation?.clone(), t0: simSec, dur: PICKUP_TWEEN_SEC, arc: memo.rotation ? 0.16 : 0.3, thud: false });
      this.showToast({ tone: 'pickup', kicker: 'UNLOADED', main: short }, simSec);
      playGameSfx('item_pickup');
    } else if (!memo.holderId && !memo.trunkId && item.holderId === localId) {
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: PICKUP_TWEEN_SEC, arc: 0.3, thud: false });
      this.showToast({ tone: 'pickup', kicker: 'PICKED UP', main: short }, simSec);
      playGameSfx('item_pickup');
    }
  }

  /**
   * Slot position for slot `i` of a vehicle's cargo space (seated by the item's bounds). Barn-door holds fill
   * fixed left/right lanes (slot 0 on the kerb side), so a load never jumps when the next one goes in.
   */
  private trunkSlotWorld(vrig: VehicleRig, i: number, n: number, b: THREE.Box3, out: THREE.Vector3): THREE.Vector3 {
    n = Math.max(1, n);
    if (vrig.cargoStyle === 'doors') {
      const row = Math.floor(i / 2);
      // a lone load sits centred on the hold floor (framed square in the doorway); two-abreast once there are more
      // snapped to its painted bay: slots fill left then right, row by row from the doors
      const x = (i % 2 === 0 ? -1 : 1) * 0.47;
      out.set(x, -b.min.y, -b.min.z + row * (b.max.z - b.min.z + 0.05));
    } else {
      out.set((i - (n - 1) / 2) * 0.42, 0.04 - b.max.y, -b.min.z);
    }
    vrig.cargoAnchor.updateWorldMatrix(true, false);
    return vrig.cargoAnchor.localToWorld(out);
  }

  /**
   * While the local player carries cargo near a vehicle whose hold is open and has room, a pulsing outline shows
   * the slot the load will drop into. (After the load lands the lamp and the load itself flare instead.)
   */
  private updateSlotPreview(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, vehicleRigs: Map<string, VehicleRig>): void {
    let frame: THREE.Group | null = null;
    let opacity = 0;
    const me = snap.localAgent;
    const heldId = me.vehicleId ? null : me.slots[me.activeSlot];
    const held = heldId ? snap.items.find((i) => i.id === heldId) : undefined;
    if (held && heldId) {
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
        opacity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(simSec * 6));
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

  /**
   * The shared light: a cargo lamp over the open doors of the hold the player is working (flaring when a load
   * lands), or the flash of a delivery, which wins while it lasts.
   */
  private updateLight(snap: SimSnapshot, simSec: number, vehicleRigs: Map<string, VehicleRig>): void {
    const L = this.fxLight;
    let hold: THREE.MeshBasicMaterial | null = null;
    let flare = 0;
    const fl = this.flash;
    const ft = fl ? (simSec - fl.t0) / 1.1 : 1;
    if (fl && ft >= 0 && ft < 1) {
      L.position.set(fl.at.x, fl.at.y + 2.2, fl.at.z);
      L.color.setHex(0xfff0c0);
      L.distance = 12;
      L.intensity = 60 * (1 - ft) * (1 - ft);
    } else {
      this.flash = null;
      L.intensity = 0;
      const me = snap.localAgent;
      if (!me.vehicleId) {
        let best = 7 * 7;
        for (const v of snap.vehicles) {
          const vrig = vehicleRigs.get(v.id);
          if (!vrig || vrig.cargoStyle !== 'doors' || !vrig.root.visible || !trunkIsOpen(vrig)) continue;
          const d2 = (v.pos.x - me.pos.x) ** 2 + (v.pos.z - me.pos.z) ** 2;
          if (d2 > best) continue;
          best = d2;
          vrig.cargoAnchor.updateWorldMatrix(true, false);
          vrig.cargoAnchor.localToWorld(L.position.set(0, 1.25, -0.7)); // just inside the doors: lights the face the camera sees
          hold = vrig.holdMat;
        }
        if (best < 7 * 7) {
          const sf = this.slotFlash ? (simSec - this.slotFlash.t0) / SLOT_FLASH_SEC : 1;
          flare = sf >= 0 && sf < 1 ? (1 - sf) * (1 - sf) : 0;
          L.color.setHex(0xffd9a0);
          L.distance = 4.5;
          L.intensity = 1.6 + 2 * flare; // enough to light the load's face, not bleach the kraft cartons
        }
      }
    }
    if (this.litHold && this.litHold !== hold) this.litHold.color.setRGB(1, 1, 1);
    this.litHold = hold;
    if (hold && hold.map) hold.color.setRGB(1 + 0.9 * flare, 1 + 0.75 * flare, 1 + 0.5 * flare);
  }

  private spawnRing(at: THREE.Vector3, radius: number, simSec: number, life = RING_LIFE_SEC, color = 0x4ff0b0, peak = 0.9): void {
    const ring = this.rings.reduce((a, b) => (a.t0 < b.t0 ? a : b));
    ring.t0 = simSec;
    ring.life = life;
    ring.peak = peak;
    (ring.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    ring.mesh.position.set(at.x, at.y + 0.06, at.z);
    ring.mesh.userData.radius = radius;
  }

  private updateRings(simSec: number): void {
    for (const r of this.rings) {
      const t = (simSec - r.t0) / r.life;
      if (t < 0 || t >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const s = (r.mesh.userData.radius as number) * (0.45 + 0.9 * easeOutCubic(t));
      r.mesh.scale.set(s, 1, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = r.peak * (1 - t) * (1 - t);
      r.mesh.visible = true;
    }
  }

  /** A low ring of dust thrown out along the ground (a load thudding down). */
  private dustBurst(x: number, y: number, z: number, n: number, speed: number, s0: number, s1: number): void {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = speed * (0.7 + Math.random() * 0.6);
      this.puffs.emit(x, y, z, Math.cos(a) * sp, 0.15 + Math.random() * 0.25, Math.sin(a) * sp, 0.7 + Math.random() * 0.4, s0, s1, ROAD_DUST, 0.5, 0, 0.12, 3);
    }
  }

  // ---- delivery (in the world) ---------------------------------------------------------------------------

  private spawnDrop(p: PendingDrop, simSec: number): void {
    const obj = p.rig.root.clone(true);
    obj.visible = true;
    obj.scale.set(1, 1, 1);
    obj.position.copy(p.from);
    obj.quaternion.copy(p.quat);
    this.scene.add(obj);
    this.drops.push({ obj, from: p.from, to: p.to, t0: simSec, landed: false, zone: null, vehId: p.vehId, base: p.base });
    while (this.drops.length > 3) this.scene.remove(this.drops.shift()!.obj);
  }

  /** The delivered load slides out and down onto the apron, thuds, and pays out in the world. */
  /** The painted drop bay under a load a van sets down: the load slides onto it, and it stays while the load does. */
  private showBay(d: { vehId: string | null; to: THREE.Vector3; base: THREE.Vector3; obj: THREE.Object3D }): void {
    if (!d.vehId) return;
    this.bayMesh.visible = true;
    // the bay turns green once the delivery is accepted (paid)
    ((this.bayMesh.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(this.payout ? 0x4ff0b0 : 0xffd23f);
    this.bayMesh.position.set(d.to.x, d.base.y + 0.02, d.to.z);
    this.bayMesh.quaternion.copy(d.obj.quaternion);
  }

  private updateDrops(snap: SimSnapshot, simSec: number): void {
    this.zoneMesh.visible = false;
    this.bayMesh.visible = false;
    this.drops = this.drops.filter((d) => {
      // a van still rolling through the drop zone carries the unload along with it until the load touches down
      const veh = !d.landed && d.vehId ? snap.vehicles.find((v) => v.id === d.vehId) : undefined;
      if (veh) {
        const dx = veh.pos.x - d.base.x;
        const dz = veh.pos.z - d.base.z;
        d.from.x += dx;
        d.from.z += dz;
        d.to.x += dx;
        d.to.z += dz;
        d.base.set(veh.pos.x, veh.pos.y, veh.pos.z);
      }
      const age = simSec - d.t0;
      if (age < -0.01 || age > DROP_SEC + DROP_STAY_SEC + 0.4) {
        this.scene.remove(d.obj);
        return false;
      }
      const t = age / DROP_SEC;
      if (t < 1) {
        // sit in its slot for a beat while the doors swing open, then swing out of the doorway and round the
        // rear corner onto the bay (quadratic curve through a point behind the corner)
        const e = easeInOut(Math.max(0, (t - 0.25) / 0.75));
        const fx = d.from.x - d.base.x;
        const fz = d.from.z - d.base.z;
        const tx = d.to.x - d.base.x;
        const tz = d.to.z - d.base.z;
        const fl = Math.max(0.001, Math.hypot(fx, fz));
        const cx = d.base.x + fx + (fx / fl) * 1.3 + (tx - fx) * 0.5;
        const cz = d.base.z + fz + (fz / fl) * 1.3 + (tz - fz) * 0.5;
        const a = (1 - e) * (1 - e);
        const b = 2 * (1 - e) * e;
        const c = e * e;
        d.obj.position.set(a * d.from.x + b * cx + c * d.to.x, d.from.y + (d.to.y - d.from.y) * e + Math.sin(t * Math.PI) * 0.3, a * d.from.z + b * cz + c * d.to.z);
        d.obj.scale.set(1, 1, 1);
        this.showBay(d);
        return true;
      }
      d.obj.position.copy(d.to);
      const lt = age - DROP_SEC;
      if (lt < DROP_STAY_SEC) this.showBay(d);
      if (!d.landed) {
        d.landed = true;
        d.zone = dropZoneNear(d.to);
        const b = this.tmp.copy(d.to);
        this.dustBurst(b.x, b.y - 0.1, b.z, 16, 1.6, 0.25, 0.9);
        // no extra rings here: the drop zone already has its own, and stacked rings read as clutter
        this.flash = { at: d.to.clone(), t0: simSec };
        const car = d.vehId ? snap.vehicles.find((v) => v.id === d.vehId) : undefined;
        // one particle source per beat: the HUD bills carry the payout, so the world stays clean here
      }
      // thud squash, then sink away at the end of its stay
      const sq = lt < 0.25 ? 1 - Math.sin((lt / 0.25) * Math.PI) * 0.14 : 1;
      const out = lt > DROP_STAY_SEC ? Math.max(0.01, 1 - (lt - DROP_STAY_SEC) / 0.4) : 1;
      d.obj.scale.set(out / Math.sqrt(sq), sq * out, out / Math.sqrt(sq));
      // a brief green "done" ring round the delivered load, gone within a second so it never reads as a new pickup
      if (d.zone && !d.vehId && lt < 1.0) { // a van's load already has its bay outline: one marker at a time
        const zt = lt / 1.0;
        this.zoneMesh.visible = true;
        this.zoneMesh.position.set(d.to.x, d.zone.y + 0.02, d.to.z);
        this.zoneMesh.scale.setScalar(1.05 * (1 + 0.06 * Math.sin(Math.min(1, zt * 4) * Math.PI))); // hugs the load
        (this.zoneMesh.material as THREE.MeshBasicMaterial).opacity = 0.4 * Math.pow(1 - zt, 1.5);
      }
      return true;
    });
  }

  private launchWorldBills(at: THREE.Vector3, simSec: number, carry: { x: number; z: number } | null): void {
    const floorY = at.y - 0.13;
    this.worldBills.forEach((b, i) => {
      const a = (i / WORLD_BILLS) * Math.PI * 2 + Math.random() * 0.4;
      const out = 1.2 + Math.random() * 1.8;
      // a van still rolling drags the bills along in its wake so they stay in shot
      b.vel.set(Math.cos(a) * out + (carry ? carry.x * 0.7 : 0), 4.2 + Math.random() * 2.4, Math.sin(a) * out + (carry ? carry.z * 0.7 : 0));
      b.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 14);
      b.t0 = simSec + i * 0.012;
      b.floorY = floorY;
      b.mesh.position.set(at.x, at.y + 0.55, at.z);
      b.mesh.rotation.set(0, a, 0);
      b.mesh.scale.setScalar(1);
      b.mesh.visible = false;
    });
  }

  private stepWorldBills(simSec: number, dt: number): void {
    for (const b of this.worldBills) {
      const age = simSec - b.t0;
      if (age < 0 || age > 2.8) {
        b.mesh.visible = false;
        continue;
      }
      b.mesh.visible = true;
      const m = b.mesh;
      if (m.position.y > b.floorY + 0.02) {
        // paper: heavy drag sideways, flutters down at a capped speed
        const drag = Math.exp(-1.6 * dt);
        b.vel.x *= drag;
        b.vel.z *= drag;
        b.vel.y = Math.max(-1.5, b.vel.y - 9 * dt);
        m.position.addScaledVector(b.vel, dt);
        m.rotation.x += b.spin.x * dt;
        m.rotation.y += b.spin.y * dt;
        m.rotation.z += b.spin.z * dt;
        if (m.position.y <= b.floorY + 0.02) {
          m.position.y = b.floorY + 0.02;
          m.rotation.x = 0;
          m.rotation.z = 0;
        }
      }
      m.scale.setScalar(age > 2.4 ? Math.max(0.01, (2.8 - age) / 0.4) : 1);
    }
  }

  // ---- payout (on screen) --------------------------------------------------------------------------------

  private detectPayout(snap: SimSnapshot, simSec: number): void {
    const drop = this.pendingDrop;
    this.pendingDrop = null;
    // Count every pocket (Wallet + Bank, dirty on you + stash): moving your own money between them (deposit,
    // withdrawal, stash) is not income, while laundering shows the clean cash it produced.
    const c = snap.career;
    const clean = c.cleanCash + c.bankCash;
    const dirty = c.dirtyCash + c.hideoutDirtyCash;
    const prev = this.prevCash;
    this.prevCash = { clean, dirty, wallet: c.cleanCash, onYouDirty: c.dirtyCash };
    if (!prev) return;
    const dClean = clean - prev.clean;
    const dDirty = dirty - prev.dirty;
    const gain = Math.max(0, dClean) + Math.max(0, dDirty);
    if (gain < 1) return;
    const isDirty = dDirty > dClean;
    // it went somewhere safe if the pocket on you did not grow by it
    const safe = isDirty ? c.dirtyCash - prev.onYouDirty < dDirty : c.cleanCash - prev.wallet < dClean;
    const kind = dClean > 0 && dDirty > 0 ? 'CLEAN + DIRTY CASH' : isDirty ? 'DIRTY CASH' : 'CLEAN CASH';
    const ev = snap.hud.eventLog.find((e) => e.age < 1.5 && e.text.includes('+$'));
    let kicker = 'PAYDAY';
    let detail = '';
    if (ev) {
      const head = ev.text.split(/[!:]|\+\$/)[0].replace(/\s*->\s*$/, '').trim(); // "Laundered $X Dirty -> +$Y" reads as "LAUNDERED $X DIRTY"
      if (head && head.length <= 34) kicker = head.toUpperCase();
      const paren = ev.text.match(/\(([^)]{1,40})\)/);
      if (paren) detail = paren[1].toUpperCase();
    }
    if (drop) {
      this.spawnDrop(drop, simSec);
      if (drop.vehId) this.showToast({ tone: 'load', kicker: 'UNLOADING', main: 'AT THE DOCK' }, simSec, DROP_SEC);
      this.deferredPayout = { gain, kicker, kind, detail, dirty: isDirty, safe, at: simSec + DROP_SEC };
      return;
    }
    this.startPayout(gain, kicker, kind, detail, isDirty, safe, simSec);
    this.payoutFromDrop = false;
  }

  /** What the job card should say while a delivery winds down: unloading, then paid. Null once it is over. */
  public deliveryBeat(simSec: number): 'unloading' | 'delivered' | null {
    if (this.deferredPayout) return 'unloading';
    // only a payout that came off a delivery drop; laundering or a fleet tick is not a delivered job
    if (this.payout && this.payoutFromDrop && simSec - this.payout.t0 < PAYOUT_SHOW_SEC) return 'delivered';
    return null;
  }

  private payoutFromDrop = false;
  private deferredPayout: { gain: number; kicker: string; kind: string; detail: string; dirty: boolean; safe: boolean; at: number } | null = null;

  private startPayout(gain: number, kicker: string, kind: string, detail: string, isDirty: boolean, safe: boolean, simSec: number): void {
    const sub = detail ? `${kind} · ${detail}` : kind;
    // A second payout while the first is still up adds onto it and keeps counting from what is shown
    const live = this.payout && simSec - this.payout.t0 < PAYOUT_SHOW_SEC - 0.6 ? this.payout : null;
    const from = live ? live.amount : 0;
    this.payout = { amount: from + gain, from, t0: simSec, kicker: live ? live.kicker : kicker, sub, dirty: isDirty, safe };
    this.showToast({ tone: isDirty ? 'dirty' : 'cash', kicker: this.payout.kicker, main: `+$${from.toLocaleString()}`, sub: esc(sub), xl: true }, simSec, PAYOUT_HEADLINE_SEC);
    this.walletDeltaEl.className = `hh-wallet-delta ${isDirty ? 'hh-wd-dirty' : ''}`;
    this.walletDeltaEl.textContent = `+$${(from + gain).toLocaleString()}`;
    // Bills burst out of the figure and stream into the wallet row
    this.bills.forEach((b, i) => {
      // fan out sideways and down from behind the figure, alternating left/right
      const side = i % 2 === 0 ? -1 : 1;
      const fan = -0.6 + (Math.floor(i / 2) / (BILL_COUNT / 2 - 1)) * 1.1 + (Math.random() - 0.5) * 0.15;
      // a short fan up and to the right, toward the wallet, never back across the figure
      const a = -0.25 - (fan + 0.6) * 0.55;
      const sp = 380 + Math.random() * 220;
      b.vx = Math.cos(a) * sp;
      b.vy = Math.sin(a) * sp;
      b.spin = (Math.random() - 0.5) * 900;
      b.delay = PAYOUT_COUNT_SEC + i * 0.02; // the figure counts up clean first, then the bills peel off it
      b.el.className = `hh-bill ${isDirty ? 'hh-bill-dirty' : ''}`;
    });
    playGameSfx('payout_register');
  }

  private updatePayout(simSec: number, W: number, H: number): void {
    const p = this.payout;
    const walletRow = this.walletRow(p?.dirty ?? false, p?.safe ?? false);
    const age = p ? simSec - p.t0 : -1;
    if (!p || age > PAYOUT_SHOW_SEC || age < -0.01) {
      this.payout = null;
      this.walletDeltaEl.style.display = 'none';
      // The HUD only rebuilds the wallet when its text changes, so every inline style set during the payout
      // has to be cleared here or it sticks (row background, glow, transform; digits' display and swell).
      if (this.walletStyled) {
        this.walletStyled = false;
        for (const el of this.layer.parentElement?.querySelectorAll<HTMLElement>('.sr-cash-clean, .sr-cash-dirty') ?? []) {
          for (const k of ['transform', 'transformOrigin', 'textShadow', 'display'] as const) el.style[k] = '';
          const row = el.closest('.sr-lcd-row') as HTMLElement | null;
          if (row) for (const k of ['transition', 'background', 'boxShadow', 'transform', 'transformOrigin'] as const) row.style[k] = '';
        }
      }
      for (const b of this.bills) b.el.style.display = 'none';
      // the HUD only rebuilds its wallet when the text changes, so clear the pulse styles it was given
      if (this.pulsedEl) {
        for (const k of ['display', 'transition', 'background', 'boxShadow', 'transform', 'transformOrigin'] as const) this.pulsedEl.style[k] = '';
        this.pulsedEl = null;
      }
      return;
    }
    const countT = age / PAYOUT_COUNT_SEC;
    const shown = countT >= 1 ? p.amount : Math.round(p.from + (p.amount - p.from) * easeOutCubic(countT));
    const amt = this.toastEl.querySelector('.hh-toast-main') as HTMLDivElement | null;
    if (amt) {
      amt.textContent = `+$${shown.toLocaleString()}`;
      // the figure lands with a stamp when the count finishes
      const stamp = countT >= 1 && countT < 1.35 ? 1 + 0.1 * Math.sin(((countT - 1) / 0.35) * Math.PI) : 1;
      amt.style.transform = `scale(${stamp.toFixed(3)})`;
    }
    // the detail line (e.g. cargo integrity) waits for the final figure, so no in-between amount reads as a penalty
    const subEl = this.toastEl.querySelector('.hh-toast-sub') as HTMLDivElement | null;
    if (subEl) subEl.style.opacity = countT >= 1 ? '1' : '0';

    // Bill burst -> wallet
    const layerRect = this.layer.getBoundingClientRect();
    let srcX = W * 0.5;
    let srcY = H * 0.24;
    if (amt) {
      const r = amt.getBoundingClientRect();
      srcX = r.right - layerRect.left + 18; // peel off just past the figure's trailing edge, toward the wallet
      srcY = r.top - layerRect.top + r.height * 0.5; // bursts out from behind the figure (bills sit under the toast)
    }
    let dstX = W - 90;
    let dstY = 75;
    if (walletRow) {
      const r = walletRow.getBoundingClientRect();
      dstX = r.left - layerRect.left + 6; // land on the row's leading edge, never over the figure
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
        scale = 1 - 0.75 * f;
      }
      const fade = t > BURST ? 1 - Math.max(0, ((t - BURST) / FLY - 0.6) / 0.4) : 1;
      b.el.style.display = 'block';
      b.el.style.opacity = fade.toFixed(2);
      b.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${(b.spin * t).toFixed(0)}deg) scale(${scale.toFixed(2)})`;
    }

    // Wallet row pulse once the first bills land, and the amount pinned beside the figure it went into
    const landT = age - (PAYOUT_COUNT_SEC + BURST + FLY);
    if (walletRow && landT > 0) {
      this.walletStyled = true;
      this.pulsedEl = walletRow;
      if (p.safe) walletRow.style.display = 'inline-block'; // a span on the SAFE line: let it scale
      const pulse = landT < 1.0 ? Math.sin(Math.min(1, landT / 1.0) * Math.PI) : 0;
      const tint = p.dirty ? '255, 210, 63' : '79, 240, 176';
      walletRow.style.transition = 'none';
      walletRow.style.background = 'transparent'; // nothing over the digits: the new total must stay the clearest thing
      // the new total itself swells and glows as the money lands, then settles
      const cashEl = walletRow.querySelector<HTMLElement>('.sr-cash-clean, .sr-cash-dirty');
      if (cashEl) {
        const k = landT < 0.15 ? landT / 0.15 : Math.max(0, 1 - (landT - 0.15) / 1.9);
        cashEl.style.display = 'inline-block';
        cashEl.style.transformOrigin = '100% 50%';
        cashEl.style.transform = `scale(${(1 + 0.28 * k).toFixed(3)})`;
        cashEl.style.textShadow = k > 0.01 ? `0 0 ${(10 * k).toFixed(1)}px rgba(${tint}, ${(0.95 * k).toFixed(2)}), 0 0 2px rgba(255,255,255,${(0.8 * k).toFixed(2)})` : '';
      }
      walletRow.style.boxShadow = `0 0 ${(16 * pulse).toFixed(1)}px rgba(${tint}, ${(0.7 * pulse).toFixed(3)})`;
      walletRow.style.transform = 'none'; // glow, not scale: scaling clipped the label against the panel edge
      walletRow.style.transformOrigin = '100% 50%';
      const r = walletRow.getBoundingClientRect();
      const chipT = landT - (BILL_COUNT - 1) * 0.02; // after the last bill is in
      const op = Math.max(0, Math.min(1, chipT / 0.15)) * Math.min(1, (PAYOUT_SHOW_SEC - age) / 0.5);
      // the arrival marker: shown as the headline clears, so the amount is on screen once at a time
      this.walletDeltaEl.style.display = 'block';
      this.walletDeltaEl.style.opacity = op.toFixed(2);
      // Pin the chip beside the wallet panel, level with the line the money went into.
      const panel = (walletRow.closest('.sr-panel') as HTMLElement | null) ?? walletRow;
      const pr = panel.getBoundingClientRect();
      // beside the wallet panel, level with the line the money went into
      this.walletDeltaEl.style.left = `${(pr.left - layerRect.left - 10).toFixed(0)}px`;
      this.walletDeltaEl.style.top = `${(r.top + r.height * 0.5 - layerRect.top).toFixed(0)}px`;
      this.walletDeltaEl.style.transform = `translate(-100%, 0) translateY(${(-10 * (1 - Math.min(1, Math.max(0, chipT) / 0.2))).toFixed(1)}px)`;
    } else {
      this.walletDeltaEl.style.display = 'none';
    }
  }

  /** True while the payout has inline styles on the HUD wallet that must be cleared when it ends. */
  private walletStyled = false;
  /** The element the payout pulsed (a wallet row, or a span on the SAFE line), cleared when it ends. */
  private pulsedEl: HTMLElement | null = null;

  /** The HUD wallet's CLEAN or DIRTY row, or with `safe` the BANK/STASH span. The HUD only rebuilds them when the
   *  text changes, so the payout's inline styles persist between frames and are cleared when the payout ends. */
  private walletRow(dirty: boolean, safe = false): HTMLElement | null {
    const host = this.layer.parentElement ?? document;
    if (safe) return host.querySelector<HTMLElement>(dirty ? '.sr-safe-dirty' : '.sr-safe-clean') ?? host.querySelector<HTMLElement>('.sr-fund-safe');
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
        // Exhaust: a lazy idle trickle, a fat burst on hard throttle, a steady stream at speed, a dark plume while
        // boosting. At speed the puffs are dragged along in the car's slipstream, so they hang just off the
        // tailpipe instead of being left behind under the lens.
        const rate = 5 + Math.min(10, Math.max(0, accel)) * 2.6 + 14 * sk + (v.boosting ? 26 : 0);
        const n = emitCount(rate, dt);
        for (let k = 0; k < n; k++) {
          const pre = Math.random() * dt;
          const tip = rig.bodyGroup.localToWorld(this.tmp.copy(rig.exhaustLocal));
          // spawned earlier in the slice, the car was further back along its path
          tip.x -= v.vel.x * pre;
          tip.z -= v.vel.z * pre;
          this.puffs.emit(
            tip.x, tip.y, tip.z,
            -fx * 1.1 + v.vel.x * (0.15 + 0.5 * sk) + (Math.random() - 0.5) * 0.4,
            0.3 + Math.random() * 0.3,
            -fz * 1.1 + v.vel.z * (0.15 + 0.5 * sk) + (Math.random() - 0.5) * 0.4,
            0.8 + Math.random() * 0.5,
            0.14, (v.boosting ? 0.8 : 0.5) + 0.45 * sk,
            v.boosting ? BOOST_SMOKE : EXHAUST,
            (v.boosting ? 0.55 : 0.4) + 0.1 * sk,
            pre,
            0.35,
            2.6 - 1.1 * sk
          );
        }
      }

      if (!v.grounded) continue;
      // Rear tyres: white smoke while drifting, and at speed a trail of road grit kicked up off the tread that
      // rides the slipstream for a car length or two, swelling and spreading as it falls behind; a burst on landing.
      let rate = 0;
      let color = ROAD_DUST;
      let s0 = 0.18;
      let s1 = 0.6;
      let life = 0.65;
      let alpha = 0.5;
      let carry = 0.1;
      let drag = 2.6;
      if (v.drifting && speed > 4) {
        rate = 40;
        color = TYRE_SMOKE;
        s0 = 0.3;
        s1 = 1.5;
        life = 1.4;
        alpha = 0.6;
      } else if (sk > 0.12) {
        const k = (sk - 0.12) / 0.88;
        // asphalt throws very little grit: keep it a faint haze so it never reads as brown blobs
        rate = 4 + 10 * k;
        s0 = 0.14 + 0.06 * k;
        s1 = 0.4 + 0.4 * k;
        life = 0.4 + 0.3 * k;
        alpha = 0.08 + 0.08 * k;
        carry = 0.55 + 0.2 * k;
        drag = 2.2;
      }
      const n = emitCount(rate, dt) + (landed && speed > 5 ? 14 : 0);
      for (let k = 0; k < n; k++) {
        const pre = Math.random() * dt;
        const wheel = rig.rearWheelLocal[k % rig.rearWheelLocal.length];
        const p = rig.bodyGroup.localToWorld(this.tmp.copy(wheel));
        p.x -= v.vel.x * pre;
        p.z -= v.vel.z * pre;
        // kicked back off the tread and out to the side, then carried along behind the car
        const side = k % 2 === 0 ? -1 : 1;
        const sx = Math.cos(v.yaw) * side;
        const sz = -Math.sin(v.yaw) * side;
        const kick = 1.2 + speed * 0.06;
        const spread = 0.4 + 1.0 * sk;
        this.puffs.emit(
          p.x, Math.max(p.y, v.pos.y + 0.12), p.z,
          -fx * kick + v.vel.x * carry + sx * spread * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.6,
          0.25 + Math.random() * 0.45,
          -fz * kick + v.vel.z * carry + sz * spread * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.6,
          life * (0.8 + Math.random() * 0.4),
          s0, s1 * (0.8 + Math.random() * 0.4),
          color,
          alpha,
          pre,
          0.2,
          drag
        );
      }
    }
  }
}

/** The freight / job pad a load was set down on (its ring flares gold), if any. */
function dropZoneNear(p: THREE.Vector3): Drop['zone'] {
  let zone: Drop['zone'] = null;
  let best = Infinity;
  for (const n of CITY_CONFIG.freightNodes) {
    const d = Math.hypot(n.x - p.x, n.z - p.z);
    if (d < n.radius + 4 && d < best) {
      best = d;
      zone = { x: n.x, y: n.baseY + 0.05, z: n.z, r: n.radius };
    }
  }
  return zone;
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
    .sr-top-left, .sr-bottom-left, .sr-bottom-right, .sr-keyhints, .sr-compass { transition: opacity 0.25s ease; }
    body.hh-moment .sr-top-left, body.hh-moment .sr-bottom-left, body.hh-moment .sr-bottom-right,
    body.hh-moment .sr-keyhints, body.hh-moment .sr-compass { opacity: 0.35; }
    .hh-fx-layer::before { content: ''; position: absolute; inset: 0; opacity: 0; transition: opacity 0.3s ease;
      background: radial-gradient(ellipse at 50% 30%, rgba(10, 5, 20, 0) 35%, rgba(10, 5, 20, 0.5) 100%); }
    body.hh-moment .hh-fx-layer::before { opacity: 1; }
    .hh-fx-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 4;
      --fx-display: 'Arial Black', 'Helvetica Neue', Impact, sans-serif;
      --fx-label: 'Bahnschrift', 'DIN Alternate', 'Arial Narrow', 'Roboto Condensed', sans-serif; }
    .hh-toast { position: absolute; z-index: 3; left: 50%; top: 15%; display: none; flex-direction: column; align-items: center;
      transform-origin: 50% 40%; --acc: #4ff0b0; --acc-deep: #0f7a55; --acc-glow: rgba(79, 240, 176, 0.45);
      padding: 14px 48px 16px; background: linear-gradient(90deg, rgba(14, 7, 26, 0) 0%, rgba(14, 7, 26, 0.94) 14%, rgba(14, 7, 26, 0.94) 86%, rgba(14, 7, 26, 0) 100%); } /* a crisp band, not a smudge */
    .hh-toast-load, .hh-toast-dirty { --acc: #ffd23f; --acc-deep: #9a5a00; --acc-glow: rgba(255, 210, 63, 0.45); }
    .hh-toast-kicker { display: flex; align-items: stretch; background: #160b24; box-shadow: 3px 3px 0 rgba(5, 2, 10, 0.55); }
    .hh-toast-stripes { width: 12px; background: repeating-linear-gradient(-45deg, #160b24 0 4px, var(--acc) 4px 8px); }
    .hh-toast-kick-text { padding: 4px 11px 3px; font: 700 12px/1 var(--fx-label); letter-spacing: 0.18em; color: var(--acc); }
    .hh-toast-main { margin-top: 1px; padding: 0 8px; white-space: nowrap; font: italic 900 26px/1.1 var(--fx-display);
      letter-spacing: 0.03em; color: #fffaf0;
      filter: drop-shadow(2px 2px 0 #160b24) drop-shadow(0 0 8px rgba(5, 2, 10, 0.55)); }
    .hh-toast-xl .hh-toast-kick-text { font-size: 14px; padding: 5px 12px 4px; color: #ffd23f; }
    .hh-toast-xl .hh-toast-stripes { width: 16px; background: repeating-linear-gradient(-45deg, #160b24 0 4px, #ff4f9a 4px 8px); }
    .hh-toast-xl .hh-toast-main { font-size: 64px; line-height: 1.05; letter-spacing: 0.02em;
      background: linear-gradient(180deg, #ffffff 0%, #ffffff 30%, var(--acc) 50%, var(--acc-deep) 53%, var(--acc) 70%, #ffffff 100%);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; color: var(--acc);
      filter: drop-shadow(3px 3px 0 #160b24) drop-shadow(0 0 10px var(--acc-glow)); }
    .hh-toast-sub { margin-top: 2px; display: flex; align-items: center; gap: 8px; padding: 3px 10px 2px;
      background: rgba(22, 11, 36, 0.86); font: 700 11px/1 var(--fx-label); letter-spacing: 0.18em; color: #f6efe2; }
    .hh-toast-xl .hh-toast-sub { font-size: 12px; }
    .hh-pips { display: inline-flex; gap: 3px; }
    .hh-pips i { width: 9px; height: 9px; border: 1.5px solid var(--acc); box-sizing: border-box; }
    .hh-pips i.on { background: var(--acc); }
    .hh-bill { position: absolute; z-index: 2; left: 0; top: 0; width: 30px; height: 15px; display: none;
      background: linear-gradient(180deg, #8dffcf 0%, #34c98e 45%, #1b8a5e 100%); border: 1.5px solid #0b4a33;
      box-shadow: 2px 2px 0 rgba(22, 11, 36, 0.5); }
    .hh-bill span { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -52%); width: 11px; height: 11px;
      border-radius: 50%; background: #dfffee; color: #0b4a33; font: 900 9px/11px var(--fx-display); text-align: center; }
    .hh-bill.hh-bill-dirty { background: linear-gradient(180deg, #fff0a8 0%, #ffd23f 45%, #b77d00 100%); border-color: #5c3d00; }
    .hh-bill.hh-bill-dirty span { background: #fff8db; color: #5c3d00; }
    .hh-wallet-delta { position: absolute; transform: translate(-100%, -50%); padding: 3px 8px 2px; white-space: nowrap;
      font: italic 900 22px/1 var(--fx-display); color: #160b24; padding: 5px 12px 4px; background: #4ff0b0; box-shadow: 3px 3px 0 rgba(22, 11, 36, 0.55); }
    .hh-wallet-delta.hh-wd-dirty { background: #ffd23f; }
  `;
  document.head.appendChild(style);
}
