import type { Site } from './sites';
import type { CityConfig } from './types';

const stops = [
  { id: 'foundry', label: 'Foundry service bay', district: 'Old Town', x: -297, z: -65, yaw: 0,
    roadNodeId: 'old_town_foundry_exit', roadZ: -44 },
  { id: 'exchange', label: 'Telegraph service bay', district: 'North Exchange', x: 150, z: -232, yaw: 0,
    roadNodeId: 'exchange_coast_junction', roadZ: -224 },
  { id: 'tideline', label: 'Tideline service bay', district: 'Tideline Boardwalk', x: -278, z: 34, yaw: 0,
    roadNodeId: 'tideline_east', roadZ: 48 },
] as const;
const apronHeight = 0.06;

export function addCashOutSites(city: CityConfig): CityConfig {
  const placements = { ...city.placements };
  const parkingSites = stops.map(({ id, district, x, z, yaw, roadNodeId, roadZ }): Site => {
    const siteId = `fence_van_${id}`;
    placements[`fence_van_stop_${id}`] = { siteId, nodeId: 'parking' };
    return {
      id: siteId,
      district,
      tierHint: 'exterior',
      nodes: {
        parking: { x, z, yaw, baseY: apronHeight, approach: { roadNodeId, via: [{ x, y: 0, z: roadZ }] } },
      },
    };
  });
  return {
    ...city,
    placements,
    sites: [
      ...city.sites.map((site) => site.id === 'port_buyer_berth' ? {
        ...site,
        nodes: {
          ...site.nodes,
          guard_post: { x: 320, z: 65, baseY: 0.4, yaw: 0 },
          searchlight_mount: { x: 361, z: 69, baseY: 0.4, yaw: 0 },
          patrol_west: { x: 311, z: 90, baseY: city.waterY, yaw: Math.PI / 2 },
          patrol_east: { x: 370, z: 90, baseY: city.waterY, yaw: -Math.PI / 2 },
        },
      } : site),
      ...parkingSites,
    ],
    decks: [...city.decks, ...stops.map(({ id, label, x, z }) => ({
      id: `fence_van_${id}_apron`, label, x, z, width: 7, depth: 10,
      topY: apronHeight, thickness: apronHeight, color: 0xa89981, vehicleApron: true,
    }))],
  };
}
