import type { BuildingDef, CityConfig, DeckSlabDef, InteriorDef, PropDef, RampDef, RoadGraphNode } from './types';
import type { Site } from './sites';

const DISTRICT = 'Old Town';
const roofY = 5.5;
const deckZ = -83;
const returnRoad = -44;
const yardRoad = -116;
const garage: DeckSlabDef = {
  id: 'old_town_garage_deck', label: 'Foundry Parking Deck', x: -305, z: deckZ,
  topY: roofY, thickness: 0.45, width: 24, depth: 24, color: 0x9b8a78,
};
const connector: DeckSlabDef = {
  id: 'old_town_foundry_link', label: 'Foundry Walkover', x: -320, z: deckZ,
  topY: roofY, thickness: 0.45, width: 6, depth: 7, color: 0x7c8580,
};
const foundry: BuildingDef = {
  id: 'old_town_foundry', name: 'West Foundry', district: DISTRICT, x: -338, z: deckZ,
  baseY: 0, width: 30, depth: 24, height: roofY, color: 0xab7c65,
  accentColor: 0xe2a157, roofDriveable: true,
};
const buildings: BuildingDef[] = [
  foundry,
  { id: 'old_town_engine_house', name: 'Engine House', district: DISTRICT, x: -370, z: -82, baseY: 0,
    width: 20, depth: 26, height: 11, color: 0x986c55, accentColor: 0xc8a469, hasRoofDetails: true },
  { id: 'old_town_pattern_shop', name: 'Pattern Shop', district: DISTRICT, x: -349, z: -105, baseY: 0,
    width: 24, depth: 12, height: 7, color: 0xb29173, accentColor: 0xd28e55 },
  { id: 'old_town_ironworks_office', name: 'Ironworks Office', district: DISTRICT, x: -283, z: -100, baseY: 0,
    width: 13, depth: 13, height: 8, color: 0xb7a68d, accentColor: 0x78a899 },
];
const rampStyle = {
  width: 7, baseY: 0, topY: roofY, launchImpulse: 1, solidBase: true,
  color: 0x857c73, stripeColor: 0xebbd5e, approachClearance: 7,
};
const ramps: RampDef[] = [
  { ...rampStyle, id: 'old_town_garage_ramp', name: 'Foundry Garage Approach', category: 'garage',
    x: -281, z: deckZ, length: 24, dirX: -1, dirZ: 0, landingTargetId: garage.id },
  { ...rampStyle, id: 'old_town_foundry_return', name: 'Foundry Street Descent', category: 'return',
    x: foundry.x, z: -58, length: 26, dirX: 0, dirZ: -1, landingTargetId: foundry.id },
  { ...rampStyle, id: 'old_town_yard_drop', name: 'Foundry Yard Drop', category: 'stunt',
    x: -303, z: -92, length: 6, dirX: 0, dirZ: -1, baseY: roofY, topY: 6.75, launchImpulse: 1.05 },
];
const exitRoadNode = 'old_town_foundry_exit';
const roadNodes: RoadGraphNode[] = [
  { id: 'old_town_gate', x: -255, z: -132, zone: 'city', neighbors: ['n_nw', 'old_town_yard_gate'] },
  { id: 'old_town_yard_gate', x: -255, z: yardRoad, zone: 'city', neighbors: ['old_town_gate', 'old_town_approach', 'old_town_recovery'] },
  { id: 'old_town_recovery', x: -303, z: yardRoad, zone: 'city', neighbors: ['old_town_yard_gate'] },
  { id: 'old_town_approach', x: -255, z: deckZ, zone: 'city', neighbors: ['old_town_yard_gate', 'old_town_crossing'] },
  { id: 'old_town_crossing', x: -255, z: returnRoad, zone: 'city', neighbors: ['old_town_approach', 'n_mw', exitRoadNode] },
  { id: exitRoadNode, x: foundry.x, z: returnRoad, zone: 'city', neighbors: ['old_town_crossing'] },
];
const foundrySite: Site = {
  id: foundry.id, district: DISTRICT, tierHint: 'exterior',
  nodes: {
    roof: { x: foundry.x, z: deckZ, baseY: roofY, yaw: 0 },
    garage_approach: { x: -262, z: deckZ, baseY: 0, yaw: -Math.PI / 2 },
    recovery_yard: { x: -303, z: -109, baseY: 0.025, yaw: Math.PI },
  },
};

const shopInterior: InteriorDef = {
  doorSide: 'south', secondaryDoorSide: 'north', doorWidth: 3.6, doorHeight: 3, wallThickness: 0.36,
  role: 'quick_stop', label: 'SHOP & STOCKROOM', floorColor: 0x786b5c,
};
const shops: BuildingDef[] = [
  { id: 'old_town_pawn', name: 'Foundry Pawn', district: DISTRICT, x: -316, z: -60, baseY: 0,
    width: 16, depth: 12, height: 5.5, color: 0xb69f84, accentColor: 0x82a784, interior: shopInterior, paintedShopSign: true },
  { id: 'old_town_lunch_counter', name: 'Shift Change Cafe', district: DISTRICT, x: -278, z: -61, baseY: 0,
    width: 17, depth: 12, height: 5.3, color: 0xc6a48f, accentColor: 0xc6735d, interior: shopInterior, paintedShopSign: true },
  { id: 'old_town_corner_market', name: 'Iron Gate Market', district: DISTRICT, x: -361, z: -60, baseY: 0,
    width: 14, depth: 12, height: 5.4, color: 0xaba687, accentColor: 0x679ca1, interior: shopInterior, paintedShopSign: true },
  { id: 'old_town_liquor', name: 'Last Call Liquors', district: DISTRICT, x: -383, z: -60, baseY: 0,
    width: 10, depth: 12, height: 5.2, color: 0xa58f78, accentColor: 0xb85d4a, interior: shopInterior, paintedShopSign: true },
];
const shopSites: Site[] = shops.map(({ id, x, z, width, depth }) => {
  const rearZ = z - depth / 2;
  const outsideX = x + width / 2 + 1.5;
  return {
    id, district: DISTRICT, tierHint: 'quick_stop',
    nodes: {
      front_entry: { x, z: z + depth / 2, baseY: 0, yaw: Math.PI,
        approach: { roadNodeId: exitRoadNode, via: [{ x, y: 0, z: returnRoad }] } },
      back_entry: { x, z: rearZ, baseY: 0, yaw: 0,
        approach: { roadNodeId: exitRoadNode, via: [
          { x: outsideX, y: 0, z: returnRoad }, { x: outsideX, y: 0, z: rearZ - 1.5 }, { x, y: 0, z: rearZ - 1.5 },
        ] } },
      counter: { x: x + 2, z: z + 1.2, baseY: 0, yaw: Math.PI / 2 },
      back_room: { x, z: z - 4, baseY: 0, yaw: Math.PI },
    },
  };
});
const liquorShelves: PropDef[] = [
  { id: 'last_call_bench', kind: 'table', x: -379.6, z: -52.6, baseY: 0, width: 2.4, depth: 0.65, height: 0.58, yaw: 0, color: 0x8a5a3a, solid: true },
  { id: 'last_call_wall_shelf', kind: 'counter', x: -387.3, z: -58.4, baseY: 0, width: 0.7, depth: 5, height: 2, yaw: 0, color: 0x6b4a32, solid: true },
];
const shopFixtures = shops.flatMap(({ id, x, z, width }): PropDef[] => [
  { id: `${id}_counter`, kind: 'counter', x: x + 3.6, z: z + 1.2, baseY: 0, width: 1.3, depth: 3.4,
    height: 1.08, yaw: 0, color: 0x927053, solid: true },
  { id: `${id}_shelf`, kind: 'crate', x: x - width / 2 + 1.2, z: z - 3.7, baseY: 0, width: 1, depth: 2.4,
    height: 1.6, yaw: 0, color: 0x796650, solid: true },
  ...[-1, 1].map((side): PropDef => ({
    id: `${id}_stockroom_wall_${side}`, kind: 'partition', x: x + side * (width / 4 + 1),
    z: z - 2.6, baseY: 0, width: width / 2 - 2, depth: 0.24, height: 2.5, yaw: 0, color: 0xb2a18b, solid: true,
  })),
  // a strip curtain across the stockroom doorway: walk-through, but it hides the back door from the street
  { id: `${id}_stock_curtain`, kind: 'partition', x, z: z - 2.6, baseY: 0, width: 4, depth: 0.08, height: 2.5, yaw: 0, color: 0x7d8b86, solid: false },
]);

export function addOldTown(city: CityConfig): CityConfig {
  const descent = { x: foundry.x, y: roofY, z: -71 };
  const terrace = { x: foundry.x, y: roofY, z: deckZ };
  return {
    ...city,
    districts: [...city.districts, {
      id: 'old_town', name: DISTRICT, zone: 'city', minX: -389, maxX: -245, minZ: -139, maxZ: -36, color: '#c29771',
    }],
    roads: [...city.roads,
      { id: 'old_town_north_ring', name: 'Old Town Gate', x: -222.5, z: -132, width: 75, depth: 16, orientation: 'ew' },
      { id: 'old_town_casting_street', name: 'Casting Street', x: -255, z: -88, width: 12, depth: 100, orientation: 'ns' },
      { id: 'old_town_yard_lane', name: 'Foundry Yard Lane', x: -279, z: yardRoad, width: 56, depth: 10, orientation: 'ew' },
      { id: 'old_town_midtown_spur', name: 'Foundry Street', x: -281, z: returnRoad, width: 178, depth: 14, orientation: 'ew' },
    ],
    roadGraph: [
      ...city.roadGraph.map((node) => node.id === 'n_nw'
        ? { ...node, neighbors: [...node.neighbors, 'old_town_gate'] }
        : node.id === 'n_mw' ? { ...node, neighbors: [...node.neighbors, 'old_town_crossing'] } : node),
      ...roadNodes,
    ],
    buildings: [...city.buildings, ...buildings, ...shops],
    sites: [...city.sites, foundrySite, ...shopSites, ...buildings.filter((building) => building !== foundry)
      .map(({ id, district }): Site => ({ id, district, tierHint: 'exterior', nodes: {} }))],
    placements: {
      ...city.placements,
      pawn_shop: { siteId: 'old_town_pawn', nodeId: 'counter' },
    },
    ramps: [...city.ramps, ...ramps],
    decks: [...city.decks, garage, connector,
      { id: 'old_town_recovery_yard', label: 'Foundry Recovery Yard', x: -303, z: -106, width: 17, depth: 22,
        topY: 0.025, thickness: 0.025, color: 0x9a8876, vehicleApron: true },
    ],
    pillars: [...city.pillars, ...[-315.5, -294.5].flatMap((x) => [-93.5, -72.5].map((z) => ({
      id: `old_town_garage_pier_${x}_${z}`, x, z, baseY: 0, topY: roofY - garage.thickness,
      width: 1.1, depth: 1.1, color: 0x827669,
    })))],
    props: [...city.props, ...shopFixtures, ...liquorShelves,
      { id: 'old_town_foundry_west_rail', kind: 'partition', yaw: 0, solid: true, x: -352.7, z: deckZ, baseY: roofY, height: 0.9, width: 0.45, depth: 24, color: 0x7d776a },
      { id: 'old_town_foundry_north_rail', kind: 'partition', yaw: 0, solid: true, x: foundry.x, z: -94.75, baseY: roofY, height: 0.9, width: 30, depth: 0.45, color: 0x7d776a },
    ],
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'FOUNDRY GARAGE', sublabel: 'ROOF AND STREET EXIT', pos: { x: -269, y: 2.7, z: -88.5 }, baseY: 0, yaw: Math.PI / 2, width: 4.4, color: '#694732' },
      { label: 'FOUNDRY ROOF', sublabel: 'STRAIGHT ACROSS WALKOVER', pos: { x: -315, y: 7.6, z: -89 }, baseY: roofY, yaw: Math.PI / 2, width: 4.6, color: '#694732' },
      { label: 'YARD DROP', sublabel: 'LOWER RECOVERY LANE', pos: { x: -298, y: 7.4, z: -91.5 }, baseY: roofY, yaw: 0, width: 3.8, color: '#674a39' },
      { label: 'STREET EXIT', sublabel: 'TURN TOWARD FOUNDRY STREET', pos: { x: -343.5, y: 7.6, z: -74 }, baseY: roofY, yaw: Math.PI, width: 4.2, color: '#38534b' },
    ],
    gpsExits: {
      ...city.gpsExits,
      [garage.id]: { roadNodeId: exitRoadNode, via: [{ x: -316, y: roofY, z: deckZ }, terrace, descent] },
      [connector.id]: { roadNodeId: exitRoadNode, via: [terrace, descent] },
      [foundry.id]: { roadNodeId: exitRoadNode, via: [descent] },
      old_town_foundry_return: { roadNodeId: exitRoadNode, via: [] },
    },
  };
}
