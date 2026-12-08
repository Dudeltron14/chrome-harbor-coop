import * as THREE from 'three';
import { playGameSfx } from '../audio/sfxPlayer';
import type { AgentState, ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SimSnapshot } from '../sim/simulation';
import type { ItemRig, VehicleRig } from './entityMeshes';

/**
 * Game-feel feedback layer (render only, never touches the sim):
 *  - carried bulk cargo is hugged in front of the body; trunk cargo sits in the van doorway / under the lid
 *  - pickup and trunk-load cues: a short arc tween into the hands or the hold, a dust puff, a floating tag, a sound
 *  - payout popup: big count-up cash text with a ka-ching when the wallet grows
 *  - exhaust puffs, speed dust and drift tyre smoke from one instanced puff pool (one draw call)
 * All timing runs on sim seconds, so paused harness captures and recordings show the same beats as live play.
 */

const MAX_PUFFS = 260;
const PUFF_RANGE_SQ = 75 * 75;
const PAYOUT_SHOW_SEC = 3.4;
const PAYOUT_COUNT_SEC = 1.0;
const TAG_LIFE_SEC = 1.5;
const LOAD_TWEEN_SEC = 0.42;
const PICKUP_TWEEN_SEC = 0.3;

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

class PuffField {
  readonly mesh: THREE.InstancedMesh;
  private pos = new Float32Array(MAX_PUFFS * 3);
  private vel = new Float32Array(MAX_PUFFS * 3);
  private age = new Float32Array(MAX_PUFFS);
  private life = new Float32Array(MAX_PUFFS);
  private s0 = new Float32Array(MAX_PUFFS);
  private s1 = new Float32Array(MAX_PUFFS);
  private spin = new Float32Array(MAX_PUFFS);
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    // Soft, lit puffs: a grey emissive floor keeps the shadow side from reading as a dark rock
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x3a3634,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, MAX_PUFFS);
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

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, color: THREE.Color, preAge = 0): void {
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
    this.spin[i] = Math.random() * Math.PI * 2;
    this.mesh.setColorAt(i, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < MAX_PUFFS; i++) {
      const life = this.life[i];
      if (life <= 0) continue;
      this.age[i] += dt;
      const t = this.age[i] / life;
      if (t >= 1) {
        this.life[i] = 0;
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      const k = i * 3;
      this.vel[k] *= drag;
      this.vel[k + 2] *= drag;
      this.vel[k + 1] = this.vel[k + 1] * drag + 0.35 * dt; // warm air drifts up
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      // swell quickly, then shrink away over the last third (reads as a fade on an opaque-ish puff)
      const grow = 1 - (1 - t) * (1 - t);
      let size = this.s0[i] + (this.s1[i] - this.s0[i]) * grow;
      if (t > 0.62) size *= (1 - t) / 0.38;
      this.e.set(this.spin[i], this.spin[i] * 1.7 + t, 0);
      this.q.setFromEuler(this.e);
      this.p.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
      this.s.set(size, size * 0.82, size);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const EXHAUST = new THREE.Color(0xd9d3cc);
const BOOST_SMOKE = new THREE.Color(0xa8a29a);
const TYRE_SMOKE = new THREE.Color(0xf4f1ec);
const ROAD_DUST = new THREE.Color(0xe6d8bf);

function easeOutCubic(t: number): number {
  const u = 1 - Math.min(1, Math.max(0, t));
  return 1 - u * u * u;
}

/** Stochastic emission count for `rate` puffs/sec over `dt` (so slow rates still emit over time). */
function emitCount(rate: number, dt: number): number {
  const exact = rate * dt;
  const whole = Math.floor(exact);
  return whole + (Math.random() < exact - whole ? 1 : 0);
}

export class FeedbackFx {
  private puffs = new PuffField();
  private layer: HTMLDivElement;
  private payoutEl: HTMLDivElement;
  private lastSimSec: number | null = null;
  private prevCash: { clean: number; dirty: number } | null = null;
  private payout: { amount: number; from: number; t0: number; kicker: string; sub: string } | null = null;
  private items = new Map<string, ItemMemo>();
  private tweens = new Map<string, Tween>();
  private tags: FloatTag[] = [];
  private vehMemo = new Map<string, { speed: number; grounded: boolean }>();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private yawQuat = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, container: HTMLElement) {
    scene.add(this.puffs.mesh);
    injectStyles();
    this.layer = document.createElement('div');
    this.layer.className = 'hh-fx-layer';
    this.payoutEl = document.createElement('div');
    this.payoutEl.className = 'hh-payout';
    this.payoutEl.style.display = 'none';
    this.layer.appendChild(this.payoutEl);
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
    if (dt > 0) {
      this.emitVehiclePuffs(snap.vehicles, vehicleRigs, dt, camPos);
      this.puffs.update(dt);
    }
    this.detectPayout(snap, simSec);
  }

  /** Call after the camera has its final pose for the frame: positions the floating tags and the payout. */
  public updateOverlay(camera: THREE.Camera, simSec: number): void {
    const host = this.layer.parentElement;
    const W = host?.clientWidth || window.innerWidth;
    const H = host?.clientHeight || window.innerHeight;
    camera.updateMatrixWorld();
    this.tags = this.tags.filter((tag) => {
      const t = (simSec - tag.t0) / TAG_LIFE_SEC;
      if (t >= 1 || t < -0.01) {
        tag.el.remove();
        return false;
      }
      const ndc = this.tmp.copy(tag.world).addScaledVector(this.up, 0.9 * easeOutCubic(t)).project(camera);
      if (ndc.z > 1 || Math.abs(ndc.x) > 1.2 || Math.abs(ndc.y) > 1.2) {
        tag.el.style.opacity = '0';
        return true;
      }
      tag.el.style.left = `${((ndc.x * 0.5 + 0.5) * W).toFixed(0)}px`;
      tag.el.style.top = `${((-ndc.y * 0.5 + 0.5) * H).toFixed(0)}px`;
      tag.el.style.opacity = (t < 0.12 ? t / 0.12 : t > 0.6 ? (1 - t) / 0.4 : 1).toFixed(2);
      return true;
    });

    const p = this.payout;
    if (!p) {
      this.payoutEl.style.display = 'none';
      return;
    }
    const age = simSec - p.t0;
    if (age > PAYOUT_SHOW_SEC || age < -0.01) {
      this.payout = null;
      this.payoutEl.style.display = 'none';
      return;
    }
    const shown = Math.round(p.from + (p.amount - p.from) * easeOutCubic(age / PAYOUT_COUNT_SEC));
    const amt = this.payoutEl.querySelector('.hh-pay-amt');
    if (amt) amt.textContent = `+$${shown.toLocaleString()}`;
    this.payoutEl.style.display = 'flex';
    const fadeIn = Math.min(1, age / 0.12);
    const fadeOut = Math.min(1, (PAYOUT_SHOW_SEC - age) / 0.6);
    this.payoutEl.style.opacity = Math.min(fadeIn, fadeOut).toFixed(2);
    // punch in (overshoot), settle, then drift up a touch as it leaves
    const pop = age < 0.28 ? 0.7 + 0.42 * Math.sin((age / 0.28) * Math.PI * 0.75) : 1;
    const lift = fadeOut < 1 ? (1 - fadeOut) * -18 : 0;
    this.payoutEl.style.transform = `translate(-50%, ${lift.toFixed(1)}px) scale(${pop.toFixed(3)})`;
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

      if (memo) this.detectCargoEvents(item, memo, localId, simSec, vehicles);

      // Target pose (world) for this item this frame
      let visible = rig.root.visible;
      let placed = false;
      if (item.inVehicleTrunkId) {
        const vrig = vehicleRigs.get(item.inVehicleTrunkId);
        const veh = vehicles.get(item.inVehicleTrunkId);
        if (vrig && veh) {
          this.trunkSlotWorld(vrig, veh, item, rig, this.tmp);
          vrig.cargoAnchor.getWorldQuaternion(this.quat);
          rig.root.position.copy(this.tmp);
          rig.root.quaternion.copy(this.quat);
          const open =
            vrig.cargoStyle === 'doors'
              ? vrig.rearDoors.some((d) => Math.abs(d.rotation.y) > 0.8)
              : vrig.trunkPivot.rotation.x < -0.35;
          visible = vrig.root.visible && open;
          placed = true;
        }
      } else if (item.holderId) {
        const holder = agents.get(item.holderId);
        if (holder && holder.vehicleId) {
          visible = false; // riding along in the cab: nothing to draw
        } else if (holder && item.category === 'bulk') {
          // Bulk cargo is hugged in front of the chest with both arms, not dangled off the hip
          const fx = Math.sin(holder.yaw);
          const fz = Math.cos(holder.yaw);
          const bob = Math.abs(Math.cos(holder.walkPhase)) * 0.04 * Math.min(1, Math.hypot(holder.vel.x, holder.vel.z) / 2);
          rig.root.position.set(holder.pos.x + fx * 0.6, holder.pos.y + 0.6 + bob, holder.pos.z + fz * 0.6);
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
        } else {
          const k = easeOutCubic(t);
          rig.root.position.lerpVectors(tween.from, rig.root.position, k).addScaledVector(this.up, Math.sin(t * Math.PI) * tween.arc);
          visible = true;
          // squash on landing
          const sq = t > 0.75 ? 1 - Math.sin(((t - 0.75) / 0.25) * Math.PI) * 0.08 : 1;
          rig.root.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        }
      } else if (rig.root.scale.y !== 1) {
        rig.root.scale.set(1, 1, 1);
      }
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

  private detectCargoEvents(item: ItemEntity, memo: ItemMemo, localId: string, simSec: number, vehicles: Map<string, VehicleState>): void {
    const short = shortLabel(item.label);
    if (!memo.trunkId && item.inVehicleTrunkId) {
      // Loaded into a trunk / van hold
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: LOAD_TWEEN_SEC, arc: 0.45 });
      if (memo.holderId === localId) {
        const veh = vehicles.get(item.inVehicleTrunkId);
        const cap = veh ? VEHICLE_ARCHETYPES[veh.archetype]?.trunkCapacity ?? 0 : 0;
        const n = veh ? veh.trunkSlots.length : 0;
        this.spawnTag(memo.world, `LOADED ${cap ? `${n}/${cap}` : ''}`.trim(), 'load', simSec);
        playGameSfx('trunk_load');
        this.dustBurst(memo.world, 8, 0.38);
      }
    } else if (memo.trunkId && !item.inVehicleTrunkId && item.holderId === localId) {
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: PICKUP_TWEEN_SEC, arc: 0.3 });
      this.spawnTag(memo.world, `UNLOADED · ${short}`, 'pickup', simSec);
      playGameSfx('item_pickup');
    } else if (!memo.holderId && !memo.trunkId && item.holderId === localId) {
      this.tweens.set(item.id, { from: memo.world.clone(), t0: simSec, dur: PICKUP_TWEEN_SEC, arc: 0.3 });
      this.spawnTag(memo.world, `PICKED UP · ${short}`, 'pickup', simSec);
      playGameSfx('item_pickup');
      if (item.category === 'bulk') this.dustBurst(memo.world, 6, 0.3);
    }
  }

  /** World position of an item's slot in a vehicle's cargo space (seated by the item's own bounds). */
  private trunkSlotWorld(vrig: VehicleRig, veh: VehicleState, item: ItemEntity, rig: ItemRig, out: THREE.Vector3): THREE.Vector3 {
    const i = Math.max(0, veh.trunkSlots.indexOf(item.id));
    const n = Math.max(1, veh.trunkSlots.length);
    const b = rig.bounds;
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

  private spawnTag(world: THREE.Vector3, text: string, tone: 'pickup' | 'load', simSec: number): void {
    const el = document.createElement('div');
    el.className = `hh-tag hh-tag-${tone}`;
    el.textContent = text;
    el.style.opacity = '0';
    this.layer.appendChild(el);
    this.tags.push({ el, world: world.clone().add(this.tmp2.set(0, 1.0, 0)), t0: simSec });
    while (this.tags.length > 4) this.tags.shift()!.el.remove();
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
    const kind = dClean > 0 && dDirty > 0 ? 'CLEAN + DIRTY CASH' : dDirty > dClean ? 'DIRTY CASH' : 'CLEAN CASH';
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
    this.payout = { amount: from + gain, from, t0: simSec, kicker: live ? live.kicker : kicker, sub };
    this.payoutEl.innerHTML = `
      <div class="hh-pay-kicker"><span class="hh-pay-stripes"></span><span class="hh-pay-kick-text">${esc(this.payout.kicker)}</span><span class="hh-pay-stripes"></span></div>
      <div class="hh-pay-amt ${dDirty > dClean ? 'hh-pay-dirty' : ''}">+$${from.toLocaleString()}</div>
      <div class="hh-pay-sub">${esc(sub)}</div>`;
    playGameSfx('payout_register');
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

      if (running) {
        // Exhaust: a lazy idle trickle, a fat burst on hard throttle, a dark plume while boosting
        const rate = 4 + Math.min(10, Math.max(0, accel)) * 2.4 + (v.boosting ? 22 : 0);
        const n = emitCount(rate, dt);
        for (let k = 0; k < n; k++) {
          const pre = Math.random() * dt;
          const tip = rig.bodyGroup.localToWorld(this.tmp.copy(rig.exhaustLocal));
          // spawned earlier in the slice, the car was further back along its path
          tip.x -= v.vel.x * pre;
          tip.z -= v.vel.z * pre;
          this.puffs.emit(
            tip.x, tip.y, tip.z,
            -fx * 0.9 + v.vel.x * 0.12 + (Math.random() - 0.5) * 0.4,
            0.25 + Math.random() * 0.3,
            -fz * 0.9 + v.vel.z * 0.12 + (Math.random() - 0.5) * 0.4,
            0.7 + Math.random() * 0.5,
            0.08, v.boosting ? 0.6 : 0.42,
            v.boosting ? BOOST_SMOKE : EXHAUST,
            pre
          );
        }
      }

      if (!v.grounded) continue;
      // Rear tyres: white smoke while drifting, a light road-dust wake at speed, a burst on landing a jump
      let rate = 0;
      let color = ROAD_DUST;
      let s1 = 0.6;
      let life = 0.65;
      if (v.drifting && speed > 4) {
        rate = 34;
        color = TYRE_SMOKE;
        s1 = 1.25;
        life = 1.3;
      } else if (speed > 13) {
        // light road-grit wake that thickens toward top speed
        rate = Math.min(14, (speed - 13) * 2.2);
        s1 = 0.55;
        life = 0.55;
      }
      const n = emitCount(rate, dt) + (landed && speed > 5 ? 12 : 0);
      for (let k = 0; k < n; k++) {
        const pre = Math.random() * dt;
        const wheel = rig.rearWheelLocal[k % rig.rearWheelLocal.length];
        const p = rig.bodyGroup.localToWorld(this.tmp.copy(wheel));
        p.x -= v.vel.x * pre;
        p.z -= v.vel.z * pre;
        this.puffs.emit(
          p.x, Math.max(p.y, v.pos.y + 0.08), p.z,
          v.vel.x * 0.18 + (Math.random() - 0.5) * 1.2,
          0.3 + Math.random() * 0.5,
          v.vel.z * 0.18 + (Math.random() - 0.5) * 1.2,
          life * (0.8 + Math.random() * 0.4),
          color === TYRE_SMOKE ? 0.25 : 0.12, s1,
          color,
          pre
        );
      }
    }
  }

  private dustBurst(at: THREE.Vector3, count: number, size: number): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 1.2 + Math.random() * 0.8;
      this.puffs.emit(at.x, at.y - 0.4, at.z, Math.cos(a) * sp, 0.3 + Math.random() * 0.3, Math.sin(a) * sp, 0.5 + Math.random() * 0.25, 0.06, size, ROAD_DUST);
    }
  }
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
      font: italic 900 14px/1 var(--fx-display); letter-spacing: 0.06em; color: #160b24;
      box-shadow: 3px 3px 0 rgba(22, 11, 36, 0.55); }
    .hh-tag-pickup { background: #4ff0b0; }
    .hh-tag-load { background: #ffd23f; }
    .hh-payout { position: absolute; left: 50%; top: 21%; display: none; flex-direction: column; align-items: center;
      transform-origin: 50% 60%; }
    .hh-pay-kicker { display: flex; align-items: stretch; background: #160b24; box-shadow: 4px 4px 0 rgba(5, 2, 10, 0.55); }
    .hh-pay-stripes { width: 16px; background: repeating-linear-gradient(-45deg, #160b24 0 4px, #ff4f9a 4px 8px); }
    .hh-pay-kick-text { padding: 5px 12px 4px; font: 700 14px/1 var(--fx-label); letter-spacing: 0.16em; color: #ffd23f; }
    .hh-pay-amt { margin-top: 2px; font: italic 900 64px/1.05 var(--fx-display); letter-spacing: 0.02em;
      background: linear-gradient(180deg, #ffffff 0%, #eafff4 30%, #4ff0b0 50%, #0f7a55 53%, #7dffc9 70%, #f4fff9 100%);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; color: #4ff0b0;
      filter: drop-shadow(3px 3px 0 #160b24) drop-shadow(0 0 10px rgba(79, 240, 176, 0.45)); }
    .hh-pay-amt.hh-pay-dirty { background: linear-gradient(180deg, #ffffff 0%, #fff6d6 30%, #ffd23f 50%, #9a5a00 53%, #ffe27a 70%, #fffbea 100%);
      -webkit-background-clip: text; background-clip: text; filter: drop-shadow(3px 3px 0 #160b24) drop-shadow(0 0 10px rgba(255, 210, 63, 0.45)); }
    .hh-pay-sub { margin-top: 2px; padding: 3px 10px 2px; background: rgba(22, 11, 36, 0.82); font: 700 12px/1 var(--fx-label);
      letter-spacing: 0.18em; color: #f6efe2; }
  `;
  document.head.appendChild(style);
}
