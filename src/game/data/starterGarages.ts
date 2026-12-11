import type { BuildingDef, CityConfig } from './types';
import type { Site } from './sites';

const BAY_COUNT = 8;
const BAY_PITCH = 21;
const ACCENTS = [0x10b981, 0x3b82f6, 0xf59e0b, 0xef4444, 0x8f9c57, 0x527f82, 0xb6779b, 0xc1834a];

export function starterBayPlacementIds(bayIndex: number) {
  const prefix = `starter_bay_${bayIndex}`;
  return { entry: `${prefix}_entry`, parking: `${prefix}_parking`, returnWalkway: `${prefix}_return` };
}

export function addStarterGarages(city: CityConfig): CityConfig {
  const template = city.buildings.find((building) => building.id === city.placements.hideout.siteId)!;
  const garages: BuildingDef[] = Array.from({ length: BAY_COUNT }, (_, index) => ({
    ...template,
    id: `bldg_hideout_bay${index + 1}`,
    name: `Outskirts Hideout — Bay ${index + 1}`,
    x: template.x + index * BAY_PITCH,
    width: index === 0 ? template.width : 18,
    accentColor: ACCENTS[index],
    garageBayNumber: index + 1,
    interior: { ...template.interior!, label: `BAY ${index + 1} — HIDEOUT & RACKS` },
  }));
  const entryZ = template.z - template.depth / 2;
  const highway = city.roadGraph.find((node) => node.id === 'n_oc')!;
  const garageSites: Site[] = garages.map(({ id, district, x }) => ({
    id, district, tierHint: 'full_interior',
    nodes: {
      front_entry: { x, baseY: 0, z: entryZ, yaw: 0, approach: { roadNodeId: highway.id, via: [{ x, y: 0, z: highway.z }] } },
      return_parking: { x, baseY: 0, z: entryZ - 8, yaw: Math.PI },
      return_walkway: { x, baseY: 0, z: entryZ + 4, yaw: 0 },
      starter_parking: { x, baseY: 0, z: entryZ - 6, yaw: Math.PI },
      parking: { x, baseY: 0, z: entryZ - 8, yaw: Math.PI },
    },
  }));
  const placements = { ...city.placements };
  const garageBays = garageSites.map((site, index) => {
    const bayIndex = index + 1;
    const ids = starterBayPlacementIds(bayIndex);
    placements[ids.entry] = { siteId: site.id, nodeId: 'front_entry' };
    placements[ids.parking] = { siteId: site.id, nodeId: 'return_parking' };
    placements[ids.returnWalkway] = { siteId: site.id, nodeId: 'return_walkway' };
    const { x, z, yaw } = site.nodes.return_parking;
    return { bayIndex, x, z, yaw };
  });
  const ids = new Set(garages.map(({ id }) => id));
  return {
    ...city,
    buildings: [...city.buildings.filter(({ id }) => !ids.has(id)), ...garages],
    sites: [...city.sites.filter(({ id }) => !ids.has(id)), ...garageSites],
    placements,
    garageBays,
    decks: [...city.decks, ...garages.map(({ id, x, width }) => ({
      id: `${id}_apron`, label: 'Garage Apron', x, z: entryZ - 6,
      width, depth: 12, topY: 0.02, thickness: 0.02, color: 0x9b9181, vehicleApron: true,
    }))],
  };
}
