import { CITY_CONFIG } from '../data/cityConfig';
import { CORP_COLORS, RACK_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import type {
  ActiveHeistProgress,
  AgentState,
  CareerEconomyState,
  CityConfig,
  CorpId,
  GameModeId,
  ItemEntity,
  ModeHUDState,
  PlayerInput,
  SpatialValidationReport,
  UtilityToolId,
  VehicleArchetypeId,
  VehicleState,
} from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import {
  checkDealDepositsAndProximity,
  handleBrokerPeacefulTrade,
  startNextContract,
  stepDealScamTimer,
} from '../modes/dealMode';
import {
  adjustFactionTrust,
  advanceWorkDay,
  buyFrontBusiness,
  buyHideoutRack,
  buyUtilityTool,
  buyVehicleArchetype,
  createInitialCareerState,
  hireAiFleetTruck,
  launderDirtyCash,
  loadCareerFromStorage,
  paySyndicateDebt,
  saveCareerToStorage,
  startNextFreightJob,
  tickCareerEconomy,
  updateBridgeRoadblocks,
  upgradeRealEstate,
} from '../modes/economy';
import {
  applyEliminatorTakedown,
  assignEliminatorRoles,
  stepEliminatorMode,
} from '../modes/eliminatorMode';
import { recordStuntJump } from '../modes/freeRoamMode';
import { ModeManager } from '../modes/modeManager';
import { RoomSyncAdapter, type PeerStatePacket } from '../net/roomSync';
import {
  findNearestVehicleRearTrunk,
  stepAgentOnFoot,
  tryToggleEnterExitVehicle,
} from './agentPhysics';
import { computeBotVehicleInput } from './botAI';
import {
  createItem,
  depositCarriedItemsToSafe,
  dropActiveItem,
  getActiveItem,
  giveItemToAgent,
  handOffActiveItem,
  loadOrUnloadVehicleTrunk,
  spillOneItemOnImpact,
  stepWorldItems,
  toggleBriefcaseInspect,
  toggleBriefcasePack,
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
  hud: ModeHUDState;
  career: CareerEconomyState;
  activeHeist: ActiveHeistProgress | null;
  currentDistrict: string;
  inOutskirts: boolean;
  contextPrompt: string | null;
  inspectedBriefcaseSummary: string | null;
  roomId: string;
  peerCount: number;
  isHost: boolean;
  wsConnected: boolean;
}

export class GameSimulation {
  public readonly city: CityConfig = CITY_CONFIG;
  public readonly staticColliders: SolidBox[];
  public readonly spatialReport: SpatialValidationReport;
  public readonly modes = new ModeManager();
  public readonly roomSync: RoomSyncAdapter;
  public career: CareerEconomyState;

  public vehicles: VehicleState[] = [];
  public agents: AgentState[] = [];
  public items: ItemEntity[] = [];
  public activeHeist: ActiveHeistProgress | null = null;
  public elapsedSec = 0;

  private triggeredSecrets: Set<string> = new Set();
  private heistCooldowns: Map<string, number> = new Map();
  private policeRespawnTimers: Map<string, number> = new Map();
  private raidHoldSec = 0;
  private gpsPingTimer = 0;
  private inspectedBriefcaseSummary: string | null = null;
  private inspectedBriefcaseTimer = 0;
  private witnessDelayTimer = 0;
  private pendingWitnessHeat = 0;
  private freightJobIdx = 0;

  constructor(roomId = 'goldmen-bay-01', wsUrl?: string) {
    this.staticColliders = buildSolidColliders(this.city);
    this.spatialReport = validateCitySpatialInvariants(this.city);

    this.roomSync = new RoomSyncAdapter(
      roomId,
      {
        onModeSwitch: (mode, fromPeer) => {
          // Never wipe an active Solo Career save from another tab's session mode click
          if (this.modes.currentMode === 'career') {
            this.modes.pushEvent(`Peer ${fromPeer} switched to ${mode.toUpperCase()} (your Career save is safe).`, 'info');
            return;
          }
          this.modes.pushEvent(`Peer ${fromPeer} switched mode -> ${mode.toUpperCase()}`, 'info');
          this.setMode(mode, false);
        },
        onRemoteEvent: (text) => this.modes.pushEvent(text, 'info'),
        onHostWorldSync: (blockedBridgeIds) => {
          this.career.blockedBridgeIds = blockedBridgeIds;
        },
      },
      wsUrl
    );

    this.career = loadCareerFromStorage(this.roomSync.assignedBayIndex);
    this.setMode('career', false);
  }

  public getLocalAgent(): AgentState {
    return this.agents[0];
  }

  public getLocalVehicle(): VehicleState | null {
    const local = this.getLocalAgent();
    if (!local.vehicleId) return null;
    return this.vehicles.find((v) => v.id === local.vehicleId) ?? null;
  }

  public setMode(mode: GameModeId, broadcast = true): void {
    this.modes.resetForMode(mode);
    this.triggeredSecrets.clear();
    this.activeHeist = null;
    if (mode === 'career') {
      this.career = loadCareerFromStorage(this.roomSync.assignedBayIndex);
    } else {
      this.career = createInitialCareerState(this.roomSync.assignedBayIndex);
      if (mode === 'freeroam') {
        this.career.cleanCash = 40000;
        this.career.dirtyCash = 30000;
      }
    }
    this.spawnWorldEntities(mode);
    if (broadcast && mode !== 'career') {
      this.roomSync.broadcastModeSwitch(mode);
    }
  }

  public provokeBotChase(): void {
    this.addHeat(3, 'Manual pursuit test triggered!');
    for (const a of this.agents) {
      if (a.isBot && !a.isFleetDriver) a.botHostileToLocal = true;
    }
  }

  public addHeat(amount: number, reason: string): void {
    const prev = this.career.heat;
    this.career.heat = Math.min(5, this.career.heat + amount);
    if (this.career.heat !== prev) {
      updateBridgeRoadblocks(this.career, this.city);
      this.modes.pushEvent(`HEAT ${this.career.heat}/5 — ${reason}`, 'alert');
      if (this.career.heat >= 3 && prev < 3) {
        this.modes.pushEvent('BRIDGE ALERT: Police barricaded 2 of 3 City Exit Bridges! Look for the GREEN gantry or take the Canal Stunt Jump!', 'alert');
      }
    }
  }

  // === BRICK PHONE & HIDEOUT TERMINAL ACTIONS ===
  public phoneNegotiateDeal(discountAttempt: boolean, spotId?: string): void {
    const trust = this.career.factionTrust.syndicate;
    const basePrice = 10000;
    const price = discountAttempt ? Math.max(6500, basePrice - 2000 - Math.max(0, Math.floor(trust * 20))) : basePrice;
    startNextContract(this.modes.dealCtx, this.city, this.agents, this.items, this.modes.pushEvent, price, spotId);
  }

  public phoneSyndicateWash(amount = 5000): void {
    const res = launderDirtyCash(this.career, this.city, amount, true);
    this.modes.pushEvent(res.msg, res.ok ? 'gold' : 'info');
  }

  public hideoutLaunderViaFront(amount = 5000): void {
    if (this.career.ownedFrontIds.length === 0) {
      this.modes.pushEvent('Own a Commercial Strip Front Business first (or use Brick Phone 50% Wash).', 'info');
      return;
    }
    const res = launderDirtyCash(this.career, this.city, amount, false);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutBuyTool(tool: UtilityToolId): void {
    const local = this.getLocalAgent();
    const spec = UTILITY_TOOL_SHOP[tool];
    // Prefer Dirty Cash if affordable; cleanly fall back to Clean Cash!
    const useDirty = this.career.dirtyCash >= spec.costDirty;
    const res = buyUtilityTool(this.career, local.utilityBelt, tool, useDirty);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutBuySidearm(): void {
    const local = this.getLocalAgent();
    // If player already holds a pistol, refill ammo for $350 instead of forcing a brand-new pistol!
    const existingGun = local.slots
      .map((sid) => (sid ? this.items.find((i) => i.id === sid) : null))
      .find((it) => it && it.kind === 'sidearm');
    if (existingGun) {
      const refillCost = 350;
      if (this.career.dirtyCash >= refillCost) this.career.dirtyCash -= refillCost;
      else if (this.career.cleanCash >= refillCost) this.career.cleanCash -= refillCost;
      else {
        this.modes.pushEvent(`Need $${refillCost} Cash to refill 9mm magazine.`, 'info');
        return;
      }
      existingGun.ammo = 12;
      saveCareerToStorage(this.career);
      this.modes.pushEvent('Refilled 9mm Executive Pistol magazine (12/12 rounds).', 'success');
      return;
    }

    const cost = 2200;
    if (this.career.dirtyCash < cost) {
      this.modes.pushEvent(`Need $${cost.toLocaleString()} Dirty Cash for 9mm Executive Pistol.`, 'info');
      return;
    }
    const gun = createItem('sidearm', local.pos);
    this.items.push(gun);
    if (!giveItemToAgent(local, gun)) {
      gun.pos = { x: local.pos.x + 1, y: local.pos.y + 0.5, z: local.pos.z };
    }
    this.career.dirtyCash -= cost;
    saveCareerToStorage(this.career);
    this.modes.pushEvent('Purchased 9mm Executive Pistol (12 rounds). Firing in public spikes Heat!', 'gold');
  }

  public hideoutBuyFakeBriefcase(): void {
    const local = this.getLocalAgent();
    if (this.career.dirtyCash < 900) {
      this.modes.pushEvent('Need $900 Dirty Cash for Fake Paper Decoy Briefcase.', 'info');
      return;
    }
    this.career.dirtyCash -= 900;
    const bc = createItem('briefcase', local.pos);
    const fake = createItem('fake_cash', local.pos);
    fake.insideBriefcaseId = bc.id;
    bc.contents.push(fake.id);
    this.items.push(bc, fake);
    if (!giveItemToAgent(local, bc)) bc.pos = { x: local.pos.x + 1, y: local.pos.y + 0.4, z: local.pos.z };
    this.modes.pushEvent('Packed Decoy Briefcase (Fake Paper Stack). Inspect with [I]!', 'gold');
  }

  public hideoutBuyRack(kind: 'money_printer' | 'disk_cloner' | 'power_cooler'): void {
    const res = buyHideoutRack(this.career, kind);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutBuyFront(frontId: string): void {
    const res = buyFrontBusiness(this.career, this.city, frontId);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutUpgradeRealEstate(): void {
    const res = upgradeRealEstate(this.career);
    this.modes.pushEvent(res.msg, res.ok ? 'gold' : 'info');
  }

  public hideoutHireAiFleet(): void {
    const res = hireAiFleetTruck(this.career);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
    if (res.ok) this.spawnAiFleetVan();
  }

  public hideoutToggleSmuggling(): void {
    this.career.aiFleetSmuggling = !this.career.aiFleetSmuggling;
    saveCareerToStorage(this.career);
    this.modes.pushEvent(
      `AI Fleet Contraband Smuggling: ${this.career.aiFleetSmuggling ? 'ENABLED (+Dirty Cash per route)' : 'DISABLED (Pure Clean Freight)'}`,
      'gold'
    );
  }

  public hideoutAcceptFreightJob(): void {
    const res = startNextFreightJob(this.career, this.freightJobIdx++);
    this.modes.pushEvent(res.msg, 'success');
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
    const v = this.getLocalVehicle() ?? this.vehicles[0];
    if (!v) return;
    const inOutskirts = isInOutskirts(this.city, local.pos.z);
    const respray = this.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
    const atAutoBay = respray ? distXZ(local.pos, { x: respray.x, y: 0, z: respray.z }) < 12 : false;
    if (!inOutskirts && !atAutoBay) {
      this.modes.pushEvent('Drive back to Outskirts Settlement or Quick-Spray Auto Bay to Repair & Respray!', 'alert');
      return;
    }
    if (this.career.cleanCash < 800) {
      this.modes.pushEvent('Need $800 Clean Cash for repair & plate respray.', 'info');
      return;
    }
    this.career.cleanCash -= 800;
    v.health = v.maxHealth;
    v.disabled = false;
    v.plateHot = false;
    saveCareerToStorage(this.career);
    this.modes.pushEvent(`${v.label} repaired & resprayed (License Plate cleared!).`, 'success');
  }

  public payDebt(): void {
    const res = paySyndicateDebt(this.career);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  public hideoutBuyVehicle(arch: VehicleArchetypeId): void {
    const res = buyVehicleArchetype(this.career, arch);
    this.modes.pushEvent(res.msg, res.ok ? 'success' : 'info');
    if (res.ok) {
      const existing = this.vehicles.find((v) => v.archetype === arch && v.isPersonalOwned);
      if (existing) {
        existing.locked = false;
        existing.pos = { x: -30, y: 0, z: 134 };
        existing.yaw = Math.PI;
      }
    }
  }

  public hideoutEquipRamBumper(): void {
    const van = this.vehicles.find((v) => v.archetype === 'van' || v.archetype === 'truck');
    if (!van) return;
    if (van.hasRamBumper) {
      this.modes.pushEvent('Armored Ram Bumper already installed on Cargo Van!', 'info');
      return;
    }
    if (this.career.cleanCash < 2500) {
      this.modes.pushEvent('Need $2,500 Clean Cash for Armored Ram Bumper.', 'info');
      return;
    }
    this.career.cleanCash -= 2500;
    van.hasRamBumper = true;
    saveCareerToStorage(this.career);
    this.modes.pushEvent('Armored Ram Bumper installed on Cargo Van—can smash 1 Bridge Roadblock!', 'gold');
  }

  public hideoutEndDayAndPayRent(): void {
    advanceWorkDay(this.career, this.city, this.modes.pushEvent);
  }

  public setPinnedWaypoint(wp: { label: string; x: number; z: number } | null): void {
    this.career.pinnedWaypoint = wp;
    if (wp) this.modes.pushEvent(`MAP PINNED: ${wp.label}`, 'info');
  }

  private spawnAiFleetVan(): void {
    const id = `fleet_van_${this.vehicles.length + 1}`;
    const spec = VEHICLE_ARCHETYPES.van;
    const car: VehicleState = {
      id,
      archetype: 'van',
      label: `Bayline AI Fleet Van #${this.career.aiFleetCount}`,
      corp: 'goldmen',
      ownerId: 'local_exec',
      isPersonalOwned: true,
      isStolen: false,
      plateHot: false,
      hasRamBumper: false,
      locked: true,
      trunkOpen: false,
      trunkSlots: [],
      color: 0xe2e8f0,
      accentColor: 0x22c55e,
      pos: { x: 120, y: 0, z: 124 },
      vel: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      boost: 100,
      boosting: false,
      drifting: false,
      grounded: true,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: `${id}_drv`,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: { x: 120, y: 0, z: 124 },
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
      corp: 'goldmen',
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
      stunTimer: 0,
      shootCooldown: 0,
      role: 'civilian',
      botState: 'freight_route',
      walkPhase: 0,
    });
  }

  private spawnWorldEntities(mode: GameModeId): void {
    this.vehicles = [];
    this.agents = [];
    this.items = [];

    for (const sp of this.city.spawns) {
      const spec = VEHICLE_ARCHETYPES[sp.archetype];
      const corp: CorpId = sp.corp ?? 'syndicate';
      const cInfo = CORP_COLORS[corp];
      const carColor =
        sp.archetype === 'police'
          ? 0xf8fafc
          : sp.archetype === 'van'
            ? 0xd6d3cd
            : sp.archetype === 'truck'
              ? 0xcbd5e1
              : sp.kind === 'street_car'
                ? 0x8d95a0
                : corp === 'goldmen'
                  ? 0xc8c2b4
                  : corp === 'monsota'
                    ? 0xa4383d
                    : corp === 'oxs'
                      ? 0x3b7d8e
                      : 0x5c6b7c;

      const isPlayerFleet = sp.id.startsWith('spawn_player_') || sp.id === 'spawn_freight_truck';
      this.vehicles.push({
        id: sp.id,
        archetype: sp.archetype,
        label: sp.label,
        corp,
        ownerId: isPlayerFleet ? 'local_exec' : null,
        isPersonalOwned: isPlayerFleet,
        isStolen: sp.id.startsWith('spawn_burner_'),
        plateHot: false,
        hasRamBumper: sp.archetype === 'police',
        locked: false,
        trunkOpen: false,
        trunkSlots: [],
        color: carColor,
        accentColor: sp.archetype === 'police' ? 0x1d4ed8 : cInfo.primary,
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
        boost: 100,
        boosting: false,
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

    // Local executive spawned inside their sedan at assigned Outskirts Garage Bay
    const playerCar = this.vehicles[0];
    const bay = this.city.garageBays[(this.career.bayIndex - 1) % this.city.garageBays.length];
    if (bay && mode === 'career') {
      playerCar.pos = { x: bay.x, y: 0, z: bay.z };
      playerCar.yaw = bay.yaw;
      playerCar.lastSafePos = { ...playerCar.pos };
    }

    const localAgent: AgentState = {
      id: 'local_exec',
      name: `Exec-01 (Bay ${this.career.bayIndex})`,
      isLocal: true,
      isBot: false,
      isPolice: false,
      isFleetDriver: false,
      corp: 'goldmen',
      suitColor: CORP_COLORS.goldmen.suit,
      tieColor: CORP_COLORS.goldmen.tie,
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
        keycard: mode === 'freeroam',
        jammer: mode === 'freeroam',
        drill: mode === 'freeroam',
      },
      masked: false,
      insideBuildingId: null,
      health: 100,
      alive: true,
      stunTimer: 0,
      shootCooldown: 0,
      role: 'civilian',
      walkPhase: 0,
    };
    playerCar.driverId = localAgent.id;
    this.agents.push(localAgent);

    // Spawn Corporate/Broker Bots & Police Officers
    const botDefs: { spawnId: string; id: string; name: string; corp: CorpId; police?: boolean }[] = [
      { spawnId: 'spawn_bot_monsota', id: 'bot_monsota', name: 'Monsota Enforcer', corp: 'monsota' },
      { spawnId: 'spawn_bot_oxs', id: 'bot_oxs', name: 'OXS Courier', corp: 'oxs' },
      { spawnId: 'spawn_bot_broker', id: 'bot_broker', name: 'Syndicate Broker', corp: 'syndicate' },
      { spawnId: 'spawn_police_1', id: 'bot_police_1', name: 'Metro Police Unit 01', corp: 'syndicate', police: true },
      { spawnId: 'spawn_police_2', id: 'bot_police_2', name: 'Metro Police Unit 02', corp: 'syndicate', police: true },
    ];

    for (const bd of botDefs) {
      const car = this.vehicles.find((v) => v.id === bd.spawnId);
      if (!car) continue;
      const cInfo = CORP_COLORS[bd.corp];
      const bot: AgentState = {
        id: bd.id,
        name: bd.name,
        isLocal: false,
        isBot: true,
        isPolice: Boolean(bd.police),
        isFleetDriver: false,
        corp: bd.corp,
        suitColor: bd.police ? 0x1e3a8a : cInfo.suit,
        tieColor: bd.police ? 0x93c5fd : cInfo.tie,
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
        stunTimer: 0,
        shootCooldown: 0,
        role: 'civilian',
        botState: 'patrol',
        botHostileToLocal: false,
        botTradeProgress: 0,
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

    // Starter Physical Items: Loaded Corp Briefcase ($10k dirty) + 9mm Pistol
    const starterCase = createItem('briefcase', localAgent.pos);
    const cash1 = createItem('cash_dirty', localAgent.pos);
    const cash2 = createItem('cash_dirty', localAgent.pos);
    cash1.insideBriefcaseId = starterCase.id;
    cash2.insideBriefcaseId = starterCase.id;
    starterCase.contents.push(cash1.id, cash2.id);
    const pistol = createItem('sidearm', localAgent.pos);
    this.items.push(starterCase, cash1, cash2, pistol);
    giveItemToAgent(localAgent, starterCase);
    giveItemToAgent(localAgent, pistol);

    // World Community Service Litter Bags around City & Outskirts
    const litterCoords = [
      { x: -16, z: 42 },
      { x: -42, z: 18 },
      { x: 18, z: -38 },
      { x: -64, z: 116 },
      { x: 34, z: 118 },
    ];
    for (const lc of litterCoords) {
      const bag = createItem('garbage_bag', { x: lc.x, y: 0.2, z: lc.z });
      bag.trashCount = 1;
      this.items.push(bag);
    }

    // Rooftop & Mezzanine Secret Stash Items
    const rooftopSecret = this.city.secretTriggers.find((s) => s.id === 'secret_rooftop_stash');
    if (rooftopSecret) {
      this.items.push(createItem('disk_gold', { x: rooftopSecret.x, y: rooftopSecret.baseY + 0.25, z: rooftopSecret.z }));
      this.items.push(createItem('briefcase', { x: rooftopSecret.x + 1.2, y: rooftopSecret.baseY + 0.25, z: rooftopSecret.z }));
    }
    const mezzSecret = this.city.secretTriggers.find((s) => s.id === 'secret_mezzanine_stash');
    if (mezzSecret) {
      this.items.push(createItem('disk_emerald', { x: mezzSecret.x, y: mezzSecret.baseY + 0.25, z: mezzSecret.z }));
    }

    if (mode === 'deal' || mode === 'career') {
      startNextContract(this.modes.dealCtx, this.city, this.agents, this.items, this.modes.pushEvent);
    } else if (mode === 'eliminator') {
      assignEliminatorRoles(this.agents.filter((a) => !a.isPolice && !a.isFleetDriver));
      this.modes.pushEvent(`ROLE ASSIGNED: YOU ARE THE ${localAgent.role.toUpperCase()}!`, 'alert');
    } else {
      this.modes.pushEvent('Explore Outskirts, 3 Exit Bridges, Canal Stunt Crossing, Garage Skybridge & 5 Hero Interiors!', 'gold');
    }
  }

  public step(input: PlayerInput, dt: number): void {
    this.elapsedSec += dt;
    this.modes.tick(dt);

    const local = this.getLocalAgent();
    const inOutskirts = isInOutskirts(this.city, local.pos.z);

    // Combine static colliders with dynamic Bridge Roadblock Barricades
    const barricadeColliders = buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds);
    const activeColliders = barricadeColliders.length > 0 ? [...this.staticColliders, ...barricadeColliders] : this.staticColliders;

    // 1. Discrete local player actions
    if (input.selectSlot !== null && input.selectSlot >= 0 && input.selectSlot <= 2) {
      local.activeSlot = input.selectSlot;
    }

    if (input.toggleMask && local.utilityBelt.mask) {
      local.masked = !local.masked;
      this.modes.pushEvent(
        local.masked
          ? 'MASK ON — Faction Trust protected on unscheduled heists, but Police will flag you Criminal in City!'
          : 'MASK OFF — Clean civilian appearance.',
        local.masked ? 'gold' : 'info'
      );
    }

    if (input.enterExitVehicle) {
      const res = tryToggleEnterExitVehicle(local, this.vehicles);
      if (res.action === 'entered' && res.vehicle) {
        this.modes.pushEvent(`Entered ${res.vehicle.label}`, 'info');
      } else if (res.action === 'exited') {
        this.modes.pushEvent('On foot — [E] interact/trunk/heist, [I] inspect case, [X] mask, [F] car', 'info');
      } else if (res.action === 'locked') {
        this.modes.pushEvent('Vehicle is locked!', 'alert');
      }
    }

    if (input.lockCar) {
      const v = this.getLocalVehicle();
      if (v) {
        v.locked = !v.locked;
        v.ownerId = local.id;
        this.modes.pushEvent(`${v.label} ${v.locked ? 'LOCKED' : 'UNLOCKED'}`, 'info');
      }
    }

    if (input.packBriefcase) {
      const res = toggleBriefcasePack(local, this.items);
      this.modes.pushEvent(res.message, res.ok ? 'gold' : 'info');
    }

    if (input.inspectBriefcase) {
      const res = toggleBriefcaseInspect(local, this.items);
      this.modes.pushEvent(res.summary, res.ok ? 'gold' : 'info');
      if (res.ok && res.briefcase?.isOpen) {
        this.inspectedBriefcaseSummary = res.summary;
        this.inspectedBriefcaseTimer = 6.0;
      } else {
        this.inspectedBriefcaseSummary = null;
      }
    }
    if (this.inspectedBriefcaseTimer > 0) {
      this.inspectedBriefcaseTimer -= dt;
      if (this.inspectedBriefcaseTimer <= 0) this.inspectedBriefcaseSummary = null;
    }

    if (input.drop) {
      const dropped = dropActiveItem(local, this.items);
      if (dropped) this.modes.pushEvent(`Dropped ${dropped.label}`, 'info');
    }

    if (input.interact) {
      this.handleLocalInteract(local);
    }

    if (input.trade) {
      this.handleLocalTradeOrTackle(local);
    }

    if (input.fireSidearm && !local.vehicleId) {
      this.handleFireSidearm(local);
    }
    if (local.shootCooldown > 0) local.shootCooldown = Math.max(0, local.shootCooldown - dt);

    // 2. Step all vehicles
    const canFreeRecover = this.career.heat === 0;
    for (const v of this.vehicles) {
      const callbacks = {
        onStuntLanding: (ev: { vehicleId: string; distanceMeters: number; airTime: number; surfaceId: string; clearedCanal: boolean }) => {
          if (ev.vehicleId === local.vehicleId) {
            recordStuntJump(this.modes.freeRoamCtx, ev.distanceMeters, ev.surfaceId, this.modes.pushEvent);
            if (ev.clearedCanal) {
              this.modes.pushEvent('SECRET CANAL STUNT CROSSING CLEARED! Escaped into Outskirts!', 'success');
            }
          }
        },
        onBarricadeSmash: (veh: VehicleState, bridgeId: string) => {
          this.career.blockedBridgeIds = this.career.blockedBridgeIds.filter((id) => id !== bridgeId);
          this.modes.pushEvent(`ARMORED RAM BUMPER SMASHED ${bridgeId.toUpperCase()} ROADBLOCK! (-42 Armor)`, 'gold');
          if (veh.health <= 15) this.modes.pushEvent('Van armor critically damaged—repair at Outskirts Hideout!', 'alert');
        },
        onCanalSplash: (veh: VehicleState) => {
          if (veh.id === local.vehicleId) {
            this.modes.pushEvent('SPLASHED IN HARBOR CANAL! Heavy vehicles cannot clear the 32m gap—recovered to shore.', 'alert');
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
            this.agents,
            this.city,
            this.modes.currentMode,
            this.modes.dealCtx.activeContract,
            this.career.heat,
            this.career.blockedBridgeIds,
            this.elapsedSec,
            this.career.activeRaid,
            this.career.factionTrust
          );
          stepVehiclePhysics(v, cmd, this.city, activeColliders, dt, false);
        }
      } else {
        stepVehiclePhysics(
          v,
          { throttle: 0, steer: 0, handbrake: true, boost: false, shiftUp: false, shiftDown: false, recover: false },
          this.city,
          activeColliders,
          dt,
          false
        );
      }
    }

    // 3. Vehicle-to-vehicle collisions (ram damage, ambush, item spill, Eliminator, freight integrity)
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
            this.addHeat(1, 'Rammed Metro Police Cruiser!');
          } else if (!victim.isFleetDriver) {
            victim.botHostileToLocal = true;
            const contract = this.modes.dealCtx.activeContract;
            if (contract && victim.id === contract.brokerBotId && !contract.ambushed) {
              contract.ambushed = true;
              if (!local.masked) adjustFactionTrust(this.career, 'syndicate', -20);
              this.modes.pushEvent('DEAL AMBUSHED! Broker hostile—snatch the disk and flee!', 'alert');
            }
          }
        }
        if (hit.impactSpeed > 10.0) {
          const spilled = spillOneItemOnImpact(victim, this.items);
          if (spilled) this.modes.pushEvent(`RAM IMPACT! ${victim.name} dropped ${spilled.label}!`, 'gold');
        }
        if (this.modes.currentMode === 'eliminator') {
          const elimDmg = Math.min(55, (hit.impactSpeed - 6.0) * 4.5);
          applyEliminatorTakedown(this.modes.eliminatorCtx, attacker, victim, elimDmg, this.modes.pushEvent);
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
        stepAgentOnFoot(a, input, this.city, activeColliders, dt, holdingBulk ? 0.78 : 1.0);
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
          cop.pos = { x: -120, y: 0, z: -6 };
          const cruiser = this.vehicles.find((v) => v.archetype === 'police' && !v.driverId);
          if (cruiser) {
            cruiser.driverId = cop.id;
            cruiser.health = cruiser.maxHealth;
            cruiser.disabled = false;
            cruiser.pos = { x: -120, y: 0, z: -6 };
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

    // 7. Step witness delay timer (Deal Alleys & Industrial Yards give 15-20s before Police Heat spikes!)
    if (this.witnessDelayTimer > 0) {
      this.witnessDelayTimer -= dt;
      if (this.witnessDelayTimer <= 0 && this.pendingWitnessHeat > 0) {
        this.addHeat(this.pendingWitnessHeat, 'Witnesses reported gunfire in the district!');
        this.pendingWitnessHeat = 0;
      }
    }

    // 8. Check Police Criminal Mask spotting & Busted box-in stakes inside City Limits
    this.stepPoliceDetectionAndBust(local, inOutskirts, dt);

    // 8b. GPS-Tracked Cash ping while carried inside City Limits (raises Heat every 18s until extracted to Outskirts or dumped!)
    const carryingGps = this.items.some(
      (it) =>
        it.kind === 'gps_cash' &&
        !it.securedByCorp &&
        (it.holderId === local.id ||
          (it.insideBriefcaseId && local.slots.includes(it.insideBriefcaseId)) ||
          (this.getLocalVehicle() && it.inVehicleTrunkId === this.getLocalVehicle()!.id))
    );
    if (carryingGps && !inOutskirts) {
      this.gpsPingTimer += dt;
      if (this.gpsPingTimer >= 18) {
        this.gpsPingTimer = 0;
        this.addHeat(1, 'GPS-Tracked Cash beacon pinged Metro Police!');
      }
    } else {
      this.gpsPingTimer = 0;
    }

    // 8c. Respawn Community Service city litter bags when fewer than 3 remain
    const activeLitter = this.items.filter(
      (it) => it.kind === 'garbage_bag' && !it.holderId && !it.securedByCorp && (it.trashCount ?? 0) > 0
    ).length;
    if (activeLitter < 3) {
      const spots = [
        { x: -16, z: 42 },
        { x: -42, z: 18 },
        { x: 18, z: -38 },
        { x: -64, z: 116 },
        { x: 34, z: 118 },
      ];
      const pick = spots[Math.floor(this.elapsedSec) % spots.length];
      const bag = createItem('garbage_bag', { x: pick.x, y: 0.2, z: pick.z });
      bag.trashCount = 1;
      this.items.push(bag);
    }
    if (this.modes.currentMode === 'career') {
      tickCareerEconomy(this.career, this.city, inOutskirts, dt, this.modes.pushEvent);
    }

    // 10. Safe Zones, Secrets, Freight/Taxi Drops, Deal Scam Timer
    this.checkZonesAndDeliveries(local);
    if (this.modes.currentMode === 'deal' || this.modes.currentMode === 'career') {
      stepDealScamTimer(this.modes.dealCtx, this.agents, this.career, dt, this.modes.pushEvent);
      checkDealDepositsAndProximity(
        this.modes.dealCtx,
        this.city,
        local,
        this.agents,
        this.items,
        this.modes.corpFunds,
        this.career,
        [],
        local.corp,
        this.modes.pushEvent
      );
    } else if (this.modes.currentMode === 'eliminator') {
      // Exclude Police & AI Fleet Drivers so they are never Eliminator Civilian targets
      stepEliminatorMode(
        this.modes.eliminatorCtx,
        this.agents.filter((a) => !a.isPolice && !a.isFleetDriver),
        dt,
        this.modes.pushEvent
      );
    }

    // 11. Broadcast state via Host-Authority RoomSync
    const activeItem = getActiveItem(local, this.items);
    const lv = this.getLocalVehicle();
    this.roomSync.broadcastState(
      {
        name: local.name,
        corp: local.corp,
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

  private handleFireSidearm(local: AgentState): void {
    const held = getActiveItem(local, this.items);
    if (!held || held.kind !== 'sidearm') return;
    if (local.shootCooldown > 0) return;
    if ((held.ammo ?? 0) <= 0) {
      this.modes.pushEvent('Click! 9mm Pistol magazine empty.', 'alert');
      return;
    }

    held.ammo = (held.ammo ?? 1) - 1;
    local.shootCooldown = 0.34;
    // Deliberate Sub Rosa recoil kick
    local.pitch = Math.min(0.65, local.pitch + 0.055);

    // Hitscan ray in agent facing direction (max 34m)
    const fx = Math.sin(local.yaw);
    const fz = Math.cos(local.yaw);
    let hitTarget: AgentState | null = null;
    let bestD = 34;
    for (const a of this.agents) {
      if (a.id === local.id || !a.alive) continue;
      const dx = a.pos.x - local.pos.x;
      const dz = a.pos.z - local.pos.z;
      const proj = dx * fx + dz * fz;
      if (proj < 0.8 || proj > bestD) continue;
      const perp = Math.abs(dx * fz - dz * fx);
      if (perp < 1.35) {
        bestD = proj;
        hitTarget = a;
      }
    }

    if (hitTarget) {
      hitTarget.health = Math.max(0, hitTarget.health - 38);
      hitTarget.botHostileToLocal = true;
      if (hitTarget.health <= 0) {
        hitTarget.alive = false;
        // Detach dead driver from their vehicle so it doesn't permanently lock!
        if (hitTarget.vehicleId) {
          const deadCar = this.vehicles.find((v) => v.id === hitTarget!.vehicleId);
          if (deadCar && deadCar.driverId === hitTarget.id) deadCar.driverId = null;
          hitTarget.vehicleId = null;
        }
        if (hitTarget.isPolice) {
          this.policeRespawnTimers.set(hitTarget.id, 25);
        }
        spillOneItemOnImpact(hitTarget, this.items);
        this.modes.pushEvent(`SHOT HIT! Neutralized ${hitTarget.name}!`, 'alert');
      } else {
        this.modes.pushEvent(`SHOT HIT ${hitTarget.name} (${Math.round(hitTarget.health)} HP)`, 'gold');
      }
    } else {
      this.modes.pushEvent(`Fired 9mm Pistol (${held.ammo} rounds left).`, 'info');
    }

    // Witness Call-In Delay inside Deal Alleys & Industrial Yards (15-20s so Sub Rosa firefights breathe!)
    const nearDealSpot = this.city.dealSpots.find((s) => distXZ(local.pos, { x: s.x, y: s.baseY, z: s.z }) < 34);
    if (nearDealSpot) {
      if (this.witnessDelayTimer <= 0) {
        this.witnessDelayTimer = nearDealSpot.witnessDelaySec;
        this.pendingWitnessHeat = 2;
        this.modes.pushEvent(`SHOTS IN ${nearDealSpot.district}: ~${nearDealSpot.witnessDelaySec}s before Police dispatch!`, 'gold');
      }
    } else if (!isInOutskirts(this.city, local.pos.z)) {
      this.addHeat(2, 'Gunfire reported in public district!');
    }
  }

  private handleLocalInteract(local: AgentState): void {
    // 1. Outskirts Chop Shop Carjacking Delivery (eject player AT Outskirts BEFORE relocating burner!)
    const lv = this.getLocalVehicle();
    if (lv) {
      const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
      if (chop && lv.isStolen && distXZ(lv.pos, { x: chop.x, y: 0, z: chop.z }) < chop.radius + 2) {
        this.career.cleanCash += 2400;
        this.career.dirtyCash += 1600;
        // Eject player right here at Outskirts Chop Shop FIRST
        tryToggleEnterExitVehicle(local, this.vehicles);
        // Recycle stolen burner back to city & keep isStolen=true so chop loop is repeatable
        lv.pos = { x: -14, y: 0, z: -102 };
        lv.vel = { x: 0, y: 0, z: 0 };
        lv.health = lv.maxHealth;
        lv.disabled = false;
        lv.isStolen = true;
        saveCareerToStorage(this.career);
        this.modes.pushEvent('CHOP SHOP DELIVERY: +$2,400 Clean Salvage Papers & +$1,600 Dirty Cash!', 'success');
        return;
      }

      // Auto Respray Front Bay (drive-in respray to clear plateHot!)
      const respray = this.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
      if (respray && distXZ(lv.pos, { x: respray.x, y: 0, z: respray.z }) < 7.0) {
        this.hideoutRepairAndRespray();
        return;
      }
    }

    // 2. Collect output from 3D Modular Hideout Racks inside Bay 1
    if (local.insideBuildingId === 'bldg_hideout_bay1') {
      let collectedCash = 0;
      let collectedDisks = 0;
      for (const r of this.career.racks) {
        if (r.outputReady <= 0) continue;
        if (r.kind === 'money_printer') {
          collectedCash += r.outputReady * RACK_CATALOG.money_printer.yieldDirty;
        } else if (r.kind === 'disk_cloner') {
          for (let i = 0; i < r.outputReady; i++) {
            const decoy = createItem('decoy_disk', local.pos);
            this.items.push(decoy);
            if (!giveItemToAgent(local, decoy)) decoy.pos = { x: local.pos.x + 1, y: 0.3, z: local.pos.z };
            collectedDisks++;
          }
        }
        r.outputReady = 0;
      }
      if (collectedCash > 0 || collectedDisks > 0) {
        this.career.dirtyCash += collectedCash;
        saveCareerToStorage(this.career);
        this.modes.pushEvent(
          `HIDEOUT RACKS COLLECTED: +$${collectedCash.toLocaleString()} Dirty Cash${collectedDisks > 0 ? ` & ${collectedDisks} Cloned Decoy Disk(s)` : ''}!`,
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
          this.modes.pushEvent('Garbage bag is empty! Collect city litter bags with [E] before dumping.', 'info');
          return;
        }
        local.slots[local.activeSlot] = null;
        held.securedByCorp = 'goldmen';
        const pay = count * 600;
        this.career.cleanCash += pay;
        this.career.heat = Math.max(0, this.career.heat - 1);
        updateBridgeRoadblocks(this.career, this.city);
        saveCareerToStorage(this.career);
        this.modes.pushEvent(`COMMUNITY SERVICE: Recycled ${count} bag(s) for +$${pay.toLocaleString()} Clean Cash (-1 Heat)!`, 'success');
        return;
      }
      if (!local.vehicleId) {
        const freeBag = createItem('garbage_bag', local.pos);
        freeBag.trashCount = 0;
        this.items.push(freeBag);
        if (giveItemToAgent(local, freeBag)) {
          this.modes.pushEvent('Picked up FREE Community Garbage Bag (0/5)! Collect city litter bags & return for Clean Cash.', 'success');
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
            !it.securedByCorp &&
            distXZ(local.pos, it.pos) < 3.6
        );
        if (litter) {
          litter.securedByCorp = 'goldmen';
          held.trashCount = Math.min(5, (held.trashCount ?? 0) + (litter.trashCount ?? 0));
          held.label = `Garbage Bag (${held.trashCount}/5)`;
          this.modes.pushEvent(`Collected city litter! Bag now ${held.trashCount}/5—dump at Outskirts Recycling for Clean Cash.`, 'success');
          return;
        }
      }
    }

    // 4. Rear-Bumper Hinged Trunk Loading/Unloading (on foot!)
    if (!local.vehicleId) {
      const trunkCar = findNearestVehicleRearTrunk(local, this.vehicles);
      if (trunkCar) {
        const res = loadOrUnloadVehicleTrunk(local, trunkCar, this.items);
        this.modes.pushEvent(res.message, res.ok ? 'gold' : 'alert');
        return;
      }
    }

    // 5. Start Tiered Heist / Street Hustle Node (Lockpick / Extort / Keycard / Timed Bank Drill)
    if (!local.vehicleId && !this.activeHeist) {
      for (const hn of this.city.heistNodes) {
        if (distXZ(local.pos, { x: hn.x, y: hn.baseY, z: hn.z }) < 4.5) {
          const cd = this.heistCooldowns.get(hn.id);
          if (cd && cd > 0) {
            this.modes.pushEvent(`${hn.name} recently hit—security lockdown (${Math.ceil(cd)}s remaining).`, 'info');
            return;
          }
          if (hn.requiredTool && !local.utilityBelt[hn.requiredTool]) {
            this.modes.pushEvent(`Requires ${hn.requiredTool.toUpperCase()} on Utility Belt (buy at Hideout [U])!`, 'alert');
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
          this.modes.pushEvent(
            `STARTED ${hn.name.toUpperCase()} (${hn.durationSec}s)${jammed ? ' — ALARM JAMMED!' : ' — STAY CLOSE!'}`,
            'gold'
          );
          return;
        }
      }
    }

    // 6. Bank Carried Assets at Own Corp Vault
    const mySafe = this.city.safeZones.find((z) => z.corp === local.corp);
    if (mySafe && distXZ(local.pos, { x: mySafe.x, y: mySafe.baseY, z: mySafe.z }) < mySafe.radius + 1.5) {
      const res = depositCarriedItemsToSafe(local, local.corp, this.items);
      if (res.deposited.length > 0) {
        this.career.cleanCash += res.totalClean;
        this.career.dirtyCash += res.totalDirty;
        this.modes.corpFunds[local.corp] += res.totalClean + res.totalDirty;
        saveCareerToStorage(this.career);
        this.modes.pushEvent(
          `VAULT SECURED: +$${res.totalClean.toLocaleString()} Clean / +$${res.totalDirty.toLocaleString()} Dirty`,
          'success'
        );
        checkDealDepositsAndProximity(
          this.modes.dealCtx,
          this.city,
          local,
          this.agents,
          this.items,
          this.modes.corpFunds,
          this.career,
          res.deposited,
          local.corp,
          this.modes.pushEvent
        );
        return;
      }
    }

    // 7. Pick Up Nearest Loose Physical Item (on foot only!)
    const picked = tryPickupNearestItem(local, this.items, 3.6);
    if (picked) {
      this.modes.pushEvent(`Picked up ${picked.label}`, 'gold');
    } else if (local.vehicleId) {
      this.modes.pushEvent('Step out of vehicle [F] to pick up items or load trunk.', 'info');
    }
  }

  private stepActiveHeist(local: AgentState, dt: number): void {
    if (!this.activeHeist) return;
    const node = this.city.heistNodes.find((n) => n.id === this.activeHeist!.nodeId);
    if (!node || local.vehicleId || distXZ(local.pos, { x: node.x, y: node.baseY, z: node.z }) > 6.0) {
      this.modes.pushEvent('Heist interrupted—moved too far from target!', 'alert');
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
      this.modes.pushEvent('BANK VAULT CRACKED! Grabbed HEAVY BULK Gold Duffel—load into a Cargo Van trunk!', 'success');
    } else if (node.rewardKind === 'disk') {
      const disk = createItem('disk_emerald', { x: node.x, y: node.baseY + 0.5, z: node.z });
      this.items.push(disk);
      giveItemToAgent(local, disk);
      this.modes.pushEvent('LAB VAULT BREACHED! Acquired Emerald Intel Disk!', 'success');
    } else {
      this.career.dirtyCash += node.rewardValue;
      this.modes.pushEvent(`${node.name.toUpperCase()} COMPLETE! +$${node.rewardValue.toLocaleString()} Dirty Cash!`, 'success');
    }

    // License-Plate Tracking check (Conflict 5 rule!):
    // Masked heists with your personal owned car parked within 28m still flag plateHot & leak partial Trust/Heat!
    const nearbyOwnedCar = this.vehicles.find(
      (v) => v.isPersonalOwned && distXZ(v.pos, { x: node.x, y: node.baseY, z: node.z }) < 28
    );
    if (nearbyOwnedCar) {
      nearbyOwnedCar.plateHot = true;
      if (local.masked) {
        this.modes.pushEvent(`PLATE TRACKED! Witnesses logged your ${nearbyOwnedCar.label}—respray it or use a burner next time!`, 'alert');
        adjustFactionTrust(this.career, 'goldmen', -5);
      }
    } else if (!local.masked) {
      adjustFactionTrust(this.career, 'goldmen', -10);
    }

    const heatAdd = this.activeHeist.jammed ? Math.max(1, node.heatGain - 1) : node.heatGain;
    this.addHeat(heatAdd, `${node.name} alarm triggered!`);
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
    // Confiscate carried + active vehicle trunk loot, preserve owned cars & Hideout stash!
    for (let i = 0; i < local.slots.length; i++) {
      const id = local.slots[i];
      if (!id) continue;
      const it = this.items.find((x) => x.id === id);
      if (it && it.kind !== 'sidearm') {
        it.securedByCorp = 'syndicate';
        local.slots[i] = null;
      }
    }
    const lv = this.getLocalVehicle();
    let searchedNearbyCount = 0;
    if (lv) {
      for (const tid of lv.trunkSlots) {
        const it = this.items.find((x) => x.id === tid);
        if (it) it.securedByCorp = 'syndicate';
      }
      lv.trunkSlots = [];
      lv.pos = { x: -54, y: 0, z: 134 };
      lv.vel = { x: 0, y: 0, z: 0 };
      lv.yaw = Math.PI;
      lv.health = lv.maxHealth;
      lv.disabled = false;
    } else {
      // On-foot bust: Police also search & confiscate trunk loot from any personal owned vehicle parked within 24m!
      for (const v of this.vehicles) {
        if (!v.isPersonalOwned || v.trunkSlots.length === 0) continue;
        if (distXZ(local.pos, v.pos) <= 24.0) {
          for (const tid of v.trunkSlots) {
            const it = this.items.find((x) => x.id === tid);
            if (it) it.securedByCorp = 'syndicate';
          }
          v.trunkSlots = [];
          searchedNearbyCount++;
        }
      }
      local.pos = { x: -54, y: 0, z: 146 };
    }

    this.career.heat = 0;
    this.career.bustedTimer = 0;
    this.career.blockedBridgeIds = [];
    local.masked = false;
    saveCareerToStorage(this.career);
    this.modes.pushEvent(
      `BUSTED BY METRO POLICE! Hand${searchedNearbyCount > 0 ? ' & nearby car trunk' : lv ? ' & trunk' : ''} loot confiscated—respawned at Outskirts Hideout.`,
      'alert'
    );
  }

  private handleLocalTradeOrTackle(local: AgentState): void {
    let nearest: AgentState | null = null;
    let bestD = 6.2;
    for (const a of this.agents) {
      if (a.id === local.id || !a.alive || a.isPolice || a.isFleetDriver) continue;
      const d = distXZ(local.pos, a.pos);
      if (d < bestD && Math.abs(local.pos.y - a.pos.y) < 2.5) {
        bestD = d;
        nearest = a;
      }
    }

    if (!nearest) {
      this.modes.pushEvent('Move closer to a Broker/agent to hand off or trade.', 'info');
      return;
    }

    const held = getActiveItem(local, this.items);
    if (this.modes.currentMode === 'eliminator' && !held) {
      applyEliminatorTakedown(this.modes.eliminatorCtx, local, nearest, 45, this.modes.pushEvent);
      return;
    }

    // Check On-Foot requirement for scheduled Broker Deals (preserves Sub Rosa meetup tension!)
    const activeContract = this.modes.dealCtx.activeContract;
    if (
      (this.modes.currentMode === 'deal' || this.modes.currentMode === 'career') &&
      activeContract &&
      !activeContract.completed &&
      !activeContract.ambushed &&
      nearest.id === activeContract.brokerBotId
    ) {
      if (local.vehicleId) {
        this.modes.pushEvent('Step out of your vehicle [F] to conduct a physical Broker deal!', 'info');
        return;
      }
      if (local.masked) {
        activeContract.ambushed = true;
        nearest.botHostileToLocal = true;
        this.modes.pushEvent('BROKER ABORTED! "Take off the ski mask before a scheduled deal!" (You kept your item.)', 'alert');
        return;
      }
    }

    const res = handOffActiveItem(local, nearest, this.items);
    if (res.ok && res.item) {
      if (this.modes.currentMode === 'deal' || this.modes.currentMode === 'career') {
        const traded = handleBrokerPeacefulTrade(
          this.modes.dealCtx,
          local,
          nearest,
          res.item,
          this.items,
          this.career,
          this.modes.pushEvent
        );
        if (traded) return;
      }
      this.modes.pushEvent(`Handed ${res.item.label} to ${nearest.name}`, 'gold');
    } else if (res.reason) {
      this.modes.pushEvent(res.reason, 'info');
    }
  }

  private checkZonesAndDeliveries(local: AgentState): void {
    // Secret rooftop triggers
    for (const st of this.city.secretTriggers) {
      if (this.triggeredSecrets.has(st.id)) continue;
      if (distXZ(local.pos, { x: st.x, y: st.baseY, z: st.z }) < st.radius && Math.abs(local.pos.y - st.baseY) < 2.2) {
        this.triggeredSecrets.add(st.id);
        this.modes.freeRoamCtx.discoveredSecrets.add(st.id);
        this.career.dirtyCash += st.rewardCash;
        this.modes.pushEvent(`SECRET ROUTE DISCOVERED: ${st.name}! +$${st.rewardCash.toLocaleString()} Dirty Cash!`, 'gold');
      }
    }

    // Active Motor Town Freight / Executive Taxi Contract completion!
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
            !it.securedByCorp &&
            (it.holderId === local.id || (lv && it.inVehicleTrunkId === lv.id))
        );
        if (!fj.pickedUp && pallet) {
          fj.pickedUp = true;
          if (dropoff) this.career.pinnedWaypoint = { label: `DELIVER: ${dropoff.name}`, x: dropoff.x, z: dropoff.z };
          this.modes.pushEvent(`FREIGHT PALLET LOADED! Drive smoothly to ${dropoff?.name ?? 'destination'}!`, 'success');
        } else if (fj.pickedUp && pallet && dropoff && distXZ(local.pos, { x: dropoff.x, y: 0, z: dropoff.z }) < dropoff.radius + 2.5) {
          const integrity = Math.max(0.25, (pallet.freightIntegrity ?? 100) / 100);
          const pay = Math.round(fj.payoutClean * integrity);
          // Consume delivered pallet from hand or trunk
          const slotIdx = local.slots.indexOf(pallet.id);
          if (slotIdx !== -1) local.slots[slotIdx] = null;
          if (lv) {
            const tIdx = lv.trunkSlots.indexOf(pallet.id);
            if (tIdx !== -1) lv.trunkSlots.splice(tIdx, 1);
          }
          pallet.holderId = null;
          pallet.inVehicleTrunkId = null;
          pallet.securedByCorp = 'goldmen';
          this.career.cleanCash += pay;
          this.career.activeFreightJob = null;
          this.career.pinnedWaypoint = null;
          saveCareerToStorage(this.career);
          this.modes.pushEvent(`FREIGHT PALLET DELIVERED! +$${pay.toLocaleString()} Clean Cash (${Math.round(integrity * 100)}% cargo integrity)!`, 'success');
        }
      } else {
        // Executive Taxi requires driving an actual vehicle (not on foot!)
        if (lv && !fj.pickedUp && pickup && distXZ(lv.pos, { x: pickup.x, y: 0, z: pickup.z }) < pickup.radius + 2) {
          fj.pickedUp = true;
          if (dropoff) this.career.pinnedWaypoint = { label: `TAXI DROP: ${dropoff.name}`, x: dropoff.x, z: dropoff.z };
          this.modes.pushEvent(`EXECUTIVE PASSENGER ON BOARD! Drive smoothly to ${dropoff?.name ?? 'destination'}!`, 'success');
        } else if (lv && fj.pickedUp && dropoff && distXZ(lv.pos, { x: dropoff.x, y: 0, z: dropoff.z }) < dropoff.radius + 2) {
          const integrity = Math.max(0.5, lv.health / lv.maxHealth);
          const pay = Math.round(fj.payoutClean * integrity);
          this.career.cleanCash += pay;
          this.career.activeFreightJob = null;
          this.career.pinnedWaypoint = null;
          saveCareerToStorage(this.career);
          this.modes.pushEvent(`EXECUTIVE TAXI COMPLETE! +$${pay.toLocaleString()} Clean Cash (${Math.round(integrity * 100)}% ride rating)!`, 'success');
        }
      }
    }

    // Hold-and-Evacuate City Front Raid Defense: stay within 14m for 8s while raiders converge -> clears raid & adds +1 Heat!
    if (this.career.activeRaid && this.career.activeRaid.active) {
      if (distXZ(local.pos, { x: this.career.activeRaid.x, y: 0, z: this.career.activeRaid.z }) < 14) {
        this.raidHoldSec += 1 / 60;
        if (this.raidHoldSec >= 8.0) {
          this.raidHoldSec = 0;
          this.modes.pushEvent(`SECURED ${this.career.activeRaid.frontName} FROM RAID! +1 Heat — evacuate across an Exit Bridge!`, 'success');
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
    if (local.insideBuildingId === 'bldg_hideout_bay1') {
      const lv = this.getLocalVehicle();
      const duffelsInHand = local.slots.filter((sid) => sid && this.items.find((i) => i.id === sid)?.kind === 'vault_duffel');
      for (const sid of duffelsInHand) {
        const it = this.items.find((i) => i.id === sid)!;
        local.slots[local.slots.indexOf(sid)] = null;
        it.securedByCorp = 'goldmen';
        this.career.dirtyCash += it.value;
        saveCareerToStorage(this.career);
        this.modes.pushEvent(`EXTRACTED BANK VAULT DUFFEL TO HIDEOUT! +$${it.value.toLocaleString()} Dirty Cash!`, 'success');
      }
      if (lv) {
        for (let i = lv.trunkSlots.length - 1; i >= 0; i--) {
          const it = this.items.find((x) => x.id === lv.trunkSlots[i]);
          if (it && it.kind === 'vault_duffel') {
            lv.trunkSlots.splice(i, 1);
            it.securedByCorp = 'goldmen';
            this.career.dirtyCash += it.value;
            saveCareerToStorage(this.career);
            this.modes.pushEvent(`UNLOADED BANK VAULT DUFFEL AT HIDEOUT! +$${it.value.toLocaleString()} Dirty Cash!`, 'success');
          }
        }
      }
    }
  }

  private computeContextPrompt(local: AgentState): string | null {
    if (this.activeHeist) {
      return `EXECUTING ${this.activeHeist.label}: ${Math.round(this.activeHeist.progress * 100)}%${this.activeHeist.jammed ? ' [JAMMED]' : ''}`;
    }

    if (local.insideBuildingId === 'bldg_hideout_bay1') {
      const ready = this.career.racks.reduce((acc, r) => acc + r.outputReady, 0);
      if (ready > 0) return `[E] Collect ${ready} ready Rack Output(s) · [U] Hideout Terminal`;
      return '[U] Open Hideout Shop, Racks & Freight Dispatch Terminal';
    }

    const lv = this.getLocalVehicle();
    if (lv) {
      const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
      if (chop && lv.isStolen && distXZ(lv.pos, { x: chop.x, y: 0, z: chop.z }) < chop.radius + 2) {
        return '[E] Deliver Stolen Car to Chop Shop (+$2,400 Clean / +$1,600 Dirty)';
      }
      const respray = this.city.frontBusinesses.find((f) => f.kind === 'auto_respray');
      if (respray && distXZ(lv.pos, { x: respray.x, y: 0, z: respray.z }) < 7.0) {
        return '[E] Repair & Respray Vehicle ($800 Clean — clears Hot Plate)';
      }
    }

    const recycle = this.city.freightNodes.find((n) => n.kind === 'recycling');
    if (recycle && distXZ(local.pos, { x: recycle.x, y: 0, z: recycle.z }) < recycle.radius + 2) {
      const held = getActiveItem(local, this.items);
      return held?.kind === 'garbage_bag'
        ? '[E] Dump Garbage Bag (+$1,200 Clean Cash & -1 Heat)'
        : '[E] Grab FREE Community Garbage Bag';
    }

    if (!local.vehicleId) {
      const trunkCar = findNearestVehicleRearTrunk(local, this.vehicles);
      if (trunkCar) {
        const spec = VEHICLE_ARCHETYPES[trunkCar.archetype];
        return `[E] ${trunkCar.trunkOpen ? 'Load/Unload' : 'Open'} ${trunkCar.label} Trunk (${trunkCar.trunkSlots.length}/${spec.trunkCapacity})`;
      }
      for (const hn of this.city.heistNodes) {
        if (distXZ(local.pos, { x: hn.x, y: hn.baseY, z: hn.z }) < 4.5) {
          return `[E] Start ${hn.name} (Tier ${hn.tier}${hn.requiredTool ? ` · Needs ${hn.requiredTool}` : ''})`;
        }
      }
      for (const it of this.items) {
        if (it.holderId || it.insideBriefcaseId || it.inVehicleTrunkId || it.securedByCorp) continue;
        if (distXZ(local.pos, it.pos) < 3.6 && Math.abs(local.pos.y - it.pos.y) < 2.2) {
          return `[E] Pick up ${it.label}${it.kind === 'briefcase' ? ' · [I] Inspect' : ''}`;
        }
      }
      for (const v of this.vehicles) {
        if (!v.driverId && distXZ(local.pos, v.pos) < 4.2) return `[F] Enter ${v.label}`;
      }
    }

    for (const a of this.agents) {
      if (a.id === local.id || !a.alive || a.isPolice || a.isFleetDriver) continue;
      if (distXZ(local.pos, a.pos) < 6.0) {
        const held = getActiveItem(local, this.items);
        if (held) return `[T] Hand off ${held.label} to ${a.name}`;
      }
    }

    return null;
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
      hud: this.modes.buildHUDState(local.role),
      career: this.career,
      activeHeist: this.activeHeist,
      currentDistrict: getDistrictAt(this.city, local.pos.x, local.pos.z),
      inOutskirts: isInOutskirts(this.city, local.pos.z),
      contextPrompt: this.computeContextPrompt(local),
      inspectedBriefcaseSummary: this.inspectedBriefcaseSummary,
      roomId: this.roomSync.roomId,
      peerCount: this.roomSync.peers.size + 1,
      isHost: this.roomSync.isHost,
      wsConnected: this.roomSync.wsConnected,
    };
  }

  public dispose(): void {
    this.roomSync.dispose();
  }
}
