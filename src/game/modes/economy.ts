import { RACK_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { FREIGHT_JOBS, REAL_ESTATE_TIERS, WORK_WEEK_RENT } from '../data/modeConfig';
import type {
  CareerEconomyState,
  CityConfig,
  CorpId,
  UtilityToolId,
  VehicleArchetypeId,
} from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

const STORAGE_KEY = 'goldmen_metro_career_v1';

export function createInitialCareerState(bayIndex = 1): CareerEconomyState {
  return {
    week: 1,
    day: 1,
    lastWeekSummary: null,
    dayTimeSec: 0,
    dayLengthSec: 360, // 6 minutes of active City time per day (paused in Outskirts!)
    clockPausedInOutskirts: true,
    cleanCash: 4500,
    dirtyCash: 5000,
    syndicateDebt: 0,
    dailyRent: WORK_WEEK_RENT[1],
    realEstateTier: 1,
    ownedFrontIds: [],
    ownedVehicleArchetypes: ['sedan', 'van'],
    racks: [],
    powerCapacity: REAL_ESTATE_TIERS[1].powerCap,
    powerUsed: 0,
    brownoutTimer: 0,
    aiFleetCount: 0,
    aiFleetSmuggling: false,
    factionTrust: { goldmen: 25, monsota: 0, oxs: 0, syndicate: 10 },
    heat: 0,
    heatClearTimer: 0,
    bustedTimer: 0,
    blockedBridgeIds: [],
    activeRaid: null,
    activeFreightJob: null,
    pinnedWaypoint: null,
    bayIndex,
  };
}

export function loadCareerFromStorage(bayIndex = 1): CareerEconomyState {
  if (typeof localStorage === 'undefined') return createInitialCareerState(bayIndex);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialCareerState(bayIndex);
    const parsed = JSON.parse(raw) as Partial<CareerEconomyState>;
    return {
      ...createInitialCareerState(bayIndex),
      ...parsed,
      bayIndex,
      heat: 0,
      bustedTimer: 0,
      blockedBridgeIds: [],
      activeRaid: null,
    };
  } catch {
    return createInitialCareerState(bayIndex);
  }
}

export function saveCareerToStorage(state: CareerEconomyState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function updateBridgeRoadblocks(state: CareerEconomyState, city: CityConfig): void {
  const exitBridges = city.bridges.filter((b) => b.kind === 'city_exit');
  if (state.heat < 3) {
    state.blockedBridgeIds = [];
    return;
  }
  if (state.blockedBridgeIds.length === 2) return;
  // Dynamically barricade 2 of the 3 Exit Bridges, leaving 1 shifting bridge open!
  const openIdx = Math.floor((state.dayTimeSec / 35 + state.day) % exitBridges.length);
  state.blockedBridgeIds = exitBridges.filter((_, idx) => idx !== openIdx).map((b) => b.id);
}

let nextRackSeq = 1;

export function tickCareerEconomy(
  state: CareerEconomyState,
  city: CityConfig,
  inOutskirts: boolean,
  dt: number,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): { aiFleetTickPayout: boolean; raidTriggered: boolean } {
  let aiFleetTickPayout = false;
  let raidTriggered = false;

  // Phase-gated Day Clock: pauses while inside Outskirts Settlement!
  state.clockPausedInOutskirts = inOutskirts;
  if (!inOutskirts) {
    state.dayTimeSec += dt;
    if (state.dayTimeSec >= state.dayLengthSec) {
      advanceWorkDay(state, city, pushEvent);
    }
  }

  // Power Overload keeps racks in brownout until player installs a Power Cooler!
  const overloaded = state.powerUsed > state.powerCapacity;
  if (overloaded) {
    state.brownoutTimer = Math.max(state.brownoutTimer, 1);
  } else if (state.brownoutTimer > 0) {
    state.brownoutTimer = Math.max(0, state.brownoutTimer - dt);
  }

  // Modular Hideout Racks production (paused while overloaded or in brownout)
  if (!overloaded && state.brownoutTimer <= 0) {
    for (const rack of state.racks) {
      if (rack.kind === 'power_cooler') continue;
      const cycle = rack.kind === 'money_printer' ? RACK_CATALOG.money_printer.cycleSec : RACK_CATALOG.disk_cloner.cycleSec;
      rack.progress += dt / cycle;
      if (rack.progress >= 1) {
        rack.progress -= 1;
        rack.outputReady = Math.min(5, rack.outputReady + 1);
      }
    }
  }

  // Autonomous Motor Town AI Fleet passive Clean Cash income every 24s
  if (state.aiFleetCount > 0) {
    const prevBucket = Math.floor((state.dayTimeSec - dt) / 24);
    const curBucket = Math.floor(state.dayTimeSec / 24);
    if (!inOutskirts && curBucket > prevBucket) {
      const cleanEarn = state.aiFleetCount * 950;
      state.cleanCash += cleanEarn;
      if (state.aiFleetSmuggling) {
        const dirtyEarn = state.aiFleetCount * 750;
        state.dirtyCash += dirtyEarn;
        pushEvent(`AI FLEET DELIVERY: +$${cleanEarn.toLocaleString()} Clean + $${dirtyEarn.toLocaleString()} Smuggled Dirty`, 'success');
      } else {
        pushEvent(`AI FLEET DELIVERY: +$${cleanEarn.toLocaleString()} Clean Cash`, 'success');
      }
      aiFleetTickPayout = true;
    }
  }

  // City Front Business Raid Countdown (Raids ONLY hit City Fronts—never Outskirts Hideout!)
  if (state.activeRaid && state.activeRaid.active) {
    state.activeRaid.timeRemainingSec -= dt;
    if (state.activeRaid.timeRemainingSec <= 0) {
      const loss = Math.min(state.dirtyCash, 4500);
      state.dirtyCash -= loss;
      pushEvent(`RAID COMPLETED at ${state.activeRaid.frontName}! Seized $${loss.toLocaleString()} Dirty Cash.`, 'alert');
      state.activeRaid = null;
    }
  } else if (state.ownedFrontIds.length > 0 && state.heat >= 3 && !inOutskirts && Math.random() < dt * 0.012) {
    const frontId = state.ownedFrontIds[Math.floor(Math.random() * state.ownedFrontIds.length)];
    const front = city.frontBusinesses.find((f) => f.id === frontId);
    if (front) {
      state.activeRaid = {
        frontId: front.id,
        frontName: front.name,
        x: front.x,
        z: front.z,
        timeRemainingSec: 55,
        active: true,
      };
      pushEvent(`BRICK PHONE ALERT: POLICE/RIVAL RAID ON ${front.name}! Defend or evacuate to Outskirts!`, 'alert');
      raidTriggered = true;
    }
  }

  // Heat clearing when safely inside Outskirts
  if (inOutskirts && state.heat > 0) {
    state.heatClearTimer += dt;
    if (state.heatClearTimer >= 4.5) {
      state.heatClearTimer = 0;
      state.heat = Math.max(0, state.heat - 1);
      updateBridgeRoadblocks(state, city);
      pushEvent(state.heat === 0 ? 'OUTSKIRTS SAFE: Criminal Heat cleared!' : `Heat cooling in Outskirts (${state.heat}/5)...`, 'success');
    }
  } else {
    state.heatClearTimer = 0;
  }

  return { aiFleetTickPayout, raidTriggered };
}

export function advanceWorkDay(
  state: CareerEconomyState,
  city: CityConfig,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void
): void {
  // Pay owned Commercial Strip Front passive Clean daily revenue
  let frontIncome = 0;
  for (const fid of state.ownedFrontIds) {
    const f = city.frontBusinesses.find((b) => b.id === fid);
    if (f) frontIncome += f.dailyCleanRevenue;
  }
  if (frontIncome > 0) {
    state.cleanCash += frontIncome;
    pushEvent(`FRONT BUSINESS REVENUE: +$${frontIncome.toLocaleString()} Clean Cash`, 'success');
  }

  // Unpaid Syndicate Debt compounds +15% and erodes Syndicate Trust by -10 each day!
  if (state.syndicateDebt > 0) {
    state.syndicateDebt = Math.round(state.syndicateDebt * 1.15);
    adjustFactionTrust(state, 'syndicate', -10);
    pushEvent(`UNPAID SYNDICATE DEBT COMPOUNDED: $${state.syndicateDebt.toLocaleString()} (-10 Syndicate Trust)`, 'alert');
  }

  // Collect Daily Rent in Clean Cash (or add Syndicate Debt—never hard-locks save!)
  const rent = state.dailyRent;
  if (state.cleanCash >= rent) {
    state.cleanCash -= rent;
    pushEvent(`DAY ${state.day} RENT PAID: -$${rent.toLocaleString()} Clean Cash`, 'gold');
  } else {
    const shortfall = rent - state.cleanCash;
    state.cleanCash = 0;
    state.syndicateDebt += Math.round(shortfall * 1.25);
    pushEvent(`RENT SHORTFALL! Added $${Math.round(shortfall * 1.25).toLocaleString()} to Syndicate Debt.`, 'alert');
  }

  if (state.day >= 5) {
    const netWorth =
      state.cleanCash +
      state.dirtyCash +
      state.ownedFrontIds.length * 9000 +
      state.aiFleetCount * 6500 +
      (state.realEstateTier - 1) * 18000 -
      state.syndicateDebt;
    state.lastWeekSummary = `WEEK ${state.week} AUDIT COMPLETE — Net Worth: $${netWorth.toLocaleString()} · Fronts: ${state.ownedFrontIds.length} · AI Fleet: ${state.aiFleetCount} · Debt: $${state.syndicateDebt.toLocaleString()}`;
    pushEvent(state.lastWeekSummary, 'gold');
    state.week++;
    state.day = 1;
  } else {
    state.day++;
  }
  state.dayTimeSec = 0;
  state.dailyRent = WORK_WEEK_RENT[state.day] ?? 18000;
  saveCareerToStorage(state);
  pushEvent(`WEEK ${state.week} · DAY ${state.day}/5 BEGINS — Next Clean Rent: $${state.dailyRent.toLocaleString()}`, 'gold');
}

export function buyUtilityTool(
  state: CareerEconomyState,
  belt: Record<UtilityToolId, boolean>,
  tool: UtilityToolId,
  useDirty: boolean
): { ok: boolean; msg: string } {
  if (belt[tool]) return { ok: false, msg: `${UTILITY_TOOL_SHOP[tool].label} already owned.` };
  const cost = useDirty ? UTILITY_TOOL_SHOP[tool].costDirty : UTILITY_TOOL_SHOP[tool].costClean;
  if (useDirty) {
    if (state.dirtyCash < cost) return { ok: false, msg: `Need $${cost.toLocaleString()} Dirty Cash.` };
    state.dirtyCash -= cost;
  } else {
    if (state.cleanCash < cost) return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash.` };
    state.cleanCash -= cost;
  }
  belt[tool] = true;
  saveCareerToStorage(state);
  return { ok: true, msg: `Purchased ${UTILITY_TOOL_SHOP[tool].label}!` };
}

export function buyHideoutRack(
  state: CareerEconomyState,
  kind: 'money_printer' | 'disk_cloner' | 'power_cooler'
): { ok: boolean; msg: string } {
  const tier = REAL_ESTATE_TIERS[state.realEstateTier];
  const productionRacks = state.racks.filter((r) => r.kind !== 'power_cooler').length;
  const coolerCount = state.racks.filter((r) => r.kind === 'power_cooler').length;

  if (kind === 'power_cooler') {
    if (coolerCount >= 3) return { ok: false, msg: 'Max Power Coolers installed (3/3).' };
    const cost = RACK_CATALOG.power_cooler.costClean;
    if (state.cleanCash < cost) return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash.` };
    state.cleanCash -= cost;
    state.powerCapacity += RACK_CATALOG.power_cooler.powerAdd;
    if (state.powerUsed <= state.powerCapacity) state.brownoutTimer = 0;
    state.racks.push({ id: `rack_${nextRackSeq++}`, kind, slotIndex: state.racks.length, powerDraw: 0, progress: 0, outputReady: 0 });
    saveCareerToStorage(state);
    return { ok: true, msg: `Installed Power Cooler (+${RACK_CATALOG.power_cooler.powerAdd} Power Cap).` };
  }

  if (productionRacks >= tier.maxRacks) {
    return { ok: false, msg: `Production rack slots full (${tier.maxRacks}). Upgrade Real Estate tier!` };
  }
  const spec = kind === 'money_printer' ? RACK_CATALOG.money_printer : RACK_CATALOG.disk_cloner;
  if (state.dirtyCash < spec.costDirty) return { ok: false, msg: `Need $${spec.costDirty.toLocaleString()} Dirty Cash.` };
  state.dirtyCash -= spec.costDirty;
  state.powerUsed += spec.powerDraw;
  state.racks.push({ id: `rack_${nextRackSeq++}`, kind, slotIndex: state.racks.length, powerDraw: spec.powerDraw, progress: 0, outputReady: 0 });

  if (state.powerUsed > state.powerCapacity) {
    state.brownoutTimer = 18;
    saveCareerToStorage(state);
    return { ok: true, msg: `Installed ${spec.label}, but POWER OVERLOAD! Racks halted until you install a Power Cooler.` };
  }
  saveCareerToStorage(state);
  return { ok: true, msg: `Installed ${spec.label} in Hideout Bay 1!` };
}

export function buyFrontBusiness(state: CareerEconomyState, city: CityConfig, frontId: string): { ok: boolean; msg: string } {
  if (state.ownedFrontIds.includes(frontId)) return { ok: false, msg: 'Already owned.' };
  const fb = city.frontBusinesses.find((f) => f.id === frontId);
  if (!fb) return { ok: false, msg: 'Front not found.' };
  if (state.cleanCash < fb.costClean) return { ok: false, msg: `Need $${fb.costClean.toLocaleString()} Clean Cash.` };
  state.cleanCash -= fb.costClean;
  state.ownedFrontIds.push(fb.id);
  saveCareerToStorage(state);
  return { ok: true, msg: `Purchased ${fb.name}! Launder Dirty Cash at ${Math.round(fb.launderRate * 100)}% efficiency.` };
}

export function launderDirtyCash(state: CareerEconomyState, city: CityConfig, amount: number, viaPhoneSyndicate = false): { ok: boolean; msg: string } {
  const actual = Math.min(amount, state.dirtyCash);
  if (actual <= 0) return { ok: false, msg: 'No Dirty Cash to launder.' };
  let rate = 0.5; // Harsh 50% Brick Phone Syndicate wash if no owned Front
  if (!viaPhoneSyndicate && state.ownedFrontIds.length > 0) {
    for (const fid of state.ownedFrontIds) {
      const f = city.frontBusinesses.find((b) => b.id === fid);
      if (f && f.launderRate > rate) rate = f.launderRate;
    }
  }
  state.dirtyCash -= actual;
  const cleanOut = Math.round(actual * rate);
  state.cleanCash += cleanOut;
  saveCareerToStorage(state);
  return { ok: true, msg: `Laundered $${actual.toLocaleString()} Dirty -> +$${cleanOut.toLocaleString()} Clean (${Math.round(rate * 100)}%).` };
}

export function upgradeRealEstate(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.realEstateTier >= 3) return { ok: false, msg: 'Max Outskirts Real Estate tier reached!' };
  const nextTier = (state.realEstateTier + 1) as 2 | 3;
  const spec = REAL_ESTATE_TIERS[nextTier];
  if (state.cleanCash < spec.costClean) return { ok: false, msg: `Need $${spec.costClean.toLocaleString()} Clean Cash.` };
  state.cleanCash -= spec.costClean;
  state.realEstateTier = nextTier;
  state.powerCapacity = Math.max(state.powerCapacity, spec.powerCap);
  saveCareerToStorage(state);
  return { ok: true, msg: `Upgraded HQ to ${spec.name}! (${spec.maxRacks} rack slots, ${spec.maxAiFleet} AI Fleet slots)` };
}

export function hireAiFleetTruck(state: CareerEconomyState): { ok: boolean; msg: string } {
  const tier = REAL_ESTATE_TIERS[state.realEstateTier];
  if (state.aiFleetCount >= tier.maxAiFleet) {
    return { ok: false, msg: `Fleet cap reached (${tier.maxAiFleet}). Upgrade Outskirts Real Estate!` };
  }
  const cost = 6500;
  if (state.cleanCash < cost) return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash to dispatch an AI Freight Van.` };
  state.cleanCash -= cost;
  state.aiFleetCount++;
  saveCareerToStorage(state);
  return { ok: true, msg: `Dispatched AI Company Van #${state.aiFleetCount} across Metro Bay!` };
}

export function startNextFreightJob(state: CareerEconomyState, index: number): { ok: boolean; msg: string } {
  const tpl = FREIGHT_JOBS[index % FREIGHT_JOBS.length];
  state.activeFreightJob = {
    id: `freight_${Date.now()}`,
    kind: tpl.kind,
    title: tpl.title,
    pickupNodeId: tpl.pickupNodeId,
    dropoffNodeId: tpl.dropoffNodeId,
    payoutClean: tpl.payoutClean,
    pickedUp: false,
    smugglingContraband: state.aiFleetSmuggling,
  };
  return { ok: true, msg: `ACCEPTED CONTRACT: ${tpl.title} (+$${tpl.payoutClean.toLocaleString()} Clean)` };
}

export function adjustFactionTrust(state: CareerEconomyState, corp: CorpId, delta: number): void {
  state.factionTrust[corp] = Math.max(-100, Math.min(100, (state.factionTrust[corp] ?? 0) + delta));
}

export function paySyndicateDebt(state: CareerEconomyState, amount?: number): { ok: boolean; msg: string } {
  if (state.syndicateDebt <= 0) return { ok: false, msg: 'No Syndicate Debt owed.' };
  const pay = Math.min(amount ?? state.syndicateDebt, state.syndicateDebt, state.cleanCash);
  if (pay <= 0) return { ok: false, msg: 'Need Clean Cash to pay Syndicate Debt.' };
  state.cleanCash -= pay;
  state.syndicateDebt -= pay;
  adjustFactionTrust(state, 'syndicate', +5);
  saveCareerToStorage(state);
  return {
    ok: true,
    msg: state.syndicateDebt === 0 ? `Paid off Syndicate Debt (-$${pay.toLocaleString()} Clean)!` : `Paid $${pay.toLocaleString()} toward Syndicate Debt ($${state.syndicateDebt.toLocaleString()} left).`,
  };
}

export function buyVehicleArchetype(state: CareerEconomyState, arch: VehicleArchetypeId): { ok: boolean; msg: string } {
  if (state.ownedVehicleArchetypes.includes(arch)) {
    return { ok: false, msg: `${VEHICLE_ARCHETYPES[arch].name} already owned!` };
  }
  const cost = getVehicleBuyCost(arch);
  if (state.cleanCash < cost) {
    return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash for ${VEHICLE_ARCHETYPES[arch].name}.` };
  }
  state.cleanCash -= cost;
  state.ownedVehicleArchetypes.push(arch);
  saveCareerToStorage(state);
  return { ok: true, msg: `Purchased ${VEHICLE_ARCHETYPES[arch].name}! Delivered to Outskirts Apron.` };
}

export function getVehicleBuyCost(arch: VehicleArchetypeId): number {
  return VEHICLE_ARCHETYPES[arch].costClean;
}
