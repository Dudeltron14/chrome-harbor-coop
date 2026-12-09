import type { Site } from './sites';
import { addExchangeTerrain } from './exchangeTerrain';
import type { BuildingDef, CityConfig, DeckSlabDef, RampDef, RoadGraphNode } from './types';

const DISTRICT = 'North Exchange';
const BLOCK = 64;
const STREET = 20;
const SIDEWALK = 4;
const PITCH = BLOCK + STREET;
const WEST = 0;
const SOUTH = -182;

const archetypes = {
  diner: { width: 22, depth: 15, height: 6, color: 0xe3c4a7, accentColor: 0xd65d48 },
  offices: { width: 24, depth: 23, height: 20, color: 0x9faeb3, accentColor: 0x566f86 },
  tenement: { width: 29, depth: 20, height: 13, color: 0xad826d, accentColor: 0xe1b580 },
  rooftop: { width: 14, depth: 20, height: 4, color: 0xb8aea0, accentColor: 0xdbb551, roofDriveable: true },
} satisfies Record<string, Partial<BuildingDef>>;

const lots = [
  { id: 'exchange_diner', name: 'Sunrise Diner', archetype: 'diner', x: 29, z: SOUTH - 35 },
  { id: 'exchange_telegraph', name: 'Harbor Telegraph', archetype: 'offices', x: 126, z: SOUTH - 35 },
  { id: 'exchange_courtyard', name: 'Exchange Court', archetype: 'tenement', x: 128, z: SOUTH - 133 },
  { id: 'exchange_roof', name: 'Exchange Roof Terrace', archetype: 'rooftop', x: 65, z: SOUTH - 134 },
] as const;

const buildings: BuildingDef[] = lots.map(({ archetype, ...lot }) => ({
  ...archetypes[archetype], ...lot, district: DISTRICT, baseY: 0,
}));

const sites = lots.map(({ id, x, z, archetype }): Site => {
  const nodes: Site['nodes'] = {};
  if (archetype === 'rooftop') nodes.terrace = { x, z, baseY: archetypes.rooftop.height, yaw: 0 };
  return { id, district: DISTRICT, tierHint: 'exterior', nodes };
});

const rampStyle = { width: 7, dirX: 0, dirZ: -1, baseY: 0, topY: 4, launchImpulse: 1, solidBase: true, color: 0x908981, stripeColor: 0xe7b849, approachClearance: 7 };
const ramps: RampDef[] = [
  { ...rampStyle, id: 'exchange_garage_ramp', name: 'Exchange Garage entrance', category: 'garage', x: 42, z: SOUTH - 112, length: 20, landingTargetId: 'exchange_garage_deck' },
  { ...rampStyle, id: 'exchange_terrace_return', name: 'Exchange Terrace street descent', category: 'return', x: 65, z: SOUTH - 109, length: 30, landingTargetId: 'exchange_roof' },
  { ...rampStyle, id: 'exchange_drop_ramp', name: 'Exchange Garage alley jump', category: 'stunt', x: 42, z: SOUTH - 142, baseY: 4, topY: 5.4, length: 8, launchImpulse: 1.08, approachClearance: 5 },
];
const arrivalSite: Site = {
  id: 'exchange_garage_apron', district: DISTRICT, tierHint: 'exterior',
  nodes: { arrival: { x: 42, baseY: 0.05, z: SOUTH - 94, yaw: Math.PI } },
};
const terraceExit = 'exchange_terrace_road';
const terraceCenter = { x: 65, y: 4, z: SOUTH - 134 };
const terraceDescent = { x: 65, y: 4, z: SOUTH - 124 };

export function addDowntownPrototype(city: CityConfig): CityConfig {
  const roads = [...city.roads];
  const sidewalks: DeckSlabDef[] = [];
  const roadGraph: RoadGraphNode[] = city.roadGraph.map((node) => node.id === 'n_nc'
    ? { ...node, neighbors: [...node.neighbors, 'exchange_0_0'] }
    : node);
  for (let i = 0; i <= 2; i++) {
    const x = WEST + i * PITCH;
    const z = SOUTH - i * PITCH;
    roads.push(
      { id: `exchange_avenue_${i}`, name: 'Exchange Avenue', x, z: SOUTH - PITCH, width: STREET, depth: 2 * PITCH + STREET, orientation: 'ns' },
      { id: `exchange_cross_${i}`, name: 'Exchange Cross Street', x: WEST + PITCH, z, width: 2 * PITCH + STREET, depth: STREET, orientation: 'ew' },
    );
    for (let j = 0; j <= 2; j++) {
      const neighbors = [
        ...(i > 0 ? [`exchange_${i - 1}_${j}`] : []),
        ...(i < 2 ? [`exchange_${i + 1}_${j}`] : []),
        ...(j > 0 ? [`exchange_${i}_${j - 1}`] : []),
        ...(j < 2 ? [`exchange_${i}_${j + 1}`] : []),
        ...(i === 0 && j === 0 ? ['n_nc'] : []),
      ];
      if (j === 1 && i < 2) {
        const across = neighbors.indexOf(`exchange_${1 - i}_1`);
        neighbors[across] = terraceExit;
      }
      roadGraph.push({ id: `exchange_${i}_${j}`, x, z: SOUTH - j * PITCH, zone: 'city', neighbors });
      if (i < 2 && j < 2) {
        const cx = x + PITCH / 2;
        const cz = SOUTH - (j + 0.5) * PITCH;
        const edge = (BLOCK - SIDEWALK) / 2;
        const slab = { label: 'Exchange sidewalk', topY: 0.05, thickness: 0.05, color: 0xb7b2a9 };
        sidewalks.push(
          { ...slab, id: `exchange_walk_${i}_${j}_n`, x: cx, z: cz - edge, width: BLOCK, depth: SIDEWALK },
          { ...slab, id: `exchange_walk_${i}_${j}_s`, x: cx, z: cz + edge, width: BLOCK, depth: SIDEWALK },
          { ...slab, id: `exchange_walk_${i}_${j}_w`, x: cx - edge, z: cz, width: SIDEWALK, depth: BLOCK - 2 * SIDEWALK },
          { ...slab, id: `exchange_walk_${i}_${j}_e`, x: cx + edge, z: cz, width: SIDEWALK, depth: BLOCK - 2 * SIDEWALK },
        );
      }
    }
  }
  roadGraph.push({ id: terraceExit, x: 65, z: SOUTH - PITCH, zone: 'city', neighbors: ['exchange_0_1', 'exchange_1_1'] });
  roads.push({ id: 'exchange_connector', name: 'North Exchange Approach', x: 0, z: -152, width: 18, depth: 40, orientation: 'ns' });

  return addExchangeTerrain({
    ...city,
    initialDrivePlacementId: 'exchange_playtest_start',
    districts: [...city.districts, { id: 'dist_north_exchange', name: DISTRICT, zone: 'city', minX: -10, maxX: 178, minZ: SOUTH - 2 * PITCH - STREET / 2, maxZ: SOUTH + STREET / 2, color: '#e1b580' }],
    roads,
    roadGraph,
    gpsExits: {
      ...city.gpsExits,
      exchange_garage_deck: { roadNodeId: terraceExit, via: [{ x: 47, y: 4, z: terraceCenter.z }, terraceCenter, terraceDescent] },
      exchange_walkover: { roadNodeId: terraceExit, via: [terraceCenter, terraceDescent] },
      exchange_roof: { roadNodeId: terraceExit, via: [terraceDescent] },
      exchange_terrace_return: { roadNodeId: terraceExit, via: [] },
    },
    wayfindingSigns: [
      ...(city.wayfindingSigns ?? []),
      { label: 'TERRACE  →', sublabel: 'STREET EXIT VIA ROOF', pos: { x: 48.5, y: 6.05, z: SOUTH - 139 }, baseY: 4, yaw: 0, width: 4.8, color: '#20434b' },
      { label: 'STUNT DROP', sublabel: 'RECOVERY LANE BELOW', pos: { x: 36, y: 5.65, z: SOUTH - 144 }, baseY: 4, yaw: 0, width: 3.25, color: '#664121' },
      { label: '↓  STREET EXIT', sublabel: 'EXCHANGE CROSS STREET', pos: { x: 68.9, y: 5.8, z: SOUTH - 124.7 }, baseY: 4, yaw: Math.PI, width: 4.2, color: '#20434b' },
    ],
    buildings: [...city.buildings, ...buildings],
    sites: [...city.sites, ...sites, arrivalSite],
    placements: {
      ...city.placements,
      exchange_playtest_start: { siteId: arrivalSite.id, nodeId: 'arrival' },
    },
    ramps: [...city.ramps, ...ramps],
    parapets: [...city.parapets,
      { id: 'exchange_deck_west', x: 30.25, z: SOUTH - 134, baseY: 4, height: 0.85, width: 0.5, depth: 24, color: 0x8a8883 },
      { id: 'exchange_deck_nw', x: 34, z: SOUTH - 145.75, baseY: 4, height: 0.85, width: 8, depth: 0.5, color: 0x8a8883 },
      { id: 'exchange_deck_ne', x: 50, z: SOUTH - 145.75, baseY: 4, height: 0.85, width: 8, depth: 0.5, color: 0x8a8883 },
    ],
    decks: [...city.decks, ...sidewalks,
      { id: 'exchange_garage_deck', label: 'Exchange Garage', x: 42, z: SOUTH - 134, topY: 4, thickness: 0.45, width: 24, depth: 24, color: 0x9c968c },
      { id: 'exchange_walkover', label: 'Exchange Roof Connector', x: 56, z: SOUTH - 134, topY: 4, thickness: 0.45, width: 4, depth: 7, color: 0x858981 },
    ],
    pillars: [...city.pillars,
      { id: 'exchange_garage_nw', x: 31, z: SOUTH - 145, baseY: 0, topY: 3.55, width: 1, depth: 1, color: 0x89847d },
      { id: 'exchange_garage_ne', x: 53, z: SOUTH - 145, baseY: 0, topY: 3.55, width: 1, depth: 1, color: 0x89847d },
      { id: 'exchange_garage_sw', x: 31, z: SOUTH - 123, baseY: 0, topY: 3.55, width: 1, depth: 1, color: 0x89847d },
      { id: 'exchange_garage_se', x: 53, z: SOUTH - 123, baseY: 0, topY: 3.55, width: 1, depth: 1, color: 0x89847d },
    ],
  });
}
