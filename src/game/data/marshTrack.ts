import { sampleHeightfield } from './terrain';
import type { CityConfig, PropDef, RoadDef, RoadGraphNode } from './types';

const DISTRICT = 'South Marsh';
const TRACK_WIDTH = 9;
const junctions = [
  { id: 'marsh_west_gate', x: 218, z: 124 },
  { id: 'marsh_west_turn', x: 218, z: 214 },
  { id: 'marsh_pool_turn', x: 252, z: 214 },
  { id: 'marsh_south_west', x: 252, z: 300 },
  { id: 'marsh_south_east', x: 374, z: 300 },
  { id: 'marsh_east_turn', x: 374, z: 172 },
  { id: 'marsh_airstrip_turn', x: 408, z: 172 },
  { id: 'marsh_east_gate', x: 408, z: 124 },
] as const;

const trackRoads: RoadDef[] = junctions.slice(1).map((end, index) => {
  const start = junctions[index];
  const orientation = start.x === end.x ? 'ns' : 'ew';
  const meetsHighway = index === 0 || index === junctions.length - 2;
  const highwayEdgeOffset = meetsHighway ? 6 + TRACK_WIDTH / 2 : 0;
  return {
    id: `marsh_track_${index + 1}`, name: 'South Marsh Track',
    x: (start.x + end.x) / 2, z: (start.z + end.z + highwayEdgeOffset) / 2,
    width: Math.abs(end.x - start.x) + TRACK_WIDTH,
    depth: Math.abs(end.z - start.z) + TRACK_WIDTH - highwayEdgeOffset,
    orientation, surface: 'dirt',
  };
});

const reedBeds = [
  [291, 237], [299, 243], [309, 239], [323, 239], [333, 243], [342, 253],
  [341, 264], [329, 270], [318, 272], [305, 268], [293, 260],
  [300, 320], [310, 316], [328, 316], [339, 321], [340, 333], [324, 339], [307, 338],
  [238, 197], [244, 231], [260, 284], [358, 290], [363, 211], [385, 191],
] as const;

export function addMarshTrack(city: CityConfig): CityConfig {
  const west = junctions[0];
  const east = junctions[junctions.length - 1];
  const trackNodes: RoadGraphNode[] = junctions.map((node, index) => ({
    ...node,
    zone: 'outskirts',
    neighbors: [
      ...(index > 0 ? [junctions[index - 1].id] : ['n_oe', east.id]),
      ...(index < junctions.length - 1 ? [junctions[index + 1].id] : [west.id, 'county_airstrip_turnoff']),
    ],
  }));
  const roadGraph = city.roadGraph.map((node) => {
    if (node.id === 'n_oe') {
      return { ...node, neighbors: node.neighbors.map((id) => id === 'county_airstrip_turnoff' ? west.id : id) };
    }
    if (node.id === 'county_airstrip_turnoff') {
      return { ...node, neighbors: node.neighbors.map((id) => id === 'n_oe' ? east.id : id) };
    }
    return node;
  });
  const reeds: PropDef[] = reedBeds.flatMap(([x, z], index) => {
    const ground = city.terrain && sampleHeightfield(city.terrain, x, z);
    if (!ground || ground.y <= city.waterY + 0.1) return [];
    return [{
      id: `marsh_reeds_${index}`, kind: 'reeds', x, z, baseY: ground.y,
      width: 1.3, depth: 1.3, height: 1.1 + (index % 4) * 0.22, yaw: index * 0.91,
      color: index % 3 === 0 ? 0x807746 : 0x5f6740, solid: false,
    }];
  });
  return {
    ...city,
    props: [...city.props, ...reeds],
    roadGraph: [...roadGraph, ...trackNodes],
    roads: [...city.roads, ...trackRoads],
    districts: [...city.districts, {
      id: 'south_marsh', name: DISTRICT, zone: 'outskirts', naturalGround: true,
      minX: 203, maxX: 422, minZ: 133, maxZ: 344, color: '#9f9a6a',
    }],
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'SOUTH MARSH', sublabel: 'DIRT TRACK', pos: { x: west.x - 7, y: 2.65, z: west.z + 9 }, baseY: 0, yaw: Math.PI, width: 3.7, color: '#55563a' },
      { label: 'SOUTH MARSH', sublabel: 'DIRT TRACK', pos: { x: east.x + 7, y: 2.65, z: east.z + 9 }, baseY: 0, yaw: Math.PI, width: 3.7, color: '#55563a' },
    ],
  };
}
