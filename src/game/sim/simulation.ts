import { PropField, VEHICLE_KG } from './propCollision';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import { starterBayPlacementIds } from '../data/starterGarages';
import { CITY_CONFIG } from '../data/cityConfig';
import { LITTER_PLACEMENTS } from '../data/placements';
import { GANGS, ITEM_TEMPLATES, PLAYER_CREW_COLORS, RACK_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import type {
  ActiveHeistProgress,
  AgentState,
  ShotEvent,
  CareerEconomyState,
  CityConfig,
  GangId,
  ItemEntity,
  ItemKind,
  SandboxHUDState,
  PlayerInput,
  SpatialValidationReport,
  UtilityToolId,
  VehicleArchetypeId,
  VehicleState,
} from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  advanceWorkDay,
  buyFrontBusiness,
  buyHideoutRack,
  buyUtilityTool,
  bustFine,
  chargeFine,
  IMPOUND_FEE,
  isIllicit,
  payImpoundFee,
  hiddenSlotCap,
  stashSplitText,
  stashInTheOpen,
  RAID_EXPOSURE_RELIEF,
  raiseExposure,
  lowerExposure,
  EXPOSURE_MAX,
  hireAiFleetTruck,
  FRONT_DAILY_LAUNDER_CAP,
  FRONT_REFUSES_AT_HEAT,
  launderAtFront,
  loadCareerFromStorage,
  payClean,
  payLoanSharkDebt,
  saveCareerToStorage,
  startNextFreightJob,
  tickCareerEconomy,
  updateBridgeRoadblocks,
  upgradeRealEstate,
  useBankCounter,
  stashDirtyCash,
  takeFromStash,
} from '../modes/economy';
import { recordStuntJump, SandboxSession } from '../modes/sandbox';
import { RoomSyncAdapter, type PeerStatePacket } from '../net/roomSync';
import {
  findNearestVehicleRearTrunk,
  stepAgentOnFoot,
  pushAgentOutOfVehicles,
  tryToggleEnterExitVehicle,
} from './agentPhysics';
import { buildShotFloorBoxes, castRay } from './ballistics';
import { computeBotVehicleInput } from './botAI';
import {
  cashInCarriedItems,
  createItem,
  dropActiveItem,
  getActiveItem,
  giveItemToAgent,
  handOffActiveItem,
  loadOrUnloadVehicleTrunk,
  spillOneItemOnImpact,
  stepWorldItems,
  tryPickupNearestItem,
} from './itemSystem';
import {
  buildBridgeBarricadeColliders,
  buildSolidColliders,
  distXZ,
  getContainingInteriorBuilding,
  getDistrictAt,
  isInOutskirts,
  type SolidBox,
} from './math';
import { validateCitySpatialInvariants } from './spatialValidator';
import {
  recoverVehicle,
  resolveVehicleToVehicleCollisions,
  stepVehiclePhysics,
} from './vehiclePhysics';

export interface SimSnapshot {
  vehicles: VehicleState[];
  agents: AgentState[];
  items: ItemEntity[];
  peers: PeerStatePacket[];
  localAgent: AgentState;
  localVehicle: VehicleState | null;
  hud: SandboxHUDState;
  career: CareerEconomyState;
  activeHeist: ActiveHeistProgress | null;
  currentDistrict: string;
  inOutskirts: boolean;
  contextPrompt: string | null;
  roomId: string;
  peerCount: number;
  isHost: boolean;
  wsConnected: boolean;
  shotEvents: ShotEvent[];
}

const LOCAL_AGENT_ID = 'local_runner';
/** 9mm sidearm: seconds between shots, damage per hit (bots have 100 HP), max range in metres */
const SIDEARM_COOLDOWN_SEC = 0.3;
const SIDEARM_DAMAGE = 38;
const SIDEARM_RANGE = 90;
const CHOP_SHOP_COOLDOWN_SEC = 90;
/** A Hideout Raid (#45) searches the ground and parked cars this close to your hideout */
const HIDEOUT_RAID_RADIUS = 24;
/** Metres between parking bays in the precinct impound lot (#44); the lot strip holds about four cars */
const IMPOUND_BAY_SPACING = 6;
/** Chop shop is a small side payout: stolen cars are easy to come by. */
const CHOP_PAY_CLEAN = 150;
const CHOP_PAY_DIRTY = 350;
/** Seconds a second Accept press has to confirm replacing the active contract */
const REPLACE_CONTRACT_CONFIRM_SEC = 8;
/** Integrity (percentage points) a freight pallet loses per metre carried on foot, so a van or truck trunk always pays better. */
const PALLET_HAND_CARRY_LOSS_PER_M = 0.12;
/** Loose e-waste scattered around the city and Outskirts; scoop with a Community Service bag from City Hall. */

/** Repair & Respray: a wreck (disabled) costs the full price; otherwise the price follows the damage, rounded to $10. */
export const REPAIR_FULL_COST = 800;
export const REPAIR_MIN_COST = 50;
export function repairCost(v: { health: number; maxHealth: number; disabled: boolean }): number {
  if (v.disabled) return REPAIR_FULL_COST;
  const damage = Math.max(0, Math.min(1, (v.maxHealth - v.health) / v.maxHealth));
  return Math.max(REPAIR_MIN_COST, Math.min(REPAIR_FULL_COST, Math.round((REPAIR_FULL_COST * damage) / 10) * 10));
}

export class GameSimulation {
  public readonly city: CityConfig;
  public readonly staticColliders: SolidBox[];
  /** Prop-library props: rigid ones block, light ones get knocked over by fast vehicles */
  public readonly props: PropField;
  /** Static colliders plus deck and bridge floor slabs: everything a bullet can hit that never moves */
  private readonly shotColliders: SolidBox[];
  public readonly spatialReport: SpatialValidationReport;
  public readonly sandbox = new SandboxSession();
  public readonly roomSync: RoomSyncAdapter;
  public career: CareerEconomyState;

  public vehicles: VehicleState[] = [];
  public agents: AgentState[] = [];
  public items: ItemEntity[] = [];
  public activeHeist: ActiveHeistProgress | null = null;
  public elapsedSec = 0;
  /** Recent pistol shots (newest last, capped) for the renderer: tracer, muzzle flash, impact, sound */
  public shotEvents: ShotEvent[] = [];
  private shotSeq = 0;
  /** A click that lands during the pistol's cooldown still fires once the cooldown ends (seconds left) */
  private fireBufferSec = 0;
  private fireBufferInput: { origin: PlayerInput['aimOrigin']; dir: PlayerInput['aimDir'] } | null = null;

  private triggeredSecrets: Set<string> = new Set();
  private heistCooldowns: Map<string, number> = new Map();
  private policeRespawnTimers: Map<string, number> = new Map();
  private raidHoldSec = 0;
  private chopShopCooldownSec = 0;
  /** Sim time until which a second Accept replaces the active contract (asked to confirm first) */
  private replaceContractUntil = 0;
  private freightJobIdx = 0;

  private readonly starterBayIndex?: number;

  constructor(
    roomId = 'harbor-heat-01',
    wsUrl?: string,
    city = CITY_CONFIG,
    private readonly careerProfile?: string,
    preferredBay?: number,
  ) {
    const selectedBay = city.garageBays.find((bay) => bay.bayIndex === preferredBay)?.bayIndex ?? 1;
    const ids = starterBayPlacementIds(selectedBay);
    this.starterBayIndex = city.placements[ids.entry] ? selectedBay : undefined;
    this.city = this.starterBayIndex ? {
      ...city,
      initialDrivePlacementId: preferredBay === selectedBay ? undefined : city.initialDrivePlacementId,
      placements: {
        ...city.placements,
        hideout: city.placements[ids.entry],
        hideout_vehicle_return: city.placements[ids.parking],
        hideout_agent_return: city.placements[ids.returnWalkway],
      },
    } : city;
    this.staticColliders = buildSolidColliders(this.city);
    this.props = new PropField(this.city);
    this.shotColliders = [...this.staticColliders, ...buildShotFloorBoxes(this.city)];
    this.spatialReport = validateCitySpatialInvariants(this.city);

    this.roomSync = new RoomSyncAdapter(
      roomId,
      {
        onRemoteEvent: (text) => this.sandbox.pushEvent(text, 'info'),
        onHostWorldSync: (blockedBridgeIds) => {
          this.career.blockedBridgeIds = blockedBridgeIds;
        },
      },
      wsUrl
    );

    this.career = loadCareerFromStorage(this.starterBayIndex ?? this.roomSync.assignedBayIndex, this.careerProfile);
    this.resetWorld();
  }

  public getLocalAgent(): AgentState {
    return this.agents[0];
  }

  public getLocalVehicle(): VehicleState | null {
    const local = this.getLocalAgent();
    if (!local.vehicleId) return null;
    return this.vehicles.find((v) => v.id === local.vehicleId) ?? null;
  }

  /**
   * The vehicle a hideout or garage service applies to: the one the player is driving, otherwise the nearest
   * vehicle they own within 30 m that nobody else is driving. Never someone else's car across the map.
   */
  private getServiceVehicle(accepts: (v: VehicleState) => boolean = () => true): VehicleState | null {
    const local = this.getLocalAgent();
    const driving = this.getLocalVehicle();
    if (driving) return accepts(driving) ? driving : null;
    let best: VehicleState | null = null;
    let bestDist = 30;
    for (const v of this.vehicles) {
      if (v.ownerId !== local.id || (v.driverId && v.driverId !== local.id) || !accepts(v)) continue;
      const d = distXZ(local.pos, v.pos);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  /** Reload the career save and respawn every world entity */
  public resetWorld(): void {
    this.sandbox.reset();
    this.triggeredSecrets.clear();
    this.activeHeist = null;
    this.career = loadCareerFromStorage(this.starterBayIndex ?? this.roomSync.assignedBayIndex, this.careerProfile);
    if (this.starterBayIndex && this.career.pinnedWaypoint?.label === 'Your Hideout') {
      const { x, z } = resolveCityPlacementVec3(this.city, 'hideout');
      this.career.pinnedWaypoint = { label: 'Your Hideout', x, z };
    }
    this.spawnWorldEntities();
  }

  public provokeBotChase(): void {
    this.addHeat(3, 'Police are on your tail!');
    for (const a of this.agents) {
      if (a.isBot && !a.isFleetDriver) a.botHostileToLocal = true;
    }
  }

  /** Raise Heat. `reason` is player-facing text; omit it (e.g. for test/cheat setup) to log just the level. */
  public addHeat(amount: number, reason?: string): void {
    const prev = this.career.heat;
    this.career.heat = Math.min(5, this.career.heat + amount);
    if (this.career.heat !== prev) {
      updateBridgeRoadblocks(this.career, this.city);
      this.sandbox.pushEvent(reason ? `HEAT ${this.career.heat}/5 — ${reason}` : `HEAT ${this.career.heat}/5`, 'alert');
      if (this.career.heat >= 3 && prev < 3) {
        const total = this.city.bridges.filter((b) => b.kind === 'city_exit').length;
        const locked = this.career.blockedBridgeIds.length;
        // Short banner-style alert: the HUD shows lines starting with "BRIDGES LOCKED" as a timed banner.
        this.sandbox.pushEvent(`BRIDGES LOCKED ${locked}/${total} — FIND THE GREEN GANTRY`, 'alert');
      }
    }
  }

  /**
   * Heat from a crime you commit (#46). Masked, the police can't put a face to it: half the heat (rounded
   * down) and no Exposure. Unmasked, the full heat, and the same amount of Exposure.
   */
  public addCrimeHeat(amount: number, reason: string): void {
    if (this.getLocalAgent().masked) {
      const heat = Math.floor(amount / 2);
      if (heat > 0) this.addHeat(heat, `${reason} Masked: half heat`);
      else this.sandbox.pushEvent(`${reason} Masked: no heat, nobody saw your face.`, 'info');
      return;
    }
    raiseExposure(this.career, amount);
    this.addHeat(amount, reason);
  }

  /** A finished legit job (freight, cab fare) makes you look like a working stiff: Exposure -1 (#45). Returns event text. */
  private legitWorkLowersExposure(): string {
    return lowerExposure(this.career, 1) > 0 ? ` · Legit work: Exposure ${this.career.exposure}/${EXPOSURE_MAX}` : '';
  }

  // === BURNER-DECK & HIDEOUT TERMINAL ACTIONS ===
  public hideoutBuyTool(tool: UtilityToolId): void {
    const local = this.getLocalAgent();
    const spec = UTILITY_TOOL_SHOP[tool];
    // Prefer Dirty Cash if affordable; cleanly fall back to Clean Cash!
    const useDirty = this.career.dirtyCash >= spec.costDirty;
    const res = buyUtilityTool(this.career, local.utilityBelt, tool, useDirty);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutBuySidearm(): void {
    const local = this.getLocalAgent();
    // If player already holds a pistol, refill ammo for $350 instead of forcing a brand-new pistol!
    const existingGun = local.slots
      .map((sid) => (sid ? this.items.find((i) => i.id === sid) : null))
      .find((it) => it && it.kind === 'sidearm');
    if (existingGun) {
      const magazine = ITEM_TEMPLATES.sidearm.ammo ?? 12;
      if ((existingGun.ammo ?? 0) >= magazine) {
        this.sandbox.pushEvent(`9mm magazine is already full (${magazine}/${magazine}).`, 'info');
        return;
      }
      const refillCost = 350;
      if (this.career.dirtyCash >= refillCost) this.career.dirtyCash -= refillCost;
      else if (!payClean(this.career, refillCost)) {
        this.sandbox.pushEvent(`Need $${refillCost} Cash to refill 9mm magazine.`, 'info');
        return;
      }
      existingGun.ammo = magazine;
      saveCareerToStorage(this.career);
      this.sandbox.pushEvent(`Refilled 9mm Pistol magazine (${magazine}/${magazine} rounds).`, 'success');
      return;
    }

    const cost = 2200;
    if (this.career.dirtyCash < cost) {
      this.sandbox.pushEvent(`Need $${cost.toLocaleString()} Dirty Cash for a 9mm Pistol.`, 'info');
      return;
    }
    const gun = createItem('sidearm', local.pos);
    this.items.push(gun);
    if (!giveItemToAgent(local, gun)) {
      gun.pos = { x: local.pos.x + 1, y: local.pos.y + 0.5, z: local.pos.z };
    }
    this.career.dirtyCash -= cost;
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent('Purchased 9mm Pistol (12 rounds). Firing in public spikes Heat!', 'gold');
  }

  public hideoutBuyRack(kind: 'money_printer' | 'cyber_bench' | 'power_cooler'): void {
    const res = buyHideoutRack(this.career, kind);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutBuyFront(frontId: string): void {
    const res = buyFrontBusiness(this.career, this.city, frontId);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutUpgradeRealEstate(): void {
    const res = upgradeRealEstate(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'gold' : 'info');
  }

  public hideoutHireAiFleet(): void {
    const res = hireAiFleetTruck(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
    if (res.ok) this.spawnAiFleetVan();
  }

  public hideoutToggleSmuggling(): void {
    // Smuggling routes are parked until a later feature pass adds their depth.
    this.sandbox.pushEvent('Smuggling routes are not available yet.', 'info');
  }

  /** Test/dev helper: add a player-owned vehicle of any archetype next to a position. */
  public spawnPlayerVehicle(archetype: VehicleArchetypeId, pos: { x: number; z: number }, yaw = Math.PI): VehicleState {
    const spec = VEHICLE_ARCHETYPES[archetype];
    const id = `cheat_${archetype}_${this.vehicles.length + 1}`;
    const car: VehicleState = {
      id,
      archetype,
      label: `Crew ${spec.name}`,
      ownerId: LOCAL_AGENT_ID,
      isPersonalOwned: true,
      isStolen: false,
      hasRamBumper: false,
      locked: false,
      trunkOpen: false,
      trunkSlots: [],
      color: 0xc8c2b4,
      accentColor: 0x38bdf8,
      pos: { x: pos.x, y: 0, z: pos.z },
      vel: { x: 0, y: 0, z: 0 },
      yaw,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      airTilt: 0,
      suspension: 0,
      suspensionVel: 0,
      drifting: false,
      grounded: true,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: null,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: { x: pos.x, y: 0, z: pos.z },
      lastSafeYaw: yaw,
      impactFlash: 0,
    };
    this.vehicles.push(car);
    return car;
  }

  public hideoutAcceptFreightJob(): void {
    const current = this.career.activeFreightJob;
    if (current && this.elapsedSec > this.replaceContractUntil) {
      this.replaceContractUntil = this.elapsedSec + REPLACE_CONTRACT_CONFIRM_SEC;
      this.sandbox.pushEvent(
        `Drop current job "${current.title}"? Press Accept again within ${REPLACE_CONTRACT_CONFIRM_SEC}s to replace it.`,
        'alert'
      );
      return;
    }
    if (current) this.sandbox.pushEvent(`Dropped contract: ${current.title}`, 'info');
    this.replaceContractUntil = 0;
    const res = startNextFreightJob(this.career, this.freightJobIdx++);
    this.sandbox.pushEvent(res.msg, 'success');
    const job = this.career.activeFreightJob;
    if (job) {
      const pickup = this.city.freightNodes.find((n) => n.id === job.pickupNodeId);
      if (pickup) {
        this.career.pinnedWaypoint = { label: `PICKUP: ${pickup.name}`, x: pickup.x, z: pickup.z };
        if (job.kind === 'pallet') {
          const pallet = createItem('freight_pallet', { x: pickup.x, y: pickup.baseY + 0.35, z: pickup.z });
          pallet.freightTargetNodeId = job.dropoffNodeId;
          this.items.push(pallet);
        }
      }
    }
  }

  public hideoutRepairAndRespray(): void {
    const local = this.getLocalAgent();
    const v = this.getServiceVehicle();
    if (!v) {
      this.sandbox.pushEvent('Bring your vehicle here (or sit in it) to Repair & Respray.', 'info');
      return;
    }
    const inOutskirts = isInOutskirts(this.city, local.pos.z);
    const respray = this.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
    const atAutoBay = respray ? distXZ(local.pos, { x: respray.x, y: 0, z: respray.z }) < 12 : false;
    if (!inOutskirts && !atAutoBay) {
      this.sandbox.pushEvent('Drive back to Outskirts Settlement or Quick-Spray Auto Bay to Repair & Respray!', 'alert');
      return;
    }
    if (v.health >= v.maxHealth && !v.disabled) {
      this.sandbox.pushEvent(`${v.label} is already in perfect shape.`, 'info');
      return;
    }
    const cost = repairCost(v);
    const paid = payClean(this.career, cost);
    if (!paid) {
      this.sandbox.pushEvent(`Need $${cost} Clean Cash to repair & respray ${v.label}.`, 'info');
      return;
    }
    v.health = v.maxHealth;
    v.disabled = false;
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`${v.label} repaired & resprayed for $${cost} (${paid})!`, 'success');
  }

  /** Hideout terminal: take the whole dirty-cash stash back onto you (only inside your hideout) */
  public hideoutTakeStash(): void {
    if (this.getLocalAgent().insideBuildingId !== this.city.placements.hideout?.siteId) {
      this.sandbox.pushEvent('The stash is at your hideout.', 'info');
      return;
    }
    const res = takeFromStash(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  /**
   * The illicit item in your hands that [E] at the hideout would hide (#45): the one in the active slot if it
   * qualifies, else the first that does. Dirty cash has its own stash, and the pistol stays on you.
   */
  private hideableInHands(local: AgentState): ItemEntity | null {
    const held = local.slots
      .map((id) => (id ? this.items.find((i) => i.id === id) : undefined))
      .filter((i): i is ItemEntity => !!i && isIllicit(i.kind) && i.kind !== 'cash_dirty' && i.kind !== 'sidearm');
    const active = local.slots[local.activeSlot];
    return held.find((i) => i.id === active) ?? held[0] ?? null;
  }

  /** Hideout terminal: take the last hidden item back into your hands (#45) */
  public hideoutTakeHidden(): void {
    const local = this.getLocalAgent();
    if (local.insideBuildingId !== this.city.placements.hideout?.siteId) {
      this.sandbox.pushEvent('Hidden storage is at your hideout.', 'info');
      return;
    }
    const last = this.career.hiddenItems.at(-1);
    if (!last) {
      this.sandbox.pushEvent('Hidden storage is empty.', 'info');
      return;
    }
    const item = createItem(last.kind as keyof typeof ITEM_TEMPLATES, { ...local.pos });
    item.value = last.value;
    if (!giveItemToAgent(local, item)) {
      this.sandbox.pushEvent('Your hands are full. Put something down first.', 'info');
      return;
    }
    this.items.push(item);
    this.career.hiddenItems.pop();
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`Took the ${ITEM_TEMPLATES[last.kind]?.shortLabel ?? item.label} out of hidden storage.`, 'success');
  }

  public payDebt(): void {
    const res = payLoanSharkDebt(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutEquipRamBumper(): void {
    const van = this.getServiceVehicle((v) => v.archetype === 'van' || v.archetype === 'truck');
    if (!van) {
      this.sandbox.pushEvent('Bring your own Cargo Van or Box Truck here (or sit in it) to fit an Armored Ram Bumper.', 'info');
      return;
    }
    if (van.hasRamBumper) {
      this.sandbox.pushEvent(`Armored Ram Bumper already installed on ${van.label}!`, 'info');
      return;
    }
    if (!payClean(this.career, 2500)) {
      this.sandbox.pushEvent('Need $2,500 Clean Cash for Armored Ram Bumper.', 'info');
      return;
    }
    van.hasRamBumper = true;
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`Armored Ram Bumper installed on ${van.label}—can smash 1 Bridge Roadblock!`, 'gold');
  }

  public hideoutEndDayAndPayRent(): void {
    // a raid that was coming today lands while you sleep
    if (this.career.hideoutRaidAtSec !== null) this.runHideoutRaid();
    advanceWorkDay(this.career, this.city, this.sandbox.pushEvent, this.hideoutRaidRoll);
  }

  /** Dice for Hideout Raid tip-offs (#45); scenarios swap in a fixed roll */
  public hideoutRaidRoll: () => number = Math.random;

  /**
   * Hideout Raid (#45): police search your hideout. They take illicit goods lying there or in your cars parked
   * there, and stashed dirty cash above the hidden limit. Hidden Storage, and anything on you, is untouched.
   */
  private runHideoutRaid(): void {
    this.career.hideoutRaidAtSec = null;
    const home = resolveCityPlacementVec3(this.city, 'hideout');
    const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    const bays = this.city.garageBays;
    const homeBay = bays.reduce<(typeof bays)[number] | undefined>(
      (closest, bay) => !closest || distance(home, bay) < distance(home, closest) ? bay : closest,
      undefined,
    );
    const inRaidArea = (pos: { x: number; z: number }) => {
      if (distance(pos, home) > HIDEOUT_RAID_RADIUS) return false;
      if (!homeBay) return true;
      // The radius can overlap the next bay. Leave shared boundaries out of the raid.
      const distanceToHomeBay = distance(pos, homeBay);
      return !bays.some((bay) => bay !== homeBay && distance(pos, bay) <= distanceToHomeBay);
    };
    const local = this.getLocalAgent();
    const took: ItemKind[] = [];
    const seize = (item: ItemEntity | undefined) => {
      if (!item || item.consumed || !isIllicit(item.kind)) return false;
      item.consumed = true;
      item.holderId = null;
      item.inVehicleTrunkId = null;
      took.push(item.kind);
      return true;
    };
    for (const item of this.items) if (!item.holderId && !item.inVehicleTrunkId && inRaidArea(item.pos)) seize(item);
    for (const v of this.vehicles) {
      if (v.ownerId !== local.id || v.driverId || !inRaidArea(v.pos)) continue;
      v.trunkSlots = v.trunkSlots.filter((id) => !seize(this.items.find((i) => i.id === id)));
    }
    const cash = stashInTheOpen(this.career);
    this.career.hideoutDirtyCash -= cash;
    this.career.exposure = Math.max(0, this.career.exposure - RAID_EXPOSURE_RELIEF);
    saveCareerToStorage(this.career);

    const names = [...new Set(took)].map((k) => {
      const n = took.filter((x) => x === k).length;
      return `${n > 1 ? `${n}× ` : ''}${ITEM_TEMPLATES[k]?.shortLabel ?? k}`;
    });
    const lost = [...names, ...(cash > 0 ? [`$${cash.toLocaleString()} dirty from the stash`] : [])];
    const kept = this.career.hiddenItems.length > 0 || this.career.hideoutDirtyCash > 0 ? ' · Hidden storage untouched' : '';
    this.sandbox.pushEvent(`HIDEOUT RAIDED · ${lost.length > 0 ? `Seized: ${lost.join(', ')}` : 'They found nothing'}${kept}`, 'alert');
  }

  public setPinnedWaypoint(wp: { label: string; x: number; z: number } | null): void {
    this.career.pinnedWaypoint = wp;
    if (wp) this.sandbox.pushEvent(`MAP PINNED: ${wp.label}`, 'info');
  }

  private spawnAiFleetVan(): void {
    const id = `fleet_van_${this.vehicles.length + 1}`;
    const spec = VEHICLE_ARCHETYPES.van;
    const car: VehicleState = {
      id,
      archetype: 'van',
      label: `Bayline AI Fleet Van #${this.career.aiFleetCount}`,
      ownerId: LOCAL_AGENT_ID,
      isPersonalOwned: true,
      isStolen: false,
      hasRamBumper: false,
      locked: true,
      trunkOpen: false,
      trunkSlots: [],
      color: 0xe2e8f0,
      accentColor: 0x22c55e,
      pos: resolveCityPlacementVec3(this.city, 'fleet_outskirts'),
      vel: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      airTilt: 0,
      suspension: 0,
      suspensionVel: 0,
      drifting: false,
      grounded: true,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: `${id}_drv`,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: resolveCityPlacementVec3(this.city, 'fleet_outskirts'),
      lastSafeYaw: Math.PI,
      impactFlash: 0,
    };
    this.vehicles.push(car);
    this.agents.push({
      id: `${id}_drv`,
      name: `AI Freight Driver #${this.career.aiFleetCount}`,
      isLocal: false,
      isBot: true,
      isPolice: false,
      isFleetDriver: true,
      gang: null,
      suitColor: 0x1e3a5f,
      tieColor: 0x22c55e,
      pos: { ...car.pos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: car.yaw,
      pitch: 0,
      vehicleId: car.id,
      slots: [null, null, null],
      activeSlot: 0,
      utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false },
      masked: false,
      insideBuildingId: null,
      health: 100,
      alive: true,
      shootCooldown: 0,
      botState: 'freight_route',
      walkPhase: 0,
    });
  }

  private spawnWorldEntities(): void {
    this.vehicles = [];
    this.agents = [];
    this.items = [];

    for (const sp of this.city.spawns) {
      const spec = VEHICLE_ARCHETYPES[sp.archetype];
      const gang = sp.gang ? GANGS[sp.gang] : null;
      const carColor =
        sp.archetype === 'police'
          ? 0xf8fafc
          : sp.archetype === 'van'
            ? 0xd6d3cd
            : sp.archetype === 'truck'
              ? 0xcbd5e1
              : sp.kind === 'street_car'
                ? 0x8d95a0
                : sp.kind === 'vehicle'
                  ? 0xc8c2b4
                  : sp.gang === 'pier_rats'
                    ? 0xa4383d
                    : sp.gang === 'scrapyard_kings'
                      ? 0x3b7d8e
                      : 0x5c6b7c;

      const isPlayerFleet = sp.id.startsWith('spawn_player_') || sp.id === 'spawn_freight_truck';
      this.vehicles.push({
        id: sp.id,
        archetype: sp.archetype,
        label: sp.label,
        ownerId: isPlayerFleet ? LOCAL_AGENT_ID : null,
        isPersonalOwned: isPlayerFleet,
        isStolen: sp.id.startsWith('spawn_burner_'),
        hasRamBumper: sp.archetype === 'police',
        locked: false,
        trunkOpen: false,
        trunkSlots: [],
        color: carColor,
        accentColor: sp.archetype === 'police' ? 0x1d4ed8 : (gang?.primary ?? PLAYER_CREW_COLORS.primary),
        pos: { x: sp.x, y: sp.baseY, z: sp.z },
        vel: { x: 0, y: 0, z: 0 },
        yaw: sp.yaw,
        pitch: 0,
        roll: 0,
        speed: 0,
        steerAngle: 0,
        wheelSpin: 0,
        gear: 1,
        rpm: 0.2,
        airTilt: 0,
        suspension: 0,
        suspensionVel: 0,
        drifting: false,
        grounded: true,
        health: spec.maxHealth,
        maxHealth: spec.maxHealth,
        disabled: false,
        driverId: null,
        sirenActive: false,
        airTime: 0,
        lastLaunchPos: null,
        lastSafePos: { x: sp.x, y: sp.baseY, z: sp.z },
        lastSafeYaw: sp.yaw,
        impactFlash: 0,
      });
    }

    // Local player spawned inside their sedan at assigned Outskirts Garage Bay
    const playerCar = this.vehicles[0];
    const bay = this.city.garageBays[(this.career.bayIndex - 1) % this.city.garageBays.length];
    const startId = this.city.initialDrivePlacementId;
    const placement = startId && this.city.placements[startId];
    const startingNode = placement ? findPlacement(this.city.sites, placement)?.node : undefined;
    if (startingNode) {
      playerCar.pos = { x: startingNode.x, y: startingNode.baseY, z: startingNode.z };
      playerCar.yaw = startingNode.yaw;
      playerCar.lastSafePos = { ...playerCar.pos };
      playerCar.lastSafeYaw = playerCar.yaw;
    } else if (bay) {
      playerCar.pos = { x: bay.x, y: 0, z: bay.z };
      playerCar.yaw = bay.yaw;
      playerCar.lastSafePos = { ...playerCar.pos };
      playerCar.lastSafeYaw = playerCar.yaw;
    }

    const localAgent: AgentState = {
      id: LOCAL_AGENT_ID,
      name: `Runner-01 (Bay ${this.career.bayIndex})`,
      isLocal: true,
      isBot: false,
      isPolice: false,
      isFleetDriver: false,
      gang: null,
      suitColor: PLAYER_CREW_COLORS.suit,
      tieColor: PLAYER_CREW_COLORS.tie,
      pos: { ...playerCar.pos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: playerCar.yaw,
      pitch: 0,
      vehicleId: playerCar.id,
      slots: [null, null, null],
      activeSlot: 0,
      utilityBelt: {
        mask: true,
        lockpick: true,
        keycard: false,
        jammer: false,
        drill: false,
      },
      masked: false,
      insideBuildingId: null,
      health: 100,
      alive: true,
      shootCooldown: 0,
      walkPhase: 0,
    };
    playerCar.driverId = localAgent.id;
    this.agents.push(localAgent);

    // Spawn Cyber-Precinct Police & Rival Gang Traffic Bots
    const botDefs: { spawnId: string; id: string; name: string; gang: GangId | null; police?: boolean }[] = [
      { spawnId: 'spawn_bot_pier_rats', id: 'bot_pier_rats', name: 'Pier Rats Driver', gang: 'pier_rats' },
      { spawnId: 'spawn_bot_scrapyard_kings', id: 'bot_scrapyard_kings', name: 'Scrapyard Kings Driver', gang: 'scrapyard_kings' },
      { spawnId: 'spawn_bot_chrome_alley', id: 'bot_chrome_alley', name: 'Chrome Alley Crew Driver', gang: 'chrome_alley_crew' },
      { spawnId: 'spawn_police_1', id: 'bot_police_1', name: 'Cyber-Precinct Unit 01', gang: null, police: true },
      { spawnId: 'spawn_police_2', id: 'bot_police_2', name: 'Cyber-Precinct Unit 02', gang: null, police: true },
    ];

    for (const bd of botDefs) {
      const car = this.vehicles.find((v) => v.id === bd.spawnId);
      if (!car) continue;
      const look = bd.gang ? GANGS[bd.gang] : PLAYER_CREW_COLORS;
      const bot: AgentState = {
        id: bd.id,
        name: bd.name,
        isLocal: false,
        isBot: true,
        isPolice: Boolean(bd.police),
        isFleetDriver: false,
        gang: bd.gang,
        suitColor: bd.police ? 0x1e3a8a : look.suit,
        tieColor: bd.police ? 0x93c5fd : look.tie,
        pos: { ...car.pos },
        vel: { x: 0, y: 0, z: 0 },
        yaw: car.yaw,
        pitch: 0,
        vehicleId: car.id,
        slots: [null, null, null],
        activeSlot: 0,
        utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false },
        masked: false,
        insideBuildingId: null,
        health: 100,
        alive: true,
        shootCooldown: 0,
        botState: 'patrol',
        botHostileToLocal: false,
        walkPhase: 0,
      };
      car.driverId = bot.id;
      car.ownerId = bot.id;
      this.agents.push(bot);
    }

    // Spawn any previously hired AI Freight Fleet Vans
    for (let i = 0; i < this.career.aiFleetCount; i++) {
      this.spawnAiFleetVan();
    }

    // Cars still in the impound lot when the game was saved wait there again (#82). Ids that no longer
    // spawn (e.g. a dev cheat car) are dropped, so the save never holds a car you can't get back.
    this.career.impoundedVehicleIds = this.career.impoundedVehicleIds.filter((id) => {
      const car = this.vehicles.find((v) => v.id === id && v.ownerId === LOCAL_AGENT_ID);
      if (!car || !this.city.placements.impound_lot) return false;
      if (localAgent.vehicleId === car.id) {
        // you start the session on foot at your bay instead of in a car that's still at the precinct
        localAgent.vehicleId = null;
        car.driverId = null;
      }
      this.parkInImpoundLot(car);
      return true;
    });

    // Starter Physical Item: 9mm Street Sidearm (starter $5k Dirty Cash lives in the wallet only — no duplicate cash item)
    const pistol = createItem('sidearm', localAgent.pos);
    this.items.push(pistol);
    giveItemToAgent(localAgent, pistol);

    // World E-Waste Scrap Bags around City & Outskirts
    for (const feature of LITTER_PLACEMENTS) {
      const bag = createItem('garbage_bag', resolveCityPlacementVec3(this.city, feature));
      bag.trashCount = 1;
      this.items.push(bag);
    }

    // Rooftop & Mezzanine Secret Stash Items
    const rooftopSecret = this.city.secretTriggers.find((s) => s.id === 'secret_rooftop_stash');
    if (rooftopSecret) {
      this.items.push(createItem('cyber_stash', { x: rooftopSecret.x, y: rooftopSecret.baseY + 0.25, z: rooftopSecret.z }));
    }
    const mezzSecret = this.city.secretTriggers.find((s) => s.id === 'secret_mezzanine_stash');
    if (mezzSecret) {
      this.items.push(createItem('cyber_stash', { x: mezzSecret.x, y: mezzSecret.baseY + 0.25, z: mezzSecret.z }));
    }

    this.sandbox.pushEvent('Welcome to Harbor City, 1986. Check your phone [P] for work.', 'gold');
  }

  public step(input: PlayerInput, dt: number): void {
    this.elapsedSec += dt;
    this.sandbox.tick(dt);

    const local = this.getLocalAgent();
    const inOutskirts = isInOutskirts(this.city, local.pos.z);

    // Combine static colliders with dynamic Bridge Roadblock Barricades
    const barricadeColliders = buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds);
    // Prop-library props: stand knocked ones back up, then knock over what fast vehicles are about to hit
    this.props.respawn(this.elapsedSec, [...this.vehicles, ...this.agents.filter((a) => !a.vehicleId)]);
    const carBodies = this.vehicles.map((v) => {
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      return { pos: v.pos, vel: v.vel, yaw: v.yaw, width: spec.width, length: spec.length, height: spec.height, mass: spec.mass * VEHICLE_KG };
    });
    this.props.knockByVehicles(carBodies, this.elapsedSec, dt);
    // vehicles meet props through their footprint (blockVehicles below); people on foot hit every standing prop
    const activeColliders = barricadeColliders.length > 0 ? [...this.staticColliders, ...barricadeColliders] : this.staticColliders;
    const footColliders = [...activeColliders, ...this.props.solid()];

    // 1. Discrete local player actions
    if (input.selectSlot !== null && input.selectSlot >= 0 && input.selectSlot <= 2) {
      local.activeSlot = input.selectSlot;
    }

    if (input.toggleMask && local.utilityBelt.mask) {
      local.masked = !local.masked;
      this.sandbox.pushEvent(
        local.masked
          ? 'MASK ON · Your crimes give half heat and can\'t be traced to you · Risk: police who see you masked in the City give +1 heat'
          : 'MASK OFF · Your crimes give full heat and can be traced to you',
        local.masked ? 'gold' : 'info'
      );
    }

    if (input.enterExitVehicle) {
      const res = tryToggleEnterExitVehicle(local, this.vehicles, this.items);
      if (res.action === 'entered' && res.vehicle) {
        this.sandbox.pushEvent(`Entered ${res.vehicle.label}`, 'info');
      } else if (res.action === 'exited') {
        this.sandbox.pushEvent('On foot — [E] interact/trunk/heist, [G] drop, [X] mask, [F] car', 'info');
      } else if (res.action === 'locked') {
        this.sandbox.pushEvent('Vehicle is locked!', 'alert');
      } else if (res.action === 'impounded' && res.vehicle) {
        this.sandbox.pushEvent(`${res.vehicle.label} is impounded. Pay $${IMPOUND_FEE.toLocaleString()} at the precinct front desk to get it back.`, 'alert');
      } else if (res.action === 'bulk' && res.item) {
        this.sandbox.pushEvent(`${res.item.label} is too big for the cabin. Load it in the trunk first.`, 'alert');
      }
    }

    if (input.lockCar) {
      const v = this.getLocalVehicle();
      if (v) {
        v.locked = !v.locked;
        v.ownerId = local.id;
        this.sandbox.pushEvent(`${v.label} ${v.locked ? 'LOCKED' : 'UNLOCKED'}`, 'info');
      }
    }

    if (input.drop) {
      const dropped = dropActiveItem(local, this.items);
      if (dropped) this.sandbox.pushEvent(`Dropped ${dropped.label}`, 'info');
    }

    if (input.interact) {
      this.handleLocalInteract(local);
    }

    if (input.trade) {
      this.handleLocalHandOff(local);
    }

    if (local.vehicleId) {
      this.fireBufferSec = 0;
    } else if (input.fireSidearm) {
      this.fireBufferSec = 0.18;
      this.fireBufferInput = { origin: input.aimOrigin, dir: input.aimDir };
    }
    if (this.fireBufferSec > 0 && local.shootCooldown <= 0 && this.fireBufferInput) {
      this.fireBufferSec = 0;
      this.handleFireSidearm(local, this.fireBufferInput.origin, this.fireBufferInput.dir);
    }
    this.fireBufferSec = Math.max(0, this.fireBufferSec - dt);
    if (local.shootCooldown > 0) local.shootCooldown = Math.max(0, local.shootCooldown - dt);

    // 2. Step all vehicles
    const canFreeRecover = this.career.heat === 0;
    for (const v of this.vehicles) {
      const callbacks = {
        onStuntLanding: (ev: { vehicleId: string; distanceMeters: number; airTime: number; surfaceId: string; clearedCanal: boolean }) => {
          if (ev.vehicleId === local.vehicleId) {
            recordStuntJump(this.sandbox.stunts, ev.distanceMeters, ev.surfaceId, this.sandbox.pushEvent);
            if (ev.clearedCanal) {
              this.sandbox.pushEvent('SECRET CANAL STUNT CROSSING CLEARED! Escaped into Outskirts!', 'success');
            }
          }
        },
        onBarricadeSmash: (veh: VehicleState, bridgeId: string) => {
          this.career.blockedBridgeIds = this.career.blockedBridgeIds.filter((id) => id !== bridgeId);
          const bridgeName = this.city.bridges.find((b) => b.id === bridgeId)?.name ?? 'BRIDGE';
          this.sandbox.pushEvent(`ARMORED RAM BUMPER SMASHED THE ${bridgeName.toUpperCase()} ROADBLOCK! (-42 Armor)`, 'gold');
          if (veh.health <= 15) this.sandbox.pushEvent(`${veh.label} armor critically damaged—repair at Outskirts Hideout!`, 'alert');
        },
        onCanalSplash: (veh: VehicleState) => {
          if (veh.id === local.vehicleId) {
            this.sandbox.pushEvent('SPLASHED IN HARBOR CANAL! Heavy vehicles cannot clear the 32m gap—recovered to shore.', 'alert');
          }
        },
      };

      if (v.driverId === local.id) {
        stepVehiclePhysics(v, input, this.city, activeColliders, dt, canFreeRecover, callbacks);
      } else if (v.driverId) {
        const bot = this.agents.find((a) => a.id === v.driverId);
        if (bot && bot.isBot) {
          const cmd = computeBotVehicleInput(
            bot,
            v,
            local,
            this.city,
            this.career.heat,
            this.career.blockedBridgeIds,
            this.elapsedSec,
            this.career.activeRaid
          );
          stepVehiclePhysics(v, cmd, this.city, activeColliders, dt, false);
        }
      } else {
        stepVehiclePhysics(
          v,
          { throttle: 0, steer: 0, handbrake: true, shiftUp: false, shiftDown: false, recover: false },
          this.city,
          activeColliders,
          dt,
          false
        );
      }
      // Rear doors latch shut once a driven vehicle pulls away (nobody drives with the cargo doors swinging).
      if (v.trunkOpen && v.driverId && Math.abs(v.speed) > 2.5) v.trunkOpen = false;
    }

    this.props.blockVehicles(this.vehicles.map((v, i) => ({ ...carBodies[i], yaw: v.yaw, pos: v.pos, vel: v.vel })));
    this.props.stepDebris(this.city, activeColliders, dt);

    // 3. Vehicle-to-vehicle collisions (ram damage, item spill, freight integrity)
    const carHits = resolveVehicleToVehicleCollisions(this.vehicles);
    for (const hit of carHits) {
      const attackerCar = this.vehicles.find((v) => v.id === hit.attackerId);
      const victimCar = this.vehicles.find((v) => v.id === hit.victimId);
      const attacker = attackerCar?.driverId ? this.agents.find((a) => a.id === attackerCar.driverId) : null;
      const victim = victimCar?.driverId ? this.agents.find((a) => a.id === victimCar.driverId) : null;

      // Damage Freight Pallets in trunk on hard crash!
      for (const car of [attackerCar, victimCar]) {
        if (!car || hit.impactSpeed < 8.5) continue;
        for (const tid of car.trunkSlots) {
          const it = this.items.find((i) => i.id === tid);
          if (it && it.kind === 'freight_pallet' && it.freightIntegrity !== undefined) {
            it.freightIntegrity = Math.max(25, it.freightIntegrity - Math.round(hit.impactSpeed * 1.4));
          }
        }
      }

      if (attacker && victim && hit.impactSpeed > 7.5) {
        if (attacker.isLocal && victim.isBot) {
          if (victim.isPolice) {
            this.addCrimeHeat(1, 'Rammed a police cruiser!');
          } else if (!victim.isFleetDriver) {
            victim.botHostileToLocal = true;
          }
        }
        // A hard ram shakes loot loose from bot drivers only; players never lose what's in their hands to a ram
        if (hit.impactSpeed > 10.0 && victim.isBot) {
          const spilled = spillOneItemOnImpact(victim, this.items);
          if (spilled) this.sandbox.pushEvent(`RAM IMPACT! ${victim.name} dropped ${spilled.label}!`, 'gold');
        }
      }
    }

    // 4. Sync agent positions / step on-foot WASD + Mouse-Look (update insideBuildingId even when driving into Hideout Bay 1!)
    const holdingBulk = local.slots.some((sid) => sid && this.items.find((i) => i.id === sid)?.category === 'bulk');
    for (const a of this.agents) {
      if (a.vehicleId) {
        const v = this.vehicles.find((c) => c.id === a.vehicleId);
        if (v) {
          a.pos = { ...v.pos };
          a.vel = { ...v.vel };
          a.yaw = v.yaw;
          if (a.isLocal) {
            const inside = getContainingInteriorBuilding(this.city, a.pos);
            a.insideBuildingId = inside ? inside.id : null;
          }
        }
      } else if (a.isLocal) {
        const before = { ...a.pos };
        stepAgentOnFoot(a, input, this.city, footColliders, dt, holdingBulk ? 0.78 : 1.0);
        pushAgentOutOfVehicles(a, this.vehicles);
        if (holdingBulk) {
          const carried = distXZ(before, a.pos);
          for (const sid of a.slots) {
            const it = sid ? this.items.find((i) => i.id === sid) : undefined;
            if (it?.kind === 'freight_pallet' && it.freightIntegrity !== undefined) {
              it.freightIntegrity = Math.max(25, it.freightIntegrity - carried * PALLET_HAND_CARRY_LOSS_PER_M);
            }
          }
        }
      }
    }

    // Tick heist cooldowns & dead police unit respawns
    for (const [id, rem] of this.heistCooldowns) {
      if (rem <= dt) this.heistCooldowns.delete(id);
      else this.heistCooldowns.set(id, rem - dt);
    }
    for (const [copId, rem] of this.policeRespawnTimers) {
      if (rem <= dt) {
        this.policeRespawnTimers.delete(copId);
        const cop = this.agents.find((a) => a.id === copId);
        if (cop) {
          cop.alive = true;
          cop.health = 100;
          cop.pos = resolveCityPlacementVec3(this.city, 'precinct_return');
          const cruiser = this.vehicles.find((v) => v.archetype === 'police' && !v.driverId);
          if (cruiser) {
            cruiser.driverId = cop.id;
            cruiser.health = cruiser.maxHealth;
            cruiser.disabled = false;
            cruiser.pos = resolveCityPlacementVec3(this.city, 'precinct_return');
            cop.vehicleId = cruiser.id;
          }
        }
      } else {
        this.policeRespawnTimers.set(copId, rem - dt);
      }
    }

    // 5. Step world items
    stepWorldItems(this.items, this.agents, this.city, dt);

    // 6. Step active timed Heist (Lockpick / Keycard / Bank Vault Drill)
    this.stepActiveHeist(local, dt);

    // 7. Chop shop cooldown
    if (this.chopShopCooldownSec > 0) this.chopShopCooldownSec = Math.max(0, this.chopShopCooldownSec - dt);

    // 8. Check Police Criminal Mask spotting & Busted box-in stakes inside City Limits
    this.stepPoliceDetectionAndBust(local, inOutskirts, dt);

    // 8b. Respawn E-Waste Scrap Bags when fewer than 3 remain
    const activeLitter = this.items.filter(
      (it) => it.kind === 'garbage_bag' && !it.holderId && !it.consumed && (it.trashCount ?? 0) > 0
    ).length;
    if (activeLitter < 3) {
      const feature = LITTER_PLACEMENTS[Math.floor(this.elapsedSec) % LITTER_PLACEMENTS.length];
      const bag = createItem('garbage_bag', resolveCityPlacementVec3(this.city, feature));
      bag.trashCount = 1;
      this.items.push(bag);
    }

    // 9. Tick Sandbox Economy (Day Clock, Hideout Benches, AI Fleet, Raids, Heat Cooling)
    tickCareerEconomy(this.career, this.city, inOutskirts, dt, this.sandbox.pushEvent, this.hideoutRaidRoll);
    if (this.career.hideoutRaidAtSec !== null && this.career.dayTimeSec >= this.career.hideoutRaidAtSec) this.runHideoutRaid();

    // 10. Safe Zones, Secrets, Freight/Taxi Drops
    this.checkZonesAndDeliveries(local);

    // 11. Broadcast state via Host-Authority RoomSync
    const activeItem = getActiveItem(local, this.items);
    const lv = this.getLocalVehicle();
    this.roomSync.broadcastState(
      {
        name: local.name,
        bayIndex: this.career.bayIndex,
        archetype: lv?.archetype ?? 'sedan',
        inVehicle: lv !== null,
        pos: { ...local.pos },
        yaw: local.yaw,
        pitch: lv?.pitch ?? local.pitch,
        roll: lv?.roll ?? 0,
        speed: lv?.speed ?? Math.hypot(local.vel.x, local.vel.z),
        heldItemLabel: activeItem?.label ?? null,
        heat: this.career.heat,
      },
      this.career.blockedBridgeIds,
      dt
    );
  }

  /**
   * One pistol shot. The aim ray (camera through the crosshair, or the agent's own yaw/pitch for the headless
   * harness) finds the point under the crosshair; the bullet then flies from the muzzle to that point, so a
   * wall or car between the gun and the target still stops it. Clicking without the pistol in hand draws it
   * from another slot instead of firing.
   */
  private handleFireSidearm(local: AgentState, aimOrigin: PlayerInput['aimOrigin'], aimDir: PlayerInput['aimDir']): void {
    const held = getActiveItem(local, this.items);
    if (!held || held.kind !== 'sidearm') {
      const gunSlot = local.slots.findIndex((id) => id !== null && this.items.find((i) => i.id === id)?.kind === 'sidearm');
      if (gunSlot >= 0) {
        local.activeSlot = gunSlot;
        local.shootCooldown = 0.25; // draw time
        this.sandbox.pushEvent('Drew the 9mm Sidearm.', 'info');
      } else {
        local.shootCooldown = 0.6;
        this.sandbox.pushEvent('No gun in hand. Buy a 9mm at the Hideout Terminal [U].', 'info');
      }
      return;
    }
    if (local.shootCooldown > 0) return;

    const fx = Math.sin(local.yaw);
    const fz = Math.cos(local.yaw);
    // Gun hand: in front of the right shoulder (right-hand side is (-cos yaw, sin yaw), see stepAgentOnFoot)
    const muzzle = { x: local.pos.x + fx * 0.62 - Math.cos(local.yaw) * 0.22, y: local.pos.y + 1.42, z: local.pos.z + fz * 0.62 + Math.sin(local.yaw) * 0.22 };

    if ((held.ammo ?? 0) <= 0) {
      local.shootCooldown = 0.3;
      this.sandbox.pushEvent('Click! 9mm magazine empty. Refill at the Hideout Terminal [U].', 'alert');
      this.pushShotEvent({ shooterId: local.id, kind: 'dry', from: muzzle, to: muzzle, hit: 'none', targetId: null, killed: false });
      return;
    }

    held.ammo = (held.ammo ?? 1) - 1;
    local.shootCooldown = SIDEARM_COOLDOWN_SEC;

    const barricades = buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds);
    const rayWorld = {
      colliders: barricades.length > 0 ? [...this.shotColliders, ...barricades] : this.shotColliders,
      ramps: this.city.ramps,
      vehicles: this.vehicles,
      agents: this.agents,
      ignoreAgentId: local.id,
    };

    // 1. What is under the crosshair?
    let origin = aimOrigin;
    let dir = aimDir;
    let minDist = 0;
    if (!origin || !dir || !Number.isFinite(dir.x + dir.y + dir.z + origin.x + origin.y + origin.z)) {
      const cp = Math.cos(local.pitch);
      origin = { x: local.pos.x, y: local.pos.y + 1.55, z: local.pos.z };
      dir = { x: fx * cp, y: Math.sin(local.pitch), z: fz * cp };
    } else {
      const n = Math.hypot(dir.x, dir.y, dir.z) || 1;
      dir = { x: dir.x / n, y: dir.y / n, z: dir.z / n };
      // The camera sits behind the player: ignore anything between the lens and the player's body.
      minDist = Math.max(0, (local.pos.x - origin.x) * dir.x + (local.pos.y + 1.4 - origin.y) * dir.y + (local.pos.z - origin.z) * dir.z);
    }
    const aimHit = castRay(rayWorld, origin, dir, SIDEARM_RANGE + minDist, minDist);

    // 2. The bullet: from the shooter's chest (inside their own body, so never already inside a wall they are
    // pressed against, nor past a target standing point-blank) to the aim point. An aim point at or behind the
    // chest along the aim (something between the lens and the player, e.g. a target at point-blank range) fires
    // along the aim direction itself, at full range.
    const chest = { x: local.pos.x, y: local.pos.y + 1.4, z: local.pos.z };
    let bx = aimHit.point.x - chest.x;
    let by = aimHit.point.y - chest.y;
    let bz = aimHit.point.z - chest.z;
    let range = SIDEARM_RANGE;
    if (bx * dir.x + by * dir.y + bz * dir.z < 0.2) {
      bx = dir.x;
      by = dir.y;
      bz = dir.z;
    } else if (aimHit.kind !== 'none') {
      range = Math.min(SIDEARM_RANGE, Math.hypot(bx, by, bz) + 0.05);
    }
    const blen = Math.hypot(bx, by, bz) || 1;
    const bdir = { x: bx / blen, y: by / blen, z: bz / blen };
    const hit = castRay(rayWorld, chest, bdir, range);

    const hitTarget = hit.kind === 'agent' ? hit.agent : null;
    let killed = false;
    if (hitTarget) {
      hitTarget.health = Math.max(0, hitTarget.health - SIDEARM_DAMAGE);
      hitTarget.botHostileToLocal = true;
      if (hitTarget.health <= 0) {
        killed = true;
        hitTarget.alive = false;
        // Detach dead driver from their vehicle so it doesn't permanently lock!
        if (hitTarget.vehicleId) {
          const deadCar = this.vehicles.find((v) => v.id === hitTarget.vehicleId);
          if (deadCar && deadCar.driverId === hitTarget.id) deadCar.driverId = null;
          hitTarget.vehicleId = null;
        }
        if (hitTarget.isPolice) {
          this.policeRespawnTimers.set(hitTarget.id, 25);
        }
        spillOneItemOnImpact(hitTarget, this.items);
        this.sandbox.pushEvent(`SHOT HIT! Neutralized ${hitTarget.name}!`, 'alert');
      } else {
        this.sandbox.pushEvent(`SHOT HIT ${hitTarget.name} (${Math.round(hitTarget.health)} HP)`, 'gold');
      }
    }
    this.pushShotEvent({
      shooterId: local.id,
      kind: 'shot',
      from: muzzle,
      to: hit.point,
      hit: hit.kind,
      targetId: hitTarget?.id ?? hit.vehicle?.id ?? null,
      killed,
    });

    if (!isInOutskirts(this.city, local.pos.z)) {
      this.addCrimeHeat(2, 'Gunfire reported in public district!');
    }
  }

  private pushShotEvent(ev: Omit<ShotEvent, 'seq'>): void {
    this.shotEvents.push({ ...ev, seq: ++this.shotSeq });
    if (this.shotEvents.length > 16) this.shotEvents.shift();
  }

  private handleLocalInteract(local: AgentState): void {
    // 1. Outskirts Chop Shop Carjacking Delivery (eject player AT Outskirts BEFORE relocating burner!)
    const lv = this.getLocalVehicle();
    if (lv) {
      const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
      if (chop && lv.isStolen && distXZ(lv.pos, { x: chop.x, y: 0, z: chop.z }) < chop.radius + 2) {
        if (this.chopShopCooldownSec > 0) {
          this.sandbox.pushEvent(`Chop shop is busy stripping the last car—come back in ${Math.ceil(this.chopShopCooldownSec)}s.`, 'info');
          return;
        }
        this.chopShopCooldownSec = CHOP_SHOP_COOLDOWN_SEC;
        this.career.cleanCash += CHOP_PAY_CLEAN;
        this.career.dirtyCash += CHOP_PAY_DIRTY;
        // Eject player right here at Outskirts Chop Shop FIRST
        tryToggleEnterExitVehicle(local, this.vehicles);
        // Recycle stolen burner back to city & keep isStolen=true (repeatable, gated by CHOP_SHOP_COOLDOWN_SEC)
        lv.pos = resolveCityPlacementVec3(this.city, 'spawn_burner_1');
        lv.vel = { x: 0, y: 0, z: 0 };
        lv.health = lv.maxHealth;
        lv.disabled = false;
        lv.isStolen = true;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`CHOP SHOP DELIVERY: +$${CHOP_PAY_CLEAN} Clean & +$${CHOP_PAY_DIRTY} Dirty Cash.`, 'success');
        return;
      }

      // Auto Respray Front Bay (drive-in repair & respray)
      const respray = this.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
      if (respray && distXZ(lv.pos, { x: respray.x, y: 0, z: respray.z }) < 7.0) {
        this.hideoutRepairAndRespray();
        return;
      }
    }

    // 2. Collect output from 3D Modular Hideout Racks inside Bay 1
    if (local.insideBuildingId === this.city.placements.hideout?.siteId) {
      let collectedCash = 0;
      let collectedCrates = 0;
      for (const r of this.career.racks) {
        if (r.outputReady <= 0) continue;
        if (r.kind === 'money_printer') {
          collectedCash += r.outputReady * RACK_CATALOG.money_printer.yieldDirty;
        } else if (r.kind === 'cyber_bench') {
          for (let i = 0; i < r.outputReady; i++) {
            const crate = createItem('cyber_stash', local.pos);
            this.items.push(crate);
            if (!giveItemToAgent(local, crate)) crate.pos = { x: local.pos.x + 1, y: 0.3, z: local.pos.z };
            collectedCrates++;
          }
        }
        r.outputReady = 0;
      }
      if (collectedCash > 0 || collectedCrates > 0) {
        this.career.dirtyCash += collectedCash;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(
          `HIDEOUT BENCHES COLLECTED: +$${collectedCash.toLocaleString()} Dirty Cash${collectedCrates > 0 ? ` & ${collectedCrates} Cyber-Tech Stash Crate(s)` : ''}!`,
          'gold'
        );
        return;
      }
    }

    // 3. Community Service Recycling (Requires trashCount > 0 to cash in; empty bag cannot be exploited!)
    const recycle = this.city.freightNodes.find((n) => n.kind === 'recycling');
    if (recycle && distXZ(local.pos, { x: recycle.x, y: 0, z: recycle.z }) < recycle.radius + 2) {
      const held = getActiveItem(local, this.items);
      if (held && held.kind === 'garbage_bag') {
        const count = held.trashCount ?? 0;
        if (count <= 0) {
          this.sandbox.pushEvent('Bag is empty. Scoop litter around the city with [E], then bring it back to City Hall.', 'info');
          return;
        }
        local.slots[local.activeSlot] = null;
        held.consumed = true;
        const pay = count * 600;
        this.career.cleanCash += pay;
        this.career.heat = Math.max(0, this.career.heat - 1);
        updateBridgeRoadblocks(this.career, this.city);
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`CITY HALL: Turned in ${count} bag(s) for +$${pay.toLocaleString()} Clean Cash (-1 Heat)!`, 'success');
        return;
      }
      if (!local.vehicleId) {
        const freeBag = createItem('garbage_bag', local.pos);
        freeBag.trashCount = 0;
        this.items.push(freeBag);
        if (giveItemToAgent(local, freeBag)) {
          this.sandbox.pushEvent('City Hall issued you a Community Service bag (0/5). Scoop litter around the city and bring it back for Clean Cash.', 'success');
          return;
        }
      }
    }

    // 3b. Scoop loose city litter into held Garbage Bag (up to 5 per bag!)
    if (!local.vehicleId) {
      const held = getActiveItem(local, this.items);
      if (held && held.kind === 'garbage_bag' && (held.trashCount ?? 0) < 5) {
        const litter = this.items.find(
          (it) =>
            it.kind === 'garbage_bag' &&
            it.id !== held.id &&
            (it.trashCount ?? 0) > 0 &&
            !it.holderId &&
            !it.inVehicleTrunkId &&
            !it.consumed &&
            distXZ(local.pos, it.pos) < 3.6
        );
        if (litter) {
          litter.consumed = true;
          held.trashCount = Math.min(5, (held.trashCount ?? 0) + (litter.trashCount ?? 0));
          held.label = `Garbage Bag (${held.trashCount}/5)`;
          this.sandbox.pushEvent(`Collected city litter! Bag now ${held.trashCount}/5—return to City Hall for Clean Cash.`, 'success');
          return;
        }
      }
    }

    // 4. Rear-Bumper Hinged Trunk Loading/Unloading (on foot!)
    if (!local.vehicleId) {
      const trunkCar = findNearestVehicleRearTrunk(local, this.vehicles);
      if (trunkCar?.impounded) {
        this.sandbox.pushEvent(`${trunkCar.label} is impounded: the trunk stays shut until you pay the fee.`, 'alert');
        return;
      }
      if (trunkCar) {
        // Step to the middle of the doors and turn to face the open bay: the player loads into the doorway,
        // not with their back to it or the load pushed into a swung-open door.
        const back = VEHICLE_ARCHETYPES[trunkCar.archetype].length * 0.5;
        const doorX = trunkCar.pos.x - Math.sin(trunkCar.yaw) * back;
        const doorZ = trunkCar.pos.z - Math.cos(trunkCar.yaw) * back;
        const lat = (local.pos.x - doorX) * Math.cos(trunkCar.yaw) - (local.pos.z - doorZ) * Math.sin(trunkCar.yaw);
        const behind = -((local.pos.x - doorX) * Math.sin(trunkCar.yaw) + (local.pos.z - doorZ) * Math.cos(trunkCar.yaw));
        if (behind > 0.2 && Math.abs(lat) < 1.6) {
          const stand = Math.max(0.6, Math.min(1.1, behind));
          local.pos.x = doorX - Math.sin(trunkCar.yaw) * stand;
          local.pos.z = doorZ - Math.cos(trunkCar.yaw) * stand;
        }
        if (Math.hypot(doorX - local.pos.x, doorZ - local.pos.z) > 0.3) local.yaw = Math.atan2(doorX - local.pos.x, doorZ - local.pos.z);
        const res = loadOrUnloadVehicleTrunk(local, trunkCar, this.items);
        this.sandbox.pushEvent(res.message, res.ok ? 'gold' : 'alert');
        return;
      }
    }

    // 5. Start Tiered Heist / Street Hustle Node (Lockpick / Extort / Keycard / Timed Bank Drill)
    if (!local.vehicleId && !this.activeHeist) {
      for (const hn of this.city.heistNodes) {
        if (Math.abs(local.pos.y - hn.baseY) < 2 && distXZ(local.pos, { x: hn.x, y: hn.baseY, z: hn.z }) < 4.5) {
          const cd = this.heistCooldowns.get(hn.id);
          if (cd && cd > 0) {
            this.sandbox.pushEvent(`${hn.name} recently hit—security lockdown (${Math.ceil(cd)}s remaining).`, 'info');
            return;
          }
          if (hn.requiredTool && !local.utilityBelt[hn.requiredTool]) {
            this.sandbox.pushEvent(`Requires ${hn.requiredTool.toUpperCase()} on Utility Belt (buy at Hideout [U])!`, 'alert');
            return;
          }
          const jammed = hn.jammerSupported && local.utilityBelt.jammer;
          this.activeHeist = {
            nodeId: hn.id,
            label: hn.name,
            progress: 0,
            durationSec: hn.durationSec,
            jammed,
          };
          this.sandbox.pushEvent(
            `STARTED ${hn.name.toUpperCase()} (${hn.durationSec}s)${jammed ? ' — ALARM JAMMED!' : ' — STAY CLOSE!'}`,
            'gold'
          );
          return;
        }
      }
    }

    // 6a. Bank loose Dirty Cash stacks inside your Hideout Bay
    if (local.insideBuildingId === this.city.placements.hideout?.siteId) {
      // Hidden Storage first (#45): an illicit crate or duffel in your hands goes where a raid won't look
      const hide = this.hideableInHands(local);
      const hideCap = hiddenSlotCap(this.career);
      if (hide && this.career.hiddenItems.length < hideCap) {
        const cap = hideCap;
        const label = ITEM_TEMPLATES[hide.kind]?.shortLabel ?? hide.label;
        local.slots[local.slots.indexOf(hide.id)] = null;
        hide.holderId = null;
        hide.consumed = true;
        this.career.hiddenItems.push({ kind: hide.kind, value: hide.value });
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`Hid the ${label} in hidden storage (${this.career.hiddenItems.length}/${cap}). A raid won't find it.`, 'success');
        return;
      }
      const res = cashInCarriedItems(local, this.items, ['cash_dirty']);
      if (res.total > 0) {
        this.career.hideoutDirtyCash += res.total;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`Stashed $${res.total.toLocaleString()} Dirty Cash at the hideout. ${stashSplitText(this.career)}`, 'success');
        return;
      }
      if (this.career.dirtyCash > 0) {
        const stash = stashDirtyCash(this.career);
        this.sandbox.pushEvent(stash.msg, stash.ok ? 'success' : 'info');
        return;
      }
      if (hide) {
        this.sandbox.pushEvent(`Hidden storage is full (${hideCap}/${hideCap}). A bigger hideout has more room.`, 'alert');
        return;
      }
    }

    // 6c. Launder at an owned front: drop the dirty cash on you at the counter (#21)
    const front = this.ownedFrontAt(local);
    if (front) {
      const res = launderAtFront(this.career, this.city, front.id);
      this.sandbox.pushEvent(res.msg, res.raided ? 'alert' : res.ok ? 'success' : 'info');
      return;
    }

    // 6e. Precinct front desk: pay the impound fee to release a busted car (#44)
    const held = this.impoundedCarAtCounter(local);
    if (held) {
      const res = payImpoundFee(this.career, held);
      if (res.ok) held.impounded = false;
      this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'alert');
      return;
    }

    // 6d. Bank counter: deposit the Wallet, or withdraw when it's empty
    if (this.atBankCounter(local)) {
      const bank = useBankCounter(this.career);
      this.sandbox.pushEvent(bank.msg, bank.ok ? 'success' : 'info');
      return;
    }

    // 6b. Sell goods to the Chrome Alley Fence
    if (local.insideBuildingId === this.city.placements.fence?.siteId) {
      const res = cashInCarriedItems(local, this.items, ['cyber_stash']);
      if (res.total > 0) {
        this.career.dirtyCash += res.total;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`FENCE PAID: Sold ${res.cashedIn.length} item(s) for +$${res.total.toLocaleString()} Dirty Cash`, 'success');
        return;
      }
    }

    // 7. Pick Up Nearest Loose Physical Item (on foot only!)
    const picked = tryPickupNearestItem(local, this.items, 3.6);
    if (picked) {
      this.sandbox.pushEvent(`Picked up ${picked.label}`, 'gold');
    } else if (local.vehicleId) {
      this.sandbox.pushEvent('Step out of vehicle [F] to pick up items or load trunk.', 'info');
    }
  }

  private stepActiveHeist(local: AgentState, dt: number): void {
    if (!this.activeHeist) return;
    const node = this.city.heistNodes.find((n) => n.id === this.activeHeist!.nodeId);
    if (!node || local.vehicleId || Math.abs(local.pos.y - node.baseY) >= 2 || distXZ(local.pos, { x: node.x, y: node.baseY, z: node.z }) > 6.0) {
      this.sandbox.pushEvent('Heist interrupted—moved too far from target!', 'alert');
      this.activeHeist = null;
      return;
    }

    this.activeHeist.progress += dt / this.activeHeist.durationSec;
    if (this.activeHeist.progress < 1) return;

    // Heist Complete! Spawn physical loot!
    if (node.rewardKind === 'vault_duffel') {
      const duffel = createItem('vault_duffel', { x: node.x, y: node.baseY + 0.5, z: node.z });
      duffel.value = node.rewardValue;
      this.items.push(duffel);
      if (!giveItemToAgent(local, duffel)) duffel.pos = { x: local.pos.x, y: 0.4, z: local.pos.z };
      this.sandbox.pushEvent('BANK VAULT CRACKED! Grabbed HEAVY BULK Gold Duffel—load into a Cargo Van trunk!', 'success');
    } else if (node.rewardKind === 'cyber_stash') {
      const crate = createItem('cyber_stash', { x: node.x, y: node.baseY + 0.5, z: node.z });
      crate.value = node.rewardValue;
      this.items.push(crate);
      if (!giveItemToAgent(local, crate)) crate.pos = { x: local.pos.x, y: 0.4, z: local.pos.z };
      this.sandbox.pushEvent('LAB VAULT BREACHED! Acquired high-value Cyber-Tech Stash Crate!', 'success');
    } else {
      this.career.dirtyCash += node.rewardValue;
      this.sandbox.pushEvent(`${node.name.toUpperCase()} COMPLETE! +$${node.rewardValue.toLocaleString()} Dirty Cash!`, 'success');
    }

    const heatAdd = this.activeHeist.jammed ? Math.max(1, node.heatGain - 1) : node.heatGain;
    this.addCrimeHeat(heatAdd, `${node.name} alarm triggered!`);
    this.heistCooldowns.set(node.id, 45);
    saveCareerToStorage(this.career);
    this.activeHeist = null;
  }

  private stepPoliceDetectionAndBust(local: AgentState, inOutskirts: boolean, dt: number): void {
    if (inOutskirts) {
      this.career.bustedTimer = 0;
      return;
    }

    const policeUnits = this.agents.filter((a) => a.isPolice && a.alive);
    let closeCop = false;

    for (const cop of policeUnits) {
      const d = distXZ(local.pos, cop.pos);
      // Masked player inside City Limits gets spotted and flagged Criminal!
      if (local.masked && this.career.heat === 0 && d < 26) {
        this.addHeat(1, 'Police spotted masked suspect inside City Limits!');
      }
      if (d < 7.2) closeCop = true;
    }

    const lv = this.getLocalVehicle();
    const speed = lv ? Math.abs(lv.speed) : Math.hypot(local.vel.x, local.vel.z);

    if (this.career.heat >= 1 && closeCop && speed < 3.5) {
      this.career.bustedTimer += dt;
      if (this.career.bustedTimer >= 3.5) {
        this.triggerBusted(local);
      }
    } else {
      this.career.bustedTimer = Math.max(0, this.career.bustedTimer - dt * 1.5);
    }
  }

  private triggerBusted(local: AgentState): void {
    // #44 (ADR-015): confiscate only Illicit Goods on you and in your car; legit job cargo stays and the job carries on
    const seized: ItemKind[] = [];
    const seize = (id: string | null): boolean => {
      const it = id ? this.items.find((x) => x.id === id) : undefined;
      if (!it || !isIllicit(it.kind)) return false;
      it.consumed = true;
      it.holderId = null;
      it.inVehicleTrunkId = null;
      seized.push(it.kind);
      return true;
    };
    const kept: ItemKind[] = [];
    const keep = (id: string | null) => {
      const it = id ? this.items.find((x) => x.id === id) : undefined;
      if (it) kept.push(it.kind);
    };
    const searchTrunk = (v: VehicleState): void => {
      v.trunkSlots = v.trunkSlots.filter((tid) => !seize(tid));
      v.trunkSlots.forEach(keep);
    };
    for (let i = 0; i < local.slots.length; i++) {
      if (seize(local.slots[i])) local.slots[i] = null;
      else keep(local.slots[i]);
    }
    const lv = this.getLocalVehicle();
    let impounded: VehicleState | null = null;
    if (lv) {
      // Caught in a car: it goes to the precinct impound lot as it is (no free repair) and you're
      // walked out of the front desk. A stolen car goes back to the street; it was never yours.
      searchTrunk(lv);
      lv.driverId = null;
      lv.vel = { x: 0, y: 0, z: 0 };
      lv.speed = 0;
      lv.trunkOpen = false;
      local.vehicleId = null;
      if (lv.isPersonalOwned && lv.ownerId === local.id) {
        this.parkInImpoundLot(lv);
        if (!this.career.impoundedVehicleIds.includes(lv.id)) this.career.impoundedVehicleIds.push(lv.id);
        impounded = lv;
      }
      local.pos = resolveCityPlacementVec3(this.city, 'impound_counter');
      // face the lot, so the first thing you see is where your car is waiting
      local.yaw = Math.atan2(lv.pos.x - local.pos.x, lv.pos.z - local.pos.z);
    } else {
      // On-foot bust: Police also search the trunk of any personal owned vehicle parked within 24m
      for (const v of this.vehicles) {
        if (v.isPersonalOwned && distXZ(local.pos, v.pos) <= 24.0) searchTrunk(v);
      }
      local.pos = resolveCityPlacementVec3(this.city, 'hideout_agent_return');
    }

    const seizedDirty = this.career.dirtyCash;
    this.career.dirtyCash = 0;
    const fine = bustFine(this.career.heat, seized);
    const { toDebt } = chargeFine(this.career, fine);
    this.career.heat = 0;
    this.career.bustedTimer = 0;
    this.career.blockedBridgeIds = [];
    local.masked = false;
    saveCareerToStorage(this.career);

    // Short and scannable: what went, what it cost, what you kept (#44 blind review)
    const names = (kinds: ItemKind[]) =>
      [...new Set(kinds)].map((k) => {
        const n = kinds.filter((x) => x === k).length;
        return `${n > 1 ? `${n}× ` : ''}${ITEM_TEMPLATES[k]?.shortLabel ?? k}`;
      });
    const dirtyTaken = seizedDirty + seized.filter((k) => k === 'cash_dirty').length * ITEM_TEMPLATES.cash_dirty.value;
    const took = [...names(seized.filter((k) => k !== 'cash_dirty')), ...(dirtyTaken > 0 ? [`$${dirtyTaken.toLocaleString()} dirty`] : [])];
    const fineText = fine === 0 ? 'No fine' : `Fine $${fine.toLocaleString()}${toDebt > 0 ? ` ($${toDebt.toLocaleString()} to debt)` : ' paid'}`;
    this.sandbox.pushEvent(
      `BUSTED · Seized: ${took.length > 0 ? took.join(', ') : 'nothing'} · ${fineText}${kept.length > 0 ? ` · Kept: ${names(kept).join(', ')}` : ''}${impounded ? ` · ${impounded.label} impounded: $${IMPOUND_FEE.toLocaleString()} at the precinct desk` : lv ? ' · Released at the precinct' : ' · Back at the hideout'}`,
      'alert'
    );
  }

  private handleLocalHandOff(local: AgentState): void {
    let nearest: AgentState | null = null;
    let bestD = 6.2;
    for (const a of this.agents) {
      if (a.id === local.id || !a.alive || a.isPolice || a.isFleetDriver || a.botHostileToLocal) continue;
      const d = distXZ(local.pos, a.pos);
      if (d < bestD && Math.abs(local.pos.y - a.pos.y) < 2.5) {
        bestD = d;
        nearest = a;
      }
    }

    if (!nearest) {
      this.sandbox.pushEvent('Move closer to an agent to hand off an item.', 'info');
      return;
    }

    const res = handOffActiveItem(local, nearest, this.items);
    if (res.ok && res.item) {
      this.sandbox.pushEvent(`Handed ${res.item.label} to ${nearest.name}`, 'gold');
    } else if (res.reason) {
      this.sandbox.pushEvent(res.reason, 'info');
    }
  }

  private checkZonesAndDeliveries(local: AgentState): void {
    // Secret rooftop triggers
    for (const st of this.city.secretTriggers) {
      if (this.triggeredSecrets.has(st.id)) continue;
      if (distXZ(local.pos, { x: st.x, y: st.baseY, z: st.z }) < st.radius && Math.abs(local.pos.y - st.baseY) < 2.2) {
        this.triggeredSecrets.add(st.id);
        this.sandbox.stunts.discoveredSecrets.add(st.id);
        this.career.dirtyCash += st.rewardCash;
        this.sandbox.pushEvent(`SECRET ROUTE DISCOVERED: ${st.name}! +$${st.rewardCash.toLocaleString()} Dirty Cash!`, 'gold');
      }
    }

    // Active Motor Town Freight / Night-Cab Contract completion!
    const fj = this.career.activeFreightJob;
    if (fj) {
      const pickup = this.city.freightNodes.find((n) => n.id === fj.pickupNodeId);
      const dropoff = this.city.freightNodes.find((n) => n.id === fj.dropoffNodeId);
      const lv = this.getLocalVehicle();

      if (fj.kind === 'pallet') {
        // Must physically carry or load the spawned Freight Pallet into a Van/Truck trunk!
        const pallet = this.items.find(
          (it) =>
            it.kind === 'freight_pallet' &&
            !it.consumed &&
            (it.holderId === local.id || (lv && it.inVehicleTrunkId === lv.id))
        );
        // #72: on foot at the drop-off, a pallet left in a stopped van parked close by still unloads
        const parked = !pallet && !lv && fj.pickedUp && dropoff ? this.parkedFreightNearDropoff(local, dropoff) : null;
        if (!fj.pickedUp && pallet) {
          fj.pickedUp = true;
          if (dropoff) this.career.pinnedWaypoint = { label: `DELIVER: ${dropoff.name}`, x: dropoff.x, z: dropoff.z };
          this.sandbox.pushEvent(
            pallet.holderId === local.id
              ? `PALLET IN HAND! Load it into a van or truck trunk [E at the rear], then drive to ${dropoff?.name ?? 'destination'}.`
              : `FREIGHT PALLET LOADED! Drive smoothly to ${dropoff?.name ?? 'destination'}!`,
            'success'
          );
        } else if (
          fj.pickedUp &&
          dropoff &&
          distXZ(local.pos, { x: dropoff.x, y: 0, z: dropoff.z }) < dropoff.radius + 2.5 &&
          ((pallet &&
            // a load in the hold is unloaded once the van has come to a stop (not handed over at speed)
            (pallet.holderId === local.id || (lv !== null && lv !== undefined && Math.abs(lv.speed) < 1.2))) ||
            parked)
        ) {
          const delivered = (pallet ?? parked!.pallet)!;
          const unloadFrom = lv ?? parked?.vehicle ?? null;
          const integrity = Math.max(0.25, (delivered.freightIntegrity ?? 100) / 100);
          const pay = Math.round(fj.payoutClean * integrity);
          // Consume delivered pallet from hand or trunk
          const slotIdx = local.slots.indexOf(delivered.id);
          if (slotIdx !== -1) local.slots[slotIdx] = null;
          if (unloadFrom) {
            const tIdx = unloadFrom.trunkSlots.indexOf(delivered.id);
            if (tIdx !== -1) {
              unloadFrom.trunkSlots.splice(tIdx, 1);
              unloadFrom.trunkOpen = true; // the rear doors swing open and the load comes out
            }
          }
          delivered.holderId = null;
          delivered.inVehicleTrunkId = null;
          delivered.consumed = true;
          this.career.cleanCash += pay;
          this.career.activeFreightJob = null;
          this.career.pinnedWaypoint = null;
          const legit = this.legitWorkLowersExposure();
          saveCareerToStorage(this.career);
          this.sandbox.pushEvent(`FREIGHT PALLET DELIVERED! +$${pay.toLocaleString()} Clean Cash (${Math.round(integrity * 100)}% cargo integrity)!${legit}`, 'success');
        }
      } else {
        // Night-Cab requires driving an actual vehicle (not on foot!)
        if (lv && !fj.pickedUp && pickup && distXZ(lv.pos, { x: pickup.x, y: 0, z: pickup.z }) < pickup.radius + 2) {
          fj.pickedUp = true;
          if (dropoff) this.career.pinnedWaypoint = { label: `TAXI DROP: ${dropoff.name}`, x: dropoff.x, z: dropoff.z };
          this.sandbox.pushEvent(`PASSENGER ON BOARD! Drive smoothly to ${dropoff?.name ?? 'destination'}!`, 'success');
        } else if (lv && fj.pickedUp && dropoff && distXZ(lv.pos, { x: dropoff.x, y: 0, z: dropoff.z }) < dropoff.radius + 2) {
          const integrity = Math.max(0.5, lv.health / lv.maxHealth);
          const pay = Math.round(fj.payoutClean * integrity);
          this.career.cleanCash += pay;
          this.career.activeFreightJob = null;
          this.career.pinnedWaypoint = null;
          const legit = this.legitWorkLowersExposure();
          saveCareerToStorage(this.career);
          this.sandbox.pushEvent(`NIGHT-CAB FARE COMPLETE! +$${pay.toLocaleString()} Clean Cash (${Math.round(integrity * 100)}% ride rating)!${legit}`, 'success');
        }
      }
    }

    // Hold-and-Evacuate City Front Raid Defense: stay within 14m for 8s while raiders converge -> clears raid & adds +1 Heat!
    if (this.career.activeRaid && this.career.activeRaid.active) {
      if (distXZ(local.pos, { x: this.career.activeRaid.x, y: 0, z: this.career.activeRaid.z }) < 14) {
        this.raidHoldSec += 1 / 60;
        if (this.raidHoldSec >= 8.0) {
          this.raidHoldSec = 0;
          this.sandbox.pushEvent(`SECURED ${this.career.activeRaid.frontName} FROM RAID! +1 Heat — evacuate across an Exit Bridge!`, 'success');
          this.career.activeRaid = null;
          this.addHeat(1, 'Escaping defended City Front raid!');
        }
      } else {
        this.raidHoldSec = Math.max(0, this.raidHoldSec - 1 / 120);
      }
    } else {
      this.raidHoldSec = 0;
    }

    // Bank Vault / Outskirts Hideout Bulk Gold Duffel dropoff!
    if (local.insideBuildingId === this.city.placements.hideout?.siteId) {
      const lv = this.getLocalVehicle();
      const duffelsInHand = local.slots.filter((sid) => sid && this.items.find((i) => i.id === sid)?.kind === 'vault_duffel');
      for (const sid of duffelsInHand) {
        const it = this.items.find((i) => i.id === sid)!;
        local.slots[local.slots.indexOf(sid)] = null;
        it.consumed = true;
        this.career.dirtyCash += it.value;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`EXTRACTED BANK VAULT DUFFEL TO HIDEOUT! +$${it.value.toLocaleString()} Dirty Cash!`, 'success');
      }
      if (lv) {
        for (let i = lv.trunkSlots.length - 1; i >= 0; i--) {
          const it = this.items.find((x) => x.id === lv.trunkSlots[i]);
          if (it && it.kind === 'vault_duffel') {
            lv.trunkSlots.splice(i, 1);
            it.consumed = true;
            this.career.dirtyCash += it.value;
            saveCareerToStorage(this.career);
            this.sandbox.pushEvent(`UNLOADED BANK VAULT DUFFEL AT HIDEOUT! +$${it.value.toLocaleString()} Dirty Cash!`, 'success');
          }
        }
      }
    }
  }

  /** On foot at the counter of a front you own */
  private ownedFrontAt(local: AgentState) {
    if (local.vehicleId) return undefined;
    return this.city.frontBusinesses.find((f) => this.career.ownedFrontIds.includes(f.id) && distXZ(local.pos, { x: f.x, y: 0, z: f.z }) < 4);
  }

  /** How far from the drop-off ring a parked van can stand and still be unloaded on foot (#72) */
  private static readonly UNLOAD_REACH = 8;

  /** This job's pallet (bound for this drop-off) in the hold of your own vehicle, stopped within reach of it (#72) */
  private parkedFreightNearDropoff(local: AgentState, dropoff: { id: string; x: number; z: number; radius: number }): { pallet: ItemEntity; vehicle: VehicleState } | null {
    for (const it of this.items) {
      if (!this.isJobPalletInVan(it, dropoff.id)) continue;
      const v = this.vehicles.find((veh) => veh.id === it.inVehicleTrunkId);
      // only your own van: a crewmate's parked van never unloads into your payout
      if (!v || v.ownerId !== local.id || v.driverId || Math.abs(v.speed) >= 1.2) continue;
      if (distXZ(v.pos, { x: dropoff.x, y: 0, z: dropoff.z }) < dropoff.radius + GameSimulation.UNLOAD_REACH) return { pallet: it, vehicle: v };
    }
    return null;
  }

  /** A live freight pallet in a vehicle hold, bound for this drop-off (not one left over from a dropped contract) */
  private isJobPalletInVan(it: ItemEntity, dropoffId: string): boolean {
    return it.kind === 'freight_pallet' && !it.consumed && !!it.inVehicleTrunkId && it.freightTargetNodeId === dropoffId;
  }

  /** On foot at the drop-off while the job's pallet is still in a van too far away to unload (#72) */
  private freightLeftInVan(local: AgentState): string | null {
    const fj = this.career.activeFreightJob;
    if (!fj || fj.kind !== 'pallet' || !fj.pickedUp || local.vehicleId) return null;
    const dropoff = this.city.freightNodes.find((n) => n.id === fj.dropoffNodeId);
    if (!dropoff || distXZ(local.pos, { x: dropoff.x, y: 0, z: dropoff.z }) >= dropoff.radius + 2.5) return null;
    if (this.items.some((it) => it.kind === 'freight_pallet' && !it.consumed && it.holderId === local.id)) return null;
    const mine = (it: ItemEntity) => this.vehicles.some((v) => v.id === it.inVehicleTrunkId && v.ownerId === local.id);
    if (!this.items.some((it) => this.isJobPalletInVan(it, dropoff.id) && mine(it))) return null;
    return 'The pallet is still in your van · drive it onto the dock, or carry it here from the rear doors [E]';
  }

  /** Park a car in the first impound bay no other car is standing in (impounded, or released but not yet collected) */
  private parkInImpoundLot(car: VehicleState): void {
    const lot = resolveCityPlacementVec3(this.city, 'impound_lot');
    const bayZ = (bay: number) => lot.z + bay * IMPOUND_BAY_SPACING;
    let bay = 0;
    while (this.vehicles.some((v) => v !== car && Math.hypot(v.pos.x - lot.x, v.pos.z - bayZ(bay)) < IMPOUND_BAY_SPACING / 2)) bay++;
    car.pos = { x: lot.x, y: lot.y, z: bayZ(bay) };
    car.yaw = findPlacement(this.city.sites, this.city.placements.impound_lot)?.node.yaw ?? 0;
    car.impounded = true;
  }

  /** On foot at the precinct front desk while one of your cars is in the impound lot */
  private impoundedCarAtCounter(local: AgentState): VehicleState | undefined {
    if (local.vehicleId || !this.city.placements.impound_counter) return undefined;
    if (distXZ(local.pos, resolveCityPlacementVec3(this.city, 'impound_counter')) >= 3.5) return undefined;
    return this.vehicles.find((v) => v.impounded && v.ownerId === local.id);
  }

  /** On foot at the Clearing House Bank's front door */
  private atBankCounter(local: AgentState): boolean {
    if (local.vehicleId || !this.city.placements.bank_counter) return false;
    const counter = resolveCityPlacementVec3(this.city, 'bank_counter');
    return Math.abs(local.pos.y - counter.y) < 2 && distXZ(local.pos, counter) < 3.5;
  }

  private computeContextPrompt(local: AgentState): string | null {
    if (this.activeHeist) {
      return `EXECUTING ${this.activeHeist.label}: ${Math.round(this.activeHeist.progress * 100)}%${this.activeHeist.jammed ? ' [JAMMED]' : ''}`;
    }

    const leftInVan = this.freightLeftInVan(local);
    if (leftInVan) return leftInVan;

    if (local.insideBuildingId === this.city.placements.hideout?.siteId) {
      const ready = this.career.racks.reduce((acc, r) => acc + r.outputReady, 0);
      if (ready > 0) return `[E] Collect ${ready} ready Rack Output(s) · [U] Hideout Terminal`;
      const hide = this.hideableInHands(local);
      if (hide) {
        const cap = hiddenSlotCap(this.career);
        const label = ITEM_TEMPLATES[hide.kind]?.shortLabel ?? hide.label;
        if (this.career.hiddenItems.length < cap) return `[E] Hide the ${label} in hidden storage (${this.career.hiddenItems.length}/${cap}) · [U] Hideout Terminal`;
        if (!this.isHoldingKind(local, 'cash_dirty') && this.career.dirtyCash <= 0) return `Hidden storage full (${cap}/${cap}) · [U] Hideout Terminal`;
      }
      if (this.isHoldingKind(local, 'cash_dirty')) return '[E] Stash held Dirty Cash · [U] Hideout Terminal';
      if (this.career.dirtyCash > 0) return `[E] Stash $${this.career.dirtyCash.toLocaleString()} Dirty Cash · [U] Hideout Terminal`;
      return '[U] Open Hideout Shop, Racks & Freight Dispatch Terminal';
    }

    const front = this.ownedFrontAt(local);
    if (front) {
      const left = FRONT_DAILY_LAUNDER_CAP - (this.career.launderedTodayByFront[front.id] ?? 0);
      if (this.career.heat >= FRONT_REFUSES_AT_HEAT) return `${front.name.toUpperCase()}: too hot to launder (heat ${this.career.heat}) — lose the cops first`;
      if (left <= 0) return `${front.name.toUpperCase()}: today's $${FRONT_DAILY_LAUNDER_CAP.toLocaleString()} is washed — come back tomorrow`;
      if (this.career.dirtyCash <= 0) return `${front.name.toUpperCase()}: bring dirty cash to launder (${Math.round(front.launderRate * 100)}% to the Bank)`;
      const amount = Math.min(this.career.dirtyCash, left);
      return `[E] Launder $${amount.toLocaleString()} Dirty -> $${Math.round(amount * front.launderRate).toLocaleString()} Clean to the Bank (${Math.round(front.launderRate * 100)}%)${this.career.heat > 0 ? ' · risky at this heat' : ''}`;
    }

    const impounded = this.impoundedCarAtCounter(local);
    if (impounded) return `[E] Pay the $${IMPOUND_FEE.toLocaleString()} impound fee to release your ${impounded.label}`;

    if (this.atBankCounter(local)) {
      if (this.career.cleanCash > 0) return `[E] Deposit $${this.career.cleanCash.toLocaleString()} into the Bank (Bank $${this.career.bankCash.toLocaleString()})`;
      return this.career.bankCash > 0 ? `[E] Withdraw $${Math.min(1000, this.career.bankCash).toLocaleString()} to your Wallet (Bank $${this.career.bankCash.toLocaleString()})` : 'BANK: your account is empty';
    }

    if (local.insideBuildingId === this.city.placements.fence?.siteId) {
      return this.isHoldingKind(local, 'cyber_stash') ? '[E] Sell goods to the Fence (Dirty Cash)' : 'FENCE: bring Cyber-Tech Stash Crates to sell';
    }

    const lv = this.getLocalVehicle();
    if (lv) {
      const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
      if (chop && lv.isStolen && distXZ(lv.pos, { x: chop.x, y: 0, z: chop.z }) < chop.radius + 2) {
        return this.chopShopCooldownSec > 0
          ? `Chop shop busy (${Math.ceil(this.chopShopCooldownSec)}s)`
          : `[E] Deliver Stolen Car to Chop Shop (+$${CHOP_PAY_CLEAN} Clean / +$${CHOP_PAY_DIRTY} Dirty)`;
      }
      const respray = this.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
      if (respray && distXZ(lv.pos, { x: respray.x, y: 0, z: respray.z }) < 7.0) {
        return lv.health >= lv.maxHealth && !lv.disabled
          ? `${lv.label} is in perfect shape`
          : `[E] Repair & Respray Vehicle ($${repairCost(lv)} Clean)`;
      }
    }

    const recycle = this.city.freightNodes.find((n) => n.kind === 'recycling');
    if (recycle && distXZ(local.pos, { x: recycle.x, y: 0, z: recycle.z }) < recycle.radius + 2) {
      const held = getActiveItem(local, this.items);
      return held?.kind === 'garbage_bag'
        ? `[E] Turn In Litter Bag (+$${((held.trashCount ?? 0) * 600).toLocaleString()} Clean Cash & -1 Heat)`
        : '[E] Take Community Service Bag';
    }

    if (!local.vehicleId) {
      const trunkCar = findNearestVehicleRearTrunk(local, this.vehicles);
      if (trunkCar?.impounded) return `${trunkCar.label}: IMPOUNDED · pay $${IMPOUND_FEE.toLocaleString()} at the precinct front desk`;
      if (trunkCar) {
        const spec = VEHICLE_ARCHETYPES[trunkCar.archetype];
        // name the action [E] will actually do: load what is in hand, take the last load out, or open the doors
        const inHand = getActiveItem(local, this.items);
        const action = !trunkCar.trunkOpen
          ? `Open ${trunkCar.label} Trunk`
          : inHand
            ? `Load ${inHand.label.replace(/\s*\(.*?\)/g, '')}`
            : trunkCar.trunkSlots.length > 0
              ? 'Unload'
              : `Close ${trunkCar.label} Trunk`;
        // loaded and hands free: the next step is the driver's seat; taking the load back out is the side option
        if (!inHand && trunkCar.trunkOpen && trunkCar.trunkSlots.length > 0 && !trunkCar.driverId)
          return `[F] Get in and drive · [E] Unload (${trunkCar.trunkSlots.length}/${spec.trunkCapacity})`;
        return `[E] ${action} (${trunkCar.trunkSlots.length}/${spec.trunkCapacity})`;
      }
      for (const hn of this.city.heistNodes) {
        if (Math.abs(local.pos.y - hn.baseY) < 2 && distXZ(local.pos, { x: hn.x, y: hn.baseY, z: hn.z }) < 4.5) {
          return `[E] Start ${hn.name} (Tier ${hn.tier}${hn.requiredTool ? ` · Needs ${hn.requiredTool}` : ''})`;
        }
      }
      for (const it of this.items) {
        if (it.holderId || it.inVehicleTrunkId || it.consumed) continue;
        if (distXZ(local.pos, it.pos) < 3.6 && Math.abs(local.pos.y - it.pos.y) < 2.2) {
          return `[E] Pick up ${it.label}`;
        }
      }
      // [F] is refused while any bulk cargo is carried (agentPhysics), so never offer it then
      const carryingBulk = this.items.some((it) => it.category === 'bulk' && local.slots.includes(it.id));
      for (const v of this.vehicles) {
        if (v.driverId || distXZ(local.pos, v.pos) >= 4.2) continue;
        if (carryingBulk) {
          return VEHICLE_ARCHETYPES[v.archetype]?.canHoldBulk
            ? `Too big for the cabin · [E] Load it at the ${v.label} rear doors`
            : `Too big for the cabin · load it into a van or truck`;
        }
        return `[F] Enter ${v.label}`;
      }
    }

    for (const a of this.agents) {
      if (a.id === local.id || !a.alive || a.isPolice || a.isFleetDriver || a.botHostileToLocal) continue;
      if (distXZ(local.pos, a.pos) < 6.0) {
        const held = getActiveItem(local, this.items);
        if (held) return `[T] Hand off ${held.label} to ${a.name}`;
      }
    }

    return null;
  }

  private isHoldingKind(agent: AgentState, kind: ItemEntity['kind']): boolean {
    return agent.slots.some((sid) => sid !== null && this.items.find((i) => i.id === sid)?.kind === kind);
  }

  public getSnapshot(): SimSnapshot {
    const local = this.getLocalAgent();
    return {
      vehicles: this.vehicles,
      agents: this.agents,
      items: this.items,
      peers: Array.from(this.roomSync.peers.values()),
      localAgent: local,
      localVehicle: this.getLocalVehicle(),
      hud: this.sandbox.buildHUDState(),
      career: this.career,
      activeHeist: this.activeHeist,
      currentDistrict: getDistrictAt(this.city, local.pos.x, local.pos.z),
      inOutskirts: isInOutskirts(this.city, local.pos.z),
      contextPrompt: this.computeContextPrompt(local),
      roomId: this.roomSync.roomId,
      peerCount: this.roomSync.peers.size + 1,
      isHost: this.roomSync.isHost,
      wsConnected: this.roomSync.wsConnected,
      shotEvents: this.shotEvents,
    };
  }

  public dispose(): void {
    this.roomSync.dispose();
  }
}
