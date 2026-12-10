import type { Site } from './sites';

type SiteNode = Site['nodes'][string];
import type { BuildingDef, CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef } from './types';

/**
 * Harbor Gem Exchange (#101): the first Big Score built to the ADR-020 layout template, east of Exchange
 * Avenue in North Exchange. Everything is authored in local metres around the lot centre (east = +x,
 * south = +z), so the building can move by changing CX/CZ.
 *
 * Ground floor: a double-height public showroom (front door, west; a private side door on the harbor face,
 * south, by the foot of the grand stair, #150), a staff corridor along the north wall (service door from the alley), and a secure strongroom in the south-east behind a blast door.
 * Upper floor (4 m): a public balcony and gallery over the showroom, reached by a grand stair; staff offices
 * behind a keycard door; the security room and the manager's office. Roof (8.5 m): an east fire escape
 * and a hatch dropping into the security room. Getaway: the north alley off the East Coast Road.
 */
const ID = 'bldg_jewelry_exchange';
const CX = 205;
const CZ = -197;
const W = 28;
const D = 22;
const H = 8.5;
const UPPER = 4;
const ROAD = 'exchange_coast_junction';
/** Grand stair centre line: 1.2 m clear of the south wall for the stair's approach check */
const STAIR_Z = 9.2;
const FRONT_ROAD = 'exchange_2_0';
/** The side door on the harbor (south) face: between the foot of the grand stair (lx 1) and the strongroom wall (lx 4.8) */
const SIDE_DOOR_X = 2.9;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const building: BuildingDef = {
  id: ID, name: 'Harbor Gem Exchange', district: 'North Exchange', ...at(0, 0), baseY: 0,
  width: W, depth: D, height: H, color: 0xcfc6b4, accentColor: 0xd9b25a,
  interior: {
    doorSide: 'west', secondaryDoorSide: 'north', additionalDoorSides: ['south'], doorOffsets: { south: SIDE_DOOR_X }, doorWidth: 3.6, doorHeight: 3, wallThickness: 0.36,
    floorColor: 0x3d3a38, role: 'big_score', label: 'SHOWROOM & STRONGROOM', dressing: 'jewelry_exchange',
  },
};

// Walls and fittings: solid props, so the sim, the camera and the validator all see them.
const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `gem_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });
const WALL = 0xb9b0a0;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const UNDER_DECK = UPPER - 0.24;
const TO_ROOF = H - 0.34 - UPPER;
const props: PropDef[] = [
  // ground floor: showroom | staff corridor (keycard door behind the counter), corridor | strongroom (blast door)
  solid('wall_showroom_west', 'partition', -13.3, -6.5, 1.4, 0.3, UNDER_DECK, WALL),
  solid('wall_showroom_east', 'partition', -2.6, -6.5, 15.2, 0.3, UNDER_DECK, WALL),
  solid('wall_vault_north_west', 'partition', 6.5, -6.5, 3, 0.45, UNDER_DECK, 0x6d777a),
  solid('wall_vault_north_east', 'partition', 12.2, -6.5, 3.6, 0.45, UNDER_DECK, 0x6d777a),
  solid('wall_vault_west_low', 'partition', 5, -3.75, 0.45, 5.5, UNDER_DECK, 0x6d777a),
  solid('wall_vault_west_high', 'partition', 5, 5, 0.45, 12, H - 0.34, 0x6d777a),
  // showroom: display cases (cover), the sales counter, and a solid block under the grand stair
  ...[-8.5, -3.5, 1].flatMap((lx) => [1.8, 5.2].map((lz) => solid(`case_${lx}_${lz}`, 'counter', lx, lz, 3, 1.2, 1.1, 0x2f3a3c))),
  solid('sales_counter', 'counter', -5, -4.2, 6, 1.1, 1.15, 0x5a3f2e),
  solid('under_stair', 'partition', -8, STAIR_Z, 6, 2.6, 1.9, 0x8c8275),
  // two full-height columns in the open half of the showroom (cover for a loud entry)
  solid('column_sw', 'partition', -6, 7, 0.6, 0.6, H - 0.34, 0xd9cfbd),
  solid('column_se', 'partition', -1, 7, 0.6, 0.6, H - 0.34, 0xd9cfbd),
  // strongroom: deposit-box walls and a centre island to fight around
  solid('deposit_east', 'partition', 13.4, 3, 0.8, 14, 2.4, 0x8a9394),
  solid('deposit_west', 'partition', 6.4, 4.5, 0.8, 9, 2.4, 0x8a9394),
  solid('deposit_island', 'partition', 11.5, 1.5, 1.2, 5, 1.6, 0x8a9394),
  // upper floor: public gallery | staff offices (keycard door), offices | security room, security | manager
  solid('up_gallery_west', 'partition', -10, -6.5, 8, 0.3, TO_ROOF, WALL, UPPER),
  solid('up_gallery_east', 'partition', 0.7, -6.5, 8.6, 0.3, TO_ROOF, WALL, UPPER),
  solid('up_security_west_n', 'partition', 5, -10.6, 0.3, 0.8, TO_ROOF, WALL, UPPER),
  solid('up_security_west_s', 'partition', 5, -4.4, 0.3, 6.8, TO_ROOF, WALL, UPPER),
  solid('up_manager_north_w', 'partition', 5.5, -6.5, 1, 0.3, TO_ROOF, WALL, UPPER),
  solid('up_manager_north_e', 'partition', 11.2, -6.5, 5.6, 0.3, TO_ROOF, WALL, UPPER),
  // railings along the gallery and balcony edges over the double-height showroom
  solid('rail_gallery', 'railing', -3, -1.15, 16, 0.15, 1.1, 0xc9a55a, UPPER),
  // upstairs staff offices: desks and filing cabinets along the north wall
  ...[-12, -8, 0.5].map((lx) => solid(`office_desk_${lx}`, 'table', lx, -10.3, 2.4, 0.9, 0.78, 0x6b4c36, UPPER)),
  ...[-3, 3.4].map((lx) => solid(`office_files_${lx}`, 'partition', lx, -10.55, 1, 0.6, 1.4, 0x7d8a8c, UPPER)),
  // a low roof parapet, open on the east where the fire escape's roof walk joins
  solid('parapet_west', 'partition', -13.85, 0, 0.3, 22, 0.7, 0xd8d0bf, H),
  solid('parapet_north', 'partition', 0, -10.85, 28, 0.3, 0.7, 0xd8d0bf, H),
  solid('parapet_south', 'partition', 0, 10.85, 28, 0.3, 0.7, 0xd8d0bf, H),
  solid('parapet_east', 'partition', 13.85, -1.4, 0.3, 19.2, 0.7, 0xd8d0bf, H),
  solid('hatch_house_west', 'partition', 5.95, -9.55, 0.2, 2.3, 2.4, 0xd8d0bf, H),
  solid('hatch_house_east', 'partition', 8.45, -9.55, 0.2, 2.3, 2.4, 0xd8d0bf, H),
  // fire-escape railings on the landing and the roof walk
  solid('rail_escape_landing_n', 'railing', 16.85, -7.9, 5.1, 0.15, 1.1, 0x4b5153, 4.25),
  solid('rail_escape_landing_e', 'railing', 19.3, -6, 0.15, 4, 1.1, 0x4b5153, 4.25),
  solid('rail_escape_walk_s', 'railing', 16.7, 11.3, 5.4, 0.15, 1.1, 0x4b5153, H),
  solid('rail_escape_walk_e', 'railing', 19.3, 9.9, 0.15, 3, 1.1, 0x4b5153, H),
  // outside: the sills of the two bay display windows, and a dumpster in the alley (cover by the van spot)
  solid('window_sill_north', 'partition', -14.45, -5.2, 0.9, 6.2, 0.8, 0x2e2b2a),
  solid('window_sill_south', 'partition', -14.45, 5.2, 0.9, 6.2, 0.8, 0x2e2b2a),
  solid('alley_dumpster', 'dumpster', 8, -15, 3.2, 1.6, 1.5, 0x3d8f62),
  solid('rail_balcony', 'railing', -11.15, (STAIR_Z - 1.3 - 1) / 2, 0.15, STAIR_Z - 1.3 + 1, 1.1, 0xc9a55a, UPPER),
];

const deck = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number,
  thickness: number, color: number): DeckSlabDef => ({
  id: `gem_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
const decks: DeckSlabDef[] = [
  deck('upper_north', 'Gem Exchange upper floor', -14, 14, -11, -1, UPPER, 0.25, 0x6f655c),
  deck('upper_manager', 'Gem Exchange manager office', 5, 14, -1, 11, UPPER, 0.25, 0x6f655c),
  deck('upper_balcony', 'Gem Exchange balcony', -14, -11, -1, 11, UPPER, 0.25, 0x6f655c),
  // the roof, with a hatch over the security room
  deck('roof_west', 'Gem Exchange roof', -14, 6.2, -11, 11, H, 0.35, 0x777e7a),
  deck('roof_east', 'Gem Exchange roof', 8.2, 14, -11, 11, H, 0.35, 0x777e7a),
  deck('roof_hatch_north', 'Gem Exchange roof', 6.2, 8.2, -11, -10.5, H, 0.35, 0x777e7a),
  deck('roof_hatch_south', 'Gem Exchange roof', 6.2, 8.2, -8.5, 11, H, 0.35, 0x777e7a),
  // east fire escape: a landing between the two flights, and a walk onto the roof
  deck('escape_landing', 'Gem Exchange fire escape', 14.3, 19.4, -8, -4, 4.25, 0.25, 0x5f6466),
  deck('escape_roof_walk', 'Gem Exchange fire escape', 14, 19.4, 8.4, 11.4, H, 0.35, 0x5f6466),
];

const stair = { category: 'return', width: 3, length: 13, approachClearance: 3.2, color: 0x6c7173, stripeColor: 0xd9b25a,
  launchImpulse: 1, solidBase: false, stairs: true } as const;
const ramps: RampDef[] = [
  { ...stair, id: 'gem_grand_stair', name: 'Gem Exchange grand stair', ...at(-5, STAIR_Z), length: 12, width: 2.6,
    baseY: 0, topY: UPPER, dirX: -1, dirZ: 0, solidBase: true, color: 0x7a5a44, landingTargetId: 'gem_upper_balcony' },
  { ...stair, id: 'gem_escape_lower', name: 'Gem Exchange fire escape', ...at(16, 2.5), width: 1.6, baseY: 0, topY: 4.25,
    dirX: 0, dirZ: -1, landingTargetId: 'gem_escape_landing' },
  { ...stair, id: 'gem_escape_upper', name: 'Gem Exchange fire escape', ...at(17.9, 2.5), width: 1.6, baseY: 4.25, topY: H,
    dirX: 0, dirZ: 1, landingTargetId: 'gem_escape_roof_walk' },
];

const pillars: PillarDef[] = [
  // showroom columns under the gallery corners (cover), and the fire-escape posts
  { id: 'gem_column_west', ...at(-10.6, -1.4), baseY: 0, topY: UPPER - 0.25, width: 0.6, depth: 0.6, color: 0xd9cfbd },
  { id: 'gem_column_east', ...at(2, -1.4), baseY: 0, topY: UPPER - 0.25, width: 0.6, depth: 0.6, color: 0xd9cfbd },
  { id: 'gem_escape_post_landing', ...at(19.1, -7.6), baseY: 0, topY: 4, width: 0.35, depth: 0.35, color: 0x4b5153 },
  { id: 'gem_escape_post_walk', ...at(19.1, 11), baseY: 0, topY: H - 0.35, width: 0.35, depth: 0.35, color: 0x4b5153 },
];

// Routes from the road, checked step by step by the spatial validator (SITE_ENTRY_*): every entry and the
// carry-out route from the strongroom to the alley.
const alleyIn = [p3(-37, -27), p3(0, -27)];
const frontIn = [p3(-25, 15), p3(-22, 0)];
// the side door: round the south-west corner and along the harbor face
const sideIn = [p3(-25, 15), p3(SIDE_DOOR_X, 15)];
const roofPath = [
  p3(24, -27), p3(24, 12.5), p3(16, 12.5), p3(16, 9.1), p3(16, -4.1, 4.25), p3(16, -6, 4.25), p3(17.9, -6, 4.25),
  p3(17.9, -4.1, 4.25), p3(17.9, 9.1, H), p3(17.2, 10, H), p3(7, 10, H),
];
const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(approach ? { approach } : {}) });
const site: Site = {
  id: ID, district: 'North Exchange', tierHint: 'full_interior',
  nodes: {
    front_entry: node(-14, 0, Math.PI / 2, 0, { roadNodeId: FRONT_ROAD, via: frontIn }),
    back_entry: node(0, -11, 0, 0, { roadNodeId: ROAD, via: alleyIn }),
    side_entry: node(SIDE_DOOR_X, 11, Math.PI, 0, { roadNodeId: FRONT_ROAD, via: sideIn }),
    roof_entry: node(7.2, -7.8, Math.PI, H, { roadNodeId: ROAD, via: roofPath }),
    getaway: node(0, -16, Math.PI / 2, 0, { roadNodeId: ROAD, via: [alleyIn[0], p3(0, -24)] }),
    counter: node(-5, -3.2, Math.PI),
    breach: node(9.2, -6.5, 0),
    vault: node(9.2, 7.5, 0, 0, { roadNodeId: ROAD, via: [...alleyIn, p3(0, -8.5), p3(9.2, -8.5)] }),
    security_office: node(12, -9.5, Math.PI / 2, UPPER),
    manager_office: node(9.5, 4, Math.PI, UPPER),
    mezzanine: node(-4, -3.8, 0, UPPER, { roadNodeId: FRONT_ROAD, via: [...frontIn, p3(-14, 0), p3(3, 0), p3(3, STAIR_Z), p3(1.1, STAIR_Z),
      p3(-11.1, STAIR_Z, UPPER), p3(-12.5, STAIR_Z, UPPER), p3(-12.5, -3.8, UPPER)] }),
    keycard_showroom: node(-11.4, -6.5, Math.PI),
    keycard_offices: node(-4.8, -6.5, Math.PI, UPPER),
    guard_showroom: node(-3, 0.2, -Math.PI / 2),
    guard_corridor: node(3.5, -8.8, Math.PI / 2),
    camera_showroom: node(-13.2, 10.2, -Math.PI * 0.75, 3.2),
    camera_keycard: node(-7.6, -6.1, Math.PI * 0.85, 3.2),
    camera_alley_door: node(2.2, -10.6, Math.PI / 2, 3.2),
    camera_corridor: node(13.2, -10.2, -Math.PI / 2, 3.2),
    camera_vault_door: node(5.6, -5.9, Math.PI * 0.25, 3.2),
    camera_side_door: node(4.6, 7, -Math.PI * 0.2, 3.2),
    camera_strongroom: node(13.2, 10.2, Math.PI * 0.75, 3.2),
  },
};

export function addJewelryExchange(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  return {
    ...city,
    // the exchange sits just east of Exchange Avenue: North Exchange's district grows to cover it
    districts: city.districts.map((d) => (d.id === 'dist_north_exchange' ? { ...d, maxX: Math.max(d.maxX, CX + W / 2 + 13) } : d)),
    buildings: [...city.buildings, building],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      jewelry_counter: { siteId: ID, nodeId: 'counter' },
      jewelry_vault: { siteId: ID, nodeId: 'vault' },
      jewelry_getaway: { siteId: ID, nodeId: 'getaway' },
      jewelry_roof_entry: { siteId: ID, nodeId: 'roof_entry' },
    },
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    ramps: [...city.ramps, ...ramps],
    pillars: [...city.pillars, ...pillars],
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'FIRE ESCAPE', sublabel: 'ROOF ACCESS', pos: { ...at(16, 13.2), y: 2.7 }, baseY: 0, width: 3.2, yaw: 0, color: '#4b5153' },
    ],
    gpsExits: {
      ...city.gpsExits,
      ...Object.fromEntries(decks.filter(({ topY }) => topY > UPPER).map(({ id }) => [id, { roadNodeId: ROAD, via: descend }])),
    },
  };
}
