import type { Site } from './sites';
import type { BuildingDef, CityConfig, DoorSide, InteriorDef, PropDef } from './types';

/**
 * Quick Stops (ADR-020's reduced template) for the waterfront, port and marsh (#107): a public front with a
 * counter, a stockroom behind a strip curtain, and front and back doors. A shop can face any side; its layout is
 * authored in shop-local coordinates (u along the front, v from the centre towards the front door) and turned to
 * face the street.
 */
interface QuickStopLot {
  id: string;
  name: string;
  district: string;
  x: number;
  z: number;
  /** width of the shop front, and depth from front to back */
  face: number;
  deep: number;
  height: number;
  color: number;
  accentColor: number;
  front: DoorSide;
  /** the road-graph node both doors' routes start from */
  road: string;
  /** route points (x, z) from the road node to the front door, and round to the back door */
  frontVia: [number, number][];
  backVia: [number, number][];
  /** extra fixtures in shop-local coordinates */
  fixtures?: LocalBox[];
}

interface LocalBox {
  id: string;
  kind: PropDef['kind'];
  u: number;
  v: number;
  du: number;
  dv: number;
  height: number;
  color: number;
  solid?: boolean;
}

const DOCKS = 'Neon Pier Docks';
const PORT = 'Container Port';
const MARSH = 'South Marsh';
const QUAY = 70; // the walk along the canal behind the dockside shops
const docks = (id: string, name: string, x: number, road: string, face: number, color: number, accentColor: number, fixtures: LocalBox[] = []): QuickStopLot => ({
  id, name, district: DOCKS, x, z: 64, face, deep: 9, height: 5.2, color, accentColor, front: 'north', road,
  frontVia: [[x, 48]],
  backVia: [[x + face / 2 + 1.5, 48], [x + face / 2 + 1.5, QUAY], [x, QUAY]],
  fixtures,
});
const port = (id: string, name: string, x: number, color: number, accentColor: number, fixtures: LocalBox[] = []): QuickStopLot => ({
  id, name, district: PORT, x, z: 63.5, face: 14, deep: 10, height: 5.4, color, accentColor, front: 'north', road: 'port_gate',
  frontVia: [[x, 48]],
  backVia: [[x + 8.5, 48], [x + 8.5, QUAY], [x, QUAY]],
  fixtures,
});

export const QUICK_STOP_LOTS: QuickStopLot[] = [
  docks('docks_bait', 'Hook & Line Bait', -150, 'n_ww', 14, 0x9fb3a6, 0x3f8fa8, [
    { id: 'bait_tank', kind: 'counter', u: -4.6, v: 1.6, du: 2.6, dv: 1, height: 1.1, color: 0x5d8f9c },
  ]),
  docks('docks_donuts', 'Night Shift Donuts', -40, 'n_wc', 14, 0xe2c9b0, 0xe07aa0, [
    { id: 'donut_case', kind: 'counter', u: -3.2, v: 0.4, du: 3, dv: 1, height: 1.15, color: 0xd9a77c },
  ]),
  docks('docks_diner', 'Pier Nine Diner', -178, 'n_ww', 16, 0xcfd6d2, 0xd0453b, [
    { id: 'booth', kind: 'table', u: -5.2, v: 2, du: 1.8, dv: 2.6, height: 0.95, color: 0xb9473f },
  ]),
  docks('docks_liquor', 'Tide Line Liquor', 150, 'n_we', 14, 0xb59c80, 0x6b8fd0, [
    { id: 'wall_shelf', kind: 'counter', u: -6.2, v: 0.6, du: 0.7, dv: 4.4, height: 2, color: 0x6b4a32 },
  ]),
  port('port_mart', 'Dockgate Mini Mart', 230, 0xc9c2a8, 0xe0a030, [
    { id: 'cooler', kind: 'counter', u: -6.2, v: 0.4, du: 0.8, dv: 4.6, height: 2.1, color: 0xcfe0e4 },
  ]),
  port('port_lunch', 'Longshore Lunch', 268, 0xb7a48e, 0x52a36b, [
    { id: 'lunch_table', kind: 'table', u: -4.4, v: 1.6, du: 2.4, dv: 1.4, height: 0.9, color: 0x8a6a4a },
  ]),
  {
    id: 'marsh_gas', name: 'Marsh Road Gas', district: MARSH, x: 461, z: 142, face: 16, deep: 12, height: 5.4,
    color: 0xd6d0c2, accentColor: 0xd0392b, front: 'west', road: 'county_airstrip_turnoff',
    frontVia: [[436, 142]],
    backVia: [[436, 153], [468.5, 153], [468.5, 142]],
    fixtures: [{ id: 'oil_rack', kind: 'counter', u: -6.4, v: 0.8, du: 1, dv: 3, height: 1.6, color: 0x2f5f8a }],
  },
  {
    id: 'marsh_bait', name: 'Reedline Bait & Tackle', district: MARSH, x: 461, z: 172, face: 14, deep: 10, height: 5,
    color: 0xa89b7c, accentColor: 0x6a9a4a, front: 'west', road: 'county_airstrip_access',
    frontVia: [[436, 172]],
    backVia: [[436, 180.5], [467.5, 180.5], [467.5, 172]],
    fixtures: [{ id: 'rod_rack', kind: 'counter', u: -6.2, v: 0.4, du: 0.6, dv: 3.6, height: 1.9, color: 0x6b5a3a }],
  },
];

const NORMAL: Record<DoorSide, [number, number]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const OPPOSITE: Record<DoorSide, DoorSide> = { north: 'south', south: 'north', west: 'east', east: 'west' };

function build(lot: QuickStopLot) {
  const [fx, fz] = NORMAL[lot.front];
  const [rx, rz] = [fz, -fx]; // along the front, to the right of a customer walking in... mirrored for north/east
  const at = (u: number, v: number) => ({ x: lot.x + u * rx + v * fx, z: lot.z + u * rz + v * fz });
  const box = ({ id, kind, u, v, du, dv, height, color, solid = true }: LocalBox): PropDef => ({
    id: `${lot.id}_${id}`, kind, ...at(u, v), baseY: 0, yaw: 0, solid, height, color,
    width: Math.abs(rx) * du + Math.abs(fx) * dv, depth: Math.abs(rz) * du + Math.abs(fz) * dv,
  });
  const F = lot.face;
  const D = lot.deep;
  const alongZ = lot.front === 'north' || lot.front === 'south';
  const interior: InteriorDef = {
    doorSide: lot.front, secondaryDoorSide: OPPOSITE[lot.front], doorWidth: 3.6, doorHeight: 3, wallThickness: 0.36,
    role: 'quick_stop', label: 'SHOP & STOCKROOM', floorColor: 0x6f675c,
  };
  const building: BuildingDef = {
    id: lot.id, name: lot.name, district: lot.district, x: lot.x, z: lot.z, baseY: 0,
    width: alongZ ? F : D, depth: alongZ ? D : F, height: lot.height,
    color: lot.color, accentColor: lot.accentColor, interior, paintedShopSign: true,
  };
  const stockroomV = -D * 0.2;
  const partitionW = F / 2 - 2;
  const props: PropDef[] = [
    box({ id: 'counter', kind: 'counter', u: F / 2 - 3.6, v: 1, du: 1.4, dv: 3.2, height: 1.1, color: 0x987d66 }),
    box({ id: 'shelf', kind: 'crate', u: F / 2 - 1.25, v: -D / 2 + 1.3, du: 1, dv: 1.8, height: 1.7, color: 0x786a57 }),
    ...[-1, 1].map((side) => box({ id: `stockroom_${side}`, kind: 'partition', u: side * (2 + partitionW / 2), v: stockroomV, du: partitionW, dv: 0.26, height: 2.6, color: 0xac9d89 })),
    // a strip curtain across the stockroom doorway: walk-through, but it hides the back door from the street
    box({ id: 'stock_curtain', kind: 'partition', u: 0, v: stockroomV, du: 4, dv: 0.08, height: 2.6, color: 0x7d8b86, solid: false }),
    ...(lot.fixtures ?? []).map(box),
    // its own street furniture by the front: a bench under the left window, a bin at the right corner
    box({ id: 'bench', kind: 'table', u: -(F / 2 - 2.4), v: D / 2 + 1.1, du: 2.4, dv: 0.6, height: 0.55, color: 0x8a5a3a }),
    box({ id: 'bin', kind: 'counter', u: F / 2 - 0.9, v: D / 2 + 0.9, du: 0.6, dv: 0.6, height: 0.95, color: 0x2f5a3e }),
  ];
  const yawOf = (x: number, z: number) => Math.atan2(x, z);
  const via = (points: [number, number][]) => points.map(([x, z]) => ({ x, y: 0, z }));
  const front = at(0, D / 2);
  const back = at(0, -D / 2);
  const counter = at(F / 2 - 5.2, 1);
  const site: Site = {
    id: lot.id, district: lot.district, tierHint: 'quick_stop',
    nodes: {
      front_entry: { ...front, baseY: 0, yaw: yawOf(-fx, -fz), approach: { roadNodeId: lot.road, via: via(lot.frontVia) } },
      back_entry: { ...back, baseY: 0, yaw: yawOf(fx, fz), approach: { roadNodeId: lot.road, via: via(lot.backVia) } },
      counter: { ...counter, baseY: 0, yaw: yawOf(rx, rz) },
      back_room: { ...at(0, -D * 0.35), baseY: 0, yaw: yawOf(-fx, -fz) },
    },
  };
  return { building, site, props };
}

export function addQuickStops(city: CityConfig): CityConfig {
  const shops = QUICK_STOP_LOTS.map(build);
  return {
    ...city,
    buildings: [...city.buildings, ...shops.map(({ building }) => building)],
    sites: [...city.sites, ...shops.map(({ site }) => site)],
    props: [...city.props, ...shops.flatMap(({ props }) => props),
      // Marsh Road Gas: two pump islands under a forecourt canopy, either side of the walk to the door
      ...[137, 147].flatMap((z, i): PropDef[] => [
        { id: `marsh_gas_pump_${i}`, kind: 'counter', x: 446, z, baseY: 0.03, yaw: 0, width: 0.8, depth: 1.2, height: 1.75, color: 0xe9e4d8, solid: true },
      ]),
    ],
    decks: [...city.decks,
      { id: 'marsh_gas_forecourt', label: 'Marsh Road Gas forecourt', x: 447.25, z: 142, topY: 0.03, thickness: 0.03, width: 10.5, depth: 22, color: 0x9c978c, vehicleApron: true },
      { id: 'marsh_gas_canopy', label: 'Marsh Road Gas canopy', x: 446, z: 142, topY: 4.8, thickness: 0.5, width: 8, depth: 19, color: 0xd0392b },
    ],
    pillars: [...city.pillars, ...[132.5, 151.5].map((z) => ({ id: `marsh_gas_canopy_post_${z}`, x: 446, z, baseY: 0.03, topY: 4.3, width: 0.45, depth: 0.45, color: 0xe9e4d8 }))],
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'GAS', sublabel: 'REGULAR  UNLEADED', pos: { x: 440.5, y: 3, z: 128.5 }, baseY: 0, yaw: -Math.PI / 2, width: 2.4, color: '#7a1f17' },
    ],
  };
}
