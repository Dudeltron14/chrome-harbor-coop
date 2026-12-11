import type { BridgeDef, BuildingDef, CityConfig, DeckSlabDef, RampDef } from './types';
import type { Site } from './sites';

const DISTRICT = 'Tideline Boardwalk';
const roofY = 6;
const garage: DeckSlabDef = {
  id: 'tideline_garage', label: 'Tideline Parking Deck', x: -300, z: 17,
  topY: roofY, thickness: 0.48, width: 22, depth: 24, color: 0x96938a,
};
const hotel: BuildingDef = {
  id: 'tideline_hotel', name: 'Tideline Motor Hotel', district: DISTRICT,
  x: -335, z: 17, baseY: 0, width: 36, depth: 26, height: roofY,
  color: 0xd8bc99, accentColor: 0x40b6ad, roofDriveable: true,
};
const bridge: BridgeDef = {
  id: 'tideline_service_bridge', name: 'Hotel Service Bridge', kind: 'service',
  x: -314, z: 17, topY: roofY, thickness: 0.46, lengthX: 6, widthZ: 8, groundY: 0,
  stanchionXs: [-314], fromSurfaceId: garage.id, toSurfaceId: hotel.id,
  color: 0x7d8486, railColor: 0xb5c9c2,
};
const rampStyle = {
  width: 7, baseY: 0, topY: roofY, launchImpulse: 1, solidBase: true, color: 0x81827b,
  stripeColor: 0xe0bc59, approachClearance: 7,
};
const ramps: RampDef[] = [
  { ...rampStyle, id: 'tideline_garage_ramp', name: 'Boardwalk Parking Ramp', category: 'garage',
    x: -276, z: 17, length: 26, dirX: -1, dirZ: 0, landingTargetId: garage.id },
  { ...rampStyle, id: 'tideline_roof_return', name: 'Hotel Back Lane Descent', category: 'return',
    x: -338, z: -9, length: 26, dirX: 0, dirZ: 1, landingTargetId: hotel.id },
  { ...rampStyle, id: 'tideline_lower_yard_jump', name: 'Garage Service Yard Drop', category: 'stunt',
    x: -303, z: 9, length: 8, dirX: 0, dirZ: -1, baseY: roofY, topY: 7.4, launchImpulse: 1.05 },
];
const buildings: BuildingDef[] = [
  hotel,
  { id: 'tideline_bathhouse', name: 'Tideline Bathhouse', district: DISTRICT, x: -399, z: 30,
    baseY: 0, width: 25, depth: 20, height: 9, color: 0xb9c5b9, accentColor: 0xc57999, hasRoofDetails: true },
  { id: 'tideline_ballroom', name: 'Pierlight Ballroom', district: DISTRICT, x: -401, z: 1,
    baseY: 0, width: 33, depth: 23, height: 12, color: 0xd1a992, accentColor: 0xe3ad52, hasRoofDetails: true },
  { id: 'tideline_cafe', name: 'Breakwater Cafe', district: DISTRICT, x: -237, z: 33,
    baseY: 0, width: 15, depth: 12, height: 5.6, color: 0x9db9ad, accentColor: 0xe5aa61 },
];

export function addTidelineBoardwalk(city: CityConfig): CityConfig {
  const hotelSite: Site = {
    id: hotel.id, district: DISTRICT, tierHint: 'exterior',
    nodes: {
      lookout: { x: -348, z: 21, baseY: roofY, yaw: 0 },
      parking_approach: { x: -255, z: 17, baseY: 0, yaw: -Math.PI / 2 },
      lower_yard: { x: -303, z: -10, baseY: 0, yaw: Math.PI },
    },
  };
  const roadReturn = 'tideline_hotel_exit';
  const descent = { x: -338, y: roofY, z: 4 };
  const terrace = { x: -338, y: roofY, z: bridge.z };
  return {
    ...city,
    districts: [...city.districts, {
      id: 'tideline_boardwalk', name: DISTRICT, zone: 'city', minX: -431, maxX: -237, minZ: -35, maxZ: 72, color: '#46aeab',
    }],
    roads: [...city.roads,
      { id: 'tideline_parkway', name: 'Tideline Parkway', x: -305, z: 48, width: 230, depth: 12, orientation: 'ew' },
      { id: 'tideline_marina_way', name: 'Marina Way', x: -376, z: 10, width: 11, depth: 76, orientation: 'ns' },
      { id: 'tideline_service_lane', name: 'Hotel Service Lane', x: -315, z: -28, width: 122, depth: 10, orientation: 'ew' },
      { id: 'tideline_parking_drive', name: 'Boardwalk Parking Drive', x: -255, z: 10, width: 10, depth: 76, orientation: 'ns' },
    ],
    roadGraph: [
      ...city.roadGraph.map((node) => node.id === 'n_ww' ? { ...node, neighbors: [...node.neighbors, 'tideline_east'] } : node),
      { id: 'tideline_east', x: -255, z: 48, zone: 'city', neighbors: ['n_ww', 'tideline_marina', 'tideline_service_east'] },
      { id: 'tideline_marina', x: -376, z: 48, zone: 'city', neighbors: ['tideline_east', 'tideline_service_west'] },
      { id: 'tideline_service_west', x: -376, z: -28, zone: 'city', neighbors: ['tideline_marina', roadReturn] },
      { id: roadReturn, x: -338, z: -28, zone: 'city', neighbors: ['tideline_service_west', 'tideline_service_east'] },
      { id: 'tideline_service_east', x: -255, z: -28, zone: 'city', neighbors: [roadReturn, 'tideline_east'] },
    ],
    buildings: [...city.buildings, ...buildings],
    sites: [...city.sites, hotelSite, ...buildings.filter(({ id }) => id !== hotel.id)
      .map(({ id, district }): Site => ({ id, district, tierHint: 'exterior', nodes: {} }))],
    decks: [...city.decks, garage,
      { id: 'tideline_promenade', label: 'Harbor Promenade', x: -352, z: 61, topY: 0.12, thickness: 0.12, width: 132, depth: 10, color: 0xb8a286 },
      { id: 'tideline_recovery_apron', label: 'Lower service yard runout', x: -303, z: -9.5, topY: 0.025, thickness: 0.025, width: 18, depth: 25.5, color: 0x918f82, vehicleApron: true },
    ],
    bridges: [...city.bridges, bridge],
    ramps: [...city.ramps, ...ramps],
    pillars: [...city.pillars,
      { id: 'tideline_south_west_pier', x: -309.5, z: 27, baseY: 0, topY: 5.52, width: 1.15, depth: 1.15, color: 0x8c8e85 },
      { id: 'tideline_south_east_pier', x: -290.5, z: 27, baseY: 0, topY: 5.52, width: 1.15, depth: 1.15, color: 0x8c8e85 },
      { id: 'tideline_north_east_pier', x: -290.5, z: 7, baseY: 0, topY: 5.52, width: 1.15, depth: 1.15, color: 0x8c8e85 },
    ],
    props: [...city.props,
      { id: 'tideline_roof_bench', kind: 'table', x: -348, z: 23, baseY: roofY, width: 3.8, depth: 0.7, height: 0.62, yaw: 0, color: 0x9d6541, solid: true },
      { id: 'tideline_roof_parasol_west', kind: 'parasol', x: -349.5, z: 24.8, baseY: roofY, width: 0.16, depth: 0.16, height: 2.5, yaw: 0, color: 0xbe8262, solid: true },
      { id: 'tideline_roof_parasol_east', kind: 'parasol', x: -341.3, z: 25.5, baseY: roofY, width: 0.16, depth: 0.16, height: 2.5, yaw: 0, color: 0x559a95, solid: true },
      { id: 'tideline_roof_picnic_table', kind: 'table', x: -343.3, z: 24.8, baseY: roofY, width: 2.5, depth: 1.3, height: 0.9, yaw: 0, color: 0xa67c58, solid: true },
      { id: 'tideline_roof_hedge', kind: 'planter', x: -347, z: 27, baseY: roofY, width: 8, depth: 1.25, height: 1, yaw: 0, color: 0xa78169, solid: true },
      { id: 'tideline_roof_rail', kind: 'partition', x: -334, z: 29.7, baseY: roofY, width: 34, depth: 0.24, height: 0.9, yaw: 0, color: 0x596f70, solid: true },
      { id: 'tideline_promenade_planter', kind: 'planter', x: -371, z: 63, baseY: 0.12, width: 4.2, depth: 1.25, height: 1.05, yaw: 0, color: 0x907363, solid: true },
      { id: 'tideline_promenade_tree', kind: 'tree', x: -340, z: 64, baseY: 0.12, width: 0.63, depth: 0.63, height: 5.4, yaw: 0, color: 0x577458, solid: true },
      { id: 'tideline_promenade_seat', kind: 'table', x: -348, z: 63.4, baseY: 0.12, width: 3.4, depth: 0.65, height: 0.58, yaw: 0, color: 0x936b52, solid: true },
      { id: 'tideline_recovery_bollard_west', kind: 'bollard', x: -311.1, z: -18.2, baseY: 0.025, width: 0.35, depth: 0.35, height: 0.85, yaw: 0, color: 0xd9ac52, solid: true },
      { id: 'tideline_recovery_bollard_east', kind: 'bollard', x: -294.9, z: -18.2, baseY: 0.025, width: 0.35, depth: 0.35, height: 0.85, yaw: 0, color: 0xd9ac52, solid: true },
    ],
    gpsExits: {
      ...city.gpsExits,
      [garage.id]: { roadNodeId: roadReturn, via: [{ x: -306, y: roofY, z: bridge.z }, terrace, descent] },
      [bridge.id]: { roadNodeId: roadReturn, via: [terrace, descent] },
      [hotel.id]: { roadNodeId: roadReturn, via: [descent] },
      tideline_roof_return: { roadNodeId: roadReturn, via: [] },
    },
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'PARKING', sublabel: 'HOTEL ROOF VIA BRIDGE', pos: { x: -263, y: 2.6, z: 21.8 }, baseY: 0, yaw: Math.PI / 2, width: 3.8, color: '#245353' },
      { label: 'HOTEL ROOF', sublabel: 'SERVICE BRIDGE AHEAD', pos: { x: -308, y: 7.8, z: 22.8 }, baseY: roofY, yaw: Math.PI / 2, width: 3.7, color: '#245353' },
      { label: 'BACK LANE', sublabel: 'ROOF EXIT', pos: { x: -333, y: 7.7, z: 5.2 }, baseY: roofY, yaw: 0, width: 3.5, color: '#245353' },
      { label: 'TIDELINE TERRACE', sublabel: 'HARBOR OVERLOOK', pos: { x: -344, y: 7.7, z: 27.6 }, baseY: roofY, yaw: Math.PI, width: 5, color: '#624735' },
      { label: 'SERVICE LANE', sublabel: 'EXIT AHEAD', pos: { x: -297.5, y: 2.55, z: -19.8 }, baseY: 0.025, yaw: 0, width: 3.8, color: '#5c492b' },
    ],
  };
}
