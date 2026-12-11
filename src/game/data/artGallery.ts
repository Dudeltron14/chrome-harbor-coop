import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, PillarDef, PropDef, RampDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Tideline Art Gallery (#102): a Big Score to the ADR-020 template on the Tideline waterfront, between the
 * parkway and the harbor. Authored in local metres around the lot centre (east = +x, south = +z, the harbor
 * is south), so the building moves with CX/CZ.
 *
 * Ground floor: a double-height public exhibition hall (front door off the parkway), and a staff wing with a
 * framing workshop, a loading room and a climate vault. The service door (east) opens on a straight corridor
 * that ends at the vault door, so the carry-out route reads end to end, with a marked van bay just outside.
 * Upper floor (4 m): a public balcony on the north and west sides, up a grand stair; the security office and
 * the curator's office over the staff wing. A harbor door on the south face opens off a boardwalk that runs along
 * the water from the promenade, under the fire escape (#150). Roof (8 m): a fire escape up the west wall from the promenade, and
 * a big hatch into the security office. Lessons from #117 are built in: a large hatch, a straight carry-out.
 */
const ID = 'bldg_art_gallery';
const CX = -269;
const CZ = 64;
const W = 34;
const D = 16;
const H = 8;
const UPPER = 4;
const ROAD = 'tideline_east';
/** Grand stair centre line: 1.2 m clear of the south wall for its approach check */
const STAIR_Z = 6.4;
/** The promenade deck the fire escape stands on */
const PROMENADE_Y = 0.12;

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });

const building: BuildingDef = {
  id: ID, name: 'Tideline Art Gallery', district: 'Tideline Boardwalk', ...at(0, 0), baseY: 0,
  width: W, depth: D, height: H, color: 0xf3efe6, accentColor: 0x3aa7a3,
  interior: {
    doorSide: 'north', secondaryDoorSide: 'east', additionalDoorSides: ['south'], doorWidth: 3.6, doorHeight: 3, wallThickness: 0.36,
    floorColor: 0x8a8378, role: 'big_score', label: 'GALLERY & VAULT', dressing: 'art_gallery',
  },
};

const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `gal_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });
const WALL = 0xe2dccf;
const STEEL = 0x6d777a;
/** Partitions reach 1 cm into the slab above, so no light leaks along their tops */
const UNDER_DECK = UPPER - 0.24;
const TO_ROOF = H - 0.34 - UPPER;
const props: PropDef[] = [
  // hall | staff wing (lx 5): a keycard door on the ground floor and another upstairs off the north balcony
  solid('wall_wing_low_n', 'partition', 5, -7, 0.3, 2, UNDER_DECK, WALL),
  solid('wall_wing_low_s', 'partition', 5, 2.2, 0.3, 11.6, UNDER_DECK, WALL),
  solid('wall_wing_high_n', 'partition', 5, -7.52, 0.3, 0.24, TO_ROOF, WALL, UPPER),
  solid('wall_wing_high_s', 'partition', 5, 1.2, 0.3, 13.6, TO_ROOF, WALL, UPPER),
  // staff wing: workshop | corridor (door), vault walls (door straight down the corridor), corridor | loading
  solid('wall_workshop_w', 'partition', 9, -2, 8, 0.3, UNDER_DECK, WALL),
  solid('wall_workshop_e', 'partition', 16.2, -2, 1.6, 0.3, UNDER_DECK, WALL),
  solid('wall_vault_n', 'partition', 11, -1.6, 0.45, 0.8, UNDER_DECK, STEEL),
  solid('wall_vault_s', 'partition', 11, 4.6, 0.45, 6.8, UNDER_DECK, STEEL),
  solid('wall_loading_w', 'partition', 12, 2, 2, 0.3, UNDER_DECK, WALL),
  solid('wall_loading_e', 'partition', 16.2, 2, 1.6, 0.3, UNDER_DECK, WALL),
  // upstairs: security office | curator's office
  solid('up_offices_w', 'partition', 5.5, -1, 1, 0.3, TO_ROOF, WALL, UPPER),
  solid('up_offices_e', 'partition', 12.7, -1, 8.6, 0.3, TO_ROOF, WALL, UPPER),
  // the hall: free-standing display walls, plinths and the centre case (cover), the reception desk
  solid('panel_west', 'partition', -9, 1, 0.3, 4, 3, 0xf1ede4),
  solid('panel_east', 'partition', -4, 2, 0.3, 4, 3, 0xf1ede4),
  ...[[-12, -2], [-6, -3], [-1, 2]].map(([lx, lz]) => solid(`plinth_${lx}_${lz}`, 'counter', lx, lz, 1, 1, 1.1, 0xf4f1ea)),
  solid('centre_case', 'counter', -6.5, 2.6, 2, 1.2, 1.1, 0x2f3a3c),
  solid('reception', 'counter', -13.5, -6.2, 3, 1, 1.1, 0x5a3f2e),
  solid('under_stair', 'partition', -11.2, STAIR_Z, 5.6, 2.4, 1.9, 0x8c8275),
  // the staff wing: workbenches and crates (cover), vault racks for the real pieces
  solid('workbench', 'table', 10, -6, 4, 1.4, 0.95, 0x7a5a3c),
  solid('crate_stack', 'crate', 15.5, 6, 2, 1.6, 1.8, 0x9a7448),
  solid('corridor_crate', 'crate', 15.9, -1.5, 0.9, 0.7, 1.1, 0x9a7448),
  solid('workbench_2', 'table', 7.2, -3.4, 2.2, 1, 0.95, 0x7a5a3c),
  solid('workshop_crates', 'crate', 15.8, -6.6, 1.4, 1.2, 1.5, 0x9a7448),
  solid('security_files', 'partition', 9.5, -7.5, 3, 0.6, 1.4, 0x7d8a8c, UPPER),
  solid('security_desk', 'table', 10, -2.1, 2.4, 0.9, 0.8, 0x5a4a3a, UPPER),
  solid('roof_unit_a', 'crate', 6, -5, 2.4, 1.8, 1.3, 0xc4c9c6, H),
  solid('roof_unit_b', 'crate', 9, 5, 2.4, 1.8, 1.3, 0xc4c9c6, H),
  solid('roof_unit_c', 'crate', 4, 5.5, 2.4, 1.8, 1.3, 0xc4c9c6, H),
  solid('vault_table', 'table', 6.3, 0.6, 1.4, 0.9, 0.9, 0x5a5f62),
  solid('prize_plinth', 'counter', 8, 7, 1, 0.8, 0.95, 0xf4f1ea),
  ...[[6.4, 5.5], [9.6, 5.5]].map(([lx, lz]) => solid(`rack_${lx}`, 'partition', lx, lz, 0.8, 4, 2.6, 0x8a9394)),
  // upstairs: the security console, the curator's desk
  solid('security_console', 'counter', 16, -4.5, 1.2, 3.4, 0.9, 0x4b5153, UPPER),
  solid('curator_desk', 'table', 12, 4, 2.6, 1.3, 0.8, 0x6b4c36, UPPER),
  // balcony railings over the hall
  solid('rail_north', 'railing', -4.5, -5.6, 19, 0.15, 1.1, 0xc9a55a, UPPER),
  solid('rail_west', 'railing', -14.1, (-5.5 + STAIR_Z - 1.25) / 2, 0.15, STAIR_Z - 1.25 + 5.5, 1.1, 0xc9a55a, UPPER),
  // the roof parapet, open on the west where the fire escape's roof walk joins
  solid('parapet_west', 'partition', -16.85, 1.6, 0.3, 12.8, 0.7, 0xd8d0bf, H),
  solid('parapet_north', 'partition', 0, -7.85, 34, 0.3, 0.7, 0xd8d0bf, H),
  solid('parapet_south', 'partition', 0, 7.85, 34, 0.3, 0.7, 0xd8d0bf, H),
  solid('parapet_east', 'partition', 16.85, 0, 0.3, 16, 0.7, 0xd8d0bf, H),
  // the fire escape's railings
  solid('rail_escape_landing', 'railing', -21.75, 9.9, 6.5, 0.15, 1.1, 0x4b5153, UPPER),
  solid('rail_escape_walk', 'railing', -21, -8.5, 8, 0.15, 1.1, 0x4b5153, H),
  solid('escape_parapet_s', 'partition', -19.45, -6.15, 4.9, 0.3, 0.7, 0xd8d0bf, H),
  // the harbor walk's railings on the water side (#150)
  solid('rail_harbor_walk_s', 'railing', -11, 12.4, 36, 0.15, 1.1, 0x4b5153, PROMENADE_Y),
  solid('rail_harbor_walk_e', 'railing', 6.9, 10.25, 0.15, 4.3, 1.1, 0x4b5153, PROMENADE_Y),
  solid('rail_harbor_link_w', 'railing', -28.9, 7.25, 0.15, 10.3, 1.1, 0x4b5153, PROMENADE_Y),
];

const deck = (id: string, label: string, lx0: number, lx1: number, lz0: number, lz1: number, topY: number,
  thickness: number, color: number): DeckSlabDef => ({
  id: `gal_${id}`, label, ...at((lx0 + lx1) / 2, (lz0 + lz1) / 2), width: lx1 - lx0, depth: lz1 - lz0, topY, thickness, color,
});
const decks: DeckSlabDef[] = [
  // the upper floors stop at the walls' inner faces (0.36 m in), so their edges don't fight the facade (#161)
  deck('balcony_north', 'Gallery north balcony', -16.64, 5, -7.64, -5.5, UPPER, 0.25, 0x6f655c),
  deck('balcony_west', 'Gallery west balcony', -16.64, -14, -5.5, 7.64, UPPER, 0.25, 0x6f655c),
  deck('upper_wing', 'Gallery staff floor', 5, 16.64, -7.64, 7.64, UPPER, 0.25, 0x6f655c),
  // the roof, with a 2.5 m hatch over the security office
  deck('roof_west', 'Gallery roof', -17, 13, -8, 8, H, 0.35, 0x777e7a),
  deck('roof_east', 'Gallery roof', 15.5, 17, -8, 8, H, 0.35, 0x777e7a),
  deck('roof_hatch_north', 'Gallery roof', 13, 15.5, -8, -6.5, H, 0.35, 0x777e7a),
  deck('roof_hatch_south', 'Gallery roof', 13, 15.5, -4, 8, H, 0.35, 0x777e7a),
  // west fire escape: a landing between the flights (over the shore), and a walk onto the roof
  deck('escape_landing', 'Gallery fire escape', -25, -18.5, 6, 10, UPPER, 0.25, 0x5f6466),
  deck('escape_roof_walk', 'Gallery fire escape', -25, -17, -8.6, -6, H, 0.35, 0x777e7a),
  // the harbor walk (#150): off the promenade's south end, under the fire escape, along the south face to the harbor door
  deck('harbor_link', 'Gallery harbor walk', -29, -25, 2, 12.5, PROMENADE_Y, 0.12, 0xb8a286),
  deck('harbor_walk', 'Gallery harbor walk', -25, 7, 8, 12.5, PROMENADE_Y, 0.12, 0xb8a286),
];

const stair = { category: 'return', width: 3, length: 12, approachClearance: 3.2, color: 0x6c7173, stripeColor: 0x3aa7a3,
  launchImpulse: 1, solidBase: false, stairs: true } as const;
const ramps: RampDef[] = [
  { ...stair, id: 'gal_grand_stair', name: 'Gallery grand stair', ...at(-8.2, STAIR_Z), width: 2.4,
    baseY: 0, topY: UPPER, dirX: -1, dirZ: 0, solidBase: true, color: 0x8a7a66, landingTargetId: 'gal_balcony_west' },
  { ...stair, id: 'gal_escape_lower', name: 'Gallery fire escape', ...at(-20, 0), baseY: PROMENADE_Y, topY: UPPER,
    dirX: 0, dirZ: 1, landingTargetId: 'gal_escape_landing' },
  { ...stair, id: 'gal_escape_upper', name: 'Gallery fire escape', ...at(-23.5, 0), baseY: UPPER, topY: H,
    dirX: 0, dirZ: -1, landingTargetId: 'gal_escape_roof_walk' },
];

const pillars: PillarDef[] = [
  // columns under the balcony edges (cover in the hall), and the fire-escape posts
  ...[[-9, -5.75], [-3, -5.75], [-14.25, -1]].map(([lx, lz], i): PillarDef =>
    ({ id: `gal_column_${i}`, ...at(lx, lz), baseY: 0, topY: UPPER - 0.25, width: 0.6, depth: 0.6, color: 0xefe9dc })),
  { id: 'gal_escape_post_landing', ...at(-24.7, 9.7), baseY: 0, topY: UPPER - 0.25, width: 0.35, depth: 0.35, color: 0x4b5153 },
  { id: 'gal_escape_post_walk', ...at(-24.7, -8.3), baseY: 0, topY: H - 0.35, width: 0.35, depth: 0.35, color: 0x4b5153 },
];

// Routes from the road, walked step by step by the spatial validator: every entry and the carry-out route.
const yard = [p3(29, -12), p3(29, 0)];
// the harbor door: west along the parkway, down the promenade and the harbor walk, under the fire escape
const harborWalk = [p3(-20, -11), p3(-27, -11), p3(-27, 11, PROMENADE_Y), p3(0, 11, PROMENADE_Y)];
const roofPath = [
  p3(-20, -11), p3(-20, -6.1, PROMENADE_Y), p3(-20, 6.1, UPPER), p3(-20, 7.5, UPPER), p3(-23.5, 7.5, UPPER),
  p3(-23.5, 6.1, UPPER), p3(-23.5, -6.1, H), p3(-22, -7, H), p3(-16, -7, H), p3(10, -2.6, H), p3(14.25, -2.6, H),
];
const node = (lx: number, lz: number, yaw: number, baseY = 0, approach?: SiteNode['approach']): SiteNode =>
  ({ ...at(lx, lz), baseY, yaw, ...(approach ? { approach } : {}) });
const site: Site = {
  id: ID, district: 'Tideline Boardwalk', tierHint: 'full_interior',
  nodes: {
    front_entry: node(0, -8, 0, 0, { roadNodeId: ROAD, via: [p3(0, -12)] }),
    back_entry: node(17, 0, -Math.PI / 2, 0, { roadNodeId: ROAD, via: yard }),
    side_entry: node(0, 8, Math.PI, PROMENADE_Y, { roadNodeId: ROAD, via: harborWalk }),
    roof_entry: node(14.25, -3.3, Math.PI, H, { roadNodeId: ROAD, via: roofPath }),
    getaway: node(25, 0, Math.PI, 0, { roadNodeId: ROAD, via: [yard[0], p3(25, -12)] }),
    breach: node(11, 0, -Math.PI / 2),
    vault: node(8, 4.5, Math.PI, 0, { roadNodeId: ROAD, via: [...yard, p3(17, 0), p3(9, 0)] }),
    counter: node(-13.5, -5.2, Math.PI),
    security_office: node(14, -6, Math.PI / 2, UPPER),
    curator_office: node(12, 2.5, Math.PI, UPPER),
    mezzanine: node(-5, -6.8, 0, UPPER, { roadNodeId: ROAD, via: [p3(0, -12), p3(0, -7), p3(2, -1), p3(2, STAIR_Z),
      p3(-2.1, STAIR_Z), p3(-14.3, STAIR_Z, UPPER), p3(-15.5, STAIR_Z, UPPER), p3(-15.5, -6.8, UPPER)] }),
    keycard_hall: node(5, -4.8, Math.PI / 2),
    keycard_offices: node(5, -6.5, -Math.PI / 2, UPPER),
    guard_hall: node(-6, -5, 0),
    guard_corridor: node(16, 1.2, -Math.PI / 2),
    camera_hall: node(-16.4, 7.4, -Math.PI * 0.75, 3.4),
    camera_keycard: node(4.4, -7.4, -Math.PI * 0.25, 3.2),
    camera_corridor: node(16.4, -1.4, -Math.PI / 2, 3.2),
    camera_vault_door: node(11.8, 1.6, -Math.PI / 2, 3.2),
    camera_vault: node(5.6, 7.4, Math.PI * 0.75, 3.2),
    camera_harbor_door: node(-3.4, 7.4, Math.PI * 0.4, 3.2),
  },
};

export function addArtGallery(city: CityConfig): CityConfig {
  const descend = [...roofPath].reverse();
  return {
    ...city,
    buildings: [...city.buildings, building],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      gallery_counter: { siteId: ID, nodeId: 'counter' },
      gallery_vault: { siteId: ID, nodeId: 'vault' },
      gallery_getaway: { siteId: ID, nodeId: 'getaway' },
      gallery_roof_entry: { siteId: ID, nodeId: 'roof_entry' },
    },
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
