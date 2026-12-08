import type {
  ActiveRaidState,
  AgentState,
  CityConfig,
  CorpId,
  DealContract,
  GameModeId,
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
  // Pick first node that is > 12m ahead so we don't circle the current intersection
  const nextNode = path.find((n) => Math.hypot(n.x - vehicle.pos.x, n.z - vehicle.pos.z) > 14) ?? path[path.length - 1];
  return steerToward(vehicle, { x: nextNode.x, y: 0, z: nextNode.z }, desiredSpeed, aggressive);
}

/**
 * Street-following A* AI for Police Cruisers, Autonomous Motor Town Freight Vans,
 * Syndicate Brokers, and Rival Corporate Drivers.
 */
export function computeBotVehicleInput(
  bot: AgentState,
  vehicle: VehicleState,
  localAgent: AgentState,
  allAgents: AgentState[],
  city: CityConfig,
  mode: GameModeId,
  contract: DealContract | null,
  heat: number,
  blockedBridgeIds: string[],
  elapsedSec: number,
  activeRaid?: ActiveRaidState | null,
  factionTrust?: Record<CorpId, number>
): BotDriveCommand {
  if (!bot.alive || vehicle.disabled) return IDLE_CMD;

  // 1. Autonomous Motor Town Company Freight Driver: visibly shuttles Outskirts Freight Yard <-> East Freight / Docks across open bridges!
  if (bot.isFleetDriver) {
    bot.botState = 'freight_route';
    const goingNorth = Math.floor(elapsedSec / 28) % 2 === 0;
    const goal = goingNorth ? { x: 120, y: 0, z: 12 } : { x: 120, y: 0, z: 124 };
    return followRoadGraphToward(city, vehicle, goal, 16.5, false, blockedBridgeIds);
  }

  // 2. Metro Police Cruiser: converge on active City Front Raid OR pursue suspects at Heat >= 1!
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

  // 3. Syndicate Broker waiting at Deal Spot
  if ((mode === 'deal' || mode === 'career') && contract && bot.id === contract.brokerBotId && !contract.completed) {
    const spot = city.dealSpots.find((s) => s.id === contract.dealSpotId);
    if (contract.ambushed) {
      bot.botState = 'chase';
      return followRoadGraphToward(city, vehicle, localAgent.pos, 25, true, blockedBridgeIds);
    }
    if (spot) {
      const d = distXZ(vehicle.pos, { x: spot.x, y: spot.baseY, z: spot.z });
      if (d > 7.5) {
        bot.botState = 'meet_deal';
        return followRoadGraphToward(city, vehicle, { x: spot.x, y: spot.baseY, z: spot.z }, 16, false, blockedBridgeIds);
      }
      bot.botState = 'meet_deal';
      return IDLE_CMD;
    }
  }

  // 3b. Rival Corp 3-Way Deal Ambush: Monsota/OXS bots crash active player deals when Faction Trust <= -10!
  if (
    (mode === 'deal' || mode === 'career') &&
    contract &&
    !contract.completed &&
    (bot.corp === 'monsota' || bot.corp === 'oxs') &&
    factionTrust &&
    (factionTrust[bot.corp] ?? 0) <= -10
  ) {
    const spot = city.dealSpots.find((s) => s.id === contract.dealSpotId);
    if (spot) {
      bot.botState = 'chase';
      return followRoadGraphToward(city, vehicle, { x: spot.x, y: spot.baseY, z: spot.z }, 23, true, blockedBridgeIds);
    }
  }

  // 4. Eliminator Mode
  if (mode === 'eliminator') {
    if (bot.role === 'eliminator') {
      const targets = allAgents.filter((a) => a.alive && !a.isPolice && !a.isFleetDriver && a.id !== bot.id);
      if (targets.length > 0) {
        targets.sort((a, b) => distXZ(vehicle.pos, a.pos) - distXZ(vehicle.pos, b.pos));
        bot.botState = 'hunt';
        return followRoadGraphToward(city, vehicle, targets[0].pos, 25, true, []);
      }
    } else if (bot.role === 'protector') {
      const elim = allAgents.find((a) => a.alive && a.role === 'eliminator');
      if (elim) {
        bot.botState = 'chase';
        return followRoadGraphToward(city, vehicle, elim.pos, 24, true, []);
      }
    }
  }

  // 5. Hostile rival corp pursuit / 3-way deal crashers
  if (bot.botHostileToLocal) {
    bot.botState = 'chase';
    return followRoadGraphToward(city, vehicle, localAgent.pos, 24, true, blockedBridgeIds);
  }

  // 6. Default road-graph city patrol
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
    packBriefcase: false,
    inspectBriefcase: false,
    toggleMask: false,
    fireSidearm: false,
    recover: false,
    lockCar: false,
    selectSlot: null,
  };
}
