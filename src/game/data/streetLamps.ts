import { sampleHeightfield } from './terrain';
import type { CityConfig, RoadDef, Vec3 } from './types';

export function isInsideRoad(road: RoadDef, x: number, z: number, clearance = 0): boolean {
  if (road.shape === 'circle') return Math.hypot(x - road.x, z - road.z) <= road.width / 2 + clearance;
  return Math.abs(x - road.x) <= road.width / 2 + clearance &&
    Math.abs(z - road.z) <= road.depth / 2 + clearance;
}

export function overlapsVehicleSpace(city: CityConfig, x: number, z: number, clearance: number): boolean {
  return city.roads.some((road) => isInsideRoad(road, x, z, clearance)) ||
    city.bridges.some((bridge) =>
      Math.abs(x - bridge.x) <= bridge.lengthX / 2 + clearance && Math.abs(z - bridge.z) <= bridge.widthZ / 2 + clearance
    ) ||
    city.decks.some((deck) => deck.vehicleApron &&
      Math.abs(x - deck.x) <= deck.width / 2 + clearance && Math.abs(z - deck.z) <= deck.depth / 2 + clearance
    );
}

/** A street lamp spot; `axis` is the direction its kerb runs (absent on a cul-de-sac ring) */
export type StreetLampSpot = Vec3 & { axis?: 'x' | 'z' };

export function findStreetLampPositions(city: CityConfig): StreetLampSpot[] {
  const lamps: StreetLampSpot[] = [];
  const reserved = city.props.filter(({ kind }) => kind === 'lamp');
  const spacing = 26;

  function addLamp(x: number, z: number, axis?: 'x' | 'z'): void {
    if (overlapsVehicleSpace(city, x, z, 0.65)) return;
    if (city.buildings.some((building) =>
      Math.abs(x - building.x) < building.width / 2 + 1 && Math.abs(z - building.z) < building.depth / 2 + 1
    )) return;
    if (lamps.some((lamp) => Math.hypot(x - lamp.x, z - lamp.z) < 5) ||
      reserved.some((lamp) => Math.hypot(x - lamp.x, z - lamp.z) < 5)) return;
    const ground = city.terrain && sampleHeightfield(city.terrain, x, z);
    if (city.terrain ? !ground || ground.y < city.waterY : z > city.canalMinZ && z < city.canalMaxZ) return;
    lamps.push({ x, y: ground?.y ?? 0, z, axis });
  }

  for (const road of city.roads) {
    if (road.surface === 'dirt' || city.landingStrips?.some((strip) => strip.id === road.id)) continue;
    if (road.shape === 'circle') {
      const radius = road.width / 2 + 1.25;
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        addLamp(road.x + radius * Math.cos(angle), road.z + radius * Math.sin(angle));
      }
      continue;
    }
    const northSouth = road.orientation === 'ns';
    const length = northSouth ? road.depth : road.width;
    const halfWidth = (northSouth ? road.width : road.depth) / 2;
    for (const side of [-1, 1]) {
      for (let along = -length / 2 + 8 + (side > 0 ? spacing / 2 : 0); along < length / 2 - 4; along += spacing) {
        const offset = side * (halfWidth + 1.25);
        addLamp(road.x + (northSouth ? offset : along), road.z + (northSouth ? along : offset), northSouth ? 'z' : 'x');
      }
    }
  }
  return lamps;
}
