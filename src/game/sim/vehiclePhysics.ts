import type { CityConfig, PlayerInput, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { clamp, lerp, querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';

export interface VehicleCollisionEvent {
  attackerId: string;
  victimId: string;
  impactSpeed: number;
  midpoint: { x: number; y: number; z: number };
}

export interface StuntLandingEvent {
  vehicleId: string;
  distanceMeters: number;
  airTime: number;
  surfaceId: string;
  clearedCanal: boolean;
}

export interface VehicleStepCallbacks {
  onStuntLanding?: (ev: StuntLandingEvent) => void;
  onBarricadeSmash?: (vehicle: VehicleState, bridgeId: string) => void;
  onCanalSplash?: (vehicle: VehicleState) => void;
}

const GRAVITY = 22.0;

export function stepVehiclePhysics(
  v: VehicleState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'handbrake' | 'boost' | 'shiftUp' | 'shiftDown' | 'recover'>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  canFreeRecover = true,
  callbacks?: VehicleStepCallbacks
): void {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  v.impactFlash = Math.max(0, v.impactFlash - dt * 3.5);

  if (input.recover && canFreeRecover && !v.disabled) {
    recoverVehicle(v);
    return;
  }

  const fwdX = Math.sin(v.yaw);
  const fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);

  let fwdSpeed = v.vel.x * fwdX + v.vel.z * fwdZ;
  let latSpeed = v.vel.x * rightX + v.vel.z * rightZ;

  // Disabled vehicle coasts to a halt until repaired
  const effThrottle = v.disabled ? 0 : input.throttle;
  const effHandbrake = v.disabled ? true : input.handbrake;

  if (input.shiftUp && v.gear < 5) v.gear = v.gear === -1 ? 1 : v.gear + 1;
  else if (input.shiftDown && v.gear > -1) v.gear = v.gear === 1 ? -1 : v.gear - 1;

  const gearCaps = [0, spec.maxSpeed * 0.3, spec.maxSpeed * 0.5, spec.maxSpeed * 0.72, spec.maxSpeed * 0.9, spec.maxSpeed];
  if (fwdSpeed < -0.8 || (effThrottle < -0.2 && fwdSpeed < 0.8)) {
    v.gear = -1;
  } else {
    const absFwd = Math.max(0, fwdSpeed);
    let desired = 1;
    for (let g = 1; g <= 5; g++) {
      if (absFwd > gearCaps[g] - 2.0 && g < 5) desired = g + 1;
    }
    v.gear = Math.max(1, Math.min(5, desired));
  }

  const wantsBoost = !v.disabled && input.boost && v.boost > 4 && v.grounded && effThrottle > 0.1;
  v.boosting = wantsBoost;
  if (wantsBoost) v.boost = Math.max(0, v.boost - dt * 34);
  else v.boost = Math.min(100, v.boost + dt * (v.drifting ? 22 : 12));

  // Trunk cargo slightly weighs down vans/trucks (subtle authentic feel)
  const cargoWeightPenalty = 1 - Math.min(0.12, v.trunkSlots.length * 0.018);
  const healthFactor = v.disabled ? 0 : 0.72 + 0.28 * (v.health / v.maxHealth);
  const maxSpeed = (wantsBoost ? spec.boostSpeed : spec.maxSpeed) * healthFactor * cargoWeightPenalty;
  const reverseMax = 11.0;

  const targetSteer = clamp(input.steer, -1, 1);
  v.steerAngle = lerp(v.steerAngle, targetSteer, clamp(dt * 10, 0, 1));
  v.drifting = v.grounded && effHandbrake && Math.abs(fwdSpeed) > 6.5;

  if (v.grounded) {
    const accelForce = (wantsBoost ? spec.accelForce * 1.48 : spec.accelForce) * healthFactor * cargoWeightPenalty;
    const brakeForce = 25.0;

    if (effThrottle > 0.05) {
      if (fwdSpeed < -0.5) fwdSpeed += brakeForce * dt;
      else fwdSpeed += effThrottle * accelForce * (v.gear === 1 ? 1.22 : 1.0) * dt;
    } else if (effThrottle < -0.05) {
      if (fwdSpeed > 0.5) fwdSpeed -= brakeForce * dt;
      else fwdSpeed += effThrottle * 12.5 * dt;
    } else {
      const drag = Math.abs(fwdSpeed) < 0.4 ? 10 : 3.2;
      if (fwdSpeed > 0) fwdSpeed = Math.max(0, fwdSpeed - drag * dt);
      else if (fwdSpeed < 0) fwdSpeed = Math.min(0, fwdSpeed + drag * dt);
    }

    if (effHandbrake) fwdSpeed *= Math.max(0, 1 - dt * 1.6);
    fwdSpeed = clamp(fwdSpeed, -reverseMax, maxSpeed);

    const speedNorm = clamp(Math.abs(fwdSpeed) / 7.0, 0, 1);
    const highSpeedDamp = lerp(1.0, 0.65, clamp(Math.abs(fwdSpeed) / 32.0, 0, 1));
    const agility = v.archetype === 'coupe' ? 1.12 : v.archetype === 'van' || v.archetype === 'truck' ? 0.84 : 1.0;
    const driftTurnBoost = v.drifting ? 1.42 : 1.0;
    const turnDir = fwdSpeed >= -0.1 ? 1 : -1;
    v.yaw += -v.steerAngle * 2.4 * agility * speedNorm * highSpeedDamp * driftTurnBoost * turnDir * dt;

    const lateralGrip = v.drifting ? 2.1 : v.archetype === 'coupe' ? 11.2 : 9.4;
    latSpeed *= Math.exp(-lateralGrip * dt);

    const nFwdX = Math.sin(v.yaw);
    const nFwdZ = Math.cos(v.yaw);
    const nRightX = Math.cos(v.yaw);
    const nRightZ = -Math.sin(v.yaw);
    v.vel.x = nFwdX * fwdSpeed + nRightX * latSpeed;
    v.vel.z = nFwdZ * fwdSpeed + nRightZ * latSpeed;
  } else {
    v.yaw -= v.steerAngle * 0.4 * dt;
    v.vel.x *= Math.max(0, 1 - dt * 0.06);
    v.vel.z *= Math.max(0, 1 - dt * 0.06);
  }

  const prevY = v.pos.y;
  const prevZ = v.pos.z;
  v.pos.x += v.vel.x * dt;
  v.pos.z += v.vel.z * dt;

  // World bounds
  const limX = city.worldHalfX - 4;
  const limZ = city.worldHalfZ - 4;
  if (Math.abs(v.pos.x) > limX) {
    v.pos.x = clamp(v.pos.x, -limX, limX);
    v.vel.x *= -0.35;
  }
  if (Math.abs(v.pos.z) > limZ) {
    v.pos.z = clamp(v.pos.z, -limZ, limZ);
    v.vel.z *= -0.35;
  }

  const surf = querySupportSurface(city, v.pos.x, v.pos.z, v.pos.y);

  // Gravity & vertical dynamics
  v.vel.y -= GRAVITY * dt;
  v.pos.y += v.vel.y * dt;

  const wasGrounded = v.grounded;
  const onRampClimb = surf.isRamp && v.pos.y <= surf.y + 0.35 && (wasGrounded || v.vel.y <= 0.5);
  const onFlatTouch = !surf.isRamp && v.pos.y <= surf.y + 0.08 && v.vel.y <= 3.0;

  // Check Canal Water splash! Recover back to the launch shore (never let a short splash cheat across the canal!)
  if (surf.isWater && v.pos.y <= city.waterY + 0.35) {
    const midCanal = (city.canalMinZ + city.canalMaxZ) * 0.5;
    const refZ = v.lastLaunchPos ? v.lastLaunchPos.z : v.pos.z;
    const shoreZ = refZ < midCanal ? city.canalMinZ - 8 : city.canalMaxZ + 8;
    if (city.terrain) {
      v.pos = { ...v.lastSafePos, y: v.lastSafePos.y + 0.1 };
      v.yaw = v.lastSafeYaw;
    } else {
      v.pos = { x: v.pos.x, y: 0.1, z: shoreZ };
    }
    v.vel = { x: 0, y: 0, z: 0 };
    v.grounded = true;
    v.airTime = 0;
    v.lastLaunchPos = null;
    callbacks?.onCanalSplash?.(v);
    return;
  }

  if (onRampClimb || onFlatTouch) {
    const prevSurf = querySupportSurface(city, v.pos.x - v.vel.x * dt, v.pos.z - v.vel.z * dt, prevY);
    if (
      wasGrounded &&
      prevSurf.isRamp &&
      prevSurf.ramp &&
      (prevSurf.ramp.category === 'stunt' || prevSurf.ramp.category === 'canal_stunt') &&
      !surf.isRamp &&
      surf.y < prevY - 0.5
    ) {
      const ramp = prevSurf.ramp;
      const runSpeed = v.vel.x * ramp.dirX + v.vel.z * ramp.dirZ;
      if (runSpeed > 5.0) {
        const slopeRatio = (ramp.topY - ramp.baseY) / ramp.length;
        v.vel.y = Math.max(v.vel.y, runSpeed * slopeRatio * ramp.launchImpulse);
        v.pos.y = prevY + v.vel.y * dt;
        v.grounded = false;
        v.airTime = dt;
        v.lastLaunchPos = { x: v.pos.x, y: prevY, z: v.pos.z };
      }
    }

    if (onRampClimb || v.pos.y <= surf.y + 0.08) {
      if (!wasGrounded && v.airTime > 0.35 && v.lastLaunchPos && callbacks?.onStuntLanding) {
        const jumpDist = Math.hypot(v.pos.x - v.lastLaunchPos.x, v.pos.z - v.lastLaunchPos.z);
        const clearedCanal = v.lastLaunchPos.z <= city.canalMinZ + 2 && v.pos.z >= city.canalMaxZ - 2;
        if (jumpDist > 6.0) {
          callbacks.onStuntLanding({
            vehicleId: v.id,
            distanceMeters: jumpDist,
            airTime: v.airTime,
            surfaceId: surf.surfaceId,
            clearedCanal,
          });
        }
      }
      v.pos.y = surf.y;
      v.grounded = true;
      v.airTime = 0;
      v.lastLaunchPos = null;

      if (surf.isRamp && surf.ramp) {
        const alongVel = v.vel.x * surf.ramp.dirX + v.vel.z * surf.ramp.dirZ;
        const slopeRatio = (surf.ramp.topY - surf.ramp.baseY) / surf.ramp.length;
        v.vel.y =
          surf.ramp.category === 'stunt' || surf.ramp.category === 'canal_stunt'
            ? alongVel * slopeRatio
            : Math.min(2.2, alongVel * slopeRatio);
      } else {
        v.vel.y = 0;
      }

      const safeGround = city.terrain ? surf.surfaceId === 'ground' : v.pos.y <= 0.15;
      if (!surf.isRamp && !surf.isWater && safeGround) {
        v.lastSafePos = { x: v.pos.x, y: surf.y, z: v.pos.z };
        v.lastSafeYaw = v.yaw;
      }
    }
  } else {
    const prevSurf = querySupportSurface(city, v.pos.x - v.vel.x * dt, v.pos.z - v.vel.z * dt, prevY);
    if (
      wasGrounded &&
      prevSurf.isRamp &&
      prevSurf.ramp &&
      (prevSurf.ramp.category === 'garage' || prevSurf.ramp.category === 'return') &&
      !surf.isRamp &&
      Math.abs(surf.y - prevY) < 0.5
    ) {
      v.pos.y = surf.y;
      v.vel.y = 0;
      v.grounded = true;
      v.airTime = 0;
    } else {
      if (wasGrounded) {
        if (
          prevSurf.isRamp &&
          prevSurf.ramp &&
          (prevSurf.ramp.category === 'stunt' || prevSurf.ramp.category === 'canal_stunt')
        ) {
          const ramp = prevSurf.ramp;
          const runSpeed = v.vel.x * ramp.dirX + v.vel.z * ramp.dirZ;
          if (runSpeed > 4.0) {
            const slopeRatio = (ramp.topY - ramp.baseY) / ramp.length;
            v.vel.y = Math.max(v.vel.y, runSpeed * slopeRatio * ramp.launchImpulse);
          }
        }
        v.lastLaunchPos = { x: v.pos.x, y: prevY, z: prevZ };
      }
      v.grounded = false;
      v.airTime += dt;
    }
  }

  // Horizontal solid wall/building/pillar/barricade collisions
  const col = resolveHorizontalCollisions(v.pos, spec.radius, spec.height, colliders);
  if (col.hit) {
    const vn = v.vel.x * col.normalX + v.vel.z * col.normalZ;
    // Armored Ram Bumper on Van/Truck can punch straight through a Bridge Roadblock Barricade at speed!
    if (col.hitBarricadeBridgeId && v.hasRamBumper && Math.abs(v.speed) > 12.0 && callbacks?.onBarricadeSmash) {
      v.health = Math.max(15, v.health - 42);
      v.vel.x *= 0.68;
      v.vel.z *= 0.68;
      v.impactFlash = 1.0;
      callbacks.onBarricadeSmash(v, col.hitBarricadeBridgeId);
    } else if (vn < 0) {
      const impact = -vn;
      v.vel.x -= col.normalX * vn * 1.3;
      v.vel.z -= col.normalZ * vn * 1.3;
      v.vel.x *= 0.85;
      v.vel.z *= 0.85;
      if (impact > 10.0) {
        v.health = Math.max(0, v.health - (impact - 9.0) * 1.3);
        v.impactFlash = 1.0;
        if (v.health <= 0) v.disabled = true;
      }
    }
  }

  const horizSpeed = Math.hypot(v.vel.x, v.vel.z);
  const signedFwd = v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw);
  v.speed = signedFwd;
  v.wheelSpin += (signedFwd / 0.38) * dt;

  const gearCap = v.gear === -1 ? reverseMax : gearCaps[clamp(v.gear, 1, 5)];
  const prevGearCap = v.gear <= 1 ? 0 : gearCaps[v.gear - 1] * 0.6;
  v.rpm = clamp((horizSpeed - prevGearCap) / Math.max(3, gearCap - prevGearCap), 0.15, 1.0);

  let targetPitch = 0;
  if (v.grounded && surf.isRamp && surf.ramp) {
    const facingDot = Math.sin(v.yaw) * surf.ramp.dirX + Math.cos(v.yaw) * surf.ramp.dirZ;
    const slopeAngle = Math.atan2(surf.ramp.topY - surf.ramp.baseY, surf.ramp.length);
    targetPitch = -slopeAngle * facingDot;
  } else if (!v.grounded) {
    targetPitch = clamp(-v.vel.y * 0.03, -0.35, 0.35);
  } else {
    targetPitch = -effThrottle * 0.038;
  }
  v.pitch = lerp(v.pitch, targetPitch, clamp(dt * 9, 0, 1));

  // Heavier 1980s suspension roll on sedans/vans/trucks
  const rollWeight = v.archetype === 'van' || v.archetype === 'truck' ? 0.14 : 0.1;
  const targetRoll = v.grounded
    ? clamp(v.steerAngle * (signedFwd / 22) * (v.drifting ? rollWeight * 1.6 : rollWeight), -0.2, 0.2)
    : 0;
  v.roll = lerp(v.roll, targetRoll, clamp(dt * 10, 0, 1));

  if (v.pos.y < -6) recoverVehicle(v);
}

export function resolveVehicleToVehicleCollisions(vehicles: VehicleState[]): VehicleCollisionEvent[] {
  const events: VehicleCollisionEvent[] = [];

  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      if (Math.abs(a.pos.y - b.pos.y) > 2.2) continue;

      const specA = VEHICLE_ARCHETYPES[a.archetype];
      const specB = VEHICLE_ARCHETYPES[b.archetype];
      const minDist = (specA.radius + specB.radius) * 1.01;

      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minDist && dist > 1e-4) {
        const nx = dx / dist;
        const nz = dz / dist;
        const totalMass = specA.mass + specB.mass;
        const ratioA = specB.mass / totalMass;
        const ratioB = specA.mass / totalMass;
        const overlap = minDist - dist;

        a.pos.x -= nx * overlap * ratioA;
        a.pos.z -= nz * overlap * ratioA;
        b.pos.x += nx * overlap * ratioB;
        b.pos.z += nz * overlap * ratioB;

        const rvx = b.vel.x - a.vel.x;
        const rvz = b.vel.z - a.vel.z;
        const relNormal = rvx * nx + rvz * nz;

        if (relNormal < 0) {
          const impulse = -relNormal * 1.1;
          a.vel.x -= nx * impulse * ratioA;
          a.vel.z -= nz * impulse * ratioA;
          b.vel.x += nx * impulse * ratioB;
          b.vel.z += nz * impulse * ratioB;

          const impactSpeed = -relNormal;
          if (impactSpeed > 4.5) {
            const speedA = Math.hypot(a.vel.x, a.vel.z) * specA.mass;
            const speedB = Math.hypot(b.vel.x, b.vel.z) * specB.mass;
            const attacker = speedA >= speedB ? a : b;
            const victim = attacker === a ? b : a;
            const dmg = clamp((impactSpeed - 4.0) * 2.1, 4, 38);
            victim.health = Math.max(0, victim.health - dmg);
            attacker.health = Math.max(10, attacker.health - dmg * (attacker.hasRamBumper ? 0.15 : 0.35));
            if (victim.health <= 0) victim.disabled = true;
            victim.impactFlash = 1.0;
            attacker.impactFlash = 0.6;
            events.push({
              attackerId: attacker.id,
              victimId: victim.id,
              impactSpeed,
              midpoint: { x: (a.pos.x + b.pos.x) * 0.5, y: (a.pos.y + b.pos.y) * 0.5 + 0.7, z: (a.pos.z + b.pos.z) * 0.5 },
            });
          }
        }
      }
    }
  }
  return events;
}

export function recoverVehicle(v: VehicleState): void {
  v.pos = { x: v.lastSafePos.x, y: v.lastSafePos.y + 0.05, z: v.lastSafePos.z };
  v.yaw = v.lastSafeYaw;
  v.vel = { x: 0, y: 0, z: 0 };
  v.pitch = 0;
  v.roll = 0;
  v.speed = 0;
  v.grounded = true;
  v.airTime = 0;
}
