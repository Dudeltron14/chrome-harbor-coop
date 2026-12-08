import { DEAL_CONTRACTS } from '../data/modeConfig';
import type { AgentState, CareerEconomyState, CityConfig, CorpId, DealContract, ItemEntity } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { distXZ } from '../sim/math';
import { adjustFactionTrust } from './economy';

export interface DealModeContext {
  contractIndex: number;
  activeContract: DealContract | null;
  /** Stored on context (not activeContract) so banking the disk early cannot dodge scam detection! */
  pendingScamTimer: number | null;
}

export function createDealModeContext(): DealModeContext {
  return {
    contractIndex: 0,
    activeContract: null,
    pendingScamTimer: null,
  };
}

export function startNextContract(
  ctx: DealModeContext,
  city: CityConfig,
  agents: AgentState[],
  items: ItemEntity[],
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void,
  customPrice?: number,
  customSpotId?: string
): DealContract {
  const tpl = DEAL_CONTRACTS[ctx.contractIndex % DEAL_CONTRACTS.length];
  ctx.contractIndex++;

  const spot = city.dealSpots.find((s) => s.id === (customSpotId ?? tpl.dealSpotId)) ?? city.dealSpots[0];
  const broker = agents.find((a) => a.isBot && !a.isPolice && !a.isFleetDriver && a.corp === 'syndicate') ?? agents.find((a) => a.isBot && !a.isPolice)!;

  // Revive broker if killed previously & clear stale uncompleted contract items so hands never softlock!
  if (!broker.alive) {
    broker.alive = true;
    broker.health = 100;
    broker.pos = { x: spot.x, y: spot.baseY, z: spot.z };
  }
  broker.botHostileToLocal = false;
  broker.botState = 'meet_deal';
  broker.botTradeProgress = 0;
  for (let i = 0; i < broker.slots.length; i++) {
    const sid = broker.slots[i];
    if (!sid) continue;
    const oldIt = items.find((it) => it.id === sid);
    if (oldIt) oldIt.securedByCorp = 'syndicate';
    broker.slots[i] = null;
  }

  const diskKey = `disk_${tpl.desiredDiskColor}` as 'disk_red' | 'disk_blue' | 'disk_gold' | 'disk_emerald';
  const disk = createItem(diskKey, { x: spot.x, y: spot.baseY + 0.95, z: spot.z });
  items.push(disk);
  if (!giveItemToAgent(broker, disk)) {
    disk.pos = { x: spot.x, y: spot.baseY + 1.0, z: spot.z };
  }

  const contract: DealContract = {
    id: `contract_${ctx.contractIndex}`,
    title: tpl.title,
    description: tpl.description,
    buyerCorp: tpl.buyerCorp,
    desiredDiskColor: tpl.desiredDiskColor,
    rewardBonus: tpl.rewardBonus,
    dealSpotId: spot.id,
    brokerBotId: broker.id,
    brokerPriceCash: customPrice ?? tpl.brokerPriceCash,
    completed: false,
    ambushed: false,
    scamDetectTimer: null,
    scamTargetCorp: null,
  };
  ctx.activeContract = contract;
  pushEvent(`DEAL SET: ${contract.title} at ${spot.name} ($${contract.brokerPriceCash.toLocaleString()})`, 'gold');
  return contract;
}

export function handleBrokerPeacefulTrade(
  ctx: DealModeContext,
  localAgent: AgentState,
  broker: AgentState,
  givenItem: ItemEntity,
  items: ItemEntity[],
  career: CareerEconomyState,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): boolean {
  const contract = ctx.activeContract;
  if (!contract || contract.completed || broker.id !== contract.brokerBotId || contract.ambushed) {
    return false;
  }

  // Conflict 5 rule: Showing up to a scheduled Brick Phone deal in a Mask makes the broker immediately abort!
  if (localAgent.masked) {
    contract.ambushed = true;
    broker.botHostileToLocal = true;
    pushEvent('BROKER ABORTED! "Why are you wearing a ski mask to a scheduled meet?!"', 'alert');
    return true;
  }

  // Evaluate offered value + check for Fake Paper Stack / Cloned Decoy Disk scams!
  let offeredCash = givenItem.kind === 'cash_dirty' || givenItem.kind === 'cash_clean' ? givenItem.value : 0;
  let containsDecoy = givenItem.kind === 'fake_cash' || givenItem.kind === 'decoy_disk';

  if (givenItem.kind === 'briefcase') {
    for (const cid of givenItem.contents) {
      const child = items.find((i) => i.id === cid);
      if (!child) continue;
      if (child.kind === 'cash_dirty' || child.kind === 'cash_clean') offeredCash += child.value;
      if (child.kind === 'fake_cash' || child.kind === 'decoy_disk') containsDecoy = true;
    }
  }

  if (containsDecoy) {
    // Pass decoy -> 35s head start before buyer's scanner catches it and tanks Trust + sends Corp Hitmen!
    const diskId = broker.slots.find((sid) => sid && items.find((i) => i.id === sid)?.kind === 'disk');
    if (diskId) {
      broker.slots[broker.slots.indexOf(diskId)] = null;
      const disk = items.find((i) => i.id === diskId)!;
      if (!giveItemToAgent(localAgent, disk)) {
        disk.holderId = null;
        disk.pos = { x: localAgent.pos.x, y: localAgent.pos.y + 1.0, z: localAgent.pos.z };
        disk.grounded = false;
      }
      contract.scamDetectTimer = 35;
      contract.scamTargetCorp = 'syndicate';
      ctx.pendingScamTimer = 35;
      pushEvent('DECOY PASSED! Broker took the briefcase—you have 35s before their scanner catches the fake!', 'gold');
      return true;
    }
  }

  if (offeredCash <= 0) {
    pushEvent('Broker: "I want real cash or a loaded briefcase—not junk."', 'info');
    return false;
  }

  broker.botTradeProgress = (broker.botTradeProgress ?? 0) + offeredCash;
  if (broker.botTradeProgress >= contract.brokerPriceCash) {
    const diskId = broker.slots.find((sid) => {
      if (!sid) return false;
      const it = items.find((i) => i.id === sid);
      return it?.kind === 'disk' && it.diskColor === contract.desiredDiskColor;
    });

    if (diskId) {
      broker.slots[broker.slots.indexOf(diskId)] = null;
      const disk = items.find((i) => i.id === diskId)!;
      if (!giveItemToAgent(localAgent, disk)) {
        disk.holderId = null;
        disk.pos = { x: localAgent.pos.x, y: localAgent.pos.y + 1.0, z: localAgent.pos.z };
        disk.grounded = false;
      }
      adjustFactionTrust(career, 'syndicate', +12);
      pushEvent(`CLEAN DEAL! +12 Syndicate Trust. Broker handed over ${disk.label}. Bank it at Goldmen Vault!`, 'success');
      return true;
    }
  } else {
    const remaining = contract.brokerPriceCash - broker.botTradeProgress;
    pushEvent(`Broker accepted $${offeredCash.toLocaleString()}. Needs $${remaining.toLocaleString()} more.`, 'gold');
    return true;
  }
  return false;
}

export function stepDealScamTimer(
  ctx: DealModeContext,
  agents: AgentState[],
  career: CareerEconomyState,
  dt: number,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): void {
  if (ctx.pendingScamTimer === null) return;
  ctx.pendingScamTimer -= dt;
  if (ctx.activeContract) ctx.activeContract.scamDetectTimer = ctx.pendingScamTimer;
  if (ctx.pendingScamTimer <= 0) {
    ctx.pendingScamTimer = null;
    if (ctx.activeContract) ctx.activeContract.scamDetectTimer = null;
    adjustFactionTrust(career, 'syndicate', -30);
    adjustFactionTrust(career, 'monsota', -15);
    for (const a of agents) {
      if (a.isBot && !a.isPolice && !a.isFleetDriver) a.botHostileToLocal = true;
    }
    pushEvent('SCAM DETECTED! Buyer scanned your forged decoy—Faction Trust tanked & Corp Hitmen dispatched!', 'alert');
  }
}

export function checkDealDepositsAndProximity(
  ctx: DealModeContext,
  city: CityConfig,
  localAgent: AgentState,
  agents: AgentState[],
  items: ItemEntity[],
  corpFunds: Record<CorpId, number>,
  career: CareerEconomyState,
  depositedItems: ItemEntity[],
  depositorCorp: CorpId,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): void {
  const contract = ctx.activeContract;
  if (!contract || contract.completed) return;

  const matchedDisk = depositedItems.find((it) => it.kind === 'disk' && it.diskColor === contract.desiredDiskColor);
  if (matchedDisk && depositorCorp === contract.buyerCorp) {
    contract.completed = true;
    corpFunds[depositorCorp] += contract.rewardBonus;
    // Garnish 25% of corporate deal bonus toward unpaid Syndicate Debt!
    let netBonus = contract.rewardBonus;
    if (career.syndicateDebt > 0) {
      const garnish = Math.min(career.syndicateDebt, Math.round(contract.rewardBonus * 0.25));
      career.syndicateDebt -= garnish;
      netBonus -= garnish;
      pushEvent(`DEBT GARNISHMENT: Syndicate took $${garnish.toLocaleString()} from contract payout ($${career.syndicateDebt.toLocaleString()} left).`, 'alert');
    }
    // Pay corporate contract bonus as 50% Clean / 50% Dirty Cash
    career.cleanCash += Math.round(netBonus * 0.5);
    career.dirtyCash += Math.round(netBonus * 0.5);
    adjustFactionTrust(career, depositorCorp, +10);
    pushEvent(
      `CONTRACT COMPLETE! +$${Math.round(netBonus * 0.5).toLocaleString()} Clean & +$${Math.round(netBonus * 0.5).toLocaleString()} Dirty!`,
      'success'
    );
    startNextContract(ctx, city, agents, items, pushEvent);
  }

  const broker = agents.find((a) => a.id === contract.brokerBotId);
  if (broker && !contract.ambushed) {
    for (const it of items) {
      if (it.holderId || it.insideBriefcaseId || it.inVehicleTrunkId || it.securedByCorp) continue;
      if (
        it.kind !== 'cash_dirty' &&
        it.kind !== 'cash_clean' &&
        it.kind !== 'briefcase' &&
        it.kind !== 'fake_cash' &&
        it.kind !== 'decoy_disk'
      ) continue;
      if (distXZ(it.pos, broker.pos) < 3.6 && it.grounded) {
        it.securedByCorp = 'syndicate';
        handleBrokerPeacefulTrade(ctx, localAgent, broker, it, items, career, pushEvent);
      }
    }
  }
}
