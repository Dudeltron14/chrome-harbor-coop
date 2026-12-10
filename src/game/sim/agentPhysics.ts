import type { AgentState, CityConfig, ItemEntity, PlayerInput, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  clamp,
  distXZ,
  getContainingInteriorBuilding,
  querySupportSurface,
  resolveHorizontalCollisions,
  type SolidBox,
} from './math';

const AGENT_RADIUS = 0.48;
const AGENT_HEIGHT = 1.75;
const WALK_SPEED = 5.4;
const SPRINT_SPEED = 8.6;
/** Walking speed multiplier while aiming (no sprinting) */
const AIM_SPEED_K = 0.55;
const GRAVITY = 22.0;
/** Take-off speed (m/s): about a 1.1 m hop, enough for a kerb, crate or low wall */
const JUMP_SPEED = 7.0;
/** Ground acceleration toward the wanted velocity, speeding up and slowing down (m/s^2) */
const GROUND_ACCEL = 42;
const GROUND_DECEL = 60;
/** Steering in the air is weak: you commit to a jump */
const AIR_ACCEL = 9;
/** Mouse-look sensitivity (radians per pixel). The renderer uses the same values to preview un-simulated look. */
export const LOOK_SENS_X = 0.0026;
export const LOOK_SENS_Y = 0.0024;
export const PITCH_LIMIT = 0.65;

/**
 * WASD + mouse-look on-foot locomotion: W/S walk forward/back, A/D strafe left/right relative to where the
 * player faces (the mouse turns), Shift sprints, Space jumps, holding aim slows the walk. Speed ramps up and
 * down quickly instead of snapping. Also tracks whether the agent is inside one of the 5 Walkable Hero
 * Interiors for the First-Person camera mode.
 */
export function stepAgentOnFoot(
  agent: AgentState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'strafe' | 'lookDeltaX' | 'lookDeltaY' | 'sprint'> & Partial<Pick<PlayerInput, 'jump' | 'aim'>>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  carryWeightPenalty = 1.0
): void {
  if (!agent.alive) return;

  // Mouse look (if pointer locked / dragging) + keyboard turn fallback (steer without strafe, e.g. the harness)
  if (Math.abs(input.lookDeltaX) > 1e-4 || Math.abs(input.lookDeltaY) > 1e-4) {
    agent.yaw -= input.lookDeltaX * LOOK_SENS_X;
    agent.pitch = clamp(agent.pitch - input.lookDeltaY * LOOK_SENS_Y, -PITCH_LIMIT, PITCH_LIMIT);
  } else if (Math.abs(input.strafe) < 0.05 && Math.abs(input.steer) > 0.05) {
    agent.yaw -= input.steer * 2.5 * dt;
  }

  agent.aiming = Boolean(input.aim);
  const grounded = agent.grounded ?? true;
  const baseSpeed = agent.aiming ? WALK_SPEED * AIM_SPEED_K : input.sprint ? SPRINT_SPEED : WALK_SPEED;
  const speed = baseSpeed * carryWeightPenalty;
  const fwdInput = clamp(input.throttle, -0.8, 1.0);
  const strafeInput = clamp(input.strafe, -1.0, 1.0);

  // Facing and the player's right-hand side. Forward is (sin yaw, cos yaw); with +Y up, the right-hand side
  // of that is (-cos yaw, sin yaw), so D (+strafe) steps to the right on screen.
  const fwdX = Math.sin(agent.yaw);
  const fwdZ = Math.cos(agent.yaw);
  const rightX = -Math.cos(agent.yaw);
  const rightZ = Math.sin(agent.yaw);

  let wx = fwdX * fwdInput + rightX * strafeInput;
  let wz = fwdZ * fwdInput + rightZ * strafeInput;
  const len = Math.hypot(wx, wz);
  if (len > 1) {
    wx /= len;
    wz /= len;
  }
  wx *= speed;
  wz *= speed;

  // Ease the horizontal velocity toward the wanted one (snappy, but no instant stop/start).
  const dvx = wx - agent.vel.x;
  const dvz = wz - agent.vel.z;
  const dv = Math.hypot(dvx, dvz);
  const speeding = wx * agent.vel.x + wz * agent.vel.z > 0 && Math.hypot(wx, wz) >= Math.hypot(agent.vel.x, agent.vel.z);
  const accel = grounded ? (speeding ? GROUND_ACCEL : GROUND_DECEL) : AIR_ACCEL;
  if (dv > 1e-6) {
    const k = Math.min(1, (accel * dt) / dv);
    agent.vel.x += dvx * k;
    agent.vel.z += dvz * k;
  }

  if (input.jump && grounded) {
    agent.vel.y = JUMP_SPEED;
    agent.grounded = false;
  }

  const previousX = agent.pos.x;
  const previousZ = agent.pos.z;
  agent.pos.x += agent.vel.x * dt;
  agent.pos.z += agent.vel.z * dt;

  agent.pos.x = clamp(agent.pos.x, -(city.worldHalfX - 3), city.worldHalfX - 3);
  agent.pos.z = clamp(agent.pos.z, -(city.worldHalfZ - 3), city.worldHalfZ - 3);

  const surf = querySupportSurface(city, agent.pos.x, agent.pos.z, agent.pos.y);
  if (surf.isWater) {
    if (city.terrain) {
      const previous = querySupportSurface(city, previousX, previousZ, agent.pos.y);
      agent.pos.x = previousX;
      agent.pos.z = previousZ;
      if (!previous.isWater) agent.pos.y = previous.y;
      agent.vel.x = 0;
      agent.vel.z = 0;
    } else {
      const shoreZ = agent.pos.z < (city.canalMinZ + city.canalMaxZ) * 0.5 ? city.canalMinZ - 1.5 : city.canalMaxZ + 1.5;
      agent.pos.z = shoreZ;
      agent.pos.y = 0;
    }
    agent.vel.y = 0;
    agent.grounded = true;
  } else {
    agent.vel.y -= GRAVITY * dt;
    agent.pos.y += agent.vel.y * dt;
    if (agent.pos.y <= surf.y + 0.05 && agent.vel.y <= 0) {
      agent.pos.y = surf.y;
      agent.vel.y = 0;
      agent.grounded = true;
    } else {
      agent.grounded = false;
    }
  }

  if (agent.grounded) agent.lastGroundY = agent.pos.y;
  const before = { x: agent.pos.x, z: agent.pos.z };
  // Walls are judged from the take-off height while airborne: a jump never clears anything (a bridge
  // barricade, a rail, a wall) that the player couldn't have stepped onto from where they jumped, and so
  // never lands them inside a box.
  const probe = { x: agent.pos.x, y: Math.min(agent.pos.y, agent.lastGroundY ?? agent.pos.y), z: agent.pos.z };
  resolveHorizontalCollisions(probe, AGENT_RADIUS, AGENT_HEIGHT, colliders);
  agent.pos.x = probe.x;
  agent.pos.z = probe.z;
  // Pushed back by a wall: drop the velocity into it so the player slides along instead of sticking.
  const px = agent.pos.x - before.x;
  const pz = agent.pos.z - before.z;
  const push = Math.hypot(px, pz);
  if (push > 1e-5) {
    const nx = px / push;
    const nz = pz / push;
    const into = agent.vel.x * nx + agent.vel.z * nz;
    if (into < 0) {
      agent.vel.x -= into * nx;
      agent.vel.z -= into * nz;
    }
  }

  // Detect if agent stepped inside any of the 5 Walkable Hero Interiors
  const inside = getContainingInteriorBuilding(city, agent.pos);
  agent.insideBuildingId = inside ? inside.id : null;

  const horiz = Math.hypot(agent.vel.x, agent.vel.z);
  if (horiz > 0.3 && agent.grounded) agent.walkPhase += horiz * dt * 2.2;
}

/**
 * Keeps an on-foot agent outside every car body (oriented footprint inflated by the body radius): walking
 * into a van slides you along its side instead of through it, so you stand at the bumper, not inside it.
 * Agents standing on a roof (above the body) are left alone.
 */
export function pushAgentOutOfVehicles(agent: AgentState, vehicles: readonly VehicleState[]): void {
  if (agent.vehicleId || !agent.alive) return;
  const r = AGENT_RADIUS * 0.75;
  for (const v of vehicles) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    if (!spec) continue;
    const dx = agent.pos.x - v.pos.x;
    const dz = agent.pos.z - v.pos.z;
    if (dx * dx + dz * dz > 36) continue;
    if (agent.pos.y > v.pos.y + spec.height - 0.2 || agent.pos.y + AGENT_HEIGHT < v.pos.y) continue;
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);
    const lx = dx * rx + dz * rz;
    const lz = dx * fx + dz * fz;
    const penX = spec.width * 0.5 + r - Math.abs(lx);
    const penZ = spec.length * 0.5 + r - Math.abs(lz);
    if (penX <= 0 || penZ <= 0) continue;
    // Shortest way out: across the side or past the bumper.
    if (penX < penZ) {
      const s = lx >= 0 ? 1 : -1;
      agent.pos.x += rx * penX * s;
      agent.pos.z += rz * penX * s;
    } else {
      const s = lz >= 0 ? 1 : -1;
      agent.pos.x += fx * penZ * s;
      agent.pos.z += fz * penZ * s;
    }
  }
}

/**
 * Returns the nearest vehicle whose rear bumper is within 2.9m of an on-foot agent (for hinged trunk loading!).
 */
export function findNearestVehicleRearTrunk(agent: AgentState, vehicles: VehicleState[]): VehicleState | null {
  if (agent.vehicleId) return null;
  let best: VehicleState | null = null;
  let bestD = 3.0;
  for (const v of vehicles) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    const rearX = v.pos.x - Math.sin(v.yaw) * (spec.length * 0.5 + 0.55);
    const rearZ = v.pos.z - Math.cos(v.yaw) * (spec.length * 0.5 + 0.55);
    const d = Math.hypot(agent.pos.x - rearX, agent.pos.z - rearZ);
    if (d < bestD && Math.abs(agent.pos.y - v.pos.y) < 1.8) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

export function tryToggleEnterExitVehicle(
  agent: AgentState,
  vehicles: VehicleState[],
  items: ItemEntity[] = []
): { action: 'entered' | 'exited' | 'locked' | 'impounded' | 'bulk' | 'none'; vehicle?: VehicleState; item?: ItemEntity } {
  if (agent.vehicleId) {
    const v = vehicles.find((c) => c.id === agent.vehicleId);
    if (v) {
      v.driverId = null;
      const sideX = Math.cos(v.yaw);
      const sideZ = -Math.sin(v.yaw);
      agent.pos = { x: v.pos.x - sideX * 2.2, y: v.pos.y, z: v.pos.z - sideZ * 2.2 };
      agent.vel = { x: 0, y: 0, z: 0 };
      agent.yaw = v.yaw;
      agent.pitch = 0;
      agent.grounded = true;
      agent.aiming = false;
      agent.vehicleId = null;
      return { action: 'exited', vehicle: v };
    }
    agent.vehicleId = null;
    return { action: 'exited' };
  }

  let best: VehicleState | null = null;
  let bestDist = 4.4;
  for (const v of vehicles) {
    if (v.driverId) continue;
    const d = distXZ(agent.pos, v.pos);
    if (d < bestDist && Math.abs(agent.pos.y - v.pos.y) < 2.2) {
      bestDist = d;
      best = v;
    }
  }

  if (!best) return { action: 'none' };
  if (best.impounded) return { action: 'impounded', vehicle: best };
  if (best.locked && best.ownerId && best.ownerId !== agent.id) {
    return { action: 'locked', vehicle: best };
  }
  // Bulk freight never rides in the cabin: it has to go in a van or truck trunk
  const bulk = items.find((it) => it.category === 'bulk' && agent.slots.includes(it.id));
  if (bulk) return { action: 'bulk', vehicle: best, item: bulk };

  best.driverId = agent.id;
  if (!best.ownerId) best.ownerId = agent.id;
  agent.vehicleId = best.id;
  agent.insideBuildingId = null;
  agent.pos = { ...best.pos };
  agent.yaw = best.yaw;
  return { action: 'entered', vehicle: best };
}
