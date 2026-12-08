import type { AgentState, CityConfig, PlayerInput, VehicleState } from '../data/types';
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
const GRAVITY = 22.0;

/**
 * True WASD + Mouse-Look on-foot locomotion (with keyboard turn fallback when pointer isn't locked).
 * Tracks whether the agent is inside one of the 5 Walkable Hero Interiors for crisp First-Person camera mode.
 */
export function stepAgentOnFoot(
  agent: AgentState,
  input: Pick<PlayerInput, 'throttle' | 'steer' | 'strafe' | 'lookDeltaX' | 'lookDeltaY' | 'sprint'>,
  city: CityConfig,
  colliders: SolidBox[],
  dt: number,
  carryWeightPenalty = 1.0
): void {
  if (!agent.alive) return;

  // Mouse look (if pointer locked / dragging) + smooth keyboard fallback
  if (Math.abs(input.lookDeltaX) > 1e-4 || Math.abs(input.lookDeltaY) > 1e-4) {
    agent.yaw -= input.lookDeltaX * 0.0026;
    agent.pitch = clamp(agent.pitch - input.lookDeltaY * 0.0024, -0.65, 0.65);
  } else if (Math.abs(input.strafe) < 0.05 && Math.abs(input.steer) > 0.05) {
    agent.yaw -= input.steer * 2.5 * dt;
  }

  const speed = (input.sprint ? SPRINT_SPEED : WALK_SPEED) * carryWeightPenalty;
  const fwdInput = clamp(input.throttle, -0.8, 1.0);
  const strafeInput = clamp(input.strafe, -1.0, 1.0);

  const fwdX = Math.sin(agent.yaw);
  const fwdZ = Math.cos(agent.yaw);
  const rightX = Math.cos(agent.yaw);
  const rightZ = -Math.sin(agent.yaw);

  let vx = fwdX * fwdInput + rightX * strafeInput;
  let vz = fwdZ * fwdInput + rightZ * strafeInput;
  const len = Math.hypot(vx, vz);
  if (len > 1) {
    vx /= len;
    vz /= len;
  }

  agent.vel.x = vx * speed;
  agent.vel.z = vz * speed;

  agent.pos.x += agent.vel.x * dt;
  agent.pos.z += agent.vel.z * dt;

  agent.pos.x = clamp(agent.pos.x, -(city.worldHalfX - 3), city.worldHalfX - 3);
  agent.pos.z = clamp(agent.pos.z, -(city.worldHalfZ - 3), city.worldHalfZ - 3);

  const surf = querySupportSurface(city, agent.pos.x, agent.pos.z, agent.pos.y);
  if (surf.isWater) {
    // Prevent walking into deep harbor canal
    const shoreZ = agent.pos.z < (city.canalMinZ + city.canalMaxZ) * 0.5 ? city.canalMinZ - 1.5 : city.canalMaxZ + 1.5;
    agent.pos.z = shoreZ;
    agent.pos.y = 0;
    agent.vel.y = 0;
  } else {
    agent.vel.y -= GRAVITY * dt;
    agent.pos.y += agent.vel.y * dt;
    if (agent.pos.y <= surf.y + 0.05) {
      agent.pos.y = surf.y;
      agent.vel.y = 0;
    }
  }

  resolveHorizontalCollisions(agent.pos, AGENT_RADIUS, AGENT_HEIGHT, colliders);

  // Detect if agent stepped inside any of the 5 Walkable Hero Interiors
  const inside = getContainingInteriorBuilding(city, agent.pos);
  agent.insideBuildingId = inside ? inside.id : null;

  const horiz = Math.hypot(agent.vel.x, agent.vel.z);
  if (horiz > 0.3) agent.walkPhase += horiz * dt * 2.2;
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
  vehicles: VehicleState[]
): { action: 'entered' | 'exited' | 'locked' | 'none'; vehicle?: VehicleState } {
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
  if (best.locked && best.ownerId && best.ownerId !== agent.id) {
    return { action: 'locked', vehicle: best };
  }

  best.driverId = agent.id;
  if (!best.ownerId) best.ownerId = agent.id;
  agent.vehicleId = best.id;
  agent.insideBuildingId = null;
  agent.pos = { ...best.pos };
  agent.yaw = best.yaw;
  return { action: 'entered', vehicle: best };
}
