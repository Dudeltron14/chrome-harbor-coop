import { PLACEMENTS, type Placement } from './placements';

interface SiteNode {
  x: number;
  baseY: number;
  z: number;
  yaw: number;
  approach?: {
    roadNodeId: string;
    via: { x: number; y: number; z: number }[];
  };
}

export interface Site {
  id: string;
  district: string;
  tierHint: 'exterior' | 'quick_stop' | 'full_interior';
  nodes: Record<string, SiteNode>;
}

export const SITES: Site[] = [
  {
    id: 'bldg_fence',
    district: 'Chrome Alley',
    tierHint: 'quick_stop',
    nodes: {
      back_room: { x: -28, baseY: 0, z: -14, yaw: 0 },
      front_entry: {
        x: -37, baseY: 0, z: -14, yaw: Math.PI / 2,
        approach: { roadNodeId: 'n_mc', via: [{ x: -40, y: 0, z: -44 }, { x: -40, y: 0, z: -14 }] },
      },
    },
  },
  {
    id: 'west_harbor_ave',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      patrol_start: { x: -120, baseY: 0, z: 24, yaw: Math.PI },
      precinct_return: { x: -120, baseY: 0, z: -6, yaw: 0 },
      towncar_start: { x: -120, baseY: 0, z: -12, yaw: Math.PI / 2 },
    },
  },
  {
    id: 'bldg_police_hq',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      // the front desk faces West Harbor Ave; the lot is the strip between the precinct and the road
      impound_counter: { x: -145, baseY: 0, z: 2, yaw: Math.PI / 2 },
      impound_lot: { x: -137, baseY: 0, z: -12, yaw: 0 },
    },
  },
  {
    id: 'bldg_hideout_bay1',
    district: 'Outskirts Settlement',
    tierHint: 'full_interior',
    nodes: {
      starter_parking: { x: -54, baseY: 0, z: 136, yaw: Math.PI },
      return_parking: { x: -54, baseY: 0, z: 134, yaw: Math.PI },
      return_walkway: { x: -54, baseY: 0, z: 146, yaw: 0 },
      front_entry: {
        x: -54, baseY: 0, z: 142, yaw: 0,
        approach: { roadNodeId: 'n_oc', via: [{ x: -54, y: 0, z: 124 }] },
      },
    },
  },
  {
    id: 'bldg_hideout_bay2',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: { parking: { x: -18, baseY: 0, z: 134, yaw: Math.PI, approach: { roadNodeId: 'n_oc', via: [{ x: -18, y: 0, z: 124 }] } } },
  },
  {
    id: 'bldg_hideout_bay3',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: { parking: { x: 18, baseY: 0, z: 134, yaw: Math.PI, approach: { roadNodeId: 'n_oc', via: [{ x: 18, y: 0, z: 124 }] } } },
  },
  {
    id: 'bldg_hideout_bay4',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: { parking: { x: 54, baseY: 0, z: 134, yaw: Math.PI, approach: { roadNodeId: 'n_oc', via: [{ x: 54, y: 0, z: 124 }] } } },
  },
  {
    id: 'outskirts_freight_yard',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: {
      pickup: { x: 136, baseY: 0, z: 144, yaw: 0 },
      truck_parking: { x: 136, baseY: 0, z: 136, yaw: Math.PI },
      fleet_start: { x: 120, baseY: 0, z: 124, yaw: 0 },
    },
  },
  {
    id: 'east_industrial_ave',
    district: 'Industrial & Lab Yard',
    tierHint: 'exterior',
    nodes: {
      interceptor_start: { x: 120, baseY: 0, z: -72, yaw: 0 },
      patrol_start: { x: 120, baseY: 0, z: 24, yaw: Math.PI },
      freight_turnaround: { x: 120, baseY: 0, z: 12, yaw: 0 },
    },
  },
  {
    id: 'chrome_blvd',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      sedan_start: { x: 0, baseY: 0, z: -16, yaw: Math.PI },
    },
  },
  {
    id: 'credit_plaza',
    district: 'Harbor Credit Row',
    tierHint: 'exterior',
    nodes: {
      street_parking: { x: -14, baseY: 0, z: -102, yaw: Math.PI / 2 },
      cab_stand: { x: -14, baseY: 0, z: -76, yaw: 0 },
    },
  },
  {
    id: 'commercial_alley',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      coupe_parking: { x: -100, baseY: 0, z: 36, yaw: 0 },
    },
  },
  {
    id: 'garage_ground',
    district: 'Scrapyard & Auto District',
    tierHint: 'exterior',
    nodes: {
      sedan_parking: { x: 38, baseY: 0, z: -68, yaw: Math.PI },
      /** Street outside the ground-floor entrance, lined up with the ramp to deck 1 (review drives, #30) */
      drive_in: { x: 26, baseY: 0, z: -46, yaw: Math.PI },
    },
  },
  {
    id: 'east_freight_depot',
    district: 'Industrial & Lab Yard',
    tierHint: 'exterior',
    nodes: {
      loading_dock: { x: 144, baseY: 0, z: 12, yaw: 0 },
    },
  },
  {
    id: 'waterfront_cargo_apron',
    district: 'Neon Pier Docks',
    tierHint: 'exterior',
    nodes: {
      dropoff: { x: -76, baseY: 0, z: 64, yaw: 0 },
    },
  },
  {
    id: 'rustvale_chop_shop',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: {
      dropoff: { x: -136, baseY: 0, z: 144, yaw: 0 },
    },
  },
  {
    id: 'city_hall',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: {
      recycling: { x: -92, baseY: 0, z: 112, yaw: 0 },
    },
  },
  {
    id: 'outskirts_cab_stand',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: {
      cab_stand: { x: 14, baseY: 0, z: 114, yaw: 0 },
    },
  },
  {
    id: 'harbor_ferry_terminal',
    district: 'Neon Pier Docks',
    tierHint: 'exterior',
    nodes: {
      cab_stand: { x: 24, baseY: 0, z: 62, yaw: 0 },
    },
  },
  {
    id: 'chrome_alley_plaza',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      cab_stand: { x: -14, baseY: 0, z: 6, yaw: 0 },
    },
  },
  {
    id: 'garage_rooftop',
    district: 'Scrapyard & Auto District',
    tierHint: 'exterior',
    nodes: {
      stash: { x: 63, baseY: 8.0, z: -92, yaw: 0 },
    },
  },
  {
    id: 'credit_mezzanine',
    district: 'Harbor Credit Row',
    tierHint: 'exterior',
    nodes: {
      stash: { x: -32, baseY: 4.2, z: -66, yaw: 0 },
    },
  },
  {
    id: 'bldg_alley_west',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      breach: { x: -51, baseY: 0, z: 14, yaw: 0 },
    },
  },
  {
    id: 'bldg_front_pawn',
    district: 'Chrome Alley',
    tierHint: 'quick_stop',
    nodes: {
      shakedown: { x: -76, baseY: 0, z: 14, yaw: 0 },
      counter: { x: -76, baseY: 0, z: 22, yaw: 0 },
    },
  },
  {
    id: 'bldg_synchem_lab',
    district: 'Industrial & Lab Yard',
    tierHint: 'full_interior',
    nodes: {
      vault: { x: 92, baseY: 0, z: 14, yaw: 0 },
      front_entry: {
        x: 81, baseY: 0, z: 14, yaw: Math.PI / 2,
        approach: { roadNodeId: 'n_me', via: [{ x: 78, y: 0, z: -44 }, { x: 78, y: 0, z: 14 }] },
      },
    },
  },
  {
    id: 'bldg_clearing_bank',
    district: 'Harbor Credit Row',
    tierHint: 'full_interior',
    nodes: {
      vault: { x: -82, baseY: 0, z: -68, yaw: 0 },
      front_entry: {
        x: -82, baseY: 0, z: -57, yaw: Math.PI,
        approach: { roadNodeId: 'n_mw', via: [{ x: -82, y: 0, z: -44 }] },
      },
    },
  },
  {
    id: 'bldg_front_laundromat',
    district: 'Chrome Alley',
    tierHint: 'quick_stop',
    nodes: {
      counter: { x: -76, baseY: 0, z: -16, yaw: 0 },
      front_entry: {
        x: -79, baseY: 0, z: -16, yaw: -Math.PI / 2,
        approach: { roadNodeId: 'n_mw', via: [{ x: -75, y: 0, z: -44 }, { x: -75, y: 0, z: -16 }] },
      },
    },
  },
  {
    id: 'bldg_front_respray',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: {
      service_bay: { x: -26, baseY: 0, z: 34, yaw: 0 },
    },
  },
  {
    id: 'litter_waterfront',
    district: 'Neon Pier Docks',
    tierHint: 'exterior',
    nodes: { pickup: { x: -16, baseY: 0.2, z: 42, yaw: 0 } },
  },
  {
    id: 'litter_chrome_alley',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: { pickup: { x: -42, baseY: 0.2, z: 18, yaw: 0 } },
  },
  {
    id: 'litter_industrial',
    district: 'Industrial & Lab Yard',
    tierHint: 'exterior',
    nodes: { pickup: { x: 18, baseY: 0.2, z: -38, yaw: 0 } },
  },
  {
    id: 'litter_outskirts_west',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: { pickup: { x: -64, baseY: 0.2, z: 116, yaw: 0 } },
  },
  {
    id: 'litter_outskirts_east',
    district: 'Outskirts Settlement',
    tierHint: 'exterior',
    nodes: { pickup: { x: 34, baseY: 0.2, z: 118, yaw: 0 } },
  },
  {
    id: 'litter_credit_plaza',
    district: 'Harbor Credit Row',
    tierHint: 'exterior',
    nodes: { pickup: { x: -11, baseY: 0.2, z: -76, yaw: 0 } },
  },
  {
    id: 'litter_chrome_plaza',
    district: 'Chrome Alley',
    tierHint: 'exterior',
    nodes: { pickup: { x: -11, baseY: 0.2, z: 6, yaw: 0 } },
  },
  {
    id: 'litter_ferry_terminal',
    district: 'Neon Pier Docks',
    tierHint: 'exterior',
    nodes: { pickup: { x: 27, baseY: 0.2, z: 62, yaw: 0 } },
  },
];

export function findPlacement(sites: readonly Site[], placement: Placement) {
  const site = sites.find(({ id }) => id === placement.siteId);
  const node = site && Object.hasOwn(site.nodes, placement.nodeId) ? site.nodes[placement.nodeId] : undefined;
  return site && node ? { site, node } : undefined;
}

export function resolvePlacement(feature: keyof typeof PLACEMENTS) {
  const placement = PLACEMENTS[feature];
  const resolved = findPlacement(SITES, placement);
  if (!resolved) {
    throw new Error(`Placement ${feature} references missing Site/node ${placement.siteId}/${placement.nodeId}`);
  }
  return resolved;
}

export function resolvePlacementPosition(feature: keyof typeof PLACEMENTS) {
  const { x, baseY, z } = resolvePlacement(feature).node;
  return { x, baseY, z };
}

export function resolvePlacementVec3(feature: keyof typeof PLACEMENTS) {
  const { x, baseY, z } = resolvePlacement(feature).node;
  return { x, y: baseY, z };
}

/** Resolve a gameplay feature against the map that is actually running, not the default Sites. */
export function resolveCityPlacementVec3(city: { sites: readonly Site[]; placements: Record<string, Placement> }, feature: string) {
  const placement = city.placements[feature];
  const resolved = placement && findPlacement(city.sites, placement);
  if (!resolved) {
    throw new Error(`Placement ${feature} is missing or references a missing Site/node in this city`);
  }
  const { x, baseY, z } = resolved.node;
  return { x, y: baseY, z };
}
