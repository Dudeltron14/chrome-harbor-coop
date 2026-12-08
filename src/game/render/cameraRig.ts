import * as THREE from 'three';
import type { AgentState, DebugAngleId, DebugTargetId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { castCameraBoom, collectOccludingVehicles, vehicleClearanceY, type CameraCollisionWorld } from './cameraCollision';

export type PlayCameraMode = 'chase' | 'driver';

/** Extra boom heights tried, lowest first, to look over a blocking car, crate stack or rail. */
const FOOT_RAISE_STEPS = [0, 0.9, 1.8, 2.7] as const;
const CHASE_RAISE_STEPS = [0, 1.3, 2.6] as const;
/** Camera targets further than this (squared metres) from the lens snap instead of easing. */
const SNAP_DIST_SQ = 28 * 28;
/** How far right of the head the on-foot boom pivots (over-the-shoulder framing). */
const SHOULDER_OFFSET = 0.6;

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
  private frameKind: 'none' | 'chase' | 'driver' | 'foot' | 'fps' = 'none';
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
  private resolveBoom(ignoreVehicleId: string | null, minDist: number, raiseSteps: readonly number[], dt: number, continuous: boolean): number {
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
    const needLift = Math.max(0, vehicleClearanceY(world, this.resolvedPos, ignoreVehicleId, this.occludingVehicleIds) - this.resolvedPos.y);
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
        const dist = 4.9 + vehL * 0.95 + speedPull;
        const height = 2.0 + vehH * 1.2 + speedPull * 0.3;
        targetPos.set(localVehicle.pos.x - vFwdX * dist, localVehicle.pos.y + height, localVehicle.pos.z - vFwdZ * dist);
        targetLook.set(localVehicle.pos.x + vFwdX * 11, localVehicle.pos.y + vehH * 0.5, localVehicle.pos.z + vFwdZ * 11);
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
      // Over-the-shoulder Mouse-Look Outdoor On-Foot Camera
      this.frameKind = 'foot';
      this.isFirstPersonInterior = false;
      const rightX = Math.cos(localAgent.yaw);
      const rightZ = -Math.sin(localAgent.yaw);
      targetPos.set(
        localAgent.pos.x - fwdX * 4.6 + rightX * 0.7,
        localAgent.pos.y + 2.55 - localAgent.pitch * 1.4,
        localAgent.pos.z - fwdZ * 4.6 + rightZ * 0.7
      );
      targetLook.set(
        localAgent.pos.x + fwdX * 6.0 + rightX * 0.35,
        localAgent.pos.y + 1.35 + Math.sin(localAgent.pitch) * 5.0,
        localAgent.pos.z + fwdZ * 6.0 + rightZ * 0.35
      );
      const smooth = this.currentPos.distanceToSquared(targetPos) > SNAP_DIST_SQ ? 1 : 1 - Math.exp(-12 * dt);
      this.currentPos.lerp(targetPos, smooth);
      this.currentLook.lerp(targetLook, smooth);
      // Boom pivots over the right shoulder: any wall or ledge between shoulder and lens pulls the camera
      // in, and a squeezed camera still frames the player left of centre instead of filling the screen.
      this.pivot.set(localAgent.pos.x, localAgent.pos.y + 1.65, localAgent.pos.z);
      if (this.collisionWorld) {
        this.scratch.set(this.pivot.x + rightX * SHOULDER_OFFSET, this.pivot.y, this.pivot.z + rightZ * SHOULDER_OFFSET);
        const side = castCameraBoom(this.collisionWorld, this.pivot, this.scratch);
        const sideFrac = side.len > 1e-3 ? Math.max(0, (side.dist - 0.05) / side.len) : 0;
        this.pivot.lerp(this.scratch, Math.min(1, sideFrac));
      }
      const boomDist = this.resolveBoom(null, 0.55, FOOT_RAISE_STEPS, dt, prevFrame === 'foot');
      // A squeezed boom climbs a little so the lens looks over the head rather than into the back of it.
      if (this.collisionWorld && this.boomFrac < 0.95) {
        this.scratch.copy(this.resolvedPos);
        this.scratch.y += (1 - this.boomFrac) * 0.85;
        const up = castCameraBoom(this.collisionWorld, this.resolvedPos, this.scratch);
        this.resolvedPos.y += up.len > 1e-3 ? (this.scratch.y - this.resolvedPos.y) * (up.dist / up.len) : 0;
      }
      // Squeezed tight against a wall: drop the body so the lens never sits inside the jacket.
      this.hidesLocalBody = boomDist < 0.95;
      if (this.collisionWorld) {
        // Ghost any car that hides the player's head and shoulders (trunk loading, pickups); a bumper that
        // only covers the legs stays solid so the van still reads as a van.
        this.scratch.set(localAgent.pos.x, localAgent.pos.y + 1.5, localAgent.pos.z);
        collectOccludingVehicles(this.collisionWorld, this.resolvedPos, this.scratch, null, this.occludingVehicleIds);
      }
      this.camera.position.copy(this.resolvedPos);
      this.camera.lookAt(this.currentLook);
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
