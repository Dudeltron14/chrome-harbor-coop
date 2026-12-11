import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef, RoadDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Old Town Precinct & Evidence Lockup (#105): Old Town's Big Score, built to the ADR-020 template on open ground west
 * of the Engine House, fronting Precinct Row (the Midtown Spur carried on west). Authored in local metres around the
 * building centre (east = +x, south = +z, the street side), so everything moves with CX/CZ.
 *
 * Ground floor: the public front desk (front door, south) with a keycard gate into the squad room, holding cells east
 * of the lobby, the records office west of it (the side door, west, off the alley), and at the back the wire-walled
 * evidence cage behind its own door. The back door (north) opens onto the fenced sally port, where the getaway van
 * stands. The issue asks for the cage in a basement; the ground is solid at y 0 for now, so it's on the ground floor
 * and the upper floor is the second level.
 * Upper floor (4.5 m): over the west wing, the security room (monitors) and the locker room; a walkway along the north
 * wall to the squad-room stair. Roof (9 m): a fire stair up the east wall, and a hatch into the security room.
 */
const ID = 'bldg_evidence_lockup';
const CX = -420;
const CZ = -68;
const W = 32;
const D = 26;
const H = 9;
const UPPER = 4.5;
/** Routes start at the Foundry exit on the Midtown Spur and run west along Precinct Row (local lz 24) */
const ROAD = 'old_town_foundry_exit';
/** The squad-room stair, along the east wall, rising north to the walkway */
const STAIR_X = 14.2;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const building: BuildingDef = {
  id: ID, name: 'Old Town Precinct & Evidence Lockup', district: 'Old Town', ...at(0, 0), baseY: 0,
  width: W, depth: D, height: H, color: 0x9a5a48, accentColor: 0x2f5fa0,
  interior: {
    doorSide: 'south', secondaryDoorSide: 'north', additionalDoorSides: ['west'], doorWidth: 3.6, doorHeight: 3,
    wallThickness: 0.36, floorColor: 0x55585a, role: 'big_score', label: 'PRECINCT & EVIDENCE', dressing: 'evidence_lockup',
  },
};

const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `lck_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });
const WALL = 0xcfc6b4;
const CAGE = 0x8a9394;
const FENCE = 0x8a9396;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const UNDER_DECK = UPPER - 0.24;
const TO_ROOF = H - 0.34 - UPPER;
const props: PropDef[] = [
  // lobby | squad room (lz 5): the front desk, then the keycard gate (lx 3.6..6); lobby | cells and | records walls
  solid('front_desk', 'counter', -1.2, 5, 9.6, 0.6, 1.15, 0x4a3a2e),
  solid('wall_lobby_e', 'partition', 6, 8.82, 0.3, 7.64, 3.2, WALL),
  solid('wall_lobby_w', 'partition', -6, 8.82, 0.3, 7.64, UNDER_DECK, WALL),
  // holding cells: three cells east of the lobby, bars on the squad-room side, walls between them
  solid('cell_bars', 'railing', 10.82, 5, 9.64, 0.12, 3, 0x5b6266),
  ...[9.2, 12.4].map((lx) => solid(`cell_wall_${lx}`, 'partition', lx, 8.82, 0.25, 7.64, 3, WALL)),
  ...[7.6, 10.8, 14].map((lx) => solid(`cell_bunk_${lx}`, 'table', lx, 11.9, 1.8, 0.7, 0.5, 0x6d6a62)),
  // records | evidence cage (lz -1, solid); the cage's wire east wall with its door (lz -9..-6.6), up to the floor above
  solid('wall_records_n', 'partition', -10.82, -1, 9.64, 0.3, UNDER_DECK, WALL),
  solid('cage_e_n', 'railing', -6, -10.82, 0.12, 3.64, UNDER_DECK, CAGE),
  solid('cage_e_s', 'railing', -6, -3.8, 0.12, 5.6, UNDER_DECK, CAGE),
  // the cage inside: evidence shelving facing the aisle, a property cart (cover)
  solid('cage_rack_n', 'railing', -11.4, -11.6, 7, 1, 2.4, CAGE),
  solid('cage_rack_s', 'railing', -11.4, -2.2, 7, 1, 2.4, CAGE),
  solid('cage_cart', 'crate', -15, -6.8, 0.9, 1.4, 1, 0x7d8a8c),
  // records: filing cabinets along the south and north walls, a sorting table
  solid('records_files_s', 'partition', -11, 12.2, 8, 0.7, 1.9, 0x7d8a8c),
  solid('records_table', 'table', -11.5, 5, 3, 1.2, 0.85, 0x5a4a3a),
  // the squad room: desks with partitions (cover), a coffee bar, the sergeant's desk
  ...[[1, -4], [8.5, -1], [8.5, -5.5], [1, -8.5], [5, -8.5]].map(([lx, lz]) => solid(`squad_desk_${lx}_${lz}`, 'counter', lx, lz, 2.8, 1.4, 1.25, 0x5a6066)),
  solid('squad_bench', 'counter', 4, -11.6, 4, 0.8, 1, 0x4a3a2e),
  solid('sergeant_desk', 'counter', -3.6, 2.6, 2.2, 1, 1.1, 0x4a3a2e),
  // cubicle dividers and a filing-cabinet row (cover between the desks)
  solid('squad_divider', 'partition', 4.8, -3, 0.2, 2.4, 1.5, 0x8a9096),
  solid('squad_divider_w', 'partition', -1.2, -6.2, 0.2, 2, 1.5, 0x8a9096),
  solid('squad_files', 'partition', 11.6, -8.6, 0.6, 2.4, 1.5, 0x7d8a8c),
  // the front of the squad room: a desk pair and a filing row, a coffee bar on the cage wall, a divider between the east desks
  solid('squad_desk_front', 'counter', 1.4, -1, 2.8, 1.4, 1.25, 0x5a6066),
  solid('squad_files_front', 'partition', 10, 1.2, 3, 0.6, 1.5, 0x7d8a8c),
  solid('squad_coffee', 'counter', -5.45, -3.6, 0.8, 2.4, 1, 0x4a3a2e),
  solid('squad_divider_e', 'partition', 8.5, -3.25, 2.4, 0.2, 1.5, 0x8a9096),
  solid('squad_board', 'partition', 4.4, -0.6, 2, 0.2, 1.8, 0x6d777a),
  solid('squad_boxes', 'crate', 11.8, -3.2, 0.8, 0.8, 1, 0x9a7a52),
  solid('squad_desk_mid', 'counter', 5.4, -5.6, 2.8, 1.4, 1.25, 0x5a6066),
  solid('squad_copier', 'counter', 12, -6, 0.8, 0.8, 0.85, 0xb8b4a8),
  // upstairs: the security room's walls (open to the walkway at the north end), the locker room
  solid('up_sec_e', 'partition', -6, -5.75, 0.3, 9.5, TO_ROOF, WALL, UPPER),
  solid('up_sec_s_w', 'partition', -13.2, -1, 5.2, 0.3, TO_ROOF, WALL, UPPER),
  solid('up_sec_s_e', 'partition', -6.75, -1, 1.5, 0.3, TO_ROOF, WALL, UPPER),
  solid('sec_console', 'counter', -15, -7, 1.2, 4.4, 0.9, 0x4b5153, UPPER),
  solid('sec_desk', 'table', -12.3, -3.4, 2.4, 0.9, 0.8, 0x5a4a3a, UPPER),
  solid('lockers', 'partition', -15.2, 6, 0.6, 7, 2, 0x5d6a7a, UPPER),
  solid('interview_table', 'table', -10.5, 8, 2, 1.2, 0.8, 0x5a4a3a, UPPER),
  // railings: the west wing's edge over the lobby and squad room, the walkway's edge
  solid('rail_west_wing', 'railing', -6, 5.82, 0.15, 13.64, 1.1, 0x2f5fa0, UPPER),
  solid('rail_walkway', 'railing', 3.3, -8.68, 18.6, 0.15, 1.1, 0x2f5fa0, UPPER),
  solid('rail_walkway_e', 'railing', 12.52, -9.57, 0.15, 1.93, 1.1, 0x2f5fa0, UPPER),
  // the roof: plant units, a parapet open on the east where the fire stair's roof walk joins
  solid('roof_unit_a', 'crate', 4, 2, 2.6, 2, 1.4, 0xc4c9c6, H),
  solid('roof_unit_b', 'crate', -4, 6, 2.6, 2, 1.4, 0xc4c9c6, H),
  solid('parapet_south', 'partition', 0, 12.85, 32, 0.3, 0.7, 0xb08a74, H),
  solid('parapet_north', 'partition', 0, -12.85, 32, 0.3, 0.7, 0xb08a74, H),
  solid('parapet_west', 'partition', -15.85, 0, 0.3, 26, 0.7, 0xb08a74, H),
  solid('parapet_east_s', 'partition', 15.85, 4.1, 0.3, 17.8, 0.7, 0xb08a74, H),
  solid('parapet_east_n', 'partition', 15.85, -11, 0.3, 4, 0.7, 0xb08a74, H),
  // the fire stair's railings
  solid('rail_stair_landing', 'railing', 20.75, 9.9, 6.5, 0.15, 1.1, 0x4b5153, UPPER),
  solid('rail_stair_walk', 'railing', 20, -8.5, 8, 0.15, 1.1, 0x4b5153, H),
  solid('rail_stair_walk_s', 'railing', 18.5, -6.1, 5, 0.15, 1.1, 0x4b5153, H),
  // the sally port: a chain-link fence round the yard, the gate in the west fence off the alley; a patrol car (cover)
  solid('yard_fence_n', 'railing', -2, -40, 40, 0.12, 2.4, FENCE),
  solid('yard_fence_e', 'railing', 18, -26.5, 0.12, 27, 2.4, FENCE),
  solid('yard_fence_w_n', 'railing', -22, -35.5, 0.12, 9, 2.4, FENCE),
  solid('yard_fence_w_s', 'railing', -22, -19, 0.12, 12, 2.4, FENCE),
  solid('yard_fence_s_w', 'railing', -19, -13, 6, 0.12, 2.4, FENCE),
  solid('yard_fence_s_e', 'railing', 17, -13, 2, 0.12, 2.4, FENCE),
  solid('yard_cruiser', 'crate', 8, -28, 2, 4.6, 1.0, 0x1a1c22),
  solid('yard_dumpster', 'dumpster', 12, -15, 3.2, 1.6, 1.5, 0x3d6f8f),
  // paving under the sally port and the front steps' forecourt (walk-through)
  { ...solid('yard_paving', 'rack_pad', -2, -26.5, 39.8, 26.8, 0.04, 0x7c7d78), solid: false },
  { ...solid('forecourt_paving', 'rack_pad', 0, 15, 32, 4, 0.04, 0x8f8b82), solid: false },
];

const deck = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number,
  thickness: number, color: number): DeckSlabDef => ({
  id: `lck_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
const decks: DeckSlabDef[] = [
  // the upper floors stop at the walls' inner faces (0.36 m in), so their edges don't fight the facade
  deck('upper_west', 'Precinct upper floor', -15.64, -6, -12.64, 12.64, UPPER, 0.25, 0x6f655c),
  deck('walkway', 'Precinct walkway', -6, 15.64, -12.64, -10.5, UPPER, 0.25, 0x5f6466),
  deck('walkway_wide', 'Precinct walkway', -6, 12.6, -10.5, -8.6, UPPER, 0.25, 0x5f6466),
  // the roof, with a 2.5 m hatch over the security room
  deck('roof_west', 'Precinct roof', -16, -12.25, -13, 13, H, 0.35, 0x777e7a),
  deck('roof_east', 'Precinct roof', -9.75, 16, -13, 13, H, 0.35, 0x777e7a),
  deck('roof_hatch_north', 'Precinct roof', -12.25, -9.75, -13, -8.25, H, 0.35, 0x777e7a),
  deck('roof_hatch_south', 'Precinct roof', -12.25, -9.75, -5.75, 13, H, 0.35, 0x777e7a),
  // the east fire stair: a landing between the flights, and a walk onto the roof
  deck('stair_landing', 'Precinct fire stair', 17.5, 24, 6, 10, UPPER, 0.25, 0x5f6466),
  deck('stair_roof_walk', 'Precinct fire stair', 16, 24, -8.6, -6, H, 0.35, 0x5f6466),
];

const stair = { category: 'return', width: 3, length: 12, approachClearance: 3.2, color: 0x6c7173, stripeColor: 0x2f5fa0,
  launchImpulse: 1, solidBase: false, stairs: true } as const;
const ramps: RampDef[] = [
  { ...stair, id: 'lck_squad_stair', name: 'Precinct stair', ...at(STAIR_X, -4.5), width: 2.4,
    baseY: 0, topY: UPPER, dirX: 0, dirZ: -1, solidBase: true, landingTargetId: 'lck_walkway' },
  { ...stair, id: 'lck_stair_lower', name: 'Precinct fire stair', ...at(19, 0), baseY: 0, topY: UPPER,
    dirX: 0, dirZ: 1, landingTargetId: 'lck_stair_landing' },
  { ...stair, id: 'lck_stair_upper', name: 'Precinct fire stair', ...at(22.5, 0), baseY: UPPER, topY: H,
    dirX: 0, dirZ: -1, landingTargetId: 'lck_stair_roof_walk' },
];

const post = (id: string, lx: number, lz: number, topY: number): PillarDef =>
  ({ id: `lck_${id}`, ...at(lx, lz), baseY: 0, topY, width: 0.35, depth: 0.35, color: 0x4b5153 });
const pillars: PillarDef[] = [
  post('stair_post_landing', 23.7, 9.7, UPPER - 0.25),
  post('stair_post_walk', 23.7, -8.3, H - 0.35),
];

// Precinct Row: the Midtown Spur carried on west past the precinct, to the alley.
const street: RoadDef = { id: 'old_town_precinct_row', name: 'Precinct Row', x: -415, z: -44, width: 90, depth: 14, orientation: 'ew' };

// Routes from the road, walked step by step by the spatial validator: every entry and the carry-out route.
const ALLEY = [p3(-26, 24), p3(-26, 0)];
/** Into the sally port through its gate in the west fence */
const YARD = [p3(-26, 24), p3(-26, -28), p3(-22, -28), p3(-17, -28)];
const frontIn = [p3(0, 24)];
const roofPath = [
  p3(26, 24), p3(26, -10), p3(19, -10), p3(19, -6.1), p3(19, 6.1, UPPER), p3(19, 7.5, UPPER), p3(22.5, 7.5, UPPER),
  p3(22.5, 6.1, UPPER), p3(22.5, -6.1, H), p3(21, -7, H), p3(15, -7, H), p3(14, -9.2, H), p3(-11, -9.2, H),
];
const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(approach ? { approach } : {}) });
const site: Site = {
  id: ID, district: 'Old Town', tierHint: 'full_interior',
  nodes: {
    front_entry: node(0, 13, Math.PI, 0, { roadNodeId: ROAD, via: frontIn }),
    side_entry: node(-16, 0, Math.PI / 2, 0, { roadNodeId: ROAD, via: ALLEY }),
    back_entry: node(0, -13, 0, 0, { roadNodeId: ROAD, via: [...YARD, p3(0, -20)] }),
    roof_access: node(15, -7, -Math.PI / 2, H),
    roof_entry: node(-11, -9.2, 0, H, { roadNodeId: ROAD, via: roofPath }),
    getaway: node(-8, -26, Math.PI / 2, 0, { roadNodeId: ROAD, via: YARD }),
    counter: node(-1.2, 5.6, Math.PI),
    breach: node(-6, -7.8, -Math.PI / 2),
    vault: node(-11.5, -6.8, 0, 0, { roadNodeId: ROAD, via: [...YARD, p3(0, -20), p3(0, -11), p3(-3, -9), p3(-3, -7.8), p3(-8, -7.8)] }),
    security_office: node(-12, -5, Math.PI / 2, UPPER),
    walkway: node(4, -11.6, Math.PI, UPPER, { roadNodeId: ROAD, via: [...frontIn, p3(0, 11), p3(4.8, 9), p3(4.8, 3.5), p3(STAIR_X, 3.5),
      p3(STAIR_X, 1.6), p3(STAIR_X, -10.6, UPPER), p3(STAIR_X, -11.6, UPPER), p3(4, -11.6, UPPER)] }),
    keycard_gate: node(4.8, 5, Math.PI),
    keycard_cage: node(-6, -7.8, -Math.PI / 2),
    keycard_security: node(-6, -11.6, -Math.PI / 2, UPPER),
    holding_cells: node(10.8, 4.2, 0),
    guard_desk: node(-1.2, 4.2, 0),
    guard_squad: node(4, -7, -Math.PI / 2),
    guard_yard: node(-4, -20, Math.PI),
    camera_lobby: node(5.4, 12.3, -Math.PI * 0.75, 3.2),
    camera_gate: node(3, 5.4, Math.PI * 0.25, 3.2),
    camera_cage: node(-4.5, -12.3, -Math.PI * 0.25, 3.4),
    camera_cage_in: node(-15.3, -12.3, Math.PI * 0.25, 3.4),
    camera_records: node(-15.3, 12.3, Math.PI * 0.75, 3.2),
    camera_front: node(4.8, 13.4, 0, 3.8),
    camera_side_door: node(-16.4, 3.4, -Math.PI * 0.5, 3.4),
    camera_back_door: node(3.4, -13.4, Math.PI, 3.6),
    camera_yard: node(-21.6, -39.6, Math.PI * 0.75, 2.8),
  },
};

export function addEvidenceLockup(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  return {
    ...city,
    buildings: [...city.buildings, building],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      lockup_counter: { siteId: ID, nodeId: 'counter' },
      lockup_vault: { siteId: ID, nodeId: 'vault' },
      lockup_getaway: { siteId: ID, nodeId: 'getaway' },
      lockup_roof_entry: { siteId: ID, nodeId: 'roof_entry' },
    },
    roads: [...city.roads, street],
    // Old Town reaches west to take in the precinct and its alley
    districts: city.districts.map((d) => (d.id === 'old_town' ? { ...d, minX: -450 } : d)),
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
