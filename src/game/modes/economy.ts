import { ITEM_TEMPLATES, RACK_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { FREIGHT_JOBS, REAL_ESTATE_TIERS, WORK_WEEK_RENT } from '../data/economyConfig';
import type { CareerEconomyState, CityConfig, ItemKind, UtilityToolId } from '../data/types';

const STORAGE_KEY = 'harbor_heat_save_v1';
const careerStorageKeys = new WeakMap<CareerEconomyState, string>();
/** Saves written before the Harbor Heat '86 rename; read once so nobody loses progress. */
const LEGACY_STORAGE_KEY = 'chrome_harbor_sandbox_v1';

export function createInitialCareerState(bayIndex = 1): CareerEconomyState {
  return {
    week: 1,
    day: 1,
    lastWeekSummary: null,
    dayTimeSec: 0,
    dayLengthSec: 360, // 6 minutes of active City time per day (paused in Outskirts!)
    clockPausedInOutskirts: true,
    cleanCash: 4500, // Wallet: clean cash on you
    bankCash: 0,
    dirtyCash: 5000, // dirty cash on you
    hideoutDirtyCash: 0,
    launderedTodayByFront: {},
    loanSharkDebt: 0,
    dailyRent: WORK_WEEK_RENT[1],
    realEstateTier: 1,
    ownedFrontIds: [],
    racks: [],
    powerCapacity: REAL_ESTATE_TIERS[1].powerCap,
    powerUsed: 0,
    brownoutTimer: 0,
    aiFleetCount: 0,
    aiFleetSmuggling: false,
    heat: 0,
    exposure: 0,
    exposureRaisedToday: false,
    hiddenItems: [],
    hideoutRaidAtSec: null,
    heatClearTimer: 0,
    bustedTimer: 0,
    blockedBridgeIds: [],
    activeRaid: null,
    activeFreightJob: null,
    pinnedWaypoint: null,
    bayIndex,
    impoundedVehicleIds: [],
  };
}

export function loadCareerFromStorage(bayIndex = 1, profile?: string): CareerEconomyState {
  const key = profile ? `${STORAGE_KEY}:${profile}` : STORAGE_KEY;
  const career = readCareerFromStorage(bayIndex, key);
  careerStorageKeys.set(career, key);
  return career;
}

function readCareerFromStorage(bayIndex: number, key: string): CareerEconomyState {
  if (typeof localStorage === 'undefined') return createInitialCareerState(bayIndex);
  try {
    const raw = localStorage.getItem(key) ?? (key === STORAGE_KEY ? localStorage.getItem(LEGACY_STORAGE_KEY) : null);
    if (!raw) return createInitialCareerState(bayIndex);
    const parsed = JSON.parse(raw) as Partial<CareerEconomyState> & { syndicateDebt?: number; ownedVehicleArchetypes?: unknown };
    // Migrate pre-rename saves (Syndicate Debt -> Loan Shark Debt)
    if (parsed.loanSharkDebt === undefined && typeof parsed.syndicateDebt === 'number') parsed.loanSharkDebt = parsed.syndicateDebt;
    delete parsed.syndicateDebt;
    delete parsed.ownedVehicleArchetypes; // removed unwired vehicle-buying field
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

/** Clean Cash you can spend: the Bank plus your Wallet. */
export function cleanFunds(state: CareerEconomyState): number {
  return state.bankCash + state.cleanCash;
}

/**
 * Pays clean cash from the Bank first, then the Wallet (crew decision on #43). Returns which pocket paid, for
 * the event text, or null (and changes nothing) when the two together fall short.
 */
export function payClean(state: CareerEconomyState, cost: number): 'Bank' | 'Wallet' | 'Bank + Wallet' | null {
  if (cleanFunds(state) < cost) return null;
  const fromBank = Math.min(state.bankCash, cost);
  state.bankCash -= fromBank;
  state.cleanCash -= cost - fromBank;
  return fromBank === cost ? 'Bank' : fromBank === 0 ? 'Wallet' : 'Bank + Wallet';
}

/** Bust fine (#44, ADR-015): a base charge per heat level, plus a charge per illicit item seized */
export const BUST_FINE_PER_HEAT = 250;

export function isIllicit(kind: ItemKind): boolean {
  return ITEM_TEMPLATES[kind]?.illicit === true;
}

export function bustFine(heat: number, seized: ItemKind[]): number {
  return heat * BUST_FINE_PER_HEAT + seized.reduce((sum, k) => sum + (ITEM_TEMPLATES[k]?.bustFine ?? 0), 0);
}

/** Pay a fine from clean cash (Bank first, then Wallet); whatever you can't cover becomes Loan Shark Debt */
export function chargeFine(state: CareerEconomyState, amount: number): { paid: number; toDebt: number } {
  const paid = Math.min(amount, cleanFunds(state));
  if (paid > 0) payClean(state, paid);
  const toDebt = amount - paid;
  state.loanSharkDebt += toDebt;
  return { paid, toDebt };
}

/** Impound fee (#44): pay it in clean cash at the precinct counter to get a busted car back */
export const IMPOUND_FEE = 500;

export function payImpoundFee(state: CareerEconomyState, car: { id: string; label: string }): { ok: boolean; msg: string } {
  const from = payClean(state, IMPOUND_FEE);
  if (!from) return { ok: false, msg: `The impound fee is $${IMPOUND_FEE.toLocaleString()} Clean. Your Bank and Wallet can't cover it.` };
  state.impoundedVehicleIds = state.impoundedVehicleIds.filter((id) => id !== car.id);
  saveCareerToStorage(state);
  return { ok: true, msg: `Paid the $${IMPOUND_FEE.toLocaleString()} impound fee (${from}). ${car.label} is released: it's in the lot beside the precinct.` };
}

/** Exposure (#45): how much the police can tie crimes to you personally. Capped, so a bad day is recoverable. */
export const EXPOSURE_MAX = 10;

/** An unmasked crime: Exposure rises by its heat, and won't drop at the next day rollover. */
export function raiseExposure(state: CareerEconomyState, amount: number): void {
  state.exposure = Math.min(EXPOSURE_MAX, state.exposure + amount);
  state.exposureRaisedToday = true;
}

/** Legit work or a quiet day lowers Exposure. Returns how much it actually dropped. */
export function lowerExposure(state: CareerEconomyState, amount: number): number {
  const before = state.exposure;
  state.exposure = Math.max(0, state.exposure - amount);
  return before - state.exposure;
}

export const BANK_WITHDRAWAL = 1000;

/** At the bank: the whole Wallet goes into the Bank, or with an empty Wallet $1,000 comes out. */
export function useBankCounter(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.cleanCash > 0) {
    const amount = state.cleanCash;
    state.bankCash += amount;
    state.cleanCash = 0;
    saveCareerToStorage(state);
    return { ok: true, msg: `Deposited $${amount.toLocaleString()} into the Bank ($${state.bankCash.toLocaleString()} safe).` };
  }
  const amount = Math.min(BANK_WITHDRAWAL, state.bankCash);
  if (amount <= 0) return { ok: false, msg: 'Your Wallet and Bank account are both empty.' };
  state.bankCash -= amount;
  state.cleanCash += amount;
  saveCareerToStorage(state);
  return { ok: true, msg: `Withdrew $${amount.toLocaleString()} to your Wallet ($${state.bankCash.toLocaleString()} left in the Bank).` };
}

/** Hidden Storage (#45): how much stashed dirty cash your hideout tier can hide from a raid */
export function hiddenCashCap(state: CareerEconomyState): number {
  return REAL_ESTATE_TIERS[state.realEstateTier as 1 | 2 | 3]?.hiddenCash ?? REAL_ESTATE_TIERS[1].hiddenCash;
}

/** Hidden Storage (#45): how many illicit items your hideout tier can hide */
export function hiddenSlotCap(state: CareerEconomyState): number {
  return REAL_ESTATE_TIERS[state.realEstateTier as 1 | 2 | 3]?.hiddenSlots ?? REAL_ESTATE_TIERS[1].hiddenSlots;
}

/** Stashed dirty cash above the hidden cap sits in the open, where a raid can find it */
export function stashInTheOpen(state: CareerEconomyState): number {
  return Math.max(0, state.hideoutDirtyCash - hiddenCashCap(state));
}

/** "Stash $12,000: $10,000 hidden, $2,000 in the open" — the player always knows what a raid could take */
export function stashSplitText(state: CareerEconomyState): string {
  const open = stashInTheOpen(state);
  const total = `Stash $${state.hideoutDirtyCash.toLocaleString()}`;
  if (open === 0) return `${total}, all hidden.`;
  return `${total}: $${(state.hideoutDirtyCash - open).toLocaleString()} hidden, $${open.toLocaleString()} in the open where a raid can find it.`;
}

/** At your hideout ([E]): all dirty cash on you goes into the stash. */
export function stashDirtyCash(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.dirtyCash <= 0) return { ok: false, msg: 'No dirty cash on you to stash.' };
  const amount = state.dirtyCash;
  state.hideoutDirtyCash += amount;
  state.dirtyCash = 0;
  saveCareerToStorage(state);
  return { ok: true, msg: `Stashed $${amount.toLocaleString()} Dirty Cash at the hideout. ${stashSplitText(state)}` };
}

/**
 * From the hideout terminal: the whole stash comes back out onto you. A separate button rather than a second
 * [E] press, so pressing [E] twice at the hideout can't undo the stash.
 */
export function takeFromStash(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.hideoutDirtyCash <= 0) return { ok: false, msg: 'The hideout stash is empty.' };
  const amount = state.hideoutDirtyCash;
  state.dirtyCash += amount;
  state.hideoutDirtyCash = 0;
  saveCareerToStorage(state);
  return { ok: true, msg: `Took $${amount.toLocaleString()} Dirty Cash from the stash.` };
}

export function saveCareerToStorage(state: CareerEconomyState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(careerStorageKeys.get(state) ?? STORAGE_KEY, JSON.stringify(state));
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
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void,
  roll: () => number = Math.random
): { aiFleetTickPayout: boolean; raidTriggered: boolean } {
  let aiFleetTickPayout = false;
  let raidTriggered = false;

  // Phase-gated Day Clock: pauses while inside Outskirts Settlement!
  state.clockPausedInOutskirts = inOutskirts;
  if (!inOutskirts) {
    state.dayTimeSec += dt;
    if (state.dayTimeSec >= state.dayLengthSec) {
      advanceWorkDay(state, city, pushEvent, roll);
    }
  }

  // Power Overload keeps racks in brownout until player installs a Power Cooler!
  const overloaded = state.powerUsed > state.powerCapacity;
  if (overloaded) {
    state.brownoutTimer = Math.max(state.brownoutTimer, 1);
  } else if (state.brownoutTimer > 0) {
    state.brownoutTimer = Math.max(0, state.brownoutTimer - dt);
  }

  // Modular Hideout Racks production follows the day clock: paused in the Outskirts, while overloaded or in brownout
  if (!inOutskirts && !overloaded && state.brownoutTimer <= 0) {
    for (const rack of state.racks) {
      if (rack.kind === 'power_cooler') continue;
      const cycle = rack.kind === 'money_printer' ? RACK_CATALOG.money_printer.cycleSec : RACK_CATALOG.cyber_bench.cycleSec;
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
      state.bankCash += cleanEarn; // the company's takings are banked
      if (state.aiFleetSmuggling) {
        const dirtyEarn = state.aiFleetCount * 750;
        state.hideoutDirtyCash += dirtyEarn; // the vans bring smuggled cash back to the hideout
        pushEvent(`AI FLEET DELIVERY: +$${cleanEarn.toLocaleString()} Clean to the Bank + $${dirtyEarn.toLocaleString()} Smuggled Dirty to the hideout stash`, 'success');
      } else {
        pushEvent(`AI FLEET DELIVERY: +$${cleanEarn.toLocaleString()} Clean Cash to the Bank`, 'success');
      }
      aiFleetTickPayout = true;
    }
  }

  // City Front Business Raid Countdown (Raids ONLY hit City Fronts—never Outskirts Hideout!)
  if (state.activeRaid && state.activeRaid.active) {
    state.activeRaid.timeRemainingSec -= dt;
    if (state.activeRaid.timeRemainingSec <= 0) {
      const raid = state.activeRaid;
      const loss = Math.min(state.dirtyCash, 4500);
      state.dirtyCash -= loss;
      // A raid brought on by a laundering drop goes through the front's books: the drop's clean cash is seized
      // from the Bank and the counter is shut for the rest of the day.
      const books = Math.min(raid.stakeClean ?? 0, state.bankCash);
      state.bankCash -= books;
      if (raid.stakeClean !== undefined) state.launderedTodayByFront[raid.frontId] = FRONT_DAILY_LAUNDER_CAP;
      const seized = [loss > 0 ? `$${loss.toLocaleString()} Dirty Cash` : '', books > 0 ? `$${books.toLocaleString()} laundered cash from the Bank` : ''].filter(Boolean);
      pushEvent(`RAID COMPLETED at ${raid.frontName}! Seized ${seized.length ? seized.join(' and ') : 'nothing'}${raid.stakeClean !== undefined ? ' · counter shut for today' : ''}.`, 'alert');
      state.activeRaid = null;
      saveCareerToStorage(state);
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
      pushEvent(`RAID ON ${front.name.toUpperCase()} — DEFEND IT OR LIE LOW`, 'alert');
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

/** Hideout Raid odds per day (#45): 6% per point of Exposure, +30% when the day ends at heat 5 */
export const RAID_CHANCE_PER_EXPOSURE = 0.06;
export const RAID_CHANCE_AT_HEAT_5 = 0.3;
/** A tipped-off raid lands this far into the next day, so there's time to get home and hide things */
export const RAID_AT_DAY_FRACTION = 0.4;
/** A raid tells the police what they wanted to know: Exposure drops by this much afterwards */
export const RAID_EXPOSURE_RELIEF = 3;

export function hideoutRaidChance(state: CareerEconomyState): number {
  return Math.min(1, state.exposure * RAID_CHANCE_PER_EXPOSURE + (state.heat >= 5 ? RAID_CHANCE_AT_HEAT_5 : 0));
}

export function advanceWorkDay(
  state: CareerEconomyState,
  city: CityConfig,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void,
  roll: () => number = Math.random
): void {
  // each front's daily laundering cap starts over
  state.launderedTodayByFront = {};

  // A day without an unmasked crime: the police lose the trail a little (#45)
  if (!state.exposureRaisedToday && lowerExposure(state, 1) > 0) {
    pushEvent(`A quiet day: Exposure down to ${state.exposure}/${EXPOSURE_MAX}`, 'info');
  }
  state.exposureRaisedToday = false;

  // Pay owned Chrome Alley Front passive Clean daily revenue
  let frontIncome = 0;
  for (const fid of state.ownedFrontIds) {
    const f = city.frontBusinesses.find((b) => b.id === fid);
    if (f) frontIncome += f.dailyCleanRevenue;
  }
  if (frontIncome > 0) {
    state.bankCash += frontIncome; // fronts bank their takings
    pushEvent(`FRONT BUSINESS REVENUE: +$${frontIncome.toLocaleString()} Clean Cash to the Bank`, 'success');
  }

  // Unpaid Loan Shark Debt compounds +15% each day
  if (state.loanSharkDebt > 0) {
    state.loanSharkDebt = Math.round(state.loanSharkDebt * 1.15);
    pushEvent(`UNPAID LOAN SHARK DEBT COMPOUNDED: $${state.loanSharkDebt.toLocaleString()}`, 'alert');
  }

  // Collect Daily Rent in Clean Cash (or add Loan Shark Debt—never hard-locks save!)
  const rent = state.dailyRent;
  const paidFrom = payClean(state, rent);
  if (paidFrom) {
    pushEvent(`DAY ${state.day} RENT PAID: -$${rent.toLocaleString()} Clean Cash (${paidFrom})`, 'gold');
  } else {
    const shortfall = rent - cleanFunds(state);
    state.bankCash = 0;
    state.cleanCash = 0;
    state.loanSharkDebt += Math.round(shortfall * 1.25);
    pushEvent(`RENT SHORTFALL! Added $${Math.round(shortfall * 1.25).toLocaleString()} to Loan Shark Debt.`, 'alert');
  }

  if (state.day >= 5) {
    const netWorth =
      cleanFunds(state) +
      state.dirtyCash +
      state.hideoutDirtyCash +
      state.ownedFrontIds.length * 9000 +
      state.aiFleetCount * 6500 +
      (state.realEstateTier - 1) * 18000 -
      state.loanSharkDebt;
    state.lastWeekSummary = `WEEK ${state.week} AUDIT COMPLETE — Net Worth: $${netWorth.toLocaleString()} · Fronts: ${state.ownedFrontIds.length} · AI Fleet: ${state.aiFleetCount} · Debt: $${state.loanSharkDebt.toLocaleString()}`;
    pushEvent(state.lastWeekSummary, 'gold');
    state.week++;
    state.day = 1;
  } else {
    state.day++;
  }
  state.dayTimeSec = 0;
  state.dailyRent = WORK_WEEK_RENT[state.day] ?? 18000;

  // Hideout Raid tip-off (#45): the more the police can tie to you, the likelier they come for your hideout
  if (state.hideoutRaidAtSec === null && roll() < hideoutRaidChance(state)) {
    state.hideoutRaidAtSec = Math.round(state.dayLengthSec * RAID_AT_DAY_FRACTION);
    pushEvent('TIP-OFF: police will raid your hideout later today. Hide what you can, and keep the stash under the hidden limit.', 'alert');
  }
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
    const paid = payClean(state, cost);
    if (!paid) return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash.` };
    belt[tool] = true;
    saveCareerToStorage(state);
    return { ok: true, msg: `Purchased ${UTILITY_TOOL_SHOP[tool].label} (paid from ${paid})!` };
  }
  belt[tool] = true;
  saveCareerToStorage(state);
  return { ok: true, msg: `Purchased ${UTILITY_TOOL_SHOP[tool].label}!` };
}

export function buyHideoutRack(
  state: CareerEconomyState,
  kind: 'money_printer' | 'cyber_bench' | 'power_cooler'
): { ok: boolean; msg: string } {
  const tier = REAL_ESTATE_TIERS[state.realEstateTier];
  const productionRacks = state.racks.filter((r) => r.kind !== 'power_cooler').length;
  const coolerCount = state.racks.filter((r) => r.kind === 'power_cooler').length;

  if (kind === 'power_cooler') {
    if (coolerCount >= 3) return { ok: false, msg: 'Max Power Coolers installed (3/3).' };
    const cost = RACK_CATALOG.power_cooler.costClean;
    if (!payClean(state, cost)) return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash.` };
    state.powerCapacity += RACK_CATALOG.power_cooler.powerAdd;
    if (state.powerUsed <= state.powerCapacity) state.brownoutTimer = 0;
    state.racks.push({ id: `rack_${nextRackSeq++}`, kind, slotIndex: state.racks.length, powerDraw: 0, progress: 0, outputReady: 0 });
    saveCareerToStorage(state);
    return { ok: true, msg: `Installed Power Cooler (+${RACK_CATALOG.power_cooler.powerAdd} Power Cap).` };
  }

  if (productionRacks >= tier.maxRacks) {
    return { ok: false, msg: `Production rack slots full (${tier.maxRacks}). Upgrade Real Estate tier!` };
  }
  const spec = kind === 'money_printer' ? RACK_CATALOG.money_printer : RACK_CATALOG.cyber_bench;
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
  const dirtyPrice = fb.costClean * FIRST_FRONT_DIRTY_MULTIPLIER;
  // with no front yet there is no way to clean money, so the first one can be bought dirty at 3x (#21)
  const paid = payClean(state, fb.costClean) ?? (state.ownedFrontIds.length === 0 && state.dirtyCash >= dirtyPrice ? 'Dirty Cash' : null);
  if (!paid) {
    return {
      ok: false,
      msg: state.ownedFrontIds.length === 0
        ? `Need $${fb.costClean.toLocaleString()} Clean Cash (or $${dirtyPrice.toLocaleString()} Dirty Cash for your first front).`
        : `Need $${fb.costClean.toLocaleString()} Clean Cash.`,
    };
  }
  if (paid === 'Dirty Cash') state.dirtyCash -= dirtyPrice;
  state.ownedFrontIds.push(fb.id);
  saveCareerToStorage(state);
  return { ok: true, msg: `Purchased ${fb.name} (paid from ${paid})! Launder Dirty Cash at ${Math.round(fb.launderRate * 100)}% efficiency.` };
}

/** Laundering rules agreed by the crew on #21 */
export const FRONT_DAILY_LAUNDER_CAP = 10000;
export const FIRST_FRONT_DIRTY_MULTIPLIER = 3;
export const FRONT_REFUSES_AT_HEAT = 3;

/**
 * Drop dirty cash on you at an owned front: it comes back as clean cash in the Bank at the front's rate, up to
 * FRONT_DAILY_LAUNDER_CAP per front per day. At heat 3+ the front refuses ("cops are watching the place"); at
 * heat 1-2 each drop may bring a raid on that front (raidRiskPerDrop per heat level). `roll` is injectable for tests.
 */
export function launderAtFront(
  state: CareerEconomyState,
  city: CityConfig,
  frontId: string,
  roll: () => number = Math.random
): { ok: boolean; msg: string; raided?: boolean } {
  const front = city.frontBusinesses.find((f) => f.id === frontId);
  if (!front || !state.ownedFrontIds.includes(frontId)) return { ok: false, msg: 'You can only launder through a front you own.' };
  if (state.heat >= FRONT_REFUSES_AT_HEAT) return { ok: false, msg: `${front.name} won't take your cash at heat ${state.heat}: the cops are watching the place.` };
  const done = state.launderedTodayByFront[frontId] ?? 0;
  const room = FRONT_DAILY_LAUNDER_CAP - done;
  if (room <= 0) return { ok: false, msg: `${front.name} has washed its $${FRONT_DAILY_LAUNDER_CAP.toLocaleString()} for today. Come back tomorrow.` };
  const amount = Math.min(state.dirtyCash, room);
  if (amount <= 0) return { ok: false, msg: 'No dirty cash on you to drop.' };
  state.dirtyCash -= amount;
  const cleanOut = Math.round(amount * front.launderRate);
  state.bankCash += cleanOut; // laundered money comes out as bankable clean cash
  state.launderedTodayByFront[frontId] = done + amount;
  let raided = false;
  if (state.heat > 0 && !state.activeRaid && roll() < front.raidRiskPerDrop * state.heat) {
    state.activeRaid = { frontId: front.id, frontName: front.name, x: front.x, z: front.z, timeRemainingSec: 55, active: true, stakeClean: cleanOut };
    raided = true;
  }
  saveCareerToStorage(state);
  const left = FRONT_DAILY_LAUNDER_CAP - state.launderedTodayByFront[frontId];
  return {
    ok: true,
    raided,
    msg: `Laundered $${amount.toLocaleString()} Dirty -> +$${cleanOut.toLocaleString()} Clean to the Bank (${Math.round(front.launderRate * 100)}%) · $${left.toLocaleString()} left today${raided ? ` · THE COPS NOTICED: RAID INCOMING. Hold the front or lose the $${cleanOut.toLocaleString()}` : ''}`,
  };
}

export function upgradeRealEstate(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.realEstateTier >= 3) return { ok: false, msg: 'Max Outskirts Real Estate tier reached!' };
  const nextTier = (state.realEstateTier + 1) as 2 | 3;
  const spec = REAL_ESTATE_TIERS[nextTier];
  if (!payClean(state, spec.costClean)) return { ok: false, msg: `Need $${spec.costClean.toLocaleString()} Clean Cash.` };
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
  if (!payClean(state, cost)) return { ok: false, msg: `Need $${cost.toLocaleString()} Clean Cash to dispatch an AI Freight Van.` };
  state.aiFleetCount++;
  saveCareerToStorage(state);
  return { ok: true, msg: `Dispatched AI Company Van #${state.aiFleetCount} across Harbor City!` };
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
  };
  return { ok: true, msg: `ACCEPTED CONTRACT: ${tpl.title} (+$${tpl.payoutClean.toLocaleString()} Clean)` };
}

export function payLoanSharkDebt(state: CareerEconomyState, amount?: number): { ok: boolean; msg: string } {
  if (state.loanSharkDebt <= 0) return { ok: false, msg: 'No Loan Shark Debt owed.' };
  const pay = Math.min(amount ?? state.loanSharkDebt, state.loanSharkDebt, cleanFunds(state));
  if (pay <= 0) return { ok: false, msg: 'Need Clean Cash to pay Loan Shark Debt.' };
  payClean(state, pay);
  state.loanSharkDebt -= pay;
  saveCareerToStorage(state);
  return {
    ok: true,
    msg: state.loanSharkDebt === 0 ? `Paid off Loan Shark Debt (-$${pay.toLocaleString()} Clean)!` : `Paid $${pay.toLocaleString()} toward Loan Shark Debt ($${state.loanSharkDebt.toLocaleString()} left).`,
  };
}

/** In-world hour as a float in [0, 24): a full city day (dayLengthSec) runs 06:00 to 06:00. */
export function gameHours(state: Pick<CareerEconomyState, 'dayTimeSec' | 'dayLengthSec'>): number {
  const frac = Math.min(0.9999, Math.max(0, state.dayTimeSec / state.dayLengthSec));
  return (6 + frac * 24) % 24;
}

/** In-world 24h clock: a full city day (dayLengthSec) runs 06:00 to 06:00. */
export function formatGameClock(state: Pick<CareerEconomyState, 'dayTimeSec' | 'dayLengthSec'>): string {
  const frac = Math.min(0.9999, Math.max(0, state.dayTimeSec / state.dayLengthSec));
  const mins = Math.floor((6 * 60 + frac * 24 * 60) % (24 * 60));
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}
