import * as THREE from 'three';
import { playGameSfx } from '../audio/sfxPlayer';
import type { AgentState, ShotEvent } from '../data/types';
import type { SimSnapshot } from '../sim/simulation';
import type { AgentRig, ItemRig } from './entityMeshes';

/** After a shot the gun stays raised this long (seconds) even without holding aim. */
const RAISED_AFTER_SHOT_SEC = 0.7;
const TRACER_SEC = 0.07;
const FLASH_SEC = 0.05;
const SPARK_SEC = 0.32;
const HIT_MARK_SEC = 0.22;
/** Camera kick per shot (radians) */
const RECOIL_KICK = 0.035;

/** The pistol mesh's barrel points along its +Z with the grip below; in the arm's frame the hand points along -Y. */
const GUN_IN_HAND = new THREE.Matrix4().compose(
  new THREE.Vector3(0, -0.7, 0.03),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
  new THREE.Vector3(1, 1, 1)
);

interface Spark {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  vel: THREE.Vector3;
  t0: number;
}

/**
 * Everything the player sees and hears of the 9mm: the pistol in the right hand (raised while aiming or just
 * after a shot), the centre-screen crosshair with a hit marker, and per shot a muzzle flash, a tracer, impact
 * sparks, the shot sound and a camera kick. Shots come from the simulation's `shotEvents`.
 */
export class GunFx {
  private readonly crosshair: HTMLDivElement;
  private lastSeq = -1;
  private lastLocalShotSec = -Infinity;
  private hitMarkSec = -Infinity;
  private hitMarkKill = false;

  private readonly tracer: THREE.Mesh;
  private tracerT0 = -Infinity;
  private readonly flash: THREE.Mesh;
  private readonly flashLight: THREE.PointLight;
  private flashT0 = -Infinity;
  private readonly sparks: Spark[] = [];
  private readonly sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, fog: false });
  private readonly bloodMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c, transparent: true, fog: false });
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpS = new THREE.Vector3();

  constructor(
    private readonly scene: THREE.Scene,
    overlayRoot: HTMLElement,
    private readonly onRecoil: (radians: number) => void
  ) {
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'hh-crosshair';
    this.crosshair.innerHTML = '<i class="hh-ch-dot"></i><i class="hh-ch-l"></i><i class="hh-ch-r"></i><i class="hh-ch-t"></i><i class="hh-ch-b"></i><i class="hh-ch-x"></i>';
    overlayRoot.appendChild(this.crosshair);
    const style = document.createElement('style');
    style.textContent = `
      .hh-crosshair { position: absolute; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; z-index: 30; display: none; --gap: 9px; }
      .hh-crosshair i { position: absolute; background: #fff7e6; box-shadow: 0 0 2px #000, 0 0 1px #000; transition: transform 60ms linear; }
      .hh-ch-dot { width: 3px; height: 3px; left: -1.5px; top: -1.5px; border-radius: 50%; }
      .hh-ch-l, .hh-ch-r { width: 7px; height: 2px; top: -1px; }
      .hh-ch-t, .hh-ch-b { width: 2px; height: 7px; left: -1px; }
      .hh-ch-l { left: calc(-1 * var(--gap) - 7px); } .hh-ch-r { left: var(--gap); }
      .hh-ch-t { top: calc(-1 * var(--gap) - 7px); } .hh-ch-b { top: var(--gap); }
      .hh-ch-x { display: none; width: 22px; height: 22px; left: -11px; top: -11px; background: none !important; box-shadow: none !important;
        background-image: linear-gradient(45deg, transparent 45%, currentColor 45%, currentColor 55%, transparent 55%), linear-gradient(-45deg, transparent 45%, currentColor 45%, currentColor 55%, transparent 55%) !important; color: #fff; filter: drop-shadow(0 0 1px #000); }
      .hh-crosshair.hh-hit .hh-ch-x { display: block; }
      .hh-crosshair.hh-kill .hh-ch-x { color: #ff4d4d; }
      .hh-crosshair.hh-aim { --gap: 5px; }
      .hh-crosshair.hh-hip i:not(.hh-ch-x) { opacity: 0.75; }
    `;
    overlayRoot.appendChild(style);

    // Tracer: a thin glowing box stretched from muzzle to impact.
    this.tracer = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.025, 1).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, fog: false, depthWrite: false })
    );
    this.tracer.visible = false;
    this.tracer.raycast = () => {};
    scene.add(this.tracer);
    // Muzzle flash: a small star of crossed quads plus a light that is always in the scene (intensity 0 at
    // rest), so firing never changes the light count and never recompiles shaders.
    const flashGeo = new THREE.BufferGeometry();
    const quads: number[] = [];
    for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const c = Math.cos(a) * 0.14;
      const s = Math.sin(a) * 0.14;
      quads.push(-c, -s, 0, c, s, 0, c, s, 0.32, -c, -s, 0, c, s, 0.32, -c, -s, 0.32);
    }
    flashGeo.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
    this.flash = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    this.flash.visible = false;
    this.flash.raycast = () => {};
    scene.add(this.flash);
    this.flashLight = new THREE.PointLight(0xffb54a, 0, 9, 2);
    scene.add(this.flashLight);
  }

  /** How the agent's rig should hold its pistol this frame. */
  public gunPose(agent: AgentState, snap: SimSnapshot, simSec: number): 'none' | 'low' | 'aim' {
    if (agent.vehicleId) return 'none';
    const heldId = agent.slots[agent.activeSlot];
    if (!heldId) return 'none';
    const held = snap.items.find((i) => i.id === heldId);
    if (!held || held.kind !== 'sidearm') return 'none';
    const justShot = agent.isLocal && simSec - this.lastLocalShotSec < RAISED_AFTER_SHOT_SEC && simSec >= this.lastLocalShotSec;
    // A shot this frame that update() has not played yet: raise the gun now so the flash leaves the muzzle.
    const pendingShot = this.lastSeq >= 0 && snap.shotEvents.some((e) => e.seq > this.lastSeq && e.shooterId === agent.id && e.kind === 'shot');
    return agent.aiming || justShot || pendingShot ? 'aim' : 'low';
  }

  /**
   * Call once per render after the item poses and cargo transitions have been applied.
   * `showCrosshair`: the local player is on foot in a normal third-person view with no menu open.
   */
  public update(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>, showCrosshair: boolean): void {
    this.consumeShots(snap, simSec, itemRigs);
    this.animate(simSec);

    const me = snap.localAgent;
    const pose = this.gunPose(me, snap, simSec);
    const visible = showCrosshair && pose !== 'none' && me.alive;
    this.crosshair.style.display = visible ? 'block' : 'none';
    if (visible) {
      const hitAge = simSec - this.hitMarkSec;
      const hit = hitAge >= 0 && hitAge < HIT_MARK_SEC;
      this.crosshair.classList.toggle('hh-hit', hit);
      this.crosshair.classList.toggle('hh-kill', hit && this.hitMarkKill);
      this.crosshair.classList.toggle('hh-aim', Boolean(me.aiming));
      this.crosshair.classList.toggle('hh-hip', !me.aiming);
    }
  }

  public setVisible(visible: boolean): void {
    if (!visible) this.crosshair.style.display = 'none';
  }

  /** Sets the pistol's hand pose before cargo transitions are applied. */
  public placeHeldPistols(snap: SimSnapshot, itemRigs: Map<string, ItemRig>, agentRigs: Map<string, AgentRig>): void {
    for (const a of snap.agents) {
      if (a.vehicleId) continue;
      const heldId = a.slots[a.activeSlot];
      if (!heldId) continue;
      const itemRig = itemRigs.get(heldId);
      const rig = agentRigs.get(a.id);
      if (!itemRig || !rig) continue;
      const item = snap.items.find((i) => i.id === heldId);
      if (!item || item.kind !== 'sidearm' || item.holderId !== a.id) continue;
      if (!rig.root.visible) {
        itemRig.root.visible = false;
        continue;
      }
      rig.rightArm.updateWorldMatrix(true, false);
      this.tmpM.multiplyMatrices(rig.rightArm.matrixWorld, GUN_IN_HAND);
      this.tmpM.decompose(itemRig.root.position, itemRig.root.quaternion, this.tmpS);
      itemRig.root.visible = true;
    }
  }

  private consumeShots(snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>): void {
    const events = snap.shotEvents;
    if (this.lastSeq < 0) {
      // First frame: don't replay shots fired before this renderer existed.
      this.lastSeq = events.length > 0 ? events[events.length - 1].seq : 0;
      return;
    }
    for (const ev of events) {
      if (ev.seq <= this.lastSeq) continue;
      this.lastSeq = ev.seq;
      this.playShot(ev, snap, simSec, itemRigs);
    }
  }

  private playShot(ev: ShotEvent, snap: SimSnapshot, simSec: number, itemRigs: Map<string, ItemRig>): void {
    const local = ev.shooterId === snap.localAgent.id;
    if (ev.kind === 'dry') {
      if (local) playGameSfx('pistol_dry');
      return;
    }
    if (local) {
      this.lastLocalShotSec = simSec;
      this.onRecoil(RECOIL_KICK);
    }
    playGameSfx('pistol_shot');

    // Use the rendered pistol, including its position during the trunk transfer.
    const from = this.tmpV.set(ev.from.x, ev.from.y, ev.from.z);
    const shooter = snap.agents.find((a) => a.id === ev.shooterId);
    const heldId = shooter?.slots[shooter.activeSlot];
    const pistol = heldId ? snap.items.find((item) => item.id === heldId && item.kind === 'sidearm' && item.holderId === ev.shooterId) : undefined;
    const mesh = pistol ? itemRigs.get(pistol.id)?.root : undefined;
    if (mesh?.visible) {
      // The pose was set this frame, so refresh the world matrix before reading the muzzle from it.
      mesh.updateWorldMatrix(true, false);
      mesh.localToWorld(from.set(0, 0, 0.16));
    }
    const to = this.tmpV2.set(ev.to.x, ev.to.y, ev.to.z);
    const len = from.distanceTo(to);
    if (len > 0.05) {
      this.tracer.position.copy(from);
      this.tracer.lookAt(to);
      this.tracer.scale.set(1, 1, len);
      this.tracerT0 = simSec;
    }
    this.flash.position.copy(from);
    this.flash.lookAt(to);
    this.flash.rotateZ(Math.random() * Math.PI);
    this.flashLight.position.copy(from);
    this.flashT0 = simSec;

    if (ev.hit !== 'none') {
      const isFlesh = ev.hit === 'agent';
      const back = this.tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), from.clone().sub(to).normalize());
      for (let i = 0; i < (isFlesh ? 5 : 7); i++) {
        const mesh = new THREE.Mesh(this.sparkGeo, isFlesh ? this.bloodMat : this.sparkMat);
        mesh.position.copy(to);
        mesh.raycast = () => {};
        const spread = new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.2, 1).normalize().applyQuaternion(back);
        this.sparks.push({ mesh, origin: to.clone(), vel: spread.multiplyScalar(2.5 + Math.random() * 2.5), t0: simSec });
        this.scene.add(mesh);
      }
    }
    if (local && ev.hit === 'agent') {
      this.hitMarkSec = simSec;
      this.hitMarkKill = ev.killed;
      playGameSfx('hit_marker');
    }
  }

  private animate(simSec: number): void {
    const ta = simSec - this.tracerT0;
    this.tracer.visible = ta >= 0 && ta < TRACER_SEC;
    if (this.tracer.visible) (this.tracer.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - ta / TRACER_SEC);

    const fa = simSec - this.flashT0;
    const flashOn = fa >= 0 && fa < FLASH_SEC;
    this.flash.visible = flashOn;
    this.flashLight.intensity = flashOn ? 11 * (1 - fa / FLASH_SEC) : 0;
    if (flashOn) {
      (this.flash.material as THREE.MeshBasicMaterial).opacity = 1 - fa / FLASH_SEC;
      this.flash.scale.setScalar(0.8 + fa * 8);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      const age = simSec - s.t0;
      if (age >= SPARK_SEC || age < 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
        continue;
      }
      // Closed-form ballistic arc from the impact point, so it looks the same at any frame rate.
      s.mesh.scale.setScalar(1 - age / SPARK_SEC);
      const o = s.origin;
      s.mesh.position.set(o.x + s.vel.x * age, o.y + s.vel.y * age - 4.9 * age * age, o.z + s.vel.z * age);
    }
  }
}
