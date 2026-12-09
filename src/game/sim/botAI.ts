import { resolvePlacementVec3 } from '../data/sites';
import type {
  ActiveRaidState,
  AgentState,
  CityConfig,
  PlayerInput,
  VehicleState,
  Vec3,
} from '../data/types';
import { clamp, distXZ, isInOutskirts, normalizeAngle } from './math';
import { findRoadPath } from './pathfinding';

export interface BotDriveCommand {
  throttle: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
  recover: boolean;
}

const IDLE_CMD: BotDriveCommand = {
  throttle: 0,
  steer: 0,
  handbrake: true,
  boost: false,
  shiftUp: false,
  shiftDown: false,
  recover: false,
};

function steerToward(vehicle: VehicleState, target: Vec3, desiredSpeed: number, aggressive = false): BotDriveCommand {
  const dx = target.x - vehicle.pos.x;
  const dz = target.z - vehicle.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 2.6) return IDLE_CMD;

  const targetYaw = Math.atan2(dx, dz);
  const diff = normalizeAngle(targetYaw - vehicle.yaw);
  const steer = clamp(-diff * 1.45, -1, 1);

  const sharpTurn = Math.abs(diff) > 1.25;
  const throttle = sharpTurn ? 0.35 : vehicle.speed < desiredSpeed ? 1.0 : 0.2;

  return {
    throttle,
    steer,
    handbrake: sharpTurn && vehicle.speed > 10,
    boost: aggressive && Math.abs(diff) < 0.25 && dist > 14 && vehicle.boost > 35,
    shiftUp: false,
    shiftDown: false,
    recover: false,
  };
}

function followRoadGraphToward(
  city: CityConfig,
  vehicle: VehicleState,
  goalPos: Vec3,
  desiredSpeed: number,
  aggressive: boolean,
  avoidBridgeIds: string[] = []
): BotDriveCommand {
  if (distXZ(vehicle.pos, goalPos) < 24) {
    return steerToward(vehicle, goalPos, desiredSpeed, aggressive);
  }
  const path = findRoadPath(city, vehicle.pos, goalPos, avoidBridgeIds);
  const nextNode = path.find((n) => Math.hypot(n.x - vehicle.pos.x, n.z - vehicle.pos.z) > 14) ?? path[path.length - 1];
  return steerToward(vehicle, { x: nextNode.x, y: 0, z: nextNode.z }, desiredSpeed, aggressive);
}

/**
 * Street-following A* AI for Cyber-Precinct Police Cruisers, Autonomous Freight Vans,
 * and Hostile Street Crew Patrols.
 */
export function computeBotVehicleInput(
  bot: AgentState,
  vehicle: VehicleState,
  localAgent: AgentState,
  city: CityConfig,
  heat: number,
  blockedBridgeIds: string[],
  elapsedSec: number,
  activeRaid?: ActiveRaidState | null
): BotDriveCommand {
  if (!bot.alive || vehicle.disabled) return IDLE_CMD;

  // 1. Autonomous Motor Town Freight Driver: shuttles Outskirts Freight Yard <-> East Freight / Docks across open bridges
  if (bot.isFleetDriver) {
    bot.botState = 'freight_route';
    const goingNorth = Math.floor(elapsedSec / 28) % 2 === 0;
    const goal = goingNorth ? resolvePlacementVec3('fleet_city') : resolvePlacementVec3('fleet_outskirts');
    return followRoadGraphToward(city, vehicle, goal, 16.5, false, blockedBridgeIds);
  }

  // 2. Cyber-Precinct Police Cruiser: converge on active Front Business Raid OR pursue suspects at Heat >= 1
  if (bot.isPolice) {
    if (activeRaid && activeRaid.active) {
      bot.botState = 'raid';
      vehicle.sirenActive = true;
      return followRoadGraphToward(city, vehicle, { x: activeRaid.x, y: 0, z: activeRaid.z }, 24, true, []);
    }
    const playerInCity = !isInOutskirts(city, localAgent.pos.z);
    if (heat >= 1 && playerInCity) {
      bot.botState = 'police_pursuit';
      vehicle.sirenActive = true;
      const chaseSpeed = 20 + heat * 2.8;
      return followRoadGraphToward(city, vehicle, localAgent.pos, chaseSpeed, heat >= 2, []);
    }
    bot.botState = 'patrol';
    vehicle.sirenActive = false;
    const cityNodes = city.roadGraph.filter((n) => n.zone === 'city');
    const idx = (Math.floor(elapsedSec / 11) + bot.id.charCodeAt(bot.id.length - 1)) % cityNodes.length;
    const wp = cityNodes[idx];
    return followRoadGraphToward(city, vehicle, { x: wp.x, y: 0, z: wp.z }, 15, false, []);
  }

  // 3. Hostile rival street crew pursuit
  if (bot.botHostileToLocal) {
    bot.botState = 'chase';
    return followRoadGraphToward(city, vehicle, localAgent.pos, 24, true, blockedBridgeIds);
  }

  // 4. Default road-graph city traffic patrol
  bot.botState = 'patrol';
  const cityNodes = city.roadGraph.filter((n) => n.zone === 'city');
  const idx = (Math.floor(elapsedSec / 12) + bot.id.charCodeAt(bot.id.length - 1)) % cityNodes.length;
  const wp = cityNodes[idx];
  return followRoadGraphToward(city, vehicle, { x: wp.x, y: 0, z: wp.z }, 15.5, false, blockedBridgeIds);
}

export function createEmptyPlayerInput(): PlayerInput {
  return {
    throttle: 0,
    steer: 0,
    strafe: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    handbrake: false,
    boost: false,
    sprint: false,
    shiftUp: false,
    shiftDown: false,
    enterExitVehicle: false,
    interact: false,
    drop: false,
    trade: false,
    toggleMask: false,
    fireSidearm: false,
    jump: false,
    aim: false,
    aimOrigin: null,
    aimDir: null,
    recover: false,
    lockCar: false,
    selectSlot: null,
  };
}
