import * as THREE from 'three';
import type { AgentState, DebugAngleId, DebugTargetId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  castCameraBoom,
  collectForegroundVehicles,
  collectOccludingVehicles,
  nearestVehicleGap,
  sightBlockedByCity,
  sightBlockedByVehicle,
  vehicleClearanceY,
  type CameraCollisionWorld,
} from './cameraCollision';

export type PlayCameraMode = 'chase' | 'driver';

/** Extra boom heights tried, lowest first, to look over a blocking car, crate stack or rail. */
const FOOT_RAISE_STEPS = [0, 0.7, 1.4, 2.1] as const;
const CHASE_RAISE_STEPS = [0, 1.3, 2.6] as const;
/** Camera targets further than this (squared metres) from the lens snap instead of easing. */
const SNAP_DIST_SQ = 28 * 28;
/** How far toward the camera-side shoulder the on-foot boom pivots (over-the-shoulder framing). */
const SHOULDER_OFFSET = 0.55;
/** Extra on-foot boom height and sideways slide (metres) beside a parked car. */
const NEAR_CAR_RAISE = 0.9;
const NEAR_CAR_SHIFT = 1.8;
/** On-foot preset: metres behind, beside (camera shoulder) and above the player's feet. */
const FOOT_BOOM_BACK = 4.4;
const FOOT_BOOM_RIGHT = 0.75;
const FOOT_BOOM_UP = 2.25;
/** A wall-squeezed on-foot lens climbs until it is at least this far from the player's body centre. */
const FOOT_MIN_FRAME_DIST = 4.3;
/** Orbit offsets (radians, tried both ways) when a parked car hides the player from behind. */
const FOOT_ORBIT_STEPS = [0.45, 0.8, 1.15, 1.6, 2.1] as const;
/** An on-foot lens closer than this (metres) to a car body sees mostly roof: orbit or rise away from it. */
const FOOT_LENS_CAR_GAP = 3.2;
/** A car this close (metres, body gap) beside the player swings the lens off its flank. */
const BESIDE_CAR_GAP = 2.6;
/** Default vertical field of view; the chase preset widens it a little with speed. */
const BASE_FOV = 58;
/** Rate (1/s) at which the lens blends from one framing preset to the next (driving, on foot, loading). */
const PRESET_BLEND_RATE = 5.5;

interface CameraPose {
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov?: number;
}

/**
 * Dynamic follow/driver camera + automatic First-Person Interior camera + 4-Angle Verification Rig
 * covering the Two-Zone Bay Map (Exit Bridges, Outskirts Garage Bays, Canal Stunt Crossing, Garage Bridge, Ramps, Sedan).
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public playMode: PlayCameraMode = 'chase';
  public freePose: CameraPose | null = null;
  public debugPreset: { target: DebugTargetId; angle: DebugAngleId } | null = null;
  public isFirstPersonInterior = false;

  private currentPos = new THREE.Vector3(-54, 4.5, 146);
  private currentLook = new THREE.Vector3(-54, 1.2, 132);
  /** True when the local player's body should not render (first-person, or the boom is squeezed against a wall). */
  public hidesLocalBody = false;
  /** Vehicles currently between the lens and the framed player/car; the renderer ghosts them. */
  public readonly occludingVehicleIds = new Set<string>();

  private collisionWorld: CameraCollisionWorld | null = null;
  private frameKind: 'none' | 'chase' | 'driver' | 'foot' | 'trunk' | 'fps' = 'none';
  /** On-foot framing state: smoothed orbit around the player, its target, near-car rise and wall-squeeze climb. */
  private footYawOffset = 0;
  private footOrbitTarget = 0;
  private nearCarRaise = 0;
  /** Smoothed sideways boom shift (metres, + = right) that slides the lens away from a car beside the player. */
  private nearCarShift = 0;
  private squeezeLift = 0;
  /** Which shoulder the on-foot lens rides over (+1 right, -1 left) and its smoothed blend in [-1, 1]. */
  private footShoulder = 1;
  private footShoulderK = 1;
  /** Final pose shown last frame; a change of framing preset blends from it instead of cutting. */
  private shownPos = new THREE.Vector3();
  private shownLook = new THREE.Vector3();
  private hasShown = false;
  /** 1 right after the framing preset changed, decaying to 0 as the blend completes. */
  private presetBlend = 0;
  private fovTarget = BASE_FOV;
  /** Smoothed 0..1 speed factor driving the chase boom stretch, look-ahead and FOV. */
  private chaseSpeedK = 0;
  /** Vehicle framed by the trunk-loading shot and which rear corner the lens sits at (+1 right, -1 left). */
  private trunkShotId: string | null = null;
  private trunkSide = 1;
  private footTargetPos = new THREE.Vector3();
  private footTargetLook = new THREE.Vector3();
  private scratch3 = new THREE.Vector3();
  /** Fraction of the desired boom length currently in use (pulls in instantly, eases back out). */
  private boomFrac = 1;
  /** Smoothed extra boom height used to crane over low obstacles. */
  private boomRaise = 0;
  private vehicleLift = 0;
  private scratch = new THREE.Vector3();
  private scratch2 = new THREE.Vector3();
  private pivot = new THREE.Vector3();
  private resolvedPos = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.18, 680);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  /** Gives the play camera the city solids, vehicles and ground so it can pull in instead of clipping. */
  public setCollisionWorld(world: CameraCollisionWorld | null): void {
    this.collisionWorld = world;
  }

  /**
   * Keeps the lens outside every solid. First tries to crane the boom up over low obstacles (a parked van,
   * a crate stack, a rail) so the player stays framed from behind; only when no raised boom is clear does
   * it shorten the boom toward `this.pivot`. Pull-in is immediate (no frame ever shows the inside of a
   * wall or a van); release and lowering ease back so the camera does not pump when grazing corners.
   * Returns the final boom length.
   */
  private resolveBoom(ignoreVehicleId: string | null, minDist: number, raiseSteps: readonly number[], dt: number, continuous: boolean, ghostNearLens = true): number {
    const world = this.collisionWorld;
    const desired = this.scratch.copy(this.currentPos);
    if (!world) {
      this.resolvedPos.copy(desired);
      return this.pivot.distanceTo(desired);
    }

    // 1. Pick the lowest crane height whose boom is (nearly) clear.
    const probe = this.scratch2;
    let bestRaise = 0;
    let bestFrac = -1;
    for (const raise of raiseSteps) {
      probe.copy(desired);
      probe.y += raise;
      const hit = castCameraBoom(world, this.pivot, probe);
      const frac = hit.len > 1e-3 ? hit.dist / hit.len : 1;
      if (frac > bestFrac + 0.05) {
        bestFrac = frac;
        bestRaise = raise;
      }
      if (frac >= 0.85) break;
    }
    const raiseRate = bestRaise > this.boomRaise ? 10 : 2.5;
    this.boomRaise = continuous ? this.boomRaise + (bestRaise - this.boomRaise) * (1 - Math.exp(-raiseRate * dt)) : bestRaise;
    desired.y += this.boomRaise;

    // 2. Shorten whatever is still blocked on the (smoothed) boom actually in use.
    const hit = castCameraBoom(world, this.pivot, desired);
    const len = hit.len;
    let freeFrac = 1;
    if (len > 1e-3 && hit.dist < len) freeFrac = Math.max(Math.min(minDist / len, 1), hit.dist / len);
    if (!continuous || freeFrac < this.boomFrac) this.boomFrac = freeFrac;
    else this.boomFrac += (freeFrac - this.boomFrac) * (1 - Math.exp(-4.5 * dt));
    this.resolvedPos.copy(this.pivot).lerp(desired, this.boomFrac);

    // 3. Never dip below the street, a ramp or a bridge deck.
    const ground = world.groundAt(this.resolvedPos.x, this.resolvedPos.z, this.resolvedPos.y);
    if (this.resolvedPos.y < ground + 0.45) this.resolvedPos.y = ground + 0.45;

    // 4. Never inside a car: hop the lens over any roof it would otherwise sink into.
    const needLift = Math.max(0, vehicleClearanceY(world, this.resolvedPos, ignoreVehicleId, ghostNearLens ? this.occludingVehicleIds : undefined) - this.resolvedPos.y);
    this.vehicleLift = !continuous || needLift > this.vehicleLift ? needLift : this.vehicleLift + (needLift - this.vehicleLift) * (1 - Math.exp(-3 * dt));
    this.resolvedPos.y += this.vehicleLift;
    return len * this.boomFrac;
  }

  /**
   * Puts the lens at `pos` aimed at `look`. When the framing preset changed this frame (climbing out of the
   * van, walking up to the trunk, driving off) the lens glides from the last shown pose instead of cutting,
   * and the glide is kept outside walls by pulling it in along the sight line from `guard`.
   */
  private applyPose(pos: THREE.Vector3, look: THREE.Vector3, guard: THREE.Vector3, dt: number, kindChanged: boolean): void {
    if (kindChanged && this.hasShown && this.shownPos.distanceToSquared(pos) < SNAP_DIST_SQ) this.presetBlend = 1;
    if (this.presetBlend > 0 && this.hasShown) {
      // Ease-in-out style glide: slow to leave the old framing, quick to land on the new one.
      const t = 1 - this.presetBlend;
      const k = 1 - Math.exp(-PRESET_BLEND_RATE * (0.6 + 2.4 * t) * dt);
      this.shownPos.lerp(pos, k);
      this.shownLook.lerp(look, k);
      this.presetBlend = Math.max(0, this.presetBlend - dt / 0.9);
      if (this.shownPos.distanceToSquared(pos) < 0.0025 && this.shownLook.distanceToSquared(look) < 0.01) this.presetBlend = 0;
      const world = this.collisionWorld;
      if (world) {
        const hit = castCameraBoom(world, guard, this.shownPos);
        if (hit.len > 1e-3 && hit.dist < hit.len) this.shownPos.copy(guard).lerp(this.shownPos, hit.dist / hit.len);
      }
    } else {
      this.shownPos.copy(pos);
      this.shownLook.copy(look);
    }
    this.hasShown = true;
    this.camera.position.copy(this.shownPos);
    this.camera.lookAt(this.shownLook);
    if (Math.abs(this.camera.fov - this.fovTarget) > 0.01) {
      this.camera.fov += (this.fovTarget - this.camera.fov) * (1 - Math.exp(-3 * dt));
      this.camera.updateProjectionMatrix();
    }
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public togglePlayMode(): PlayCameraMode {
    this.debugPreset = null;
    this.playMode = this.playMode === 'chase' ? 'driver' : 'chase';
    return this.playMode;
  }

  public setVerificationView(target: DebugTargetId | null, angle: DebugAngleId = 'approach'): void {
    if (!target) {
      this.debugPreset = null;
      this.camera.fov = BASE_FOV;
      this.camera.updateProjectionMatrix();
      return;
    }
    this.debugPreset = { target, angle };
  }

  private getVerificationPose(target: DebugTargetId, angle: DebugAngleId, car: VehicleState): CameraPose {
    if (target === 'car') {
      const cx = car.pos.x;
      const cy = car.pos.y;
      const cz = car.pos.z;
      const fx = Math.sin(car.yaw);
      const fz = Math.cos(car.yaw);
      const rx = Math.cos(car.yaw);
      const rz = -Math.sin(car.yaw);

      if (angle === 'approach') {
        return { pos: new THREE.Vector3(cx - fx * 6.8 + rx * 2.2, cy + 2.4, cz - fz * 6.8 + rz * 2.2), lookAt: new THREE.Vector3(cx + fx * 1.2, cy + 0.85, cz + fz * 1.2) };
      }
      if (angle === 'side') {
        return { pos: new THREE.Vector3(cx + rx * 6.4, cy + 1.15, cz + rz * 6.4), lookAt: new THREE.Vector3(cx, cy + 0.72, cz) };
      }
      if (angle === 'ground') {
        return { pos: new THREE.Vector3(cx + rx * 3.8 + fx * 2.6, cy + 0.32, cz + rz * 3.8 + fz * 2.6), lookAt: new THREE.Vector3(cx, cy + 0.35, cz) };
      }
      return { pos: new THREE.Vector3(cx + rx * 11, cy + 12, cz - fz * 10), lookAt: new THREE.Vector3(cx, cy + 0.6, cz) };
    }

    if (target === 'garage_bridge') {
      if (angle === 'approach') return { pos: new THREE.Vector3(35.5, 10.1, -95.0), lookAt: new THREE.Vector3(60.0, 8.6, -94.0) };
      if (angle === 'side') return { pos: new THREE.Vector3(51.0, 8.2, -74.5), lookAt: new THREE.Vector3(51.0, 6.2, -95.0) };
      if (angle === 'ground') return { pos: new THREE.Vector3(51.0, 1.0, -81.5), lookAt: new THREE.Vector3(51.0, 2.2, -95.0) };
      return { pos: new THREE.Vector3(16.0, 34.0, -58.0), lookAt: new THREE.Vector3(48.0, 6.5, -86.0) };
    }

    if (target === 'plaza_ramp') {
      if (angle === 'approach') return { pos: new THREE.Vector3(-32.0, 2.4, -98.0), lookAt: new THREE.Vector3(-32.0, 2.6, -68.0) };
      if (angle === 'side') return { pos: new THREE.Vector3(-19.0, 3.0, -78.0), lookAt: new THREE.Vector3(-32.0, 2.2, -78.0) };
      if (angle === 'ground') return { pos: new THREE.Vector3(-24.5, 0.48, -90.5), lookAt: new THREE.Vector3(-32.0, 0.65, -84.0) };
      return { pos: new THREE.Vector3(-12.0, 20.0, -96.0), lookAt: new THREE.Vector3(-32.0, 2.5, -75.0) };
    }

    if (target === 'canal_stunt') {
      if (angle === 'approach') return { pos: new THREE.Vector3(62.0, 3.0, 48.0), lookAt: new THREE.Vector3(62.0, 2.5, 108.0) };
      if (angle === 'side') return { pos: new THREE.Vector3(34.0, 6.0, 82.0), lookAt: new THREE.Vector3(62.0, 1.5, 82.0) };
      if (angle === 'ground') return { pos: new THREE.Vector3(52.0, 0.55, 62.0), lookAt: new THREE.Vector3(62.0, 1.4, 67.0) };
      return { pos: new THREE.Vector3(32.0, 34.0, 52.0), lookAt: new THREE.Vector3(62.0, 0.0, 88.0) };
    }

    if (target === 'exit_bridges') {
      if (angle === 'approach') return { pos: new THREE.Vector3(0.0, 4.8, 52.0), lookAt: new THREE.Vector3(0.0, 5.5, 92.0) };
      if (angle === 'side') return { pos: new THREE.Vector3(28.0, 6.5, 88.0), lookAt: new THREE.Vector3(0.0, 4.0, 88.0) };
      if (angle === 'ground') return { pos: new THREE.Vector3(0.0, 0.8, 66.0), lookAt: new THREE.Vector3(0.0, 2.8, 86.0) };
      return { pos: new THREE.Vector3(-42.0, 54.0, 32.0), lookAt: new THREE.Vector3(0.0, 2.0, 90.0) };
    }

    if (target === 'outskirts_bays') {
      if (angle === 'approach') return { pos: new THREE.Vector3(-54.0, 3.2, 126.0), lookAt: new THREE.Vector3(-54.0, 2.4, 152.0) };
      if (angle === 'side') return { pos: new THREE.Vector3(-76.0, 5.5, 138.0), lookAt: new THREE.Vector3(-34.0, 2.8, 148.0) };
      if (angle === 'ground') return { pos: new THREE.Vector3(-48.0, 0.6, 130.0), lookAt: new THREE.Vector3(-54.0, 1.4, 146.0) };
      return { pos: new THREE.Vector3(-88.0, 38.0, 102.0), lookAt: new THREE.Vector3(-12.0, 2.0, 148.0) };
    }

    if (target === 'rooftop_ramp') {
      if (angle === 'approach') return { pos: new THREE.Vector3(63.0, 10.6, -78.0), lookAt: new THREE.Vector3(63.0, 8.8, -32.0) };
      if (angle === 'side') return { pos: new THREE.Vector3(36.0, 10.8, -45.0), lookAt: new THREE.Vector3(63.0, 8.4, -45.0) };
      if (angle === 'ground') return { pos: new THREE.Vector3(56.5, 8.45, -68.5), lookAt: new THREE.Vector3(63.0, 8.8, -62.0) };
      return { pos: new THREE.Vector3(28.0, 32.0, -52.0), lookAt: new THREE.Vector3(63.0, 7.5, -44.0) };
    }

    // Full Two-Zone Bay Map Overview
    return { pos: new THREE.Vector3(-155, 155, 195), lookAt: new THREE.Vector3(5, 0, 12), fov: 50 };
  }

  /**
   * Picks the trunk-shot vehicle: the player's own (or an already open) car whose rear bumper the player is
   * standing at. Enter at 3 m (4.6 m when already level with the rear axle), leave 0.8 m further out so walking
   * along the bumper does not flicker the shot.
   */
  private findTrunkShotCar(agent: AgentState, world: CameraCollisionWorld): VehicleState | null {
    let best: VehicleState | null = null;
    let bestD = Infinity;
    for (const v of world.getVehicles()) {
      if (v.driverId || Math.abs(v.speed) > 1.5) continue;
      if (!v.trunkOpen && v.ownerId !== agent.id && v.id !== this.trunkShotId) continue;
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      if (!spec) continue;
      const back = spec.length * 0.5 + 0.55;
      const d = Math.hypot(agent.pos.x - (v.pos.x - Math.sin(v.yaw) * back), agent.pos.z - (v.pos.z - Math.cos(v.yaw) * back));
      // Walking up the side toward the doors (behind the rear axle) cuts to the loading shot early, so the lens
      // never rides along the van's flank; beside the cab (just climbed out) it needs the full 3 m.
      const along = (agent.pos.x - v.pos.x) * Math.sin(v.yaw) + (agent.pos.z - v.pos.z) * Math.cos(v.yaw);
      const enter = along < -(spec.length * 0.5 - 1.3) ? 4.6 : 3.0;
      const limit = v.id === this.trunkShotId ? enter + 0.8 : enter;
      if (d < limit && d < bestD && Math.abs(agent.pos.y - v.pos.y) < 1.8) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  /**
   * Three-quarter "loading" shot at a rear bumper: swung ~40 degrees off the car's rear axis to the side of
   * the open bay, a little above head height, so the player (side-on, not hidden behind what they carry), the
   * bay and the open doors all read. Prefers the side that sees the player's body rather than the load in
   * their arms; falls back to the other side, a shallower swing or straight back when a wall or another car
   * is in the way.
   */
  private trunkShot(agent: AgentState, v: VehicleState, world: CameraCollisionWorld, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    const hl = spec.length * 0.5;
    const h = spec.height;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    const doorX = v.pos.x - fx * hl;
    const doorZ = v.pos.z - fz * hl;
    // Frame the gap between the player and the bay, a touch toward the player.
    outLook.set(agent.pos.x * 0.55 + doorX * 0.45, v.pos.y + 1.05, agent.pos.z * 0.55 + doorZ * 0.45);
    const chest = this.scratch.set(agent.pos.x, agent.pos.y + 1.15, agent.pos.z);
    const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.7, agent.pos.z);
    const lat = (agent.pos.x - v.pos.x) * rx + (agent.pos.z - v.pos.z) * rz;
    const latSign = lat >= 0 ? 1 : -1;
    const camY = v.pos.y + Math.max(2.6, h + 0.75);
    const pfx = Math.sin(agent.yaw);
    const pfz = Math.cos(agent.yaw);
    const sticky = v.id === this.trunkShotId ? this.trunkSide : 0;
    const place = (s: number, swing: number, dist: number) => {
      const dx = -fx * Math.cos(swing) + rx * s * Math.sin(swing);
      const dz = -fz * Math.cos(swing) + rz * s * Math.sin(swing);
      return outPos.set(outLook.x + dx * dist, camY, outLook.z + dz * dist);
    };
    let best = { s: latSign, swing: 0, dist: 6.2 };
    let bestScore = -Infinity;
    for (const s of [1, -1]) {
      for (const [swing, dist] of [[0.7, 5.3], [0.42, 5.6]] as const) {
        place(s, swing, dist);
        if (sightBlockedByCity(world, outLook, outPos) || sightBlockedByCity(world, head, outPos)) continue;
        if (sightBlockedByVehicle(world, outPos, chest) || sightBlockedByVehicle(world, outPos, head)) continue;
        // A lens in front of the player sees the pallet in their arms, not them: prefer side-on or behind.
        const cx = outPos.x - agent.pos.x;
        const cz = outPos.z - agent.pos.z;
        const facing = (cx * pfx + cz * pfz) / (Math.hypot(cx, cz) || 1);
        const score = -Math.max(0, facing - 0.1) * 2 + (s === latSign ? 0.4 : 0) + (s === sticky ? 0.6 : 0) - (swing < 0.6 ? 0.35 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = { s, swing, dist };
        }
      }
    }
    this.trunkShotId = v.id;
    this.trunkSide = best.s;
    place(best.s, best.swing, best.dist);
  }

  /** Orbit direction (sign of the yaw offset) that swings the on-foot lens away from the closest car. */
  private awayFromNearestCarSign(agent: AgentState, world: CameraCollisionWorld): number {
    let best = Infinity;
    let side = 0;
    for (const v of world.getVehicles()) {
      const d = Math.hypot(v.pos.x - agent.pos.x, v.pos.z - agent.pos.z);
      if (d < best) {
        best = d;
        side = (v.pos.x - agent.pos.x) * Math.cos(agent.yaw) - (v.pos.z - agent.pos.z) * Math.sin(agent.yaw);
      }
    }
    // A positive offset swings the lens toward -right (cos yaw, -sin yaw), i.e. away from a car on the +right side.
    return side < 0 ? -1 : 1;
  }

  /** Lateral offset (metres, + = right of the player's facing) of the closest car's centre. */
  private nearestCarLateral(agent: AgentState, world: CameraCollisionWorld): number {
    let best = Infinity;
    let side = 0;
    for (const v of world.getVehicles()) {
      const d = Math.hypot(v.pos.x - agent.pos.x, v.pos.z - agent.pos.z);
      if (d < best) {
        best = d;
        side = (v.pos.x - agent.pos.x) * Math.cos(agent.yaw) - (v.pos.z - agent.pos.z) * Math.sin(agent.yaw);
      }
    }
    return side;
  }

  /** On-foot boom endpoint for a given orbit offset (radians) around the player's facing. */
  private footBoomPos(agent: AgentState, offset: number, height: number, out: THREE.Vector3): THREE.Vector3 {
    const yaw = agent.yaw + offset;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const right = FOOT_BOOM_RIGHT * this.footShoulderK + this.nearCarShift;
    return out.set(agent.pos.x - fx * FOOT_BOOM_BACK + rx * right, agent.pos.y + height, agent.pos.z - fz * FOOT_BOOM_BACK + rz * right);
  }

  /**
   * How good an on-foot lens spot is: +1 when the wall boom is (nearly) free, +1 when no car hides the head or
   * hips, plus up to +1 for keeping clear of car bodies (a roof right under the lens fills the frame).
   * 3 = fully clear. Used to pick the least-bad orbit when nothing is fully clear.
   */
  private footViewScore(agent: AgentState, pos: THREE.Vector3, world: CameraCollisionWorld): number {
    let score = Math.min(1, nearestVehicleGap(world, pos) / FOOT_LENS_CAR_GAP);
    const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.6, agent.pos.z);
    const headHidden = sightBlockedByVehicle(world, pos, head);
    const hips = this.scratch2.set(agent.pos.x, agent.pos.y + 0.85, agent.pos.z);
    if (!headHidden && !sightBlockedByVehicle(world, pos, hips)) score += 1;
    const pivot = this.scratch2.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
    const hit = castCameraBoom(world, pivot, pos);
    if (hit.len < 1e-3 || hit.dist / hit.len >= 0.8) score += 1;
    return score;
  }

  /**
   * Free distance (metres, up to `reach`) beside the player's head toward `side` (+1 = the r vector side),
   * used to put the over-the-shoulder lens on the open side of a wall.
   */
  private sideRoom(agent: AgentState, side: number, reach: number, world: CameraCollisionWorld): number {
    const rx = Math.cos(agent.yaw) * side;
    const rz = -Math.sin(agent.yaw) * side;
    const fx = Math.sin(agent.yaw);
    const fz = Math.cos(agent.yaw);
    let room = reach;
    // Beside the head and beside where the boom sits behind the player.
    for (const back of [0, 2.5]) {
      const from = this.scratch2.set(agent.pos.x - fx * back, agent.pos.y + 1.6, agent.pos.z - fz * back);
      if (back > 0) {
        const hit = castCameraBoom(world, this.scratch3.set(agent.pos.x, agent.pos.y + 1.6, agent.pos.z), from);
        if (hit.dist < hit.len - 0.05) return 0;
      }
      const to = this.scratch3.set(from.x + rx * reach, from.y, from.z + rz * reach);
      room = Math.min(room, castCameraBoom(world, from, to).dist);
    }
    return room;
  }

  /**
   * Outdoor on-foot camera: one over-the-shoulder preset (4.4 m back, 2.25 m up) adjusted in four ways.
   *  1. At a car's rear bumper (trunk loading) it glides to a side-on three-quarter loading shot.
   *  2. Beside a parked car it rises a little, swaps to the far shoulder and swings off the car's flank so the
   *     car sits at the edge of the frame instead of filling the bottom of it.
   *  3. Beside a wall it rides over the open-side shoulder, so the player stays in the centre third and the
   *     street, not the wall, fills the view.
   *  4. When a wall still shortens the boom it trades distance for height so the whole character stays framed.
   * Cars between the lens and the player, or right in front of the lens, are ghosted.
   */
  private updateFoot(agent: AgentState, dt: number, prevFrame: string): void {
    this.isFirstPersonInterior = false;
    this.hidesLocalBody = false;
    const world = this.collisionWorld;
    const ease = (rate: number, continuous: boolean) => (continuous ? 1 - Math.exp(-rate * dt) : 1);
    const targetPos = this.footTargetPos;
    const targetLook = this.footTargetLook;

    // 1. Trunk loading shot
    const trunkCar = world ? this.findTrunkShotCar(agent, world) : null;
    if (trunkCar && world) {
      this.frameKind = 'trunk';
      this.fovTarget = BASE_FOV;
      this.trunkShot(agent, trunkCar, world, targetPos, targetLook);
      const k = prevFrame === 'trunk' && this.currentPos.distanceToSquared(targetPos) < SNAP_DIST_SQ ? ease(6, true) : 1;
      this.currentPos.lerp(targetPos, k);
      this.currentLook.lerp(targetLook, k);
      // Never inside a wall: pull in along the sight line to the player.
      const chest = this.pivot.set(agent.pos.x, agent.pos.y + 1.2, agent.pos.z);
      const hit = castCameraBoom(world, chest, this.currentPos);
      this.resolvedPos.copy(chest).lerp(this.currentPos, hit.len > 1e-3 ? hit.dist / hit.len : 1);
      const ground = world.groundAt(this.resolvedPos.x, this.resolvedPos.z, this.resolvedPos.y);
      if (this.resolvedPos.y < ground + 0.45) this.resolvedPos.y = ground + 0.45;
      this.boomFrac = 1;
      this.footYawOffset = 0;
      this.footOrbitTarget = 0;
      // Any other car between the lens and the player is ghosted (the loaded car itself stays solid).
      collectOccludingVehicles(world, this.resolvedPos, chest, trunkCar.id, this.occludingVehicleIds);
      this.applyPose(this.resolvedPos, this.currentLook, chest, dt, prevFrame !== 'trunk');
      return;
    }
    this.trunkShotId = null;
    this.frameKind = 'foot';
    this.fovTarget = BASE_FOV;
    const continuous = prevFrame === 'foot';

    // 2. Beside a parked car: rise a little, far shoulder, swing off its flank
    const body = this.scratch.set(agent.pos.x, agent.pos.y + 1.0, agent.pos.z);
    const nearGap = world ? nearestVehicleGap(world, body) : Infinity;
    const besideCar = nearGap < BESIDE_CAR_GAP;
    const carLat = world && besideCar ? this.nearestCarLateral(agent, world) : 0;
    const raiseTarget = besideCar ? NEAR_CAR_RAISE : 0;
    this.nearCarRaise += (raiseTarget - this.nearCarRaise) * ease(raiseTarget > this.nearCarRaise ? 4 : 2, continuous);
    const shiftTarget = besideCar ? -Math.max(-1, Math.min(1, carLat / 1.5)) * NEAR_CAR_SHIFT : 0;
    this.nearCarShift = continuous ? this.nearCarShift + (shiftTarget - this.nearCarShift) * ease(3, true) : shiftTarget;

    // 3. Shoulder: away from a car at the player's side, else the open side of a wall.
    if (world) {
      if (besideCar && Math.abs(carLat) > 0.4) {
        this.footShoulder = carLat > 0 ? -1 : 1;
      } else {
        const here = this.sideRoom(agent, this.footShoulder, 2.2, world);
        if (here < 1.3) {
          const there = this.sideRoom(agent, -this.footShoulder, 2.2, world);
          if (there > here + 0.5) this.footShoulder = -this.footShoulder;
        }
      }
    }
    this.footShoulderK = continuous ? this.footShoulderK + (this.footShoulder - this.footShoulderK) * ease(4, true) : this.footShoulder;

    const height = FOOT_BOOM_UP - agent.pitch * 1.3 + this.nearCarRaise;
    // Swing off a car's flank by default so its side does not fill the near corner of the frame.
    const baseOrbit = world && besideCar ? 0.55 * this.awayFromNearestCarSign(agent, world) : 0;
    let orbitTarget = baseOrbit;
    // Backed against a wall the straight-behind boom is mostly blocked: orbit along the wall instead of
    // collapsing onto the back of the head.
    let wallBlocked = false;
    if (world && nearGap >= 7) {
      const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
      const hit = castCameraBoom(world, head, this.footBoomPos(agent, 0, height, this.scratch3));
      wallBlocked = hit.len > 1e-3 && hit.dist / hit.len < 0.7;
    }
    if (world && (nearGap < 7 || wallBlocked || this.footOrbitTarget !== 0)) {
      const probe = this.scratch3;
      const sign = this.footOrbitTarget !== 0 ? Math.sign(this.footOrbitTarget) : this.awayFromNearestCarSign(agent, world);
      const order = [baseOrbit, this.footOrbitTarget, 0];
      for (const o of FOOT_ORBIT_STEPS) order.push(o * sign, -o * sign);
      // First fully clear spot wins; otherwise the best-scoring one (sticky: a rival must beat it clearly).
      let bestScore = -Infinity;
      for (const o of order) {
        const raw = this.footViewScore(agent, this.footBoomPos(agent, o, height, probe), world);
        const score = raw - Math.abs(o - baseOrbit) * 0.08 + (o === this.footOrbitTarget ? 0.15 : 0);
        if (score > bestScore) {
          bestScore = score;
          orbitTarget = o;
        }
        if (raw >= 3) break;
      }
    }
    this.footOrbitTarget = orbitTarget;
    this.footYawOffset = continuous ? this.footYawOffset + (orbitTarget - this.footYawOffset) * ease(3, true) : orbitTarget;

    const camYaw = agent.yaw + this.footYawOffset;
    const cfx = Math.sin(camYaw);
    const cfz = Math.cos(camYaw);
    const crx = Math.cos(camYaw);
    const crz = -Math.sin(camYaw);
    this.footBoomPos(agent, this.footYawOffset, height, targetPos);
    // Aim a little past the shoulder side so the player sits just off centre (~0.55 m off the sight line);
    // a lens slid sideways off a car aims back across by the same amount so the player stays in the centre
    // third instead of drifting to the frame edge.
    const lookSide = 0.3 * this.footShoulderK - this.nearCarShift * 1.38;
    targetLook.set(agent.pos.x + cfx * 6.0 + crx * lookSide, agent.pos.y + 1.3 - this.nearCarRaise * 0.25 + Math.sin(agent.pitch) * 5.0, agent.pos.z + cfz * 6.0 + crz * lookSide);
    const smooth = this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : ease(12, continuous);
    this.currentPos.lerp(targetPos, smooth);
    this.currentLook.lerp(targetLook, smooth);

    // Boom pivots over the camera-side shoulder.
    this.pivot.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
    if (world) {
      const sh = SHOULDER_OFFSET * this.footShoulderK;
      this.scratch.set(this.pivot.x + crx * sh, this.pivot.y, this.pivot.z + crz * sh);
      const side = castCameraBoom(world, this.pivot, this.scratch);
      const sideFrac = side.len > 1e-3 ? Math.max(0, (side.dist - 0.05) / side.len) : 0;
      this.pivot.lerp(this.scratch, Math.min(1, sideFrac));
    }
    this.resolveBoom(null, 0.55, FOOT_RAISE_STEPS, dt, continuous, true);

    // 4. Squeezed by a wall: climb until the lens is back at the normal framing distance from the body.
    let lift = 0;
    const bodyY = agent.pos.y + 0.95;
    const hx = Math.hypot(this.resolvedPos.x - agent.pos.x, this.resolvedPos.z - agent.pos.z);
    const dy = this.resolvedPos.y - bodyY;
    if (hx * hx + dy * dy < FOOT_MIN_FRAME_DIST * FOOT_MIN_FRAME_DIST) {
      lift = Math.max(0, bodyY + Math.sqrt(Math.max(0, FOOT_MIN_FRAME_DIST * FOOT_MIN_FRAME_DIST - hx * hx)) - this.resolvedPos.y);
    }
    this.squeezeLift = !continuous || lift > this.squeezeLift ? lift : this.squeezeLift + (lift - this.squeezeLift) * ease(3, true);
    if (world && this.squeezeLift > 0.01) {
      this.scratch.copy(this.resolvedPos);
      this.scratch.y += this.squeezeLift;
      const up = castCameraBoom(world, this.resolvedPos, this.scratch);
      this.resolvedPos.y += up.len > 1e-3 ? this.squeezeLift * (up.dist / up.len) : 0;
    }

    // Aim: a climbing or orbiting camera turns its look onto the player so the whole body stays framed.
    const squeezeK = Math.min(1, this.squeezeLift / 1.6);
    const orbitK = Math.min(1, Math.abs(this.footYawOffset) / 0.9) * 0.4;
    const focus = this.scratch.set(agent.pos.x + Math.sin(agent.yaw) * 1.6, agent.pos.y + 0.9, agent.pos.z + Math.cos(agent.yaw) * 1.6);
    const aim = this.footTargetLook.copy(this.currentLook).lerp(focus, Math.max(squeezeK, orbitK));

    const headDist = this.resolvedPos.distanceTo(this.pivot);
    this.hidesLocalBody = headDist < 0.95;
    if (world) {
      // Ghost any car between the lens and the player (head, hips, feet) or right in front of the lens.
      for (const y of [1.6, 0.9, 0.2]) {
        collectOccludingVehicles(world, this.resolvedPos, this.scratch2.set(agent.pos.x, agent.pos.y + y, agent.pos.z), null, this.occludingVehicleIds);
      }
      this.scratch2.copy(aim).sub(this.resolvedPos);
      collectForegroundVehicles(world, this.resolvedPos, this.scratch2, 4.0, this.occludingVehicleIds);
    }
    this.applyPose(this.resolvedPos, aim, this.pivot, dt, prevFrame !== 'foot');
  }

  public update(localAgent: AgentState, localVehicle: VehicleState | null, fallbackCar: VehicleState, dt: number): void {
    this.occludingVehicleIds.clear();
    if (this.freePose) {
      this.frameKind = 'none';
      this.hidesLocalBody = false;
      this.isFirstPersonInterior = false;
      this.hasShown = false;
      this.camera.fov = this.freePose.fov ?? 62;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.freePose.pos);
      this.camera.lookAt(this.freePose.lookAt);
      return;
    }
    if (this.debugPreset) {
      this.frameKind = 'none';
      this.hidesLocalBody = false;
      this.isFirstPersonInterior = false;
      this.hasShown = false;
      const pose = this.getVerificationPose(this.debugPreset.target, this.debugPreset.angle, localVehicle ?? fallbackCar);
      const targetFov = pose.fov ?? 54;
      if (this.camera.fov !== targetFov) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(pose.pos);
      this.camera.lookAt(pose.lookAt);
      return;
    }

    const fwdX = Math.sin(localAgent.yaw);
    const fwdZ = Math.cos(localAgent.yaw);
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const prevFrame = this.frameKind;

    if (localVehicle) {
      this.isFirstPersonInterior = false;
      const vFwdX = Math.sin(localVehicle.yaw);
      const vFwdZ = Math.cos(localVehicle.yaw);
      if (this.playMode === 'driver') {
        this.frameKind = 'driver';
        this.hidesLocalBody = false;
        targetPos.set(localVehicle.pos.x + vFwdX * 0.45, localVehicle.pos.y + 1.38, localVehicle.pos.z + vFwdZ * 0.45);
        targetLook.set(localVehicle.pos.x + vFwdX * 16, localVehicle.pos.y + 1.1, localVehicle.pos.z + vFwdZ * 16);
        this.currentPos.copy(targetPos);
        this.currentLook.copy(targetLook);
        this.boomFrac = 1;
      } else {
        this.frameKind = 'chase';
        this.hidesLocalBody = false;
        // Chase preset: high and far enough that the car fills about the bottom quarter of the frame and the
        // lane, traffic and junction ahead read over its roof. As speed rises the boom stretches back, the aim
        // slides further up the road (look-ahead) and the lens widens a touch.
        const spec = VEHICLE_ARCHETYPES[localVehicle.archetype];
        const vehH = spec?.height ?? 1.5;
        const vehL = spec?.length ?? 4.6;
        const speedTarget = Math.min(1, Math.abs(localVehicle.speed) / 22);
        this.chaseSpeedK = prevFrame === 'chase' ? this.chaseSpeedK + (speedTarget - this.chaseSpeedK) * (1 - Math.exp(-2.2 * dt)) : speedTarget;
        const sk = this.chaseSpeedK;
        const dist = 3.6 + vehL * 0.95 + sk * 2.2;
        const height = vehH + 1.7 + vehL * 0.2 + sk * 0.5;
        const ahead = 12 + vehL * 0.6 + sk * 14;
        targetPos.set(localVehicle.pos.x - vFwdX * dist, localVehicle.pos.y + height, localVehicle.pos.z - vFwdZ * dist);
        targetLook.set(localVehicle.pos.x + vFwdX * ahead, localVehicle.pos.y + 0.5 + sk * 0.4, localVehicle.pos.z + vFwdZ * ahead);
        this.fovTarget = BASE_FOV + sk * 5;
        // Teleports, respawns and resets snap instead of sweeping the lens across town.
        const smooth = prevFrame !== 'chase' || this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : 1 - Math.exp(-7.5 * dt);
        this.currentPos.lerp(targetPos, smooth);
        this.currentLook.lerp(targetLook, smooth);
        // Boom pivots just above the roof so a compressed camera rides over the car, never into it.
        this.pivot.set(localVehicle.pos.x, localVehicle.pos.y + vehH + 0.9, localVehicle.pos.z);
        this.resolveBoom(localVehicle.id, 1.2, CHASE_RAISE_STEPS, dt, prevFrame === 'chase');
        if (this.collisionWorld) {
          this.scratch.set(localVehicle.pos.x, localVehicle.pos.y + vehH * 0.7, localVehicle.pos.z);
          collectOccludingVehicles(this.collisionWorld, this.resolvedPos, this.scratch, localVehicle.id, this.occludingVehicleIds);
        }
      }
    } else if (localAgent.insideBuildingId !== null || this.playMode === 'driver') {
      // Crisp First-Person Interior / Aim Camera (zero wall/roof clipping!)
      this.frameKind = 'fps';
      this.isFirstPersonInterior = true;
      this.hidesLocalBody = true;
      const eyeY = localAgent.pos.y + 1.56;
      const cosP = Math.cos(localAgent.pitch);
      const sinP = Math.sin(localAgent.pitch);
      targetPos.set(localAgent.pos.x, eyeY, localAgent.pos.z);
      targetLook.set(localAgent.pos.x + fwdX * cosP * 10, eyeY + sinP * 10, localAgent.pos.z + fwdZ * cosP * 10);
      this.currentPos.copy(targetPos);
      this.currentLook.copy(targetLook);
      this.boomFrac = 1;
    } else {
      this.updateFoot(localAgent, dt, prevFrame);
      return;
    }

    if (this.frameKind === 'chase') {
      // A boom squeezed by a garage wall would stare into the roof; tilt the aim up the road instead.
      this.scratch.copy(this.currentLook);
      this.scratch.y += (1 - this.boomFrac) * 2.2;
      this.applyPose(this.resolvedPos, this.scratch, this.pivot, dt, prevFrame !== 'chase');
      return;
    }
    // Driver and first-person views cut (the lens is inside the cab or the head).
    this.fovTarget = BASE_FOV;
    this.presetBlend = 0;
    this.applyPose(this.currentPos, this.currentLook, this.currentPos, dt, false);
  }
}
