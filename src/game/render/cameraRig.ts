import * as THREE from 'three';
import type { AgentState, DebugAngleId, DebugTargetId, VehicleState } from '../data/types';

export type PlayCameraMode = 'chase' | 'driver';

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

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.18, 680);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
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
    if (this.freePose) {
      this.isFirstPersonInterior = false;
      this.camera.fov = this.freePose.fov ?? 62;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.freePose.pos);
      this.camera.lookAt(this.freePose.lookAt);
      return;
    }
    if (this.debugPreset) {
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

    if (localVehicle) {
      this.isFirstPersonInterior = false;
      if (this.playMode === 'driver') {
        targetPos.set(localVehicle.pos.x + fwdX * 0.45, localVehicle.pos.y + 1.38, localVehicle.pos.z + fwdZ * 0.45);
        targetLook.set(localVehicle.pos.x + fwdX * 16, localVehicle.pos.y + 1.1, localVehicle.pos.z + fwdZ * 16);
        this.currentPos.copy(targetPos);
        this.currentLook.copy(targetLook);
      } else {
        const speedPull = Math.min(2.8, Math.abs(localVehicle.speed) * 0.08);
        const dist = 8.4 + speedPull;
        const height = 3.5 + speedPull * 0.22;
        targetPos.set(localVehicle.pos.x - fwdX * dist, localVehicle.pos.y + height, localVehicle.pos.z - fwdZ * dist);
        targetLook.set(localVehicle.pos.x + fwdX * 5.0, localVehicle.pos.y + 1.25, localVehicle.pos.z + fwdZ * 5.0);
        const smooth = 1 - Math.exp(-8.5 * dt);
        this.currentPos.lerp(targetPos, smooth);
        this.currentLook.lerp(targetLook, smooth);
      }
    } else if (localAgent.insideBuildingId !== null || this.playMode === 'driver') {
      // Crisp First-Person Interior / Aim Camera (zero wall/roof clipping!)
      this.isFirstPersonInterior = true;
      const eyeY = localAgent.pos.y + 1.56;
      const cosP = Math.cos(localAgent.pitch);
      const sinP = Math.sin(localAgent.pitch);
      targetPos.set(localAgent.pos.x, eyeY, localAgent.pos.z);
      targetLook.set(localAgent.pos.x + fwdX * cosP * 10, eyeY + sinP * 10, localAgent.pos.z + fwdZ * cosP * 10);
      this.currentPos.copy(targetPos);
      this.currentLook.copy(targetLook);
    } else {
      // Over-the-shoulder Mouse-Look Outdoor On-Foot Camera
      this.isFirstPersonInterior = false;
      const rightX = Math.cos(localAgent.yaw);
      const rightZ = -Math.sin(localAgent.yaw);
      targetPos.set(
        localAgent.pos.x - fwdX * 4.2 + rightX * 0.65,
        localAgent.pos.y + 2.35 - localAgent.pitch * 1.4,
        localAgent.pos.z - fwdZ * 4.2 + rightZ * 0.65
      );
      targetLook.set(
        localAgent.pos.x + fwdX * 6.0,
        localAgent.pos.y + 1.45 + Math.sin(localAgent.pitch) * 5.0,
        localAgent.pos.z + fwdZ * 6.0
      );
      const smooth = 1 - Math.exp(-12 * dt);
      this.currentPos.lerp(targetPos, smooth);
      this.currentLook.lerp(targetLook, smooth);
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }
}
