export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CorpId = 'goldmen' | 'monsota' | 'oxs' | 'syndicate';

export type GameModeId = 'career' | 'deal' | 'eliminator' | 'freeroam';

export type EliminatorRole = 'eliminator' | 'protector' | 'civilian';

export type VehicleArchetypeId = 'van' | 'sedan' | 'coupe' | 'truck' | 'police';

export type ItemCategory = 'compact' | 'bulk';

export type ItemKind =
  | 'cash_dirty'
  | 'cash_clean'
  | 'gps_cash'
  | 'briefcase'
  | 'disk'
  | 'decoy_disk'
  | 'fake_cash'
  | 'vault_duffel'
  | 'freight_pallet'
  | 'garbage_bag'
  | 'sidearm';

export type UtilityToolId = 'mask' | 'lockpick' | 'keycard' | 'jammer' | 'drill';

export type DiskColor = 'red' | 'blue' | 'gold' | 'emerald';

export type DoorSide = 'north' | 'south' | 'east' | 'west';

export interface InteriorDef {
  doorSide: DoorSide;
  doorWidth: number;
  doorHeight: number;
  wallThickness: number;
  floorColor: number;
  role: 'hideout' | 'bank_vault' | 'deal_room' | 'lab' | 'front_shop';
  label: string;
}

export interface BuildingDef {
  id: string;
  name: string;
  district: string;
  corp?: CorpId;
  x: number;
  baseY: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: number;
  accentColor?: number;
  roofDriveable?: boolean;
  hasRoofDetails?: boolean;
  hasHelipad?: boolean;
  crownHeight?: number;
  crownInset?: number;
  /** If defined, building has hollow navigable walls with an open doorway and FPS interior trigger */
  interior?: InteriorDef;
}

export interface DeckSlabDef {
  id: string;
  label: string;
  x: number;
  z: number;
  topY: number;
  thickness: number;
  width: number;
  depth: number;
  color: number;
}

export interface PillarDef {
  id: string;
  x: number;
  z: number;
  baseY: number;
  topY: number;
  width: number;
  depth: number;
  color: number;
}

export interface ParapetDef {
  id: string;
  x: number;
  z: number;
  baseY: number;
  height: number;
  width: number;
  depth: number;
  color: number;
}

/**
 * Parameterized experimental / structural ramp spec
 */
export interface RampDef {
  id: string;
  name: string;
  category: 'garage' | 'stunt' | 'return' | 'canal_stunt';
  x: number;
  z: number;
  baseY: number;
  topY: number;
  length: number;
  width: number;
  dirX: number;
  dirZ: number;
  /** Launch multiplier tuning the arc vector off the ramp lip */
  launchImpulse: number;
  solidBase: boolean;
  color: number;
  stripeColor: number;
  landingTargetId?: string;
  expectedLanding?: Vec3;
  /** Safe drop-down recovery point if a jump falls short */
  recoveryDrop?: Vec3;
  approachClearance: number;
}

export interface BridgeDef {
  id: string;
  name: string;
  kind: 'service' | 'city_exit';
  x: number;
  z: number;
  topY: number;
  thickness: number;
  /** Span along X */
  lengthX: number;
  /** Span along Z */
  widthZ: number;
  groundY: number;
  /** Support scaffold tower positions along primary span */
  stanchionXs: number[];
  fromSurfaceId: string;
  toSurfaceId: string;
  color: number;
  railColor: number;
  /** For city_exit bridges: skyline gantry status light position */
  gantryZ?: number;
}

export interface SecretRouteDef {
  id: string;
  name: string;
  startNodeId: string;
  connectorId: string;
  payoffId: string;
  description: string;
}

export interface StreetGantryDef {
  id: string;
  label: string;
  sublabel?: string;
  x: number;
  baseY: number;
  z: number;
  spanWidth: number;
  height: number;
  yaw: number;
  color: number;
}

export interface DistrictDef {
  id: string;
  name: string;
  zone: 'city' | 'outskirts';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  color: string;
}

export interface SafeZoneDef {
  id: string;
  corp: CorpId;
  name: string;
  x: number;
  baseY: number;
  z: number;
  radius: number;
  color: number;
}

export interface DealSpotDef {
  id: string;
  name: string;
  district: string;
  x: number;
  baseY: number;
  z: number;
  hasTable: boolean;
  witnessDelaySec: number;
}

export interface HeistNodeDef {
  id: string;
  name: string;
  district: string;
  tier: 1 | 2 | 3;
  kind: 'apartment_breach' | 'shop_extort' | 'lab_vault' | 'bank_vault';
  x: number;
  baseY: number;
  z: number;
  requiredTool: UtilityToolId | null;
  jammerSupported: boolean;
  durationSec: number;
  rewardKind: 'dirty_cash' | 'vault_duffel' | 'disk';
  rewardValue: number;
  heatGain: number;
}

export interface FreightNodeDef {
  id: string;
  name: string;
  district: string;
  kind: 'pickup' | 'dropoff' | 'chop_shop' | 'recycling' | 'taxi_stand';
  x: number;
  baseY: number;
  z: number;
  radius: number;
}

export interface FrontBusinessDef {
  id: string;
  name: string;
  kind: 'laundromat' | 'pawn_shop' | 'auto_respray';
  district: string;
  buildingId: string;
  x: number;
  baseY: number;
  z: number;
  costClean: number;
  launderRate: number; // e.g. 0.88 -> 88% return
  dailyCleanRevenue: number;
}

export interface SecretTriggerDef {
  id: string;
  name: string;
  x: number;
  baseY: number;
  z: number;
  radius: number;
  rewardCash: number;
  rewardDiskColor: DiskColor;
}

export interface RoadDef {
  id: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  orientation: 'ns' | 'ew';
}

export interface PropDef {
  id: string;
  kind: 'container' | 'crate' | 'bollard' | 'lamp' | 'table' | 'dumpster' | 'rack_pad';
  x: number;
  baseY: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  yaw: number;
  color: number;
  solid: boolean;
}

export interface SpawnPointDef {
  id: string;
  kind: 'vehicle' | 'agent' | 'bot_vehicle' | 'street_car' | 'police_cruiser' | 'ai_freight';
  archetype: VehicleArchetypeId;
  corp?: CorpId;
  x: number;
  baseY: number;
  z: number;
  yaw: number;
  label: string;
}

export interface RoadGraphNode {
  id: string;
  x: number;
  z: number;
  zone: 'city' | 'outskirts' | 'bridge';
  bridgeId?: string;
  neighbors: string[];
}

export interface CityConfig {
  name: string;
  worldHalfX: number;
  worldHalfZ: number;
  /** Canal water channel Z bounds separating City (z < canalMinZ) from Outskirts (z > canalMaxZ) */
  canalMinZ: number;
  canalMaxZ: number;
  waterY: number;
  districts: DistrictDef[];
  roads: RoadDef[];
  gantries: StreetGantryDef[];
  buildings: BuildingDef[];
  decks: DeckSlabDef[];
  pillars: PillarDef[];
  parapets: ParapetDef[];
  ramps: RampDef[];
  bridges: BridgeDef[];
  secretRoutes: SecretRouteDef[];
  safeZones: SafeZoneDef[];
  dealSpots: DealSpotDef[];
  heistNodes: HeistNodeDef[];
  freightNodes: FreightNodeDef[];
  frontBusinesses: FrontBusinessDef[];
  secretTriggers: SecretTriggerDef[];
  props: PropDef[];
  spawns: SpawnPointDef[];
  roadGraph: RoadGraphNode[];
  garageBays: { bayIndex: number; x: number; z: number; yaw: number }[];
}

export interface VehicleArchetypeSpec {
  id: VehicleArchetypeId;
  name: string;
  length: number;
  width: number;
  height: number;
  radius: number;
  maxSpeed: number;
  boostSpeed: number;
  accelForce: number;
  mass: number;
  maxHealth: number;
  trunkCapacity: number;
  canHoldBulk: boolean;
  canEquipRamBumper: boolean;
  costClean: number;
}

export interface ItemEntity {
  id: string;
  kind: ItemKind;
  category: ItemCategory;
  label: string;
  value: number;
  diskColor?: DiskColor;
  /** Briefcase nested item IDs (compact items only, max 3) */
  contents: string[];
  /** Whether briefcase lid is physically open for inspection */
  isOpen: boolean;
  insideBriefcaseId: string | null;
  /** If stowed in a vehicle trunk */
  inVehicleTrunkId: string | null;
  holderId: string | null;
  /** For sidearm: remaining magazine rounds */
  ammo?: number;
  /** For garbage bag: collected litter pieces (0..5) */
  trashCount?: number;
  /** For freight pallet: destination freight node ID & integrity 0..100 */
  freightTargetNodeId?: string;
  freightIntegrity?: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  grounded: boolean;
  securedByCorp: CorpId | null;
}

export interface VehicleState {
  id: string;
  archetype: VehicleArchetypeId;
  label: string;
  corp: CorpId;
  ownerId: string | null;
  isPersonalOwned: boolean;
  isStolen: boolean;
  plateHot: boolean;
  hasRamBumper: boolean;
  locked: boolean;
  trunkOpen: boolean;
  trunkSlots: string[];
  color: number;
  accentColor: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  gear: number;
  rpm: number;
  boost: number;
  boosting: boolean;
  drifting: boolean;
  grounded: boolean;
  health: number;
  maxHealth: number;
  disabled: boolean;
  driverId: string | null;
  sirenActive: boolean;
  airTime: number;
  lastLaunchPos: Vec3 | null;
  lastSafePos: Vec3;
  lastSafeYaw: number;
  impactFlash: number;
}

export interface AgentState {
  id: string;
  name: string;
  isLocal: boolean;
  isBot: boolean;
  isPolice: boolean;
  isFleetDriver: boolean;
  corp: CorpId;
  suitColor: number;
  tieColor: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  vehicleId: string | null;
  /** 3 physical holdable slots [1][2][3] */
  slots: (string | null)[];
  activeSlot: number;
  /** Utility belt (Mask + contextual heist tools) */
  utilityBelt: Record<UtilityToolId, boolean>;
  masked: boolean;
  insideBuildingId: string | null;
  health: number;
  alive: boolean;
  stunTimer: number;
  shootCooldown: number;
  role: EliminatorRole;
  botState?: 'patrol' | 'meet_deal' | 'chase' | 'flee' | 'return_safe' | 'hunt' | 'police_pursuit' | 'freight_route' | 'raid';
  botPath?: string[];
  botHostileToLocal?: boolean;
  botTradeProgress?: number;
  walkPhase: number;
}

export interface HideoutRackState {
  id: string;
  kind: 'money_printer' | 'disk_cloner' | 'power_cooler';
  slotIndex: number;
  powerDraw: number;
  progress: number; // 0..1
  outputReady: number; // number of stacks or cloned disks ready to collect
}

export interface ActiveHeistProgress {
  nodeId: string;
  label: string;
  progress: number; // 0..1
  durationSec: number;
  jammed: boolean;
}

export interface ActiveRaidState {
  frontId: string;
  frontName: string;
  x: number;
  z: number;
  timeRemainingSec: number;
  active: boolean;
}

export interface DealContract {
  id: string;
  title: string;
  description: string;
  buyerCorp: CorpId;
  desiredDiskColor: DiskColor;
  rewardBonus: number;
  dealSpotId: string;
  brokerBotId: string;
  brokerPriceCash: number;
  completed: boolean;
  ambushed: boolean;
  /** If player passed a cloned decoy disk, countdown before buyer scanner catches it */
  scamDetectTimer: number | null;
  scamTargetCorp: CorpId | null;
}

export interface FreightJobState {
  id: string;
  kind: 'pallet' | 'taxi';
  title: string;
  pickupNodeId: string;
  dropoffNodeId: string;
  payoutClean: number;
  pickedUp: boolean;
  smugglingContraband: boolean;
}

export interface CareerEconomyState {
  week: number;
  day: number; // 1..5
  lastWeekSummary: string | null;
  dayTimeSec: number;
  dayLengthSec: number;
  clockPausedInOutskirts: boolean;
  cleanCash: number;
  dirtyCash: number;
  syndicateDebt: number;
  dailyRent: number;
  realEstateTier: 1 | 2 | 3; // 1=Outskirts Garage, 2=Waterfront Depot, 3=Hillside Estate
  ownedFrontIds: string[];
  ownedVehicleArchetypes: VehicleArchetypeId[];
  racks: HideoutRackState[];
  powerCapacity: number;
  powerUsed: number;
  brownoutTimer: number;
  aiFleetCount: number;
  aiFleetSmuggling: boolean;
  factionTrust: Record<CorpId, number>; // -100..100
  heat: number; // 0..5
  heatClearTimer: number;
  bustedTimer: number;
  blockedBridgeIds: string[];
  activeRaid: ActiveRaidState | null;
  activeFreightJob: FreightJobState | null;
  pinnedWaypoint: { label: string; x: number; z: number } | null;
  bayIndex: number;
}

export interface ModeHUDState {
  mode: GameModeId;
  modeTitle: string;
  subtitle: string;
  timerSeconds: number | null;
  corpFunds: Record<CorpId, number>;
  activeContract: DealContract | null;
  localRole: EliminatorRole | null;
  eliminatorStatusText: string;
  radarPing: {
    active: boolean;
    bearingDeg: number;
    distance: number;
    label: string;
    age: number;
  } | null;
  stuntStats: {
    bestJumpMeters: number;
    lastJumpMeters: number;
    secretDiscovered: boolean;
  };
  roundWinner: string | null;
  eventLog: { id: number; text: string; tone: 'info' | 'gold' | 'alert' | 'success'; age: number }[];
}

export interface PlayerInput {
  throttle: number;
  steer: number;
  strafe: number;
  lookDeltaX: number;
  lookDeltaY: number;
  handbrake: boolean;
  boost: boolean;
  sprint: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
  enterExitVehicle: boolean;
  interact: boolean;
  drop: boolean;
  trade: boolean;
  packBriefcase: boolean;
  inspectBriefcase: boolean;
  toggleMask: boolean;
  fireSidearm: boolean;
  recover: boolean;
  lockCar: boolean;
  selectSlot: number | null;
}

export type DebugTargetId =
  | 'car'
  | 'garage_bridge'
  | 'plaza_ramp'
  | 'canal_stunt'
  | 'exit_bridges'
  | 'outskirts_bays'
  | 'rooftop_ramp'
  | 'city';

export type DebugAngleId = 'approach' | 'side' | 'ground' | 'overview';

export interface SpatialIssue {
  severity: 'error' | 'warning';
  code: string;
  entityId: string;
  message: string;
}

export interface SpatialValidationReport {
  passed: boolean;
  checkedBuildings: number;
  checkedInteriors: number;
  checkedDecks: number;
  checkedPillars: number;
  checkedRamps: number;
  checkedBridges: number;
  checkedGantries: number;
  checkedSpawns: number;
  checkedSafeZones: number;
  issues: SpatialIssue[];
}
