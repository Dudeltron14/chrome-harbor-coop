import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, DoorSide, PropDef, RoadDef, RoadGraphNode, SpawnPointDef } from './types';

const NEIGHBORHOOD = 'Alder Point';
const TURNAROUND = { x: -184, z: -327, diameter: 42 };
const WEST = -232;
const EAST = -120;
const CENTER = TURNAROUND.x;
const ENTRY = -208;
const CROSS = -274;
const EXCHANGE = -182;
const STREET_WIDTH = 10;

function street(id: string, name: string, x1: number, z1: number, x2: number, z2: number): RoadDef {
  const northSouth = x1 === x2;
  return {
    id, name, x: (x1 + x2) / 2, z: (z1 + z2) / 2,
    orientation: northSouth ? 'ns' : 'ew',
    width: northSouth ? STREET_WIDTH : Math.abs(x2 - x1),
    depth: northSouth ? Math.abs(z2 - z1) : STREET_WIDTH,
  };
}

const roads = [
  street('alder_city_approach', 'Alder Point Approach', EAST, -132, EAST, CROSS),
  street('alder_exchange_link', 'Exchange Link', EAST, EXCHANGE, 0, EXCHANGE),
  street('alder_linden', 'Linden Street', WEST, ENTRY, EAST, ENTRY),
  street('alder_myrtle', 'Myrtle Lane', WEST, CROSS, EAST, CROSS),
  street('alder_west', 'Wren Avenue', WEST, ENTRY, WEST, CROSS),
  street('alder_center', 'Alder Court', CENTER, ENTRY, CENTER, TURNAROUND.z),
  street('exchange_loading_lane', 'Exchange Loading Lane', EAST, -228, 0, -228),
  {
    id: 'alder_turnaround', name: 'Alder Court Turnaround', x: CENTER, z: TURNAROUND.z,
    width: TURNAROUND.diameter, depth: TURNAROUND.diameter, orientation: 'ns', shape: 'circle',
  } satisfies RoadDef,
];

const intersections: RoadGraphNode[] = [
  { id: 'alder_link', x: EAST, z: EXCHANGE, zone: 'city', neighbors: ['n_nw', 'exchange_0_0', 'alder_linden_east'] },
  { id: 'alder_linden_east', x: EAST, z: ENTRY, zone: 'city', neighbors: ['alder_link', 'alder_linden_center', 'exchange_loading_west'] },
  { id: 'alder_linden_center', x: CENTER, z: ENTRY, zone: 'city', neighbors: ['alder_linden_east', 'alder_linden_west', 'alder_myrtle_center'] },
  { id: 'alder_linden_west', x: WEST, z: ENTRY, zone: 'city', neighbors: ['alder_linden_center', 'alder_myrtle_west'] },
  { id: 'alder_myrtle_east', x: EAST, z: CROSS, zone: 'city', neighbors: ['exchange_loading_west', 'alder_myrtle_center'] },
  { id: 'alder_myrtle_center', x: CENTER, z: CROSS, zone: 'city', neighbors: ['alder_myrtle_east', 'alder_linden_center', 'alder_myrtle_west', 'alder_court'] },
  { id: 'alder_myrtle_west', x: WEST, z: CROSS, zone: 'city', neighbors: ['alder_myrtle_center', 'alder_linden_west'] },
  { id: 'alder_court', x: CENTER, z: TURNAROUND.z, zone: 'city', neighbors: ['alder_myrtle_center'] },
  { id: 'exchange_loading_west', x: EAST, z: -228, zone: 'city', neighbors: ['alder_linden_east', 'alder_myrtle_east', 'exchange_loading_east'] },
  { id: 'exchange_loading_east', x: 0, z: -228, zone: 'city', neighbors: ['exchange_loading_west', 'exchange_0_0', 'exchange_0_1'] },
];

type HouseLot = readonly [number, number, number, number, number, number, 'x' | 'z', DoorSide];

const houseLots: HouseLot[] = [
  [-215, -227, 16, 15, 0xc2ae87, 0x66554d, 'z', 'west'],
  [-200, -245, 14, 16, 0x9ea89c, 0x524f4e, 'x', 'east'],
  [-216, -258, 13, 14, 0xb78471, 0x62423a, 'z', 'north'],
  [-164, -226, 16, 15, 0xd6bb8e, 0x625548, 'x', 'south'],
  [-143, -225, 14, 15, 0x99a6ae, 0x3d4c5b, 'x', 'south'],
  [-155, -247, 17, 14, 0xa9ac90, 0x514d43, 'z', 'west'],
  [-138, -258, 13, 14, 0xb99789, 0x664743, 'x', 'east'],
  [-164, -260, 13, 12, 0xc5a880, 0x736056, 'x', 'north'],
  [-202, -290, 13, 14, 0xc9aa82, 0x72544a, 'x', 'south'],
  [-166, -290, 14, 13, 0x98a18b, 0x444e48, 'z', 'west'],
  [-220, -305, 17, 15, 0xabb0a1, 0x526464, 'z', 'east'],
  [-153, -311, 15, 13, 0xab927a, 0x494f52, 'x', 'west'],
  [-218, -329, 14, 17, 0xd1b89d, 0x76594e, 'z', 'east'],
  [-148, -334, 15, 18, 0xa09585, 0x575b51, 'z', 'west'],
  [-204, -361, 15, 14, 0xaa8882, 0x6e4f44, 'x', 'south'],
  [-184, -364, 15, 15, 0xc5b798, 0x594d44, 'x', 'south'],
  [-163, -359, 14, 14, 0x9ca9ae, 0x435063, 'x', 'south'],
];

const houses: BuildingDef[] = houseLots.map(([x, z, width, depth, color, roof, axis, front], index) => ({
  id: `alder_house_${index + 1}`, name: `Alder Point House ${index + 1}`, district: NEIGHBORHOOD,
  x, z, width, depth, baseY: 0, height: index % 4 === 1 ? 5.3 : 3.8, color,
  houseRoof: { color: roof, rise: axis === 'x' ? 2 : 2.75, axis, front },
}));

const frontYards = [3.5, 4.5, 2.8, 4, 3.5, 5, 4, 2.5, 3, 3.4, 6, 5.5, 5, 5.5, 5.2, 7, 4.8];
const lawns: DeckSlabDef[] = houses.map(({ id, x, z, width, depth, houseRoof }, index) => {
  const direction = {
    west: { x: -1, z: 0 }, east: { x: 1, z: 0 },
    north: { x: 0, z: -1 }, south: { x: 0, z: 1 },
  }[houseRoof!.front];
  const extension = frontYards[index] - 2;
  return {
    id: `${id}_lawn`, label: 'Front and side yards',
    x: x + direction.x * extension / 2, z: z + direction.z * extension / 2,
    width: width + 4 + Math.abs(direction.x) * extension,
    depth: depth + 4 + Math.abs(direction.z) * extension,
    topY: 0.02, thickness: 0.02, color: [0x768364, 0x838967, 0x6d795c][index % 3],
  };
});

const infill: BuildingDef[] = [
  { id: 'link_union_press', name: 'Union Press', district: 'Harbor Credit Row', x: -101, z: -205, baseY: 0, width: 20, depth: 22, height: 17, color: 0xb0a386, accentColor: 0xe39c57 },
  { id: 'link_western_exchange', name: 'Western Exchange', district: 'Harbor Credit Row', x: -72, z: -209, baseY: 0, width: 29, depth: 25, height: 33, color: 0x929b9b, accentColor: 0x60a7b1, hasRoofDetails: true },
  { id: 'link_metro_telephone', name: 'Metro Telephone', district: 'Harbor Credit Row', x: -37, z: -204, baseY: 0, width: 28, depth: 21, height: 23, color: 0xb7aa9e, accentColor: 0xd28394 },
  { id: 'link_linden_flats', name: 'Linden Flats', district: 'Harbor Credit Row', x: -95, z: -164, baseY: 0, width: 20, depth: 13, height: 15, color: 0xb08777, accentColor: 0xc5a472 },
  { id: 'link_rail_office', name: 'Harbor Rail Office', district: 'Harbor Credit Row', x: -21, z: -160, baseY: 0, width: 18, depth: 15, height: 19, color: 0x87969e, accentColor: 0x99c5cb },
  { id: 'link_needle_and_thread', name: 'Needle & Thread', district: 'Harbor Credit Row', x: -103, z: -190.5, baseY: 0, width: 11, depth: 5, height: 6.1, color: 0xbb9f92, accentColor: 0xc482a5, shopfront: { trim: 0x795162, awning: 0xa95670 } },
  { id: 'link_newsstand', name: 'Harbor News', district: 'Harbor Credit Row', x: -81, z: -191.2, baseY: 0, width: 9, depth: 6.2, height: 6, color: 0xaaad93, accentColor: 0xd4ac58, shopfront: { trim: 0x67684d, awning: 0xb09a59 } },
  { id: 'link_camera_shop', name: 'One Hour Photo', district: 'Harbor Credit Row', x: -67.5, z: -191.5, baseY: 0, width: 12, depth: 6.8, height: 6.2, color: 0x8ca7ad, accentColor: 0x77c7c3, shopfront: { trim: 0x3a6068, awning: 0x528b8e } },
  { id: 'link_plant_shop', name: 'Canal Flowers', district: 'Harbor Credit Row', x: -37, z: -190.5, baseY: 0, width: 13.5, depth: 5, height: 5.3, color: 0xa2aa86, accentColor: 0xe69a85, shopfront: { trim: 0x53684e, awning: 0xad7c69 } },
  { id: 'link_press_warehouse', name: 'Union Paper Supply', district: 'Harbor Credit Row', x: -97, z: -244, baseY: 0, width: 29, depth: 15, height: 8.6, color: 0xb0a287, accentColor: 0xb7895f, hasRoofDetails: true },
  { id: 'link_dispatch_office', name: 'West Exchange Dispatch', district: 'Harbor Credit Row', x: -54, z: -248, baseY: 0, width: 25, depth: 20, height: 13, color: 0x99a49e, accentColor: 0x6d9e99, hasRoofDetails: true },
];

const cornerWalks: DeckSlabDef[] = [
  [-208, -214, 37, 2.2],
  [-208, -268, 37, 2.2],
  [-152, -214, 53, 2.2],
  [-152, -268, 53, 2.2],
  [-226, -241, 2.2, 51],
  [-190, -241, 2.2, 51],
  [-178, -241, 2.2, 51],
  [-126, -241, 2.2, 51],
].map(([x, z, width, depth], index) => ({
  id: `alder_walk_${index}`, label: 'Alder Point sidewalk', x, z, width, depth, topY: 0.05, thickness: 0.05, color: 0xb5ad9e,
}));

const yardPavement: DeckSlabDef[] = [
  { id: 'alder_cut_through_upper', label: 'Wren to Alder passage', x: -208, z: -235.8, width: 36, depth: 2.2, topY: 0.025, thickness: 0.025, color: 0xb2a594 },
  { id: 'alder_cut_through_turn', label: 'Backyard passage', x: -211.5, z: -242, width: 2.2, depth: 12.4, topY: 0.025, thickness: 0.025, color: 0xb2a594 },
  { id: 'alder_cut_through_lower', label: 'Wren Lane exit', x: -219, z: -248.2, width: 15, depth: 2.2, topY: 0.025, thickness: 0.025, color: 0xb2a594 },
  { id: 'alder_court_footway', label: 'West footway to Alder Court', x: -231, z: -294.5, width: 2.2, depth: 43, topY: 0.025, thickness: 0.025, color: 0xa69c8b },
  { id: 'alder_court_side_gate', label: 'Alder Court side gate path', x: -216, z: -316, width: 30, depth: 2.2, topY: 0.025, thickness: 0.025, color: 0xa69c8b },
  { id: 'alder_linden_driveway', label: 'Linden Street driveway', x: -209, z: -216.5, width: 3.1, depth: 7, topY: 0.025, thickness: 0.025, color: 0xab9e8d, vehicleApron: true },
  { id: 'alder_myrtle_driveway', label: 'Myrtle Lane driveway', x: -158, z: -299, width: 3.3, depth: 8, topY: 0.025, thickness: 0.025, color: 0xa59785, vehicleApron: true },
  { id: 'alder_north_driveway', label: 'Alder Court driveway', x: -184, z: -351.7, width: 3.8, depth: 8, topY: 0.025, thickness: 0.025, color: 0xa99d8b, vehicleApron: true },
  { id: 'exchange_print_loading', label: 'Union Press loading apron', x: -102, z: -220, width: 12, depth: 6, topY: 0.06, thickness: 0.06, color: 0xad997d, vehicleApron: true },
  { id: 'exchange_telephone_loading', label: 'Metro Telephone loading apron', x: -37, z: -218, width: 13, depth: 8, topY: 0.06, thickness: 0.06, color: 0xa2988a, vehicleApron: true },
];

const yardProps: PropDef[] = [
  { id: 'alder_lane_low_wall_west', kind: 'partition', x: -217.3, z: -237.5, width: 8, depth: 0.26, baseY: 0, height: 0.76, yaw: 0, color: 0xad9b85, solid: true },
  { id: 'alder_lane_gate_wall', kind: 'partition', x: -208.35, z: -237.5, width: 4, depth: 0.26, baseY: 0, height: 0.76, yaw: 0, color: 0xad9b85, solid: true },
  { id: 'alder_wren_gate_post', kind: 'bollard', x: -213.25, z: -237.52, width: 0.19, depth: 0.19, baseY: 0, height: 1.55, yaw: 0, color: 0x615b4d, solid: true },
  { id: 'alder_wren_open_gate', kind: 'partition', x: -213.25, z: -238.05, width: 0.12, depth: 0.95, baseY: 0, height: 1.22, yaw: 0, color: 0x796959, solid: true },
  { id: 'alder_lane_low_wall_east', kind: 'partition', x: -199.5, z: -237.5, width: 11.5, depth: 0.26, baseY: 0, height: 0.76, yaw: 0, color: 0xad9b85, solid: true },
  { id: 'alder_wren_yard_fence', kind: 'partition', x: -220, z: -250.2, width: 13.2, depth: 0.23, baseY: 0, height: 1.28, yaw: 0, color: 0x75644e, solid: true },
  { id: 'alder_court_west_fence', kind: 'partition', x: -209.7, z: -334, width: 0.18, depth: 7.1, baseY: 0, height: 1.08, yaw: 0, color: 0x928069, solid: true },
  { id: 'alder_court_gate_post', kind: 'bollard', x: -206.2, z: -317.46, width: 0.22, depth: 0.22, baseY: 0, height: 1.36, yaw: 0, color: 0x6a5d4a, solid: true },
  { id: 'alder_court_open_gate', kind: 'partition', x: -207, z: -317.46, width: 1.45, depth: 0.15, baseY: 0, height: 1.1, yaw: 0, color: 0x796959, solid: true },
  { id: 'alder_court_north_tree', kind: 'tree', x: -196, z: -352, width: 0.6, depth: 0.6, baseY: 0, height: 4.6, yaw: 0, color: 0x587348, solid: true },
  { id: 'alder_court_east_tree', kind: 'tree', x: -155, z: -343, width: 0.55, depth: 0.55, baseY: 0, height: 4.2, yaw: 0, color: 0x687b50, solid: true },
  { id: 'alder_wren_tree', kind: 'tree', x: -225, z: -234, width: 0.58, depth: 0.58, baseY: 0.05, height: 4.4, yaw: 0, color: 0x526848, solid: true },
  { id: 'alder_linden_tree', kind: 'tree', x: -159, z: -214, width: 0.64, depth: 0.64, baseY: 0.05, height: 4.6, yaw: 0, color: 0x61764c, solid: true },
  { id: 'alder_sycamore_at_myrtle', kind: 'tree', x: -222.5, z: -283, width: 0.72, depth: 0.72, baseY: 0, height: 5.5, yaw: 0, color: 0x536e55, solid: true },
  { id: 'alder_court_front_hedge', kind: 'planter', x: -176, z: -351.8, width: 3.3, depth: 1, baseY: 0, height: 0.82, yaw: 0, color: 0x8a775e, solid: true },
  { id: 'alder_wren_front_hedge', kind: 'planter', x: -224.5, z: -222, width: 2.7, depth: 1.05, baseY: 0, height: 0.79, yaw: 0, color: 0x88765e, solid: true },
  { id: 'exchange_paper_pallet', kind: 'crate', x: -79.5, z: -237, width: 1.65, depth: 1.2, baseY: 0, height: 0.82, yaw: 0, color: 0x8e755c, solid: true },
  { id: 'exchange_dispatch_dumpster', kind: 'dumpster', x: -30.5, z: -238, width: 2.5, depth: 1.3, baseY: 0, height: 1.3, yaw: 0, color: 0x507167, solid: true },
];

const parking: Site = {
  id: 'alder_resident_parking', district: NEIGHBORHOOD, tierHint: 'exterior',
  nodes: {
    linden: { x: -209, z: -216.9, baseY: 0.025, yaw: 0 },
    myrtle: { x: -158, z: -299, baseY: 0.025, yaw: Math.PI },
  },
};
const parkedCars: SpawnPointDef[] = [
  { id: 'alder_linden_sedan', kind: 'street_car', archetype: 'sedan', label: 'Linden Street Sedan', ...parking.nodes.linden },
  { id: 'alder_myrtle_coupe', kind: 'street_car', archetype: 'coupe', label: 'Myrtle Lane Coupe', ...parking.nodes.myrtle },
];

export function addAlderPoint(city: CityConfig): CityConfig {
  const buildings = [...houses, ...infill];
  const sites: Site[] = buildings.map(({ id, district }) => ({ id, district, tierHint: 'exterior', nodes: {} }));
  return {
    ...city,
    buildings: [...city.buildings, ...buildings],
    sites: [...city.sites, ...sites, parking, {
      id: 'alder_court', district: NEIGHBORHOOD, tierHint: 'exterior',
      nodes: { turnaround: { x: CENTER, z: TURNAROUND.z, baseY: 0, yaw: 0 } },
    }],
    placements: {
      ...city.placements,
      alder_linden_sedan: { siteId: parking.id, nodeId: 'linden' },
      alder_myrtle_coupe: { siteId: parking.id, nodeId: 'myrtle' },
    },
    roads: [...city.roads, ...roads],
    roadGraph: [
      ...city.roadGraph.map((node) => {
        if (node.id === 'n_nw') return { ...node, neighbors: [...node.neighbors, 'alder_link'] };
        if (node.id === 'exchange_0_0') return { ...node, neighbors: [...node.neighbors.map((id) => id === 'exchange_0_1' ? 'exchange_loading_east' : id), 'alder_link'] };
        if (node.id === 'exchange_0_1') return { ...node, neighbors: node.neighbors.map((id) => id === 'exchange_0_0' ? 'exchange_loading_east' : id) };
        return node;
      }),
      ...intersections,
    ],
    districts: [...city.districts, {
      id: 'alder_point', name: NEIGHBORHOOD, zone: 'city',
      minX: -240, maxX: EAST, minZ: -378, maxZ: -201, color: '#b4ab83',
    }],
    decks: [...city.decks, ...cornerWalks, ...lawns, ...yardPavement],
    props: [...city.props, ...yardProps],
    spawns: [...city.spawns, ...parkedCars],
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'ALDER POINT', sublabel: 'LINDEN ST  •  ALDER CT', pos: { x: -113.4, y: 2.75, z: -201 }, baseY: 0, yaw: 0, width: 3.4, color: '#38554c' },
      { label: 'WREN PASSAGE', sublabel: 'PEDESTRIAN CUT-THROUGH', pos: { x: -225.8, y: 1.85, z: -234.4 }, baseY: 0.05, yaw: -Math.PI / 2, width: 1.8, color: '#53634d' },
    ],
  };
}
