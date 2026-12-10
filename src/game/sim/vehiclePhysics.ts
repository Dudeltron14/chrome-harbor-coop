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

/** Real gravity (#135, was 22): GTA-style hang time off ramps and crests. */
const GRAVITY = 9.8;
/** A grounded car follows a surface that drops away by up to this much in one step (kerbs, deck seams)... */
const STEP_DOWN = 0.35;
/**
 * Crest take-off (#135): at a ramp's lip or a crest the suspension soaks up this much of the upward speed the
 * ground would throw the car with (m/s), so ordinary garage ramps and hills keep it planted. Beyond that, only
 * CREST_RETAIN of the excess becomes air: launches come from a steep take-off angle and speed together.
 */
const CREST_ABSORB = 5.0;
const CREST_RETAIN = 0.5;
/** Suspension thump on landing: spring rate and damping (one visible bounce). */
const SUSP_K = 190;
const SUSP_D = 10;

export function stepVehiclePhysics(
  v: VehicleState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'recover'>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  canFreeRecover = true,
  callbacks?: VehicleStepCallbacks
): void {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  v.impactFlash = Math.max(0, v.impactFlash - dt * 3.5);
  // Landing thump: the body sinks on its springs and bounces back once (visual only).
  v.suspensionVel += (-SUSP_K * v.suspension - SUSP_D * v.suspensionVel) * dt;
  v.suspension = clamp(v.suspension + v.suspensionVel * dt, -0.12, 0.3);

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

  // Trunk cargo slightly weighs down vans/trucks (subtle authentic feel)
  const cargoWeightPenalty = 1 - Math.min(0.12, v.trunkSlots.length * 0.018);
  const healthFactor = v.disabled ? 0 : 0.72 + 0.28 * (v.health / v.maxHealth);
  const maxSpeed = spec.maxSpeed * healthFactor * cargoWeightPenalty;
  const reverseMax = 11.0;

  const targetSteer = clamp(input.steer, -1, 1);
  v.steerAngle = lerp(v.steerAngle, targetSteer, clamp(dt * 10, 0, 1));
  v.drifting = v.grounded && effHandbrake && Math.abs(fwdSpeed) > 6.5;

  if (v.grounded) {
    const accelForce = spec.accelForce * healthFactor * cargoWeightPenalty;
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
    v.airTilt = 0;
  } else {
    // Modest air control (#135): A/D turns a little, W/S tips the nose down/up. The car still lands on its wheels.
    v.yaw -= v.steerAngle * 0.55 * dt;
    // gentle and capped, so simply holding W through a jump only dips the nose a little
    v.airTilt = clamp(v.airTilt + effThrottle * 0.7 * dt, -0.35, 0.4);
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

  // Real gravity (#135). A grounded car rides its surface at the surface's own climb rate, so where the surface
  // falls away faster than gravity can pull the car down (a ramp's lip, a crest, a downhill break-over) it
  // keeps its momentum and leaves the ground. Slow cars barely hop; fast ones fly.
  v.vel.y -= GRAVITY * dt;
  v.pos.y += v.vel.y * dt;

  const wasGrounded = v.grounded;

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

  // The surface's climb rate under the car: velocity along the surface. A stunt ramp adds its kicker.
  const n = surf.normal;
  let groundVy = n.y > 0.2 ? -(n.x * v.vel.x + n.z * v.vel.z) / n.y : 0;
  if (surf.isRamp && surf.ramp && (surf.ramp.category === 'stunt' || surf.ramp.category === 'canal_stunt')) groundVy *= surf.ramp.launchImpulse;
  const above = v.pos.y - surf.y;
  // how much faster the car is rising than the surface under it (positive at a lip or crest)
  const excess = v.vel.y - groundVy;
  const contact = wasGrounded
    ? above <= 0 || (above < STEP_DOWN && excess <= CREST_ABSORB)
    : above <= 0 && v.vel.y <= groundVy + 3.0;
  // leaving a lip or crest (or a ramp's end over a drop): the suspension has soaked up the first CREST_ABSORB of it
  if (wasGrounded && !contact && excess > 0) {
    v.vel.y = groundVy + Math.max(0, excess - CREST_ABSORB) * CREST_RETAIN;
    // take off from the top of the lip (a deck edge can sit a few cm above a ramp's last step)
    v.pos.y = Math.max(prevY, surf.y) + v.vel.y * dt;
  }

  if (contact) {
    if (!wasGrounded) {
      if (v.airTime > 0.35 && v.lastLaunchPos && callbacks?.onStuntLanding) {
        const jumpDist = Math.hypot(v.pos.x - v.lastLaunchPos.x, v.pos.z - v.lastLaunchPos.z);
        const clearedCanal = v.lastLaunchPos.z <= city.canalMinZ + 2 && v.pos.z >= city.canalMaxZ - 2;
        if (jumpDist > 6.0) {
          callbacks.onStuntLanding({ vehicleId: v.id, distanceMeters: jumpDist, airTime: v.airTime, surfaceId: surf.surfaceId, clearedCanal });
        }
      }
      landVehicle(v, v.vel.y - groundVy);
    }
    v.pos.y = surf.y;
    v.vel.y = groundVy;
    v.grounded = true;
    v.airTime = 0;
    v.lastLaunchPos = null;
    const safeGround = city.terrain ? surf.surfaceId === 'ground' : v.pos.y <= 0.15;
    if (!surf.isRamp && !surf.isWater && safeGround) {
      v.lastSafePos = { x: v.pos.x, y: surf.y, z: v.pos.z };
      v.lastSafeYaw = v.yaw;
    }
  } else {
    if (wasGrounded) v.lastLaunchPos = { x: v.pos.x, y: prevY, z: prevZ };
    v.grounded = false;
    v.airTime += dt;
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
    // nose follows the flight path, plus the player's W/S tilt
    targetPitch = clamp(Math.atan2(-v.vel.y, Math.max(6, horizSpeed)) * 0.85 + v.airTilt, -0.6, 0.8);
  } else {
    targetPitch = -effThrottle * 0.038;
  }
  // In the air the body has rotational inertia: it leaves a ramp still nose-up at the ramp's angle and only slowly
  // rotates through the arc to nose-down for the landing, rather than snapping level at take-off (#135).
  v.pitch = lerp(v.pitch, targetPitch, clamp(dt * (v.grounded ? 9 : 1.7), 0, 1));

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
  v.airTilt = 0;
  v.suspension = 0;
  v.suspensionVel = 0;
}

/**
 * Touchdown (#135): the suspension takes the hit and bounces once, the car keeps most of its speed, and only a
 * very hard nose-down landing costs health. `relVy` is the car's vertical speed into the surface (negative).
 */
function landVehicle(v: VehicleState, relVy: number): void {
  const hit = Math.max(0, -relVy);
  if (hit < 1.2) {
    v.airTilt = 0;
    return;
  }
  v.suspensionVel = Math.max(v.suspensionVel, Math.min(4.2, hit * 0.38));
  const scrub = 1 - Math.min(0.12, hit * 0.008);
  v.vel.x *= scrub;
  v.vel.z *= scrub;
  // only a very hard landing with the nose deliberately tipped down hurts
  if (hit > 13 && v.airTilt > 0.3) {
    v.health = Math.max(0, v.health - (hit - 11) * 4);
    v.impactFlash = 1.0;
    if (v.health <= 0) v.disabled = true;
  }
  v.airTilt = 0;
}
