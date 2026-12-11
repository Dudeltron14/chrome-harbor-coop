import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef, RoadDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Harborline Armored Transport (#104): the container port's Big Score, built to the ADR-020 template on open ground
 * east of the crane yard, north of the port road. Authored in local metres around the building centre (east = +x,
 * south = +z), so everything moves with CX/CZ.
 *
 * Ground floor: the public dispatch lobby (front door, east) with its counter window into the truck bay. The truck
 * bay fills the middle; its roll-up loading dock (south) opens onto the fenced yard where the armoured trucks park,
 * so the dock is the natural getaway. West of the bay, behind a keycard door, a staff corridor runs from the side
 * door (west) between the cash-counting room (north) and the vault (south).
 * Upper floor (4.5 m), up the bay stair: the security room over the lobby (keycard door, camera monitors), the
 * crew floor over the counting room and vault, and a catwalk over the dock joining them, overlooking the bay.
 * Roof (9 m): a fire stair up the back (north) wall, and a hatch into the security room.
 */
const ID = 'bldg_armored_depot';
const CX = 362;
const CZ = 2;
const W = 36;
const D = 24;
const H = 9;
const UPPER = 4.5;
/** Routes start at the port gate on the access road, and run east along the depot's lane (local lz 46) */
const ROAD = 'port_gate';
const ROAD_Z = 48;
/** The bay stair's centre line, 1.44 m clear of the north wall's inner face, as on the casino's grand stair */
const STAIR_Z = -10.2;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const building: BuildingDef = {
  id: ID, name: 'Harborline Armored Transport', district: 'Container Port', ...at(0, 0), baseY: 0,
  width: W, depth: D, height: H, color: 0xb9b4a8, accentColor: 0xc18d38,
  interior: {
    doorSide: 'east', secondaryDoorSide: 'south', additionalDoorSides: ['west'], doorWidth: 3.6, doorHeight: 3,
    doorSizes: { south: { width: 6, height: 4 } },
    wallThickness: 0.36, floorColor: 0x5c5f5a, role: 'big_score', label: 'DEPOT & VAULT', dressing: 'armored_depot',
  },
};

const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `dep_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });
const WALL = 0xcfc9bb;
const STEEL = 0x6d777a;
const TRUCK = 0x74806f;
const FENCE = 0x8a9396;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const UNDER_DECK = UPPER - 0.24;
const TO_ROOF = H - 0.34 - UPPER;
/** An armoured truck, nose to +z: a 4.4 m cash box behind a lower, narrower 2 m cab (render/depotInterior.ts dresses both) */
const truckProps = (id: string, lx: number, lz: number) => [
  solid(id, 'crate', lx, lz - 1.05, 2.6, 4.4, 3.2, TRUCK),
  solid(`${id}_cab`, 'crate', lx, lz + 2.25, 2.4, 2, 2.2, TRUCK),
];
const props: PropDef[] = [
  // lobby | truck bay (lx 12): a keycard door at the north end, the dispatch counter window, then solid wall
  solid('wall_lobby_n', 'partition', 12, -11, 0.3, 1.4, UNDER_DECK, WALL),
  solid('wall_lobby_mid', 'partition', 12, -5.45, 0.3, 4.9, UNDER_DECK, WALL),
  solid('dispatch_counter', 'counter', 12, 0, 0.5, 6, 1.15, 0x5a5348),
  solid('wall_lobby_s', 'partition', 12, 7.35, 0.3, 8.7, UNDER_DECK, WALL),
  // truck bay | staff corridor (lx -7, a keycard door); the corridor runs west to the side door between the
  // counting room (north, a door) and the vault (south, the blast door)
  solid('wall_staff_n', 'partition', -7, -6.45, 0.3, 10.5, UNDER_DECK, WALL),
  solid('wall_vault_e', 'partition', -7, 6.45, 0.45, 10.5, UNDER_DECK, STEEL),
  solid('wall_count_s_w', 'partition', -14.95, -2, 5.5, 0.3, UNDER_DECK, WALL),
  solid('wall_count_s_e', 'partition', -8.4, -2, 2.8, 0.3, UNDER_DECK, WALL),
  solid('wall_vault_n_w', 'partition', -15.85, 2, 3.7, 0.45, UNDER_DECK, STEEL),
  solid('wall_vault_n_e', 'partition', -9.3, 2, 4.6, 0.45, UNDER_DECK, STEEL),
  // upstairs: the security room's west wall (a keycard door) and south wall
  solid('up_sec_w_n', 'partition', 12.5, -9.05, 0.3, 5.3, TO_ROOF, WALL, UPPER),
  solid('up_sec_w_s', 'partition', 12.5, -1.5, 0.3, 5, TO_ROOF, WALL, UPPER),
  solid('up_sec_s', 'partition', 15.075, 1, 5.45, 0.3, TO_ROOF, WALL, UPPER),
  // the truck bay: an armoured truck at the bay, cash cages and pallets (cover)
  ...truckProps('bay_truck', 3, -2),
  ...truckProps('bay_truck_b', 8.5, -1.3),
  solid('bay_cage_a', 'railing', 8.5, 5, 1.2, 3, 2.2, 0x8a9394),
  solid('bay_cage_b', 'railing', -4.5, 7.5, 3, 1.2, 2.2, 0x8a9394),
  solid('bay_cage_c', 'railing', 7, 9.8, 3, 1.2, 2.2, 0x8a9394),
  solid('bay_pallets', 'crate', 5, 8.5, 1.6, 1.2, 1.1, 0x9a7a52),
  solid('bay_pallets_n', 'crate', 0.5, -7.8, 1.2, 1.0, 1.1, 0x9a7a52),
  solid('bay_pallets_ne', 'crate', 6, -7.8, 1.2, 1.0, 1.1, 0x9a7a52),
  solid('bay_crates_se', 'crate', 10.6, 8.6, 1.2, 1.2, 1.3, 0x9a7a52),
  solid('bay_bench', 'table', -1, 1.5, 2, 0.8, 0.9, 0x5a5f62),
  ...[2.1, 3.3, 4.5].map((lx) => solid(`bay_barrier_n_${lx}`, 'partition', lx, -8, 1.1, 0.6, 0.9, 0xb7b2a6)),
  solid('bay_pallets_n2', 'crate', 8.4, -7.8, 1.2, 1.0, 1.1, 0x9a7a52),
  solid('bay_pallets_mid_a', 'crate', -1.8, -3.6, 1.3, 1.1, 1.0, 0x9a7a52),
  solid('bay_pallets_mid_b', 'crate', -1.8, -2.1, 1.3, 1.1, 1.3, 0x9a7a52),
  solid('bay_pallets_mid_c', 'crate', 5.75, -1.5, 1.3, 1.1, 1.2, 0x9a7a52),
  solid('bay_pallets_mid_d', 'crate', 5.6, 4.0, 1.3, 1.1, 1.0, 0x9a7a52),
  // the lobby: a bench and a planter (cover); behind the counter, the dispatcher's desk
  solid('lobby_bench', 'counter', 16.2, 7.5, 0.7, 3, 0.5, 0x6b5a48),
  solid('lobby_cooler', 'crate', 16.9, -10.8, 0.5, 0.5, 1.05, 0xe8e6de),
  solid('dispatch_desk', 'table', 10, 3.5, 1, 2.4, 0.8, 0x5a4a3a),
  // the counting room's sorting bench and money cart; the vault's cash racks and cart (cover)
  solid('count_bench', 'counter', -12.5, -10.8, 5, 0.9, 1, 0x7d8a8c),
  solid('count_table', 'table', -15.5, -6.5, 1, 3, 0.9, 0x5a5f62),
  solid('count_cart', 'crate', -9.5, -7, 0.9, 1.2, 1.1, 0x7d8a8c),
  solid('count_band_table', 'table', -12.5, -6.6, 2.4, 1.2, 0.9, 0x5a5f62),
  solid('count_shelf', 'partition', -7.55, -8.8, 0.6, 3.6, 2.2, 0x6d777a),
  solid('count_coin_bags', 'crate', -16.6, -3.2, 1.2, 1.0, 0.6, 0x8a7a5a),
  ...[-16, -9.6].map((lx) => solid(`vault_rack_${lx}`, 'railing', lx, 7, 1, 5, 2.4, 0x8a9394)),
  solid('vault_cart', 'crate', -12.8, 10.3, 1.4, 0.9, 1, 0x7d8a8c),
  // upstairs: the security console and desk, the supervisor's desk, the crew floor's lockers and table
  solid('sec_console', 'counter', 16.6, -8, 1.2, 4, 0.9, 0x4b5153, UPPER),
  solid('sec_desk', 'table', 15, -2.2, 2.4, 0.9, 0.8, 0x5a4a3a, UPPER),
  solid('super_desk', 'table', 15, 6, 2.4, 1, 0.8, 0x5a4a3a, UPPER),
  solid('crew_lockers', 'partition', -17, -5, 0.6, 6, 2, 0x6d7a6a, UPPER),
  solid('crew_table', 'table', -12, 5, 2.4, 1.2, 0.8, 0x6b5a48, UPPER),
  solid('crew_lockers_n', 'partition', -12, -11.25, 4.2, 0.6, 2, 0x6d7a6a, UPPER),
  solid('crew_vending', 'crate', -17.1, 1.2, 0.9, 1.1, 1.9, 0xb03a2e, UPPER),
  solid('crew_sofa', 'counter', -15.6, 10.9, 3, 0.9, 0.8, 0x7a4a32, UPPER),
  solid('crew_crates_a', 'crate', -8.2, -8.8, 1.2, 1.2, 1.1, 0x9a7a52, UPPER),
  solid('crew_crates_b', 'crate', -8.2, -7.4, 1.2, 1.2, 0.8, 0x7d8a8c, UPPER),
  ...[[-2.5, 1.0], [2.5, 0.8], [6.2, 1.0]].map(([lx, h]) => solid(`catwalk_case_${lx}`, 'crate', lx, 11.2, 1.3, 0.75, h, 0x5a6266, UPPER)),
  // railings over the truck bay: the crew floor's edge, the catwalk over the dock, the security floor's edge
  solid('rail_crew', 'railing', -7, -1.32, 0.15, 20.64, 1.1, 0xc18d38, UPPER),
  solid('rail_catwalk', 'railing', 1, 9, 16, 0.15, 1.1, 0xc18d38, UPPER),
  solid('rail_landing', 'railing', 9, 0.05, 0.15, 17.9, 1.1, 0xc18d38, UPPER),
  // the roof: plant units, and a parapet open on the north where the fire stair's roof walk joins
  solid('roof_unit_a', 'crate', 0, -2, 2.6, 2, 1.4, 0xc4c9c6, H),
  solid('roof_unit_b', 'crate', -8, 6, 2.6, 2, 1.4, 0xc4c9c6, H),
  ...[-4, 2, 8].map((lx) => solid(`roof_skylight_${lx}`, 'crate', lx, 2.5, 3, 1.6, 0.6, 0xa9b2b2, H)),
  solid('roof_tank', 'crate', -14.5, -3, 2.4, 2.4, 2.2, 0x8a7a62, H),
  ...[[4, -7], [8, -7]].map(([lx, lz]) => solid(`roof_condenser_${lx}`, 'crate', lx, lz, 1.6, 1.4, 1.1, 0xc4c9c6, H)),
  solid('parapet_north_w', 'partition', -16.3, -11.85, 3.4, 0.3, 0.7, 0xc8c2b4, H),
  solid('parapet_north_e', 'partition', 3, -11.85, 30, 0.3, 0.7, 0xc8c2b4, H),
  solid('parapet_south', 'partition', 0, 11.85, 36, 0.3, 0.7, 0xc8c2b4, H),
  solid('parapet_west', 'partition', -17.85, 0, 0.3, 24, 0.7, 0xc8c2b4, H),
  solid('parapet_east', 'partition', 17.85, 0, 0.3, 24, 0.7, 0xc8c2b4, H),
  // the fire stair's railings
  solid('rail_stair_landing', 'railing', 4.4, -16.75, 0.15, 6.5, 1.1, 0x4b5153, UPPER),
  solid('rail_stair_walk', 'railing', -14.5, -16, 0.15, 8, 1.1, 0x4b5153, H),
  solid('rail_stair_walk_e', 'railing', -12.1, -14.5, 0.15, 5, 1.1, 0x4b5153, H),
  // the yard: two armoured trucks and a dumpster by the dock (cover), and the chain-link fence, with the gate
  // (lx -3.5..3.5) in the road fence where the trucks drive in
  ...truckProps('yard_truck_a', -13, 23),
  ...truckProps('yard_truck_b', -8, 23),
  // the port round the depot: stacked containers east, north and west of it
  ...[[34, -10, 0], [34, -10, 3], [-5, -27, 0], [-34, 10, 0], [-34, 10, 3]].map(([lx, lz, y], i) =>
    solid(`port_container_${i}`, 'container', lx, lz, 11, 3, 3, [0xb05b44, 0x3d6f8f, 0x789982, 0xc18d38, 0x946a4e][i], y)),
  solid('yard_dumpster', 'dumpster', 8, 13.2, 3.2, 1.6, 1.5, 0x3d6f8f),
  solid('fence_s_w', 'railing', -12.75, 37.5, 18.5, 0.12, 2.2, FENCE),
  solid('fence_s_e', 'railing', 12.75, 37.5, 18.5, 0.12, 2.2, FENCE),
  solid('fence_w', 'railing', -22, 24.75, 0.12, 25.5, 2.2, FENCE),
  solid('fence_e', 'railing', 22, 24.75, 0.12, 25.5, 2.2, FENCE),
  solid('fence_n_w', 'railing', -20, 12, 4, 0.12, 2.2, FENCE),
  solid('fence_n_e', 'railing', 20, 12, 4, 0.12, 2.2, FENCE),
  // paving under the yard and the front forecourt (walk-through), so the ground's lawns and lots keep off them
  { ...solid('yard_paving', 'rack_pad', 0, 24.75, 43.8, 25.3, 0.04, 0x7c7d78), solid: false },
  { ...solid('forecourt_paving', 'rack_pad', 22.85, 0, 9.3, 22, 0.04, 0x8f8b82), solid: false },
];

const deck = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number,
  thickness: number, color: number): DeckSlabDef => ({
  id: `dep_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
const decks: DeckSlabDef[] = [
  // the upper floors stop at the walls' inner faces (0.36 m in), so their edges don't fight the facade
  deck('upper_east', 'Depot security floor', 9, 17.64, -11.64, 11.64, UPPER, 0.25, 0x6f655c),
  deck('catwalk', 'Depot dock catwalk', -7, 9, 9, 11.64, UPPER, 0.25, 0x5f6466),
  deck('upper_west', 'Depot crew floor', -17.64, -7, -11.64, 11.64, UPPER, 0.25, 0x6f655c),
  // the roof, with a 2.5 m hatch over the security room
  deck('roof_main', 'Depot roof', -18, 12.75, -12, 12, H, 0.35, 0x777e7a),
  deck('roof_hatch_north', 'Depot roof', 12.75, 15.25, -12, -9.25, H, 0.35, 0x777e7a),
  deck('roof_hatch_south', 'Depot roof', 12.75, 15.25, -6.75, 12, H, 0.35, 0x777e7a),
  deck('roof_east', 'Depot roof', 15.25, 18, -12, 12, H, 0.35, 0x777e7a),
  // the north fire stair: a landing between the flights, and a walk onto the roof
  deck('stair_landing', 'Depot fire stair', 0, 4.5, -20, -13.5, UPPER, 0.25, 0x5f6466),
  deck('stair_roof_walk', 'Depot fire stair', -14.6, -12, -20, -12, H, 0.35, 0x5f6466),
  // the yard's guard tower, on four posts
  deck('guard_tower', 'Depot guard tower', 16.5, 20.5, 29.5, 33.5, 4, 0.3, 0x5f6466),
];

const stair = { category: 'return', width: 3, length: 12, approachClearance: 3.2, color: 0x6c7173, stripeColor: 0xc18d38,
  launchImpulse: 1, solidBase: false, stairs: true } as const;
const ramps: RampDef[] = [
  { ...stair, id: 'dep_bay_stair', name: 'Depot bay stair', ...at(3, STAIR_Z), width: 2.4,
    baseY: 0, topY: UPPER, dirX: 1, dirZ: 0, solidBase: true, landingTargetId: 'dep_upper_east' },
  { ...stair, id: 'dep_stair_lower', name: 'Depot fire stair', ...at(-6, -15), baseY: 0, topY: UPPER,
    dirX: 1, dirZ: 0, landingTargetId: 'dep_stair_landing' },
  { ...stair, id: 'dep_stair_upper', name: 'Depot fire stair', ...at(-6, -18.5), baseY: UPPER, topY: H,
    dirX: -1, dirZ: 0, landingTargetId: 'dep_stair_roof_walk' },
];

const post = (id: string, lx: number, lz: number, topY: number, size = 0.35): PillarDef =>
  ({ id: `dep_${id}`, ...at(lx, lz), baseY: 0, topY, width: size, depth: size, color: 0x4b5153 });
const pillars: PillarDef[] = [
  post('stair_post_landing', 4.2, -19.7, UPPER - 0.25),
  post('stair_post_walk', -14.3, -19.7, H - 0.35),
  ...[[16.8, 29.8], [20.2, 29.8], [16.8, 33.2], [20.2, 33.2]].map(([lx, lz], i) => post(`tower_post_${i}`, lx, lz, 3.7, 0.3)),
];

// The depot's own lane: the port road carried on east past the crane yard to the yard gate.
const lane: RoadDef = { id: 'port_depot_lane', name: 'Container Port Access', x: 357, z: ROAD_Z, width: 70, depth: 13, orientation: 'ew' };

// Routes from the road, walked step by step by the spatial validator: every entry and the carry-out route.
/** Into the yard through its gate */
const GATE = p3(0, 42);
const IN_GATE = p3(0, 34);
const frontIn = [p3(26, 42), p3(26, 0)];
const westIn = [p3(-26, 42), p3(-26, 0)];
const dockIn = [GATE, IN_GATE, p3(0, 16)];
const roofPath = [
  p3(-26, 42), p3(-26, -15), p3(-15.5, -15), p3(-12.1, -15), p3(0.1, -15, UPPER), p3(1.5, -15, UPPER), p3(1.5, -18.5, UPPER),
  p3(0.1, -18.5, UPPER), p3(-12.1, -18.5, H), p3(-13, -17, H), p3(-13, -10.5, H), p3(11, -10.5, H), p3(11, -5.5, H), p3(14, -5.5, H),
];
const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(approach ? { approach } : {}) });
const site: Site = {
  id: ID, district: 'Container Port', tierHint: 'full_interior',
  nodes: {
    front_entry: node(18, 0, -Math.PI / 2, 0, { roadNodeId: ROAD, via: frontIn }),
    side_entry: node(-18, 0, Math.PI / 2, 0, { roadNodeId: ROAD, via: westIn }),
    back_entry: node(0, 12, Math.PI, 0, { roadNodeId: ROAD, via: dockIn }),
    roof_access: node(-13, -11, Math.PI / 2, H),
    roof_entry: node(14, -5.5, Math.PI, H, { roadNodeId: ROAD, via: roofPath }),
    getaway: node(0, 22, Math.PI, 0, { roadNodeId: ROAD, via: [GATE, IN_GATE] }),
    counter: node(12.6, 0, -Math.PI / 2),
    breach: node(-12.8, 2, 0),
    vault: node(-12.8, 7, 0, 0, { roadNodeId: ROAD, via: [...westIn, p3(-12.8, 0)] }),
    security_office: node(15, -4, Math.PI / 2, UPPER),
    catwalk: node(1, 10.3, Math.PI, UPPER, { roadNodeId: ROAD, via: [...dockIn, p3(0, 6), p3(-4.5, 4), p3(-4.5, -7),
      p3(-6.2, -7), p3(-6.2, STAIR_Z), p3(-3.6, STAIR_Z), p3(9.6, STAIR_Z, UPPER), p3(10.5, -8, UPPER), p3(10.5, 10.3, UPPER)] }),
    keycard_bay: node(12, -9.1, Math.PI / 2),
    keycard_corridor: node(-7, 0, -Math.PI / 2),
    keycard_security: node(12.5, -5.2, Math.PI / 2, UPPER),
    guard_lobby: node(14.5, -3, -Math.PI / 2),
    guard_bay: node(8, -6, -Math.PI / 2),
    guard_corridor: node(-10, 0, Math.PI / 2),
    guard_yard: node(10, 26, Math.PI),
    guard_tower: node(18.5, 31.5, Math.PI, 4),
    camera_lobby: node(17.3, -11.3, -Math.PI * 0.75, 3.4),
    camera_keycard: node(11.6, -11.3, -Math.PI * 0.25, 3.2),
    camera_corridor: node(-17.3, -1.6, Math.PI * 0.5, 3.2),
    camera_vault_door: node(-12.8, 1.6, Math.PI, 3.4),
    camera_vault: node(-17.3, 11.3, Math.PI * 0.75, 3.6),
    camera_dock: node(4.3, 12.4, 0, 3.6),
    camera_gate: node(-3.9, 37.3, Math.PI, 2.6),
    camera_side_door: node(-18.4, -2.6, -Math.PI * 0.5, 3.4),
    camera_front: node(18.4, -4.2, Math.PI * 0.5, 3.9),
  },
};

export function addArmoredDepot(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  return {
    ...city,
    buildings: [...city.buildings, building],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      depot_counter: { siteId: ID, nodeId: 'counter' },
      depot_vault: { siteId: ID, nodeId: 'vault' },
      depot_getaway: { siteId: ID, nodeId: 'getaway' },
      depot_roof_entry: { siteId: ID, nodeId: 'roof_entry' },
    },
    roads: [...city.roads, lane],
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    ramps: [...city.ramps, ...ramps],
    pillars: [...city.pillars, ...pillars],
    gpsExits: {
      ...city.gpsExits,
      ...Object.fromEntries(decks.filter(({ topY }) => topY > UPPER).map(({ id }) => [id, { roadNodeId: ROAD, via: descend }])),
    },
  };
}
