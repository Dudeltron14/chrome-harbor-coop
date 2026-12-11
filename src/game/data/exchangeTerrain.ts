import type { Heightfield } from './terrain';
import type { Site } from './sites';
import type { BuildingDef, CityConfig, RoadDef, RoadGraphNode } from './types';

const MAINLAND = { minX: -500, maxX: 500, minZ: -400, maxZ: 350 };
const ISLANDS = [
  { id: 'lighthouse', name: 'Lighthouse Island', x: 624, z: -224, halfX: 65, halfZ: 90, runwayLength: 108 },
  { id: 'smugglers_cay', name: 'Smugglers? Cay', x: 626, z: 340, halfX: 78, halfZ: 77, runwayLength: 92 },
  { id: 'rocky_island', name: 'Rocky Island', x: -656, z: -244, halfX: 75, halfZ: 93, runwayLength: 84 },
] as const;

const WATER_BED = -8;
const CELL = 4;

function height(x: number, z: number, canalMinZ: number, canalMaxZ: number): number {
  const island = ISLANDS.find((area) => Math.abs(x - area.x) <= area.halfX && Math.abs(z - area.z) <= area.halfZ);
  if (island) {
    const u = Math.abs(x - island.x) / island.halfX;
    const v = Math.abs(z - island.z) / island.halfZ;
    const edge = Math.max(u, v, (u + v) / 1.68);
    const cliff = island.id === 'rocky_island' ? Math.max(0, 1 - Math.hypot((x + 697) / 29, (z + 278) / 38)) * 12 : 0;
    return cliff + (edge > 0.92 ? -(edge - 0.92) * 25 : 0);
  }
  if (x >= MAINLAND.minX && x <= MAINLAND.maxX && z >= MAINLAND.minZ && z <= MAINLAND.maxZ) {
    if (z > canalMinZ && z < canalMaxZ) return WATER_BED;
    const hills = Math.max(0, 1 - Math.hypot((x + 365) / 116, (z + 225) / 135));
    const outland = Math.max(0, 1 - Math.hypot((x - 290) / 162, (z - 260) / 87));
    const airportClearance = Math.min(1, Math.max(0, (390 - x) / 20));
    // Preserve a level apron for the Old Town streets and ramp feet before the hill rises.
    const oldTownGrade = Math.min(1, Math.max(0, (-144 - z) / 32));
    const highGround = hills * 28 * oldTownGrade + outland * 12 * airportClearance;
    const pool = Math.min(Math.hypot((x - 316) / 39, (z - 254) / 26), Math.hypot((x - 320) / 31, (z - 327) / 17));
    const bank = Math.min(1, Math.max(0, (pool - 0.55) / 0.45));
    return -2.8 + (highGround + 2.8) * bank;
  }
  if (x >= MAINLAND.maxX && x <= ISLANDS[0].x && Math.abs(z - ISLANDS[0].z) <= 8) return 0;
  return WATER_BED;
}

export function addExchangeTerrain(city: CityConfig): CityConfig {
  const worldHalfX = 800;
  const worldHalfZ = 600;
  const heights: number[] = [];
  const terrain: Heightfield = {
    minX: -worldHalfX, minZ: -worldHalfZ, cellSize: CELL,
    columns: 1 + 2 * worldHalfX / CELL, rows: 1 + 2 * worldHalfZ / CELL,
    heights,
  };
  for (let row = 0; row < terrain.rows; row++) {
    for (let column = 0; column < terrain.columns; column++) {
      heights.push(height(terrain.minX + column * CELL, terrain.minZ + row * CELL, city.canalMinZ, city.canalMaxZ));
    }
  }

  const lighthouseZ = ISLANDS[0].z;
  const airportRoads: RoadDef[] = ISLANDS.map(({ id, name, x, z, runwayLength }) => ({
    id: `${id}_strip`, name: `${name} Landing Strip`, x, z, width: 10, depth: runwayLength, orientation: 'ns',
    ...(id === 'smugglers_cay' ? { surface: 'dirt' as const } : {}),
  }));
  airportRoads.push({ id: 'public_airstrip', name: 'Harbor County Airstrip', x: 436, z: 254, width: 15, depth: 140, orientation: 'ns' });
  const islandBuildings: BuildingDef[] = ISLANDS.flatMap(({ id, x, z }, islandIndex) => [0, 1, 2].map((unit) => ({
    id: `${id}_hideout_${unit + 1}`, name: `Island Hideout ${unit + 1}`, district: id,
    x: x + 24 + unit * 12, z: z + 28, baseY: 0, width: 9, depth: 13, height: 5,
    color: [0xb9a77d, 0x9c7862, 0x919c9e][islandIndex],
  })));
  const lighthouse: BuildingDef = {
    id: 'lighthouse_tower', name: 'North Light', district: 'lighthouse', x: 590, z: lighthouseZ - 50, baseY: 0,
    width: 12, depth: 12, height: 23, color: 0xe6dfc9, accentColor: 0xcf5546, hasRoofDetails: true,
  };
  const hangars: BuildingDef[] = [0, 1, 2].map((unit) => ({
    id: `public_airstrip_hangar_${unit + 1}`, name: `County Hangar ${unit + 1}`, district: 'Harbor County Airstrip',
    x: 472, z: 220 + unit * 27, baseY: 0, width: 24, depth: 20, height: 8, color: 0xaab3b7,
  }));
  const sites: Site[] = [...islandBuildings, ...hangars, lighthouse].map((building) => ({
    id: building.id, district: building.district, tierHint: 'exterior',
    nodes: { apron: { x: building.x, z: building.z + building.depth / 2 + 3, baseY: 0, yaw: Math.PI } },
  }));
  sites.push({
    id: 'port_buyer_berth', district: 'Container Port', tierHint: 'exterior',
    nodes: { freighter_apron: { x: 341, z: 68, baseY: 0.4, yaw: 0 } },
  });
  const roadGraph: RoadGraphNode[] = city.roadGraph.map((node) => {
    if (node.id === 'n_oe') return { ...node, neighbors: [...node.neighbors, 'county_airstrip_turnoff'] };
    if (node.id === 'n_we') return { ...node, neighbors: [...node.neighbors, 'port_gate'] };
    if (node.id === 'exchange_2_0') return { ...node, neighbors: node.neighbors.map((id) => id === 'exchange_2_1' ? 'exchange_coast_junction' : id) };
    if (node.id === 'exchange_2_1') return { ...node, neighbors: node.neighbors.map((id) => id === 'exchange_2_0' ? 'exchange_coast_junction' : id) };
    return node;
  });
  roadGraph.push(
    { id: 'exchange_coast_junction', x: 168, z: lighthouseZ, zone: 'city', neighbors: ['exchange_2_0', 'exchange_2_1', 'lighthouse_shore'] },
    { id: 'lighthouse_shore', x: 500, z: lighthouseZ, zone: 'city', neighbors: ['exchange_coast_junction', 'lighthouse_strip_junction'] },
    { id: 'lighthouse_strip_junction', x: ISLANDS[0].x, z: lighthouseZ, zone: 'city', neighbors: ['lighthouse_shore'] },
    { id: 'county_airstrip_turnoff', x: 436, z: 124, zone: 'outskirts', neighbors: ['n_oe', 'county_airstrip_access'] },
    { id: 'county_airstrip_access', x: 436, z: 184, zone: 'outskirts', neighbors: ['county_airstrip_turnoff'] },
    { id: 'port_gate', x: 320, z: 48, zone: 'city', neighbors: ['n_we'] },
  );
  return {
    ...city, terrain, worldHalfX, worldHalfZ, roadGraph,
    landingStrips: airportRoads,
    buildings: [...city.buildings, ...islandBuildings, ...hangars, lighthouse],
    sites: [...city.sites, ...sites],
    placements: {
      ...city.placements,
      night_dockside_buyer: { siteId: 'port_buyer_berth', nodeId: 'freighter_apron' },
    },
    roads: [...city.roads, ...airportRoads,
      { id: 'exchange_coast_road', name: 'East Coast Road', x: 344, z: lighthouseZ, width: 332, depth: 12, orientation: 'ew' },
      { id: 'lighthouse_causeway', name: 'Lighthouse Causeway', x: 562, z: lighthouseZ, width: 124, depth: 12, orientation: 'ew' },
      { id: 'port_access_road', name: 'Container Port Access', x: 260, z: 48, width: 124, depth: 13, orientation: 'ew' },
      { id: 'county_highway_extension', name: 'County Airstrip Road', x: 320, z: 124, width: 244, depth: 12, orientation: 'ew' },
      { id: 'county_airstrip_access', name: 'Airfield Access', x: 436, z: 154, width: 12, depth: 60, orientation: 'ns' },
    ],
    decks: [...city.decks,
      { id: 'smugglers_cay_dock', label: 'Smugglers’ Cay Dock', x: 626, z: 418, width: 8, depth: 24, topY: 0.35, thickness: 0.25, color: 0x8e7453 },
      { id: 'port_crane_catwalk', label: 'Container Crane Catwalk', x: 280, z: 32, width: 52, depth: 9, topY: 5, thickness: 0.45, color: 0x777f83 },
      { id: 'port_buyer_berth', label: 'Freighter Berth', x: 341, z: 68, width: 54, depth: 14, topY: 0.4, thickness: 0.4, color: 0x8b8b83 },
    ],
    pillars: [...city.pillars,
      { id: 'port_crane_west', x: 258, z: 28, baseY: 0, topY: 4.55, width: 2, depth: 1, color: 0xc18d38 },
      { id: 'port_crane_east', x: 302, z: 28, baseY: 0, topY: 4.55, width: 2, depth: 1, color: 0xc18d38 },
    ],
    parapets: [...city.parapets,
      { id: 'port_crane_north_rail', x: 280, z: 27.75, baseY: 5, height: 0.9, width: 52, depth: 0.5, color: 0xc18d38 },
      { id: 'port_crane_south_rail', x: 280, z: 36.25, baseY: 5, height: 0.9, width: 52, depth: 0.5, color: 0xc18d38 },
    ],
    ramps: [...city.ramps,
      { id: 'port_crane_entry', name: 'Container Stack Approach', category: 'garage', x: 244, z: 32, width: 7, length: 20, dirX: 1, dirZ: 0, baseY: 0, topY: 5, launchImpulse: 1, solidBase: true, color: 0x777f83, stripeColor: 0xc18d38, approachClearance: 7, landingTargetId: 'port_crane_catwalk' },
      { id: 'port_crane_return', name: 'Container Yard Return', category: 'return', x: 317, z: 32, width: 7, length: 22, dirX: -1, dirZ: 0, baseY: 0, topY: 5, launchImpulse: 1, solidBase: true, color: 0x777f83, stripeColor: 0xc18d38, approachClearance: 7, landingTargetId: 'port_crane_catwalk' },
    ],
    props: [...city.props,
      { id: 'port_refrigerated_container', kind: 'container', x: 272, z: 22, width: 11, depth: 3, baseY: 0, height: 3, yaw: 0, color: 0x789982, solid: true },
      { id: 'port_red_container', kind: 'container', x: 288, z: 22, width: 11, depth: 3, baseY: 0, height: 3, yaw: 0, color: 0xb05b44, solid: true },
      { id: 'port_red_top_container', kind: 'container', x: 288, z: 22, width: 11, depth: 3, baseY: 3, height: 3, yaw: 0, color: 0x946a4e, solid: true },
    ],
    districts: [...city.districts, {
      id: 'container_port', name: 'CONTAINER PORT', zone: 'city', minX: 204, maxX: 394, minZ: 12, maxZ: 72, color: '#c18d38',
    }, ...ISLANDS.map((island) => ({
      id: island.id,
      name: island.name,
      zone: 'city' as const,
      minX: island.x - island.halfX,
      maxX: island.x + island.halfX,
      minZ: island.z - island.halfZ,
      maxZ: island.z + island.halfZ,
      color: '#adb6a1',
    }))],
  };
}
