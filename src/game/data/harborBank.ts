import type { CityConfig, DeckSlabDef, PropDef, RampDef } from './types';

const BANK_ID = 'bldg_clearing_bank';
const stairStyle = { category: 'return', width: 3.6, length: 24, approachClearance: 3.2,
  color: 0x778184, stripeColor: 0xc3ad79, launchImpulse: 1, solidBase: false, stairs: true } as const;
const stairs: RampDef[] = [
  { ...stairStyle, id: 'bank_stair_lower', name: 'Bank Service Stair', x: -64, z: -68,
    baseY: 0, topY: 7, dirX: 0, dirZ: -1, landingTargetId: 'bank_stair_landing' },
  { ...stairStyle, id: 'bank_stair_upper', name: 'Bank Roof Stair', x: -56, z: -68,
    baseY: 7, topY: 14, dirX: 0, dirZ: 1, landingTargetId: 'bank_roof_walk' },
];
const landings: DeckSlabDef[] = [
  { id: 'bank_stair_landing', label: 'Bank Stair Landing', x: -60, z: -82.15, width: 13, depth: 4.5,
    thickness: 0.25, topY: 7, color: 0x858784 },
  { id: 'bank_roof_walk', label: 'Bank Roof Walk', x: -70, z: -54.5, width: 32, depth: 3,
    thickness: 0.35, topY: 14, color: 0x858784 },
  { id: 'bank_roof_threshold', label: 'Bank Roof Threshold', x: -84, z: -56.5, width: 4, depth: 1.15,
    thickness: 0.35, topY: 14, color: 0x858784 },
];
const roofDecks: DeckSlabDef[] = [
  { id: 'bank_roof_main', label: 'Bank Roof', x: -85, z: -66, width: 18, depth: 18, thickness: 0.55, topY: 14, color: 0x777e7a },
  { id: 'bank_roof_east', label: 'Bank Roof Edge', x: -71, z: -66, width: 2, depth: 18, thickness: 0.55, topY: 14, color: 0x777e7a },
  { id: 'bank_roof_hatch_north', label: 'Bank Roof North', x: -74, z: -73.7, width: 4, depth: 2.6, thickness: 0.55, topY: 14, color: 0x777e7a },
  { id: 'bank_roof_hatch_south', label: 'Bank Roof South', x: -74, z: -62.5, width: 4, depth: 11, thickness: 0.55, topY: 14, color: 0x777e7a },
];
const hatchLandings: DeckSlabDef[] = [10.5, 7, 3.5].map((topY, index) => ({
  id: `bank_hatch_landing_${index + 1}`, label: 'Bank Maintenance Hatch Landing', x: -74,
  z: index % 2 === 0 ? -69.1 : -71.3, width: 4, depth: 2.2, thickness: 0.22, topY, color: 0x616e70,
}));
const furniture = ([
  { id: 'bank_teller_counter', kind: 'counter', x: -88, z: -63, width: 5.6, depth: 1.3, height: 1.2, color: 0x6e4b37 },
  { id: 'bank_service_counter', kind: 'counter', x: -76, z: -62.8, width: 4.6, depth: 1.25, height: 1.15, color: 0x734e3b },
  { id: 'bank_lobby_bench_west', kind: 'table', x: -91.5, z: -59.6, width: 3.6, depth: 0.85, height: 0.55, color: 0x44645b },
  { id: 'bank_lobby_bench_east', kind: 'table', x: -73, z: -59.2, width: 3.5, depth: 0.78, height: 0.55, color: 0x44645b },
  { id: 'bank_security_wall_west', kind: 'partition', x: -89.25, z: -67.4, width: 8.5, depth: 0.38, height: 3.6, color: 0x8c887a },
  { id: 'bank_security_wall_east', kind: 'partition', x: -74.75, z: -67.4, width: 8.5, depth: 0.38, height: 3.6, color: 0x8c887a },
  { id: 'bank_security_desk', kind: 'table', x: -89, z: -71.1, width: 4.2, depth: 1.3, height: 1.1, color: 0x605040 },
  { id: 'bank_record_cabinets', kind: 'partition', x: -91.8, z: -73.8, width: 3, depth: 0.75, height: 2.15, color: 0x69776e },
  { id: 'bank_vault_blast_wall', kind: 'partition', x: -76, z: -72.7, width: 7.2, depth: 0.5, height: 4, color: 0x536064 },
] satisfies Omit<PropDef, 'baseY' | 'yaw' | 'solid'>[]).map((prop): PropDef => ({ ...prop, baseY: 0, yaw: 0, solid: true }));
const roofPath = [
  { x: -85, y: 14, z: -54.8 }, { x: -56, y: 14, z: -54.8 }, { x: -56, y: 14, z: -56 },
  { x: -56, y: 7, z: -80 }, { x: -56, y: 7, z: -81 }, { x: -64, y: 7, z: -81 },
  { x: -64, y: 7, z: -80 }, { x: -64, y: 0, z: -56 }, { x: -64, y: 0, z: -55 },
];

export function addHarborBank(city: CityConfig): CityConfig {
  return {
    ...city,
    buildings: city.buildings.map((building) => building.id === BANK_ID && building.interior ? {
      ...building,
      interior: { ...building.interior, detailedBank: true, additionalDoorSides: ['west', 'north'] },
    } : building),
    sites: city.sites.map((site) => site.id === BANK_ID ? {
      ...site,
      nodes: {
        ...site.nodes,
        counter: { x: -87.8, z: -61, baseY: 0, yaw: Math.PI },
        side_entry: { x: -94, z: -66, baseY: 0, yaw: Math.PI / 2,
          approach: { roadNodeId: 'n_mw', via: [{ x: -99, y: 0, z: -44 }, { x: -99, y: 0, z: -66 }] } },
        back_entry: { x: -82, z: -75, baseY: 0, yaw: 0,
          approach: { roadNodeId: 'n_mw', via: [{ x: -99, y: 0, z: -44 }, { x: -99, y: 0, z: -80 }, { x: -82, y: 0, z: -80 }] } },
        roof_access: { x: -85, z: -58, baseY: 14, yaw: Math.PI,
          approach: { roadNodeId: 'n_mw', via: [{ x: -64, y: 0, z: -44 }, ...[...roofPath].reverse()] } },
        roof_entry: { x: -77.3, z: -69, baseY: 14, yaw: Math.PI / 2,
          approach: { roadNodeId: 'n_mw', via: [
            { x: -64, y: 0, z: -44 }, ...[...roofPath].reverse(),
            { x: -85, y: 14, z: -58 }, { x: -77.3, y: 14, z: -58 },
          ] } },
        security_office: { x: -89, z: -69.4, baseY: 0, yaw: Math.PI },
      },
    } : site),
    placements: { ...city.placements, bank_counter: { siteId: BANK_ID, nodeId: 'counter' }, bank_roof_entry: { siteId: BANK_ID, nodeId: 'roof_entry' } },
    ramps: [...city.ramps, ...stairs],
    decks: [...city.decks, ...landings, ...roofDecks, ...hatchLandings],
    props: [...city.props, ...furniture],
    pillars: [...city.pillars,
      { id: 'bank_landing_column', x: -60, z: -82.7, baseY: 0, topY: 6.75, depth: 0.85, width: 0.85, color: 0x6b7775 },
      { id: 'bank_walk_column_east', x: -58.5, z: -55.3, baseY: 0, topY: 13.65, depth: 0.8, width: 0.8, color: 0x6b7775 },
      { id: 'bank_walk_column_west', x: -72, z: -55.3, baseY: 0, topY: 13.65, depth: 0.8, width: 0.8, color: 0x6b7775 },
    ],
    wayfindingSigns: [...(city.wayfindingSigns ?? []),
      { label: 'BANK SERVICE STAIR', sublabel: 'ROOF ACCESS', pos: { x: -61, y: 2.7, z: -53 }, baseY: 0,
        width: 3.7, yaw: 0, color: '#3b5149' },
    ],
    gpsExits: {
      ...city.gpsExits,
      ...Object.fromEntries([...roofDecks, ...landings.slice(1)].map(({ id }) => [id, {
        roadNodeId: 'n_mw', via: [...roofPath, { x: -64, y: 0, z: -44 }],
      }])),
    },
  };
}
