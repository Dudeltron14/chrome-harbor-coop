import * as THREE from 'three';
import type { AgentState, DebugAngleId, DebugTargetId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  castCameraBoom,
  ceilingAbove,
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
/** How far below a garage deck or bridge the chase lens and its pivot stay (#30) */
const CEILING_GAP = 0.55;
/** Camera targets further than this (squared metres) from the lens snap instead of easing. */
const SNAP_DIST_SQ = 28 * 28;
/** How far toward the camera-side shoulder the on-foot boom pivots (over-the-shoulder framing). */
const SHOULDER_OFFSET = 0.55;
/** Extra on-foot boom height and sideways slide (metres) beside a parked car. */
const NEAR_CAR_RAISE = 1.35;
const NEAR_CAR_SHIFT = 0.35;
/** Extra on-foot boom length (metres) beside a parked car, so the car and what the player walks to both fit. */
const NEAR_CAR_BACK = 0.9;
/**
 * Over-the-shoulder framing toward a job pickup ahead: the
 * lens slides this far further out to the shoulder side, rises and pulls back, and the aim turns onto the
 * target so it sits beside the player instead of behind them.
 */
const FOCUS_SHIFT = 1.0;
const FOCUS_RAISE = 0.7;
const FOCUS_BACK = 0.9;
const FOCUS_AIM = 0.6;
/** Carry framing (metres): sideways slide and extra boom length while the player carries a pallet. */
const CARRY_SHIFT = 1.9;
const CARRY_BACK = -1.3; // closer in, so the load and the braced stance fill more of the frame
const CARRY_LOWER = 0.7;
/**
 * A wall closer than this (metres) beside the player puts the lens on the open-side shoulder, tucked in close
 * behind the player (WALL_TUCK metres less shoulder offset), with the aim turned ~12 degrees away from the
 * wall (WALL_AIM metres of extra aim offset): the wall then recedes into a strip at the frame edge beyond
 * the player instead of filling the side of the frame.
 */
const WALL_NEAR = 1.6;
const WALL_TUCK = 0.25;
const WALL_AIM = 2.3;
/** On-foot preset: metres behind, beside (camera shoulder) and above the player's feet. */
const FOOT_BOOM_BACK = 4.4;
const FOOT_BOOM_RIGHT = 0.45;
const FOOT_BOOM_UP = 2.25;
/** A wall-squeezed on-foot lens climbs until it is at least this far from the player's body centre. */
const FOOT_MIN_FRAME_DIST = 4.3;
/** Orbit offsets (radians, tried both ways) when a parked car hides the player from behind. */
const FOOT_ORBIT_STEPS = [0.45, 0.8, 1.15, 1.6, 2.1] as const;
/** A car this close (metres, body gap) beside the player swings the lens off its flank. */
const BESIDE_CAR_GAP = 3.3;
/** Room (metres) an on-foot lens wants from any wall beside it before it counts as fully clear. */
const FOOT_LENS_WALL_GAP = 2.4;
/**
 * Aiming (hold right mouse on foot): the lens tucks in close over the shoulder (AIM_BOOM_* metres behind /
 * beside / above the feet), narrows the field of view and stops swinging around cars, walls and objectives,
 * so the crosshair stays steady on the target.
 */
const AIM_BOOM_BACK = 2.5;
const AIM_BOOM_RIGHT = 0.85;
const AIM_BOOM_UP = 1.78;
const AIM_FOV_DROP = 12;
/** Rate (1/s) the lens blends into and out of the aim framing. */
const AIM_BLEND_RATE = 11;
/** Default vertical field of view; the chase preset widens it with speed. */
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
  /** True while the trunk-loading shot is framed (the renderer thins the player so the hold reads). */
  public get isTrunkShot(): boolean {
    return this.frameKind === 'trunk';
  }
  /** The car framed by the loading shot: it (and the cargo in it) must stay solid, never ghosted. */
  public get trunkShotVehicleId(): string | null {
    return this.frameKind === 'trunk' ? this.trunkShotId : null;
  }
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
  /** Aim framing blend in [0, 1], driven by the agent's `aiming` (hold right mouse on foot) */
  private aimK = 0;
  /** Recoil: radians the view is kicked up right now; it settles back on its own */
  private kickPitch = 0;
  private fovTarget = BASE_FOV;
  /** Smoothed 0..1 speed factor driving the chase boom stretch, look-ahead and FOV. */
  private chaseSpeedK = 0;
  /** Speed / impact camera shake: running phase and the current amplitude (metres), applied after the pose. */
  private shakeTime = 0;
  private shakeAmp = 0;
  /** Smoothed -1..1 turn lean of the chase lens (swing to the outside of a bend + horizon roll). */
  private chaseLean = 0;
  private lastChaseYaw = 0;
  /** Alt free-look around the car (#138): yaw/pitch offset of the chase boom, eased back behind the car on release. */
  private carLookYaw = 0;
  private carLookPitch = 0;
  private carLookHeld = false;
  /** Vehicle framed by the trunk-loading shot and which rear corner the lens sits at (+1 right, -1 left). */
  private trunkShotId: string | null = null;
  private trunkSide = 1;
  private trunkBay = new THREE.Vector3();
  private footProbe = new THREE.Vector3();
  /** Smoothed 0..1 weight of the over-the-shoulder interest framing and its smoothed target point. */
  private focusK = 0;
  /** Set per frame by the game: the local player is carrying bulk cargo (a pallet) in front of them. */
  public carryingBulk = false;
  /** Smoothed 0..1 weight of the carry framing: the lens swings out to a three-quarter view of the load. */
  private carryK = 0;
  private focusPos = new THREE.Vector3();
  /** World-space interest point the on-foot lens frames beside the player (set per frame by the game, or null). */
  public focusPoint: THREE.Vector3 | null = null;
  /** Smoothed 0..1 weight of the wall swing-out (the lens slides away from a wall right beside the player). */
  private wallK = 0;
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
  private readonly driverBodyRotation = new THREE.Euler();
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

  /** Gun recoil: kick the view up by `radians`; it recovers within a fraction of a second. */
  public kick(radians: number): void {
    this.kickPitch = Math.min(0.12, this.kickPitch + radians);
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
   * Picks an open trunk within arm's reach, with a small exit margin to avoid flicker.
   */
  private findTrunkShotCar(agent: AgentState, world: CameraCollisionWorld): VehicleState | null {
    let best: VehicleState | null = null;
    let bestD = Infinity;
    for (const v of world.getVehicles()) {
      if (v.driverId || Math.abs(v.speed) > 1.5) continue;
      if (!v.trunkOpen) continue;
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      if (!spec) continue;
      const back = spec.length * 0.5 + 0.55;
      const d = Math.hypot(agent.pos.x - (v.pos.x - Math.sin(v.yaw) * back), agent.pos.z - (v.pos.z - Math.cos(v.yaw) * back));
      const limit = v.id === this.trunkShotId ? 1.8 : 1.5;
      if (d < limit && d < bestD && Math.abs(agent.pos.y - v.pos.y) < 1.8) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  /**
   * Raised three-quarter "loading" shot at a rear bumper: the lens sits high (well above the roof line) and
   * swung ~25 degrees off the car's rear axis on the player's side (inside the swept-open doors), so it looks down over the
   * player's shoulder into the open cargo bay. The bay floor, the free slots and the open doors stay in view
   * beside the player instead of behind their body and the load in their arms. Falls back to the other side,
   * a wider or shallower swing when a wall or another car is in the way.
   */
  private trunkShot(agent: AgentState, v: VehicleState, world: CameraCollisionWorld, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    const hl = spec.length * 0.5;
    const h = spec.height;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    // A point on the bay floor a little inside the doors: the place the load goes.
    const bay = this.trunkBay.set(v.pos.x - fx * (hl - 0.9), v.pos.y + 0.75, v.pos.z - fz * (hl - 0.9));
    // Frame the bay with the player at the edge of the shot, not in the middle of it.
    outLook.set(bay.x * 0.85 + agent.pos.x * 0.15, v.pos.y + 0.9, bay.z * 0.85 + agent.pos.z * 0.15);
    const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.7, agent.pos.z);
    const lat = (agent.pos.x - v.pos.x) * rx + (agent.pos.z - v.pos.z) * rz;
    // Over the player's shoulder: the lens goes behind the side the player stands on, so the open door on
    // that side is behind the lens line, not between the lens and the player.
    const prefer = Math.abs(lat) > 0.15 ? (lat > 0 ? 1 : -1) : this.trunkSide;
    // Hands full: high and wide, over the shoulder at the free slots. Load in: drop in almost straight behind the
    // doors and look into the hold (the renderer thins the player), so the cargo reads as sitting in the van.
    const loaded = agent.slots[agent.activeSlot] === null;
    const camY = v.pos.y + h + (loaded ? 2.5 : 3.2); // loaded: high enough to see the load over the door sill
    const sticky = v.id === this.trunkShotId ? this.trunkSide : 0;
    const place = (s: number, swing: number, dist: number) => {
      const dx = -fx * Math.cos(swing) + rx * s * Math.sin(swing);
      const dz = -fz * Math.cos(swing) + rz * s * Math.sin(swing);
      return outPos.set(outLook.x + dx * dist, camY, outLook.z + dz * dist);
    };
    const options: readonly (readonly [number, number])[] = loaded ? [[0.18, 4.4], [0.3, 4.4], [0.42, 4.6]] : [[0.75, 5.2], [0.9, 5.0], [0.6, 5.3]];
    const idealSwing = options[0][0];
    let best = { s: prefer, swing: options[0][0], dist: options[0][1] };
    let bestScore = -Infinity;
    for (const s of [1, -1]) {
      for (const [swing, dist] of options) {
        place(s, swing, dist);
        if (sightBlockedByCity(world, outLook, outPos) || sightBlockedByCity(world, head, outPos)) continue;
        if (sightBlockedByVehicle(world, outPos, head)) continue;
        // How close the sight line into the bay passes the player's body (horizontal, at the player's distance).
        const ax = bay.x - outPos.x;
        const az = bay.z - outPos.z;
        const al = Math.hypot(ax, az) || 1;
        const px = agent.pos.x - outPos.x;
        const pz = agent.pos.z - outPos.z;
        const along = (px * ax + pz * az) / al;
        const sightY = camY + (bay.y - camY) * Math.min(1, Math.max(0, along / al));
        const miss = Math.abs(px * az - pz * ax) / al;
        const blocks = sightY < agent.pos.y + 1.95 ? Math.max(0, 0.7 - miss) : 0;
        const score = -(loaded ? 0 : blocks) * 3 + (s === prefer ? 0.5 : 0) + (s === sticky ? 0.6 : 0) - Math.abs(swing - idealSwing) * 2;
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

  /** Lateral offset (metres, + = right of the player's facing) of the closest car's centre. */
  private nearestCarLateral(agent: AgentState, world: CameraCollisionWorld): number {
    let best = Infinity;
    let side = 0;
    for (const v of world.getVehicles()) {
      const d = Math.hypot(v.pos.x - agent.pos.x, v.pos.z - agent.pos.z);
      if (d < best) {
        best = d;
        side = -(v.pos.x - agent.pos.x) * Math.cos(agent.yaw) + (v.pos.z - agent.pos.z) * Math.sin(agent.yaw);
      }
    }
    return side;
  }

  /** Finds the job pickup when it is within range and roughly ahead. */
  private findFootFocus(agent: AgentState, out: THREE.Vector3): boolean {
    if (!this.focusPoint) return false;
    const dx = this.focusPoint.x - agent.pos.x;
    const dz = this.focusPoint.z - agent.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.8 || d > 16 || dx * Math.sin(agent.yaw) + dz * Math.cos(agent.yaw) < d * 0.35) return false;
    out.set(this.focusPoint.x, agent.pos.y + 0.9, this.focusPoint.z);
    return true;
  }

  /** On-foot boom endpoint for a given orbit offset (radians) around the player's facing. */
  private footBoomPos(agent: AgentState, offset: number, height: number, out: THREE.Vector3): THREE.Vector3 {
    const yaw = agent.yaw + offset;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    // The player's right-hand side (see stepAgentOnFoot): shoulder +1 is the right shoulder.
    const rx = -Math.cos(yaw);
    const rz = Math.sin(yaw);
    // Carrying a pallet: from straight behind, the body hides the load, so the lens swings out to the shoulder side
    // for a three-quarter view of the load and the braced stance.
    const freeRight = (FOOT_BOOM_RIGHT + this.focusK * FOCUS_SHIFT + this.carryK * CARRY_SHIFT - this.wallK * WALL_TUCK) * this.footShoulderK + this.nearCarShift;
    const freeBack = FOOT_BOOM_BACK + this.focusK * FOCUS_BACK + this.carryK * CARRY_BACK + (this.nearCarRaise / NEAR_CAR_RAISE) * NEAR_CAR_BACK;
    const right = freeRight + (AIM_BOOM_RIGHT - freeRight) * this.aimK;
    const back = freeBack + (AIM_BOOM_BACK - freeBack) * this.aimK;
    return out.set(agent.pos.x - fx * back + rx * right, agent.pos.y + height, agent.pos.z - fz * back + rz * right);
  }

  /**
   * Scores boom clearance, visibility of the head and hips, and room around walls. A clear view scores 3.
   */
  private footViewScore(agent: AgentState, pos: THREE.Vector3, world: CameraCollisionWorld): number {
    let score = 0;
    const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.6, agent.pos.z);
    const headHidden = sightBlockedByVehicle(world, pos, head);
    const hips = this.scratch2.set(agent.pos.x, agent.pos.y + 0.85, agent.pos.z);
    if (!headHidden && !sightBlockedByVehicle(world, pos, hips)) score += 1;
    const pivot = this.scratch2.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
    const hit = castCameraBoom(world, pivot, pos);
    if (hit.len < 1e-3 || hit.dist / hit.len >= 0.8) score += 1;
    // A lens right up against a wall sees a flat slab across a big part of the frame: prefer spots with room.
    // Probed at the lens and halfway along the boom (a lens just past a building corner still looks along it).
    let wallGap = FOOT_LENS_WALL_GAP;
    for (const k of [1, 0.5]) {
      const from = this.footProbe.set(agent.pos.x + (pos.x - agent.pos.x) * k, pos.y, agent.pos.z + (pos.z - agent.pos.z) * k);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const to = this.scratch2.set(from.x + dx * FOOT_LENS_WALL_GAP, from.y, from.z + dz * FOOT_LENS_WALL_GAP);
        wallGap = Math.min(wallGap, castCameraBoom(world, from, to).dist);
      }
    }
    score += wallGap / FOOT_LENS_WALL_GAP;
    return score;
  }

  /**
   * Free distance (metres, up to `reach`) beside the player's head toward `side` (+1 = the right-hand side),
   * used to put the over-the-shoulder lens on the open side of a wall. `yawOffset` measures in the frame of a
   * lens orbited around the player instead of the player's own facing.
   */
  private sideRoom(agent: AgentState, side: number, reach: number, world: CameraCollisionWorld, yawOffset = 0, besideBoom = true): number {
    const yaw = agent.yaw + yawOffset;
    const rx = -Math.cos(yaw) * side;
    const rz = Math.sin(yaw) * side;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    let room = reach;
    // Beside the head and beside where the boom sits behind the player.
    for (const back of besideBoom ? [0, 2.5] : [0]) {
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
   *  2. Beside a parked car it gradually rises and slides off the car's flank.
   *  3. Beside a wall it rides over the open-side shoulder, so the player stays in the centre third and the
   *     street, not the wall, fills the view.
   *  4. When a wall still shortens the boom it trades distance for height so the whole character stays framed.
   * Cars between the lens and the player are ghosted.
   */
  private updateFoot(agent: AgentState, dt: number, prevFrame: string): void {
    this.isFirstPersonInterior = false;
    this.hidesLocalBody = false;
    const world = this.collisionWorld;
    const ease = (rate: number, continuous: boolean) => (continuous ? 1 - Math.exp(-rate * dt) : 1);
    const targetPos = this.footTargetPos;
    const targetLook = this.footTargetLook;
    this.carryK += ((this.carryingBulk ? 1 : 0) - this.carryK) * (1 - Math.exp(-6 * dt));

    // 1. Trunk loading shot
    const aimWanted = Boolean(agent.aiming);
    const trunkCar = world && !aimWanted ? this.findTrunkShotCar(agent, world) : null;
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
    const continuous = prevFrame === 'foot';
    this.aimK = continuous ? this.aimK + ((aimWanted ? 1 : 0) - this.aimK) * ease(AIM_BLEND_RATE, true) : aimWanted ? 1 : 0;
    const aimK = this.aimK;
    const freeK = 1 - aimK; // automatic framing (car flanks, walls, objectives) fades out while aiming
    this.fovTarget = BASE_FOV - AIM_FOV_DROP * aimK;

    // 2. Beside a parked car: rise a little, far shoulder, swing off its flank
    const body = this.scratch.set(agent.pos.x, agent.pos.y + 1.0, agent.pos.z);
    const nearGap = world ? nearestVehicleGap(world, body) : Infinity;
    const besideCar = nearGap < BESIDE_CAR_GAP;
    const carLat = world && besideCar ? this.nearestCarLateral(agent, world) : 0;
    const carProximity = Math.max(0, 1 - nearGap / BESIDE_CAR_GAP);
    const carFlank = Math.max(-1, Math.min(1, carLat / 1.5));
    const raiseTarget = NEAR_CAR_RAISE * carProximity * Math.abs(carFlank);
    this.nearCarRaise += (raiseTarget - this.nearCarRaise) * ease(raiseTarget > this.nearCarRaise ? 4 : 2, continuous);
    const shiftTarget = -carFlank * NEAR_CAR_SHIFT * carProximity;
    this.nearCarShift = continuous ? this.nearCarShift + (shiftTarget - this.nearCarShift) * ease(3, true) : shiftTarget;

    // Keep the job pickup in view when it is ahead.
    const hasFocus = this.findFootFocus(agent, this.scratch3);
    const focusTarget = hasFocus && !aimWanted ? 1 : 0;
    if (hasFocus) this.focusPos.lerp(this.scratch3, this.focusK > 0.02 && continuous ? ease(5, true) : 1);
    this.focusK = continuous ? this.focusK + (focusTarget - this.focusK) * ease(focusTarget > this.focusK ? 2.5 : 1.8, true) : focusTarget;

    // 4. Shoulder: favor the right in the open and move left only for wall clearance.
    let wallTarget = 0;
    if (world) {
      const here = this.sideRoom(agent, this.footShoulder, 2.2, world);
      const there = this.sideRoom(agent, -this.footShoulder, 2.2, world);
      const canSwap = !aimWanted;
      if (canSwap && here < 1.3 && there > here + 0.5) {
        this.footShoulder = -this.footShoulder;
      } else if (canSwap && here >= 1.3 && there >= 1.3) {
        this.footShoulder = 1;
      }
      // A wall hugging the far side of the lens (in the frame of the orbited lens, e.g. backed against a
      // wall and filmed along it): wall framing (see WALL_TUCK / WALL_AIM).
      const wallRoom = this.sideRoom(agent, -this.footShoulder, WALL_NEAR + 0.6, world, this.footYawOffset, false);
      const openRoom = this.sideRoom(agent, this.footShoulder, 2.6, world, this.footYawOffset, false);
      if (wallRoom < WALL_NEAR && openRoom > 2.2) wallTarget = 1;
      else if (canSwap && openRoom < WALL_NEAR && wallRoom > 2.2 && !besideCar) {
        // The wall is on the lens's own shoulder: swap over to the open side first.
        this.footShoulder = -this.footShoulder;
        wallTarget = 1;
      }
    }
    this.wallK = continuous ? this.wallK + (wallTarget - this.wallK) * ease(3, true) : wallTarget;
    this.footShoulderK = continuous ? this.footShoulderK + (this.footShoulder - this.footShoulderK) * ease(4, true) : this.footShoulder;

    const freeHeight = FOOT_BOOM_UP - agent.pitch * 1.3 + this.nearCarRaise + this.focusK * FOCUS_RAISE + this.wallK * 0.35 - this.carryK * CARRY_LOWER;
    const height = freeHeight + (AIM_BOOM_UP - agent.pitch * 0.7 - freeHeight) * aimK;
    let orbitTarget = 0;
    // Backed against a wall the straight-behind boom is mostly blocked: orbit along the wall instead of
    // collapsing onto the back of the head.
    let wallBlocked = false;
    if (world && nearGap >= 7) {
      const head = this.scratch2.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
      const hit = castCameraBoom(world, head, this.footBoomPos(agent, 0, height, this.scratch3));
      wallBlocked = hit.len > 1e-3 && hit.dist / hit.len < 0.7;
    }
    if (world && !aimWanted && (nearGap < 7 || wallBlocked || this.footOrbitTarget !== 0)) {
      const probe = this.scratch3;
      // The boom swings right with a positive offset, away from a car on the left.
      const sign = Math.sign(this.footOrbitTarget) || (this.nearestCarLateral(agent, world) > 0 ? -1 : 1);
      const order = [0, this.footOrbitTarget];
      for (const o of FOOT_ORBIT_STEPS) order.push(o * sign, -o * sign);
      // First fully clear spot wins; otherwise the best-scoring one (sticky: a rival must beat it clearly).
      let bestScore = -Infinity;
      for (const o of order) {
        const raw = this.footViewScore(agent, this.footBoomPos(agent, o, height, probe), world);
        // Past ~95 degrees the lens films the player's front with the wall as the backdrop: only as a last resort.
        const score = raw - Math.abs(o) * 0.08 - Math.max(0, Math.abs(o) - 1.65) * 1.5 + (o === this.footOrbitTarget ? 0.15 : 0);
        if (score > bestScore) {
          bestScore = score;
          orbitTarget = o;
        }
        if (raw >= 2.97) break;
      }
    }
    orbitTarget *= freeK;
    this.footOrbitTarget = orbitTarget;
    this.footYawOffset = continuous ? this.footYawOffset + (orbitTarget - this.footYawOffset) * ease(3, true) : orbitTarget;

    const camYaw = agent.yaw + this.footYawOffset;
    const cfx = Math.sin(camYaw);
    const cfz = Math.cos(camYaw);
    const crx = -Math.cos(camYaw);
    const crz = Math.sin(camYaw);
    this.footBoomPos(agent, this.footYawOffset, height, targetPos);
    // Aim a little past the shoulder side so the player sits just off centre (~0.55 m off the sight line);
    // a lens slid sideways off a car aims back across by the same amount so the player stays in the centre
    // third instead of drifting to the frame edge.
    // Beside a wall the aim turns a little away from it, so the wall recedes to a strip at the frame edge
    // instead of the view turning into it.
    const lookSide = (0.3 + this.wallK * WALL_AIM) * this.footShoulderK - this.nearCarShift * 1.38;
    targetLook.set(agent.pos.x + cfx * 6.0 + crx * lookSide, agent.pos.y + 1.3 - this.nearCarRaise * 0.25 + Math.sin(agent.pitch) * 5.0, agent.pos.z + cfz * 6.0 + crz * lookSide);
    if (aimK > 0.001) {
      // Aiming: look far down the facing so the crosshair (screen centre) sits on what the player points at.
      const cp = Math.cos(agent.pitch);
      this.scratch2.set(agent.pos.x + Math.sin(agent.yaw) * cp * 30, agent.pos.y + 1.45 + Math.sin(agent.pitch) * 30, agent.pos.z + Math.cos(agent.yaw) * cp * 30);
      targetLook.lerp(this.scratch2, aimK);
    }
    // Turn onto the interest point so it sits beside the player rather than behind them.
    if (this.focusK > 0.001) {
      this.scratch2.copy(this.focusPos);
      this.scratch2.y = agent.pos.y + 0.9;
      targetLook.lerp(this.scratch2, FOCUS_AIM * this.focusK * freeK);
    }
    // Aiming follows the mouse tightly; free walking keeps its softer glide.
    const smooth = this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : ease(12 + 18 * aimK, continuous);
    this.currentPos.lerp(targetPos, smooth);
    this.currentLook.lerp(targetLook, smooth);

    // Boom pivots over the camera-side shoulder.
    this.pivot.set(agent.pos.x, agent.pos.y + 1.65, agent.pos.z);
    if (world) {
      const sh = SHOULDER_OFFSET * (this.footShoulderK * freeK + aimK);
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
    // The aim framing sits close on purpose: only a lens squeezed closer than that climbs.
    const minFrame = FOOT_MIN_FRAME_DIST + (2.2 - FOOT_MIN_FRAME_DIST) * this.aimK;
    if (hx * hx + dy * dy < minFrame * minFrame) {
      lift = Math.max(0, bodyY + Math.sqrt(Math.max(0, minFrame * minFrame - hx * hx)) - this.resolvedPos.y);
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
    const orbitK = Math.min(1, Math.abs(this.footYawOffset) / 0.9) * 0.4 * (1 - this.wallK) * freeK;
    const focus = this.scratch.set(agent.pos.x + Math.sin(agent.yaw) * 1.6, agent.pos.y + 0.9, agent.pos.z + Math.cos(agent.yaw) * 1.6);
    const aim = this.footTargetLook.copy(this.currentLook).lerp(focus, Math.max(squeezeK * freeK, orbitK));

    const headDist = this.resolvedPos.distanceTo(this.pivot);
    this.hidesLocalBody = headDist < 0.95;
    if (world) {
      // Ghost cars that obscure the player (head, hips, feet).
      for (const y of [1.6, 0.9, 0.2]) {
        collectOccludingVehicles(world, this.resolvedPos, this.scratch2.set(agent.pos.x, agent.pos.y + y, agent.pos.z), null, this.occludingVehicleIds);
      }
    }
    this.applyPose(this.resolvedPos, aim, this.pivot, dt, prevFrame !== 'foot');
    // Recoil kick: tilt the lens up, then let it settle (applied after lookAt, so it never accumulates).
    if (this.kickPitch > 1e-4) {
      this.camera.rotateX(this.kickPitch);
      this.kickPitch *= Math.exp(-14 * dt);
    }
  }

  /**
   * Driving, the chase camera follows the car on its own. Holding Alt frees it: the mouse swings it around the car,
   * and releasing Alt eases it back behind the car (#138). Call every tick with whether Alt is held.
   */
  public setVehicleFreeLook(held: boolean, dx: number, dy: number): void {
    this.carLookHeld = held;
    if (!held || (dx === 0 && dy === 0)) return;
    this.carLookYaw = Math.max(-Math.PI, Math.min(Math.PI, this.carLookYaw - dx * 0.0032));
    this.carLookPitch = Math.max(-0.3, Math.min(0.55, this.carLookPitch + dy * 0.0024));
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
        // Mount the lens ahead of the solid cabin and bumper, following the rendered body's pitch and roll.
        const length = VEHICLE_ARCHETYPES[localVehicle.archetype].length;
        this.driverBodyRotation.set(localVehicle.pitch, 0, localVehicle.roll);
        targetPos.set(0, 1.38, length * 0.5 + 0.5)
          .applyEuler(this.driverBodyRotation)
          .applyAxisAngle(THREE.Object3D.DEFAULT_UP, localVehicle.yaw)
          .add(localVehicle.pos);
        // Nosed into a wall or tailgating another car: the lens would sit inside it. Pull it back toward a
        // pivot over the hood (behind the bumper by more than the probe radius, so a wall touching the bumper
        // still registers) until it is clear.
        const world = this.collisionWorld;
        if (world) {
          const pivot = this.pivot
            .set(0, 1.38, length * 0.5 - 0.6)
            .applyEuler(this.driverBodyRotation)
            .applyAxisAngle(THREE.Object3D.DEFAULT_UP, localVehicle.yaw)
            .add(localVehicle.pos);
          const hit = castCameraBoom(world, pivot, targetPos);
          let frac = hit.len > 1e-3 ? Math.min(1, hit.dist / hit.len) : 1;
          const at = (f: number) => this.scratch.copy(pivot).lerp(targetPos, f);
          const insideCar = (f: number) => {
            const p = at(f);
            return vehicleClearanceY(world, p, localVehicle.id) > p.y;
          };
          if (frac > 0 && insideCar(frac)) {
            let lo = 0;
            let hi = frac;
            for (let i = 0; i < 10; i++) {
              const mid = (lo + hi) * 0.5;
              if (insideCar(mid)) hi = mid;
              else lo = mid;
            }
            frac = lo;
          }
          targetPos.copy(at(frac));
        }
        targetLook.set(targetPos.x + vFwdX * 16, targetPos.y - 0.28, targetPos.z + vFwdZ * 16);
        this.currentPos.copy(targetPos);
        this.currentLook.copy(targetLook);
        this.boomFrac = 1;
      } else {
        this.frameKind = 'chase';
        this.hidesLocalBody = false;
        // Chase preset: high and far enough that the car fills about the bottom quarter of the frame and the
        // lane, traffic and junction ahead read over its roof. As speed rises (relative to the car's own top
        // speed) the lens trails slightly further back and lower, the field of view widens a little and the aim
        // slides further up the road (look-ahead), the way a GTA chase camera behaves.
        const spec = VEHICLE_ARCHETYPES[localVehicle.archetype];
        const vehH = spec?.height ?? 1.5;
        const vehL = spec?.length ?? 4.6;
        const topSpeed = Math.max(12, (spec?.maxSpeed ?? 24) * 0.92);
        const speedTarget = Math.min(1, Math.max(0, (Math.abs(localVehicle.speed) - 3) / (topSpeed - 3)));
        this.chaseSpeedK = prevFrame === 'chase' ? this.chaseSpeedK + (speedTarget - this.chaseSpeedK) * (1 - Math.exp(-2.2 * dt)) : speedTarget;
        const sk = this.chaseSpeedK;
        const sk2 = sk * sk;
        // GTA-style: at speed the lens trails a little further back and settles slightly lower; no tuck-in.
        const dist = 3.6 + vehL * 0.95 + sk2 * 0.9;
        const height = vehH + 1.95 + vehL * 0.2 - sk2 * 0.35;
        const ahead = 12 + vehL * 0.6 + sk * 12;
        // Alt free-look (#138): once Alt is released the lens eases back behind the car.
        if (prevFrame !== 'chase') this.carLookYaw = this.carLookPitch = 0;
        if (!this.carLookHeld) {
          const back = 1 - Math.exp(-4 * dt);
          this.carLookYaw -= this.carLookYaw * back;
          this.carLookPitch -= this.carLookPitch * back;
        }
        const lookYaw = localVehicle.yaw + this.carLookYaw;
        const lFwdX = Math.sin(lookYaw);
        const lFwdZ = Math.cos(lookYaw);
        // looking off to the side, aim at the car rather than far up its road
        const lookAhead = ahead * (1 - 0.75 * Math.min(1, Math.abs(this.carLookYaw) / 0.6));
        const lookHeight = height + this.carLookPitch * dist;
        // Lean into turns: the lens swings out a little to the outside of the bend and rolls with it
        const yawRate = prevFrame === 'chase' && dt > 0 ? wrapAngle(localVehicle.yaw - this.lastChaseYaw) / dt : 0;
        this.lastChaseYaw = localVehicle.yaw;
        const leanTarget = Math.max(-1, Math.min(1, yawRate / 1.6)) * (0.35 + 0.65 * sk);
        this.chaseLean += (leanTarget - this.chaseLean) * (1 - Math.exp(-4 * dt));
        const sideX = Math.cos(lookYaw);
        const sideZ = -Math.sin(lookYaw);
        const swing = -this.chaseLean * 0.9; // trail to the outside of the bend
        targetPos.set(localVehicle.pos.x - lFwdX * dist + sideX * swing, localVehicle.pos.y + lookHeight, localVehicle.pos.z - lFwdZ * dist + sideZ * swing);
        targetLook.set(localVehicle.pos.x + lFwdX * lookAhead, localVehicle.pos.y - 0.5 + sk * 0.9, localVehicle.pos.z + lFwdZ * lookAhead);
        // Under a garage deck, a bridge or a bay roof: keep the lens below the ceiling over the car and over
        // where the lens is going, rather than letting it rise through the slab and lose the car (#30).
        let ceiling = Infinity;
        if (this.collisionWorld) {
          const above = localVehicle.pos.y + vehH * 0.5;
          ceiling = Math.min(ceilingAbove(this.collisionWorld, localVehicle.pos.x, localVehicle.pos.z, above), ceilingAbove(this.collisionWorld, targetPos.x, targetPos.z, above));
          const maxLensY = ceiling - CEILING_GAP;
          if (targetPos.y > maxLensY) {
            targetPos.y = Math.max(localVehicle.pos.y + vehH + 0.3, maxLensY);
            // a low lens looks down less steeply: aim a little higher so the road ahead stays in frame
            targetLook.y += 0.4;
          }
        }
        // A hard hit kicks the shake briefly.
        // GTA-style: a modest widening with speed and only a faint road shake (no hard FOV punch).
        this.fovTarget = BASE_FOV + sk2 * 6 + (localVehicle.boosting ? 4 : 0);
        const shakeTarget = 0.015 * sk2 * (localVehicle.grounded ? 1 : 0.3) + 0.16 * Math.min(1, localVehicle.impactFlash) + (localVehicle.boosting ? 0.03 : 0);
        this.shakeAmp += (shakeTarget - this.shakeAmp) * (1 - Math.exp(-(shakeTarget > this.shakeAmp ? 14 : 4) * dt));
        this.shakeTime += dt;
        // Teleports, respawns and resets snap instead of sweeping the lens across town.
        const smooth = prevFrame !== 'chase' || this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : 1 - Math.exp(-7.5 * dt);
        this.currentPos.lerp(targetPos, smooth);
        this.currentLook.lerp(targetLook, smooth);
        // Boom pivots just above the roof so a compressed camera rides over the car, never into it.
        this.pivot.set(localVehicle.pos.x, Math.min(localVehicle.pos.y + vehH + 0.9, ceiling - CEILING_GAP), localVehicle.pos.z);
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
      if (this.shakeAmp > 0.002) {
        // Layered sines (not random) so the shake is smooth and identical between live play and captures
        const t = this.shakeTime;
        const a = this.shakeAmp;
        // offset in the lens's own right/up axes so the horizon jitters, not the world
        this.camera.translateX((Math.sin(t * 23.1) * 0.6 + Math.sin(t * 37.7 + 1.3) * 0.4) * a);
        this.camera.translateY((Math.sin(t * 29.3 + 0.7) * 0.6 + Math.sin(t * 47.9 + 2.1) * 0.4) * a);
      }
      // Roll the horizon into the bend (a few degrees at most)
      if (Math.abs(this.chaseLean) > 1e-3) this.camera.rotateZ(-this.chaseLean * 0.05);
      return;
    }
    // Driver and first-person views cut directly to the new pose.
    this.fovTarget = BASE_FOV;
    this.presetBlend = 0;
    this.applyPose(this.currentPos, this.currentLook, this.currentPos, dt, false);
  }
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
