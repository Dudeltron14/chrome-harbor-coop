import * as THREE from 'three';
import type { AgentState, DebugAngleId, DebugTargetId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  castCameraBoom,
  collectOccludingVehicles,
  nearestVehicleGap,
  sightBlockedByCity,
  sightBlockedByVehicle,
  vehicleClearanceY,
  type CameraCollisionWorld,
} from './cameraCollision';

export type PlayCameraMode = 'chase' | 'driver';

/** Extra boom heights tried, lowest first, to look over a blocking car, crate stack or rail. */
const FOOT_RAISE_STEPS = [0, 0.9, 1.8, 2.7] as const;
const CHASE_RAISE_STEPS = [0, 1.3, 2.6] as const;
/** Camera targets further than this (squared metres) from the lens snap instead of easing. */
const SNAP_DIST_SQ = 28 * 28;
/** How far right of the head the on-foot boom pivots (over-the-shoulder framing). */
const SHOULDER_OFFSET = 0.6;
/** Extra on-foot boom height and sideways slide (metres) beside a parked car. */
const NEAR_CAR_RAISE = 2.3;
const NEAR_CAR_SHIFT = 2.4;
/** On-foot boom: metres behind, right of and above the player's feet. */
const FOOT_BOOM_BACK = 5.5;
const FOOT_BOOM_RIGHT = 0.7;
const FOOT_BOOM_UP = 2.8;
/** A wall-squeezed on-foot lens climbs until it is at least this far from the player's body centre. */
const FOOT_MIN_FRAME_DIST = 6.0;
/** Orbit offsets (radians, tried both ways) when a parked car hides the player from behind. */
const FOOT_ORBIT_STEPS = [0.5, 0.9, 1.3, 1.75, 2.2] as const;
/** An on-foot lens closer than this (metres) to a car body sees mostly roof: orbit or rise away from it. */
const FOOT_LENS_CAR_GAP = 5.2;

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
      this.camera.fov = 58;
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
   * Fixed three-quarter "loading" shot at a rear bumper: up and out behind the car's corner so the player,
   * what they carry and the open rear doors all read with nothing in between. Picks the corner on the
   * player's side, falls back to the other corner or straight back when a wall or another car is in the way.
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
    // Frame the space between the player and the doors, nudged toward the player.
    outLook.set((agent.pos.x * 0.6 + doorX * 0.4), v.pos.y + 1.0, (agent.pos.z * 0.6 + doorZ * 0.4));
    const chest = this.scratch.set(agent.pos.x, agent.pos.y + 1.15, agent.pos.z);
    const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.7, agent.pos.z);
    const lat = (agent.pos.x - v.pos.x) * rx + (agent.pos.z - v.pos.z) * rz;
    const pref = v.id === this.trunkShotId ? this.trunkSide : lat >= 0 ? 1 : -1;
    const camY = v.pos.y + h + 2.3;
    let chosen = pref;
    for (const s of [pref, -pref, 0]) {
      const back = s === 0 ? 6.6 : 5.5;
      const side = s * 3.9;
      outPos.set(doorX - fx * back + rx * side, camY, doorZ - fz * back + rz * side);
      if (sightBlockedByCity(world, outLook, outPos) || sightBlockedByCity(world, head, outPos)) continue;
      if (sightBlockedByVehicle(world, outPos, chest) || sightBlockedByVehicle(world, outPos, head)) continue;
      chosen = s;
      break;
    }
    this.trunkShotId = v.id;
    this.trunkSide = chosen === 0 ? pref : chosen;
    const back = chosen === 0 ? 6.6 : 5.5;
    outPos.set(doorX - fx * back + rx * chosen * 3.9, camY, doorZ - fz * back + rz * chosen * 3.9);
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
    const right = FOOT_BOOM_RIGHT + this.nearCarShift;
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
   * Outdoor on-foot camera. Three layers:
   *  1. At a car's rear bumper (trunk loading) it cuts to a fixed, high three-quarter loading shot.
   *  2. Near parked cars it rises, slides away from the car's side and orbits to the nearest spot from which no
   *     car hides the player (cars are never faded; a dithered player silhouette covers the rare boxed-in case).
   *  3. When a wall shortens the boom it trades distance for height and pitches down onto the player, so the
   *     whole character stays in frame and never grows past the normal over-the-shoulder size.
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
      this.trunkShot(agent, trunkCar, world, targetPos, targetLook);
      const snap = this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ;
      const k = snap ? 1 : ease(prevFrame === 'trunk' ? 6 : 4.5, true);
      this.currentPos.lerp(targetPos, k);
      this.currentLook.lerp(targetLook, k);
      // The glide in must never pass through a wall: pull in along the sight line to the player.
      const chest = this.scratch.set(agent.pos.x, agent.pos.y + 1.2, agent.pos.z);
      const hit = castCameraBoom(world, chest, this.currentPos);
      this.resolvedPos.copy(chest).lerp(this.currentPos, hit.len > 1e-3 ? hit.dist / hit.len : 1);
      const ground = world.groundAt(this.resolvedPos.x, this.resolvedPos.z, this.resolvedPos.y);
      if (this.resolvedPos.y < ground + 0.45) this.resolvedPos.y = ground + 0.45;
      this.boomFrac = 1;
      this.footYawOffset = 0;
      this.camera.position.copy(this.resolvedPos);
      this.camera.lookAt(this.currentLook);
      return;
    }
    this.trunkShotId = null;
    this.frameKind = 'foot';
    const continuous = prevFrame === 'foot';

    // 2. Rise and orbit around parked cars
    const body = this.scratch.set(agent.pos.x, agent.pos.y + 1.0, agent.pos.z);
    const nearGap = world ? nearestVehicleGap(world, body) : Infinity;
    // Beside a parked car (pallet pickups, trunk walks) the lens climbs and slides away from the car's side, so
    // its roof drops out of the frame and the ground ahead of the player (the pallet, the dock) reads instead.
    const raiseTarget = nearGap < 3 ? NEAR_CAR_RAISE : 0;
    this.nearCarRaise += (raiseTarget - this.nearCarRaise) * ease(raiseTarget > this.nearCarRaise ? 5 : 2, continuous);
    const shiftTarget = world && nearGap < 3 ? -Math.max(-1, Math.min(1, this.nearestCarLateral(agent, world) / 1.5)) * NEAR_CAR_SHIFT * Math.min(1, (3 - nearGap) / 1.5 + 0.35) : 0;
    this.nearCarShift = continuous ? this.nearCarShift + (shiftTarget - this.nearCarShift) * ease(3, true) : shiftTarget;
    const height = FOOT_BOOM_UP - agent.pitch * 1.4 + this.nearCarRaise;
    let orbitTarget = 0;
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
      // Orbit away from the closest car first (keep the current side once committed).
      const sign = this.footOrbitTarget !== 0 ? Math.sign(this.footOrbitTarget) : this.awayFromNearestCarSign(agent, world);
      const order = [0, this.footOrbitTarget];
      for (const o of FOOT_ORBIT_STEPS) order.push(o * sign, -o * sign);
      // First fully clear spot wins; otherwise the best-scoring one (sticky: a rival must beat it clearly), so
      // the lens never parks on a van roof just because no side is perfect.
      let bestScore = -Infinity;
      for (const o of order) {
        const raw = this.footViewScore(agent, this.footBoomPos(agent, o, height, probe), world);
        const score = raw - Math.abs(o) * 0.05 + (o === this.footOrbitTarget ? 0.15 : 0);
        if (score > bestScore) {
          bestScore = score;
          orbitTarget = o;
        }
        if (raw >= 3) break;
      }
    }
    this.footOrbitTarget = orbitTarget;
    this.footYawOffset = continuous ? this.footYawOffset + (orbitTarget - this.footYawOffset) * ease(3.5, true) : orbitTarget;

    const camYaw = agent.yaw + this.footYawOffset;
    const cfx = Math.sin(camYaw);
    const cfz = Math.cos(camYaw);
    const crx = Math.cos(camYaw);
    const crz = -Math.sin(camYaw);
    this.footBoomPos(agent, this.footYawOffset, height, targetPos);
    // A lens slid sideways off a car aims back across so the player stays near the middle of the frame.
    const lookSide = 0.35 + this.nearCarShift * 0.55;
    targetLook.set(agent.pos.x + cfx * 6.0 + crx * lookSide, agent.pos.y + 1.35 - this.nearCarRaise * 0.3 + Math.sin(agent.pitch) * 5.0, agent.pos.z + cfz * 6.0 + crz * lookSide);
    const smooth = this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : ease(12, continuous);
    this.currentPos.lerp(targetPos, smooth);
    this.currentLook.lerp(targetLook, smooth);

    // Boom pivots over the camera-side shoulder.
    this.pivot.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
    if (world) {
      this.scratch.set(this.pivot.x + crx * SHOULDER_OFFSET, this.pivot.y, this.pivot.z + crz * SHOULDER_OFFSET);
      const side = castCameraBoom(world, this.pivot, this.scratch);
      const sideFrac = side.len > 1e-3 ? Math.max(0, (side.dist - 0.05) / side.len) : 0;
      this.pivot.lerp(this.scratch, Math.min(1, sideFrac));
    }
    this.resolveBoom(null, 0.55, FOOT_RAISE_STEPS, dt, continuous, false);

    // 3. Squeezed by a wall: climb until the lens is back at the normal framing distance from the body.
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
    const orbitK = Math.min(1, Math.abs(this.footYawOffset) / 0.9) * 0.45;
    const focus = this.scratch.set(agent.pos.x + Math.sin(agent.yaw) * 1.6, agent.pos.y + 0.9, agent.pos.z + Math.cos(agent.yaw) * 1.6);
    const aim = this.scratch2.copy(this.currentLook).lerp(focus, Math.max(squeezeK, orbitK));

    const headDist = this.resolvedPos.distanceTo(this.pivot);
    this.hidesLocalBody = headDist < 0.95;
    // Boxed in by cars on every side, no clear orbit exists: the car stays solid and the player's dithered
    // see-through silhouette (entityMeshes addOccludedSilhouette) shows where they stand behind it.
    this.camera.position.copy(this.resolvedPos);
    this.camera.lookAt(aim);
  }

  public update(localAgent: AgentState, localVehicle: VehicleState | null, fallbackCar: VehicleState, dt: number): void {
    this.occludingVehicleIds.clear();
    if (this.freePose) {
      this.frameKind = 'none';
      this.hidesLocalBody = false;
      this.isFirstPersonInterior = false;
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
        // Size-aware chase boom: high and far enough that the roof sits in the lower third and the road
        // ahead stays readable over a tall van or box truck.
        const spec = VEHICLE_ARCHETYPES[localVehicle.archetype];
        const vehH = spec?.height ?? 1.5;
        const vehL = spec?.length ?? 4.6;
        const speedPull = Math.min(3.2, Math.abs(localVehicle.speed) * 0.1);
        // Close enough that the car fills the lower-middle of the frame (speed feel), aim low and a few
        // lengths up the road so the horizon and the route ahead sit above the roof.
        const dist = 3.4 + vehL * 0.78 + speedPull * 0.8;
        const height = 1.6 + vehH * 0.95 + speedPull * 0.22;
        targetPos.set(localVehicle.pos.x - vFwdX * dist, localVehicle.pos.y + height, localVehicle.pos.z - vFwdZ * dist);
        targetLook.set(localVehicle.pos.x + vFwdX * 10, localVehicle.pos.y + vehH * 0.55, localVehicle.pos.z + vFwdZ * 10);
        // Teleports, respawns and resets snap instead of sweeping the lens across town.
        const smooth = this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : 1 - Math.exp(-7.5 * dt);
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
      this.camera.position.copy(this.resolvedPos);
      this.scratch.copy(this.currentLook);
      this.scratch.y += (1 - this.boomFrac) * 2.2;
      this.camera.lookAt(this.scratch);
      return;
    }
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
