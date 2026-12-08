import { ITEM_TEMPLATES } from '../data/itemConfig';
import type { AgentState, CityConfig, CorpId, ItemEntity, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { distXZ, querySupportSurface } from './math';

let itemCounter = 1;

export function createItem(templateKey: keyof typeof ITEM_TEMPLATES, pos: Vec3): ItemEntity {
  const tpl = ITEM_TEMPLATES[templateKey];
  return {
    id: `item_${itemCounter++}`,
    kind: tpl.kind,
    category: tpl.category,
    label: tpl.label,
    value: tpl.value,
    inVehicleTrunkId: null,
    holderId: null,
    ammo: tpl.ammo,
    trashCount: tpl.kind === 'garbage_bag' ? 0 : undefined,
    freightIntegrity: tpl.kind === 'freight_pallet' ? 100 : undefined,
    pos: { ...pos },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    grounded: true,
    securedByCorp: null,
  };
}

export function getActiveItem(agent: AgentState, items: ItemEntity[]): ItemEntity | null {
  const id = agent.slots[agent.activeSlot];
  if (!id) return null;
  return items.find((i) => i.id === id) ?? null;
}

export function getFirstEmptySlot(agent: AgentState): number {
  if (agent.slots[agent.activeSlot] === null) return agent.activeSlot;
  return agent.slots.findIndex((s) => s === null);
}

export function computeItemTotalValue(item: ItemEntity): number {
  return item.value;
}

export function tryPickupNearestItem(agent: AgentState, items: ItemEntity[], maxRange = 3.5): ItemEntity | null {
  if (agent.vehicleId) return null;

  const slot = getFirstEmptySlot(agent);
  if (slot === -1) return null;

  let best: ItemEntity | null = null;
  let bestDist = maxRange;
  for (const item of items) {
    if (item.holderId || item.inVehicleTrunkId || item.securedByCorp) continue;
    const d = distXZ(agent.pos, item.pos);
    if (d < bestDist && Math.abs(agent.pos.y - item.pos.y) < 2.2) {
      bestDist = d;
      best = item;
    }
  }
  if (!best) return null;

  best.holderId = agent.id;
  best.grounded = false;
  best.vel = { x: 0, y: 0, z: 0 };
  agent.slots[slot] = best.id;
  agent.activeSlot = slot;
  return best;
}

export function giveItemToAgent(agent: AgentState, item: ItemEntity): boolean {
  const slot = getFirstEmptySlot(agent);
  if (slot === -1) return false;
  item.holderId = agent.id;
  item.inVehicleTrunkId = null;
  item.grounded = false;
  agent.slots[slot] = item.id;
  return true;
}

export function dropActiveItem(agent: AgentState, items: ItemEntity[], tossSpeed = 4.0): ItemEntity | null {
  const item = getActiveItem(agent, items);
  if (!item) return null;
  agent.slots[agent.activeSlot] = null;
  item.holderId = null;
  item.grounded = false;
  const fwdX = Math.sin(agent.yaw);
  const fwdZ = Math.cos(agent.yaw);
  item.pos = { x: agent.pos.x + fwdX * 1.1, y: agent.pos.y + 1.05, z: agent.pos.z + fwdZ * 1.1 };
  item.vel = { x: fwdX * tossSpeed + agent.vel.x * 0.4, y: 2.6, z: fwdZ * tossSpeed + agent.vel.z * 0.4 };
  item.yaw = agent.yaw;
  return item;
}

/**
 * Enforces Compact vs Heavy Bulk rules:
 * - Compact items fit in any vehicle trunk.
 * - Heavy Bulk items (Bank Vault Gold Duffels, Freight Pallets) require Cargo Van or Freight Truck!
 */
export function loadOrUnloadVehicleTrunk(
  agent: AgentState,
  vehicle: VehicleState,
  items: ItemEntity[]
): { ok: boolean; message: string } {
  const spec = VEHICLE_ARCHETYPES[vehicle.archetype];
  if (!vehicle.trunkOpen) {
    vehicle.trunkOpen = true;
    return {
      ok: true,
      message: `Opened ${vehicle.label} trunk (${vehicle.trunkSlots.length}/${spec.trunkCapacity}${spec.canHoldBulk ? ', BULK OK' : ', COMPACT ONLY'}).`,
    };
  }

  const active = getActiveItem(agent, items);
  if (active) {
    if (vehicle.trunkSlots.length >= spec.trunkCapacity) {
      return { ok: false, message: `${vehicle.label} trunk is full (${spec.trunkCapacity}/${spec.trunkCapacity}).` };
    }
    if (active.category === 'bulk' && !spec.canHoldBulk) {
      return { ok: false, message: `${active.label} is HEAVY BULK—requires Cargo Van or Freight Truck!` };
    }
    agent.slots[agent.activeSlot] = null;
    active.holderId = null;
    active.inVehicleTrunkId = vehicle.id;
    vehicle.trunkSlots.push(active.id);
    return { ok: true, message: `Loaded ${active.label} into ${vehicle.label} trunk (${vehicle.trunkSlots.length}/${spec.trunkCapacity}).` };
  }

  // Empty hand -> unload top trunk item (or close trunk if empty)
  if (vehicle.trunkSlots.length > 0) {
    const itemId = vehicle.trunkSlots.pop()!;
    const item = items.find((i) => i.id === itemId);
    if (item && giveItemToAgent(agent, item)) {
      return { ok: true, message: `Unloaded ${item.label} from trunk.` };
    }
  }
  vehicle.trunkOpen = false;
  return { ok: true, message: `Closed ${vehicle.label} trunk.` };
}

export function handOffActiveItem(
  giver: AgentState,
  receiver: AgentState,
  items: ItemEntity[]
): { ok: boolean; item?: ItemEntity; reason?: string } {
  const active = getActiveItem(giver, items);
  if (!active) return { ok: false, reason: 'Nothing held to hand off.' };
  const targetSlot = getFirstEmptySlot(receiver);
  if (targetSlot === -1) return { ok: false, reason: `${receiver.name} has full hands.` };

  giver.slots[giver.activeSlot] = null;
  active.holderId = receiver.id;
  receiver.slots[targetSlot] = active.id;
  return { ok: true, item: active };
}

export function spillOneItemOnImpact(agent: AgentState, items: ItemEntity[]): ItemEntity | null {
  for (let i = 0; i < agent.slots.length; i++) {
    const id = agent.slots[i];
    if (!id) continue;
    const item = items.find((it) => it.id === id);
    if (!item) continue;
    agent.slots[i] = null;
    item.holderId = null;
    item.grounded = false;
    const angle = Math.random() * Math.PI * 2;
    item.pos = { x: agent.pos.x, y: agent.pos.y + 1.5, z: agent.pos.z };
    item.vel = { x: Math.cos(angle) * 5.0, y: 5.5, z: Math.sin(angle) * 5.0 };
    return item;
  }
  return null;
}

export function depositCarriedItemsToSafe(
  agent: AgentState,
  corp: CorpId,
  items: ItemEntity[]
): { deposited: ItemEntity[]; totalDirty: number; totalClean: number } {
  const deposited: ItemEntity[] = [];
  let totalDirty = 0;
  let totalClean = 0;

  const creditItem = (it: ItemEntity) => {
    if (it.kind === 'cash_clean') totalClean += it.value;
    else totalDirty += it.value;
  };

  for (let i = 0; i < agent.slots.length; i++) {
    const id = agent.slots[i];
    if (!id) continue;
    const item = items.find((it) => it.id === id);
    if (!item || item.kind === 'sidearm' || item.kind === 'garbage_bag') continue;
    agent.slots[i] = null;
    item.holderId = null;
    item.securedByCorp = corp;
    deposited.push(item);
    creditItem(item);
  }

  return { deposited, totalDirty, totalClean };
}

export function stepWorldItems(items: ItemEntity[], agents: AgentState[], city: CityConfig, dt: number): void {
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  for (const item of items) {
    if (item.securedByCorp || item.inVehicleTrunkId) continue;

    if (item.holderId) {
      const holder = agentMap.get(item.holderId);
      if (holder) {
        const fwdX = Math.sin(holder.yaw);
        const fwdZ = Math.cos(holder.yaw);
        const rightX = Math.cos(holder.yaw);
        const rightZ = -Math.sin(holder.yaw);
        item.pos.x = holder.pos.x + rightX * 0.42 + fwdX * 0.28;
        item.pos.y = holder.pos.y + (holder.vehicleId ? 1.15 : 0.92);
        item.pos.z = holder.pos.z + rightZ * 0.42 + fwdZ * 0.28;
        item.yaw = holder.yaw;
      }
      continue;
    }

    if (!item.grounded) {
      item.vel.y -= 18.0 * dt;
      item.pos.x += item.vel.x * dt;
      item.pos.y += item.vel.y * dt;
      item.pos.z += item.vel.z * dt;
      item.vel.x *= Math.max(0, 1 - dt * 1.4);
      item.vel.z *= Math.max(0, 1 - dt * 1.4);

      const surf = querySupportSurface(city, item.pos.x, item.pos.z, item.pos.y);
      const restY = (surf.isWater ? 0 : surf.y) + 0.14;
      if (item.pos.y <= restY) {
        item.pos.y = restY;
        if (Math.abs(item.vel.y) > 2.0) {
          item.vel.y = -item.vel.y * 0.28;
          item.vel.x *= 0.55;
          item.vel.z *= 0.55;
        } else {
          item.vel = { x: 0, y: 0, z: 0 };
          item.grounded = true;
        }
      }
    }
  }
}
