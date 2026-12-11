import type { BuildingDef, CityConfig, DoorSide, RampDef, Vec3 } from '../data/types';
import { sampleHeightfield } from '../data/terrain';

export interface SurfaceHit {
  y: number;
  normal: Vec3;
  surfaceId: string;
  isRamp: boolean;
  isWater: boolean;
  ramp?: RampDef;
}

export interface SolidBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isBarricade?: boolean;
  bridgeId?: string;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function dist3D(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function isInOutskirts(city: CityConfig, z: number): boolean {
  return z >= city.canalMaxZ;
}

export function isOverCanalWater(city: CityConfig, x: number, z: number): boolean {
  if (z <= city.canalMinZ || z >= city.canalMaxZ) return false;
  for (const br of city.bridges) {
    if (br.kind !== 'city_exit') continue;
    if (Math.abs(x - br.x) <= br.lengthX * 0.5 && Math.abs(z - br.z) <= br.widthZ * 0.5) {
      return false;
    }
  }
  return true;
}

export function getContainingInteriorBuilding(city: CityConfig, pos: Vec3): BuildingDef | null {
  for (const b of city.buildings) {
    if (!b.interior) continue;
    const hw = b.width * 0.5 - b.interior.wallThickness * 0.5;
    const hd = b.depth * 0.5 - b.interior.wallThickness * 0.5;
    if (
      pos.x >= b.x - hw &&
      pos.x <= b.x + hw &&
      pos.z >= b.z - hd &&
      pos.z <= b.z + hd &&
      pos.y >= b.baseY - 0.2 &&
      pos.y < b.baseY + b.height - 0.5
    ) {
      return b;
    }
  }
  return null;
}

export function getDistrictAt(city: CityConfig, x: number, z: number): string {
  for (const d of city.districts) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return d.name;
    }
  }
  if (z > city.canalMinZ && z < city.canalMaxZ) return 'HARBOR CANAL';
  return z >= city.canalMaxZ ? 'OUTSKIRTS TERRITORY' : 'HARBOR CITY';
}

/**
 * Exact elevation & normal on a ramp if (x, z) lies inside its footprint.
 */
export function sampleRampSurface(ramp: RampDef, x: number, z: number): { y: number; t: number; normal: Vec3 } | null {
  const dx = x - ramp.x;
  const dz = z - ramp.z;
  const along = dx * ramp.dirX + dz * ramp.dirZ;
  const perpX = -ramp.dirZ;
  const perpZ = ramp.dirX;
  const across = dx * perpX + dz * perpZ;

  const halfL = ramp.length * 0.5;
  const halfW = ramp.width * 0.5;

  if (along < -halfL - 0.15 || along > halfL + 0.15 || Math.abs(across) > halfW + 0.05) {
    return null;
  }

  const t = clamp((along + halfL) / ramp.length, 0, 1);
  const y = ramp.baseY + (ramp.topY - ramp.baseY) * t;
  const slope = (ramp.topY - ramp.baseY) / ramp.length;
  const nx = -ramp.dirX * slope;
  const ny = 1;
  const nz = -ramp.dirZ * slope;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  return {
    y,
    t,
    normal: { x: nx * invLen, y: ny * invLen, z: nz * invLen },
  };
}

/**
 * Queries highest valid support surface at (x, z) reachable from currentY.
 * Properly returns harbor water elevation when over the canal off-bridge.
 */
export function querySupportSurface(city: CityConfig, x: number, z: number, currentY: number): SurfaceHit {
  const ground = city.terrain && sampleHeightfield(city.terrain, x, z);
  const overWater = city.terrain ? !ground || ground.y < city.waterY : isOverCanalWater(city, x, z);
  let best: SurfaceHit = {
    y: overWater ? city.waterY : (ground?.y ?? 0),
    normal: overWater ? { x: 0, y: 1, z: 0 } : (ground?.normal ?? { x: 0, y: 1, z: 0 }),
    surfaceId: overWater ? 'canal_water' : 'ground',
    isRamp: false,
    isWater: overWater,
  };

  const maxStepUp = 1.25;

  // Driveable building roofs
  for (const b of city.buildings) {
    if (!b.roofDriveable) continue;
    const hw = b.width * 0.5;
    const hd = b.depth * 0.5;
    if (x >= b.x - hw && x <= b.x + hw && z >= b.z - hd && z <= b.z + hd) {
      const topY = b.baseY + b.height;
      if (topY <= currentY + maxStepUp && topY > best.y) {
        best = { y: topY, normal: { x: 0, y: 1, z: 0 }, surfaceId: b.id, isRamp: false, isWater: false };
      }
    }
  }

  // Garage decks
  for (const d of city.decks) {
    const hw = d.width * 0.5;
    const hd = d.depth * 0.5;
    if (x >= d.x - hw && x <= d.x + hw && z >= d.z - hd && z <= d.z + hd) {
      if (d.topY <= currentY + maxStepUp && d.topY > best.y) {
        best = { y: d.topY, normal: { x: 0, y: 1, z: 0 }, surfaceId: d.id, isRamp: false, isWater: false };
      }
    }
  }

  // Service & City Exit bridges
  for (const br of city.bridges) {
    const hw = br.lengthX * 0.5;
    const hd = br.widthZ * 0.5;
    if (x >= br.x - hw && x <= br.x + hw && z >= br.z - hd && z <= br.z + hd) {
      if (br.topY <= currentY + maxStepUp && br.topY >= best.y) {
        best = { y: br.topY, normal: { x: 0, y: 1, z: 0 }, surfaceId: br.id, isRamp: false, isWater: false };
      }
    }
  }

  // Ramps
  for (const r of city.ramps) {
    const hit = sampleRampSurface(r, x, z);
    if (!hit) continue;
    if (hit.y <= currentY + maxStepUp && hit.y >= best.y - 0.12) {
      best = {
        y: hit.y,
        normal: hit.normal,
        surfaceId: r.id,
        isRamp: true,
        isWater: false,
        ramp: r,
      };
    }
  }

  return best;
}

/**
 * Emits hollow perimeter wall colliders with a clean doorway opening for walkable Hero Interiors.
 */
function pushHollowBuildingWalls(b: BuildingDef, boxes: SolidBox[]): void {
  const intr = b.interior!;
  const t = intr.wallThickness;
  const minX = b.x - b.width * 0.5;
  const maxX = b.x + b.width * 0.5;
  const minZ = b.z - b.depth * 0.5;
  const maxZ = b.z + b.depth * 0.5;
  const minY = b.baseY;
  const maxY = b.baseY + b.height;
  const openings = [intr.doorSide, intr.secondaryDoorSide, ...(intr.additionalDoorSides ?? [])];
  const off = (side: DoorSide) => intr.doorOffsets?.[side] ?? 0;
  const half = (side: DoorSide) => (intr.doorSizes?.[side]?.width ?? intr.doorWidth) * 0.5;

  // North wall (z = minZ..minZ+t)
  if (openings.includes('north')) {
    boxes.push({ id: `${b.id}_wn_l`, minX, maxX: b.x + off('north') - half('north'), minY, maxY, minZ, maxZ: minZ + t });
    boxes.push({ id: `${b.id}_wn_r`, minX: b.x + off('north') + half('north'), maxX, minY, maxY, minZ, maxZ: minZ + t });
  } else {
    boxes.push({ id: `${b.id}_wn`, minX, maxX, minY, maxY, minZ, maxZ: minZ + t });
  }

  // South wall (z = maxZ-t..maxZ)
  if (openings.includes('south')) {
    boxes.push({ id: `${b.id}_ws_l`, minX, maxX: b.x + off('south') - half('south'), minY, maxY, minZ: maxZ - t, maxZ });
    boxes.push({ id: `${b.id}_ws_r`, minX: b.x + off('south') + half('south'), maxX, minY, maxY, minZ: maxZ - t, maxZ });
  } else {
    boxes.push({ id: `${b.id}_ws`, minX, maxX, minY, maxY, minZ: maxZ - t, maxZ });
  }

  // West wall (x = minX..minX+t)
  if (openings.includes('west')) {
    boxes.push({ id: `${b.id}_ww_n`, minX, maxX: minX + t, minY, maxY, minZ, maxZ: b.z + off('west') - half('west') });
    boxes.push({ id: `${b.id}_ww_s`, minX, maxX: minX + t, minY, maxY, minZ: b.z + off('west') + half('west'), maxZ });
  } else {
    boxes.push({ id: `${b.id}_ww`, minX, maxX: minX + t, minY, maxY, minZ, maxZ });
  }

  // East wall (x = maxX-t..maxX)
  if (openings.includes('east')) {
    boxes.push({ id: `${b.id}_we_n`, minX: maxX - t, maxX, minY, maxY, minZ, maxZ: b.z + off('east') - half('east') });
    boxes.push({ id: `${b.id}_we_s`, minX: maxX - t, maxX, minY, maxY, minZ: b.z + off('east') + half('east'), maxZ });
  } else {
    boxes.push({ id: `${b.id}_we`, minX: maxX - t, maxX, minY, maxY, minZ, maxZ });
  }
}

export function buildSolidColliders(city: CityConfig): SolidBox[] {
  const boxes: SolidBox[] = [];

  for (const b of city.buildings) {
    if (b.interior) {
      pushHollowBuildingWalls(b, boxes);
    } else {
      boxes.push({
        id: b.id,
        minX: b.x - b.width * 0.5,
        maxX: b.x + b.width * 0.5,
        minY: b.baseY,
        maxY: b.baseY + b.height,
        minZ: b.z - b.depth * 0.5,
        maxZ: b.z + b.depth * 0.5,
      });
    }
  }

  for (const p of city.pillars) {
    boxes.push({
      id: p.id,
      minX: p.x - p.width * 0.5,
      maxX: p.x + p.width * 0.5,
      minY: p.baseY,
      maxY: p.topY,
      minZ: p.z - p.depth * 0.5,
      maxZ: p.z + p.depth * 0.5,
    });
  }

  for (const para of city.parapets) {
    boxes.push({
      id: para.id,
      minX: para.x - para.width * 0.5,
      maxX: para.x + para.width * 0.5,
      minY: para.baseY,
      maxY: para.baseY + para.height,
      minZ: para.z - para.depth * 0.5,
      maxZ: para.z + para.depth * 0.5,
    });
  }

  for (const br of city.bridges) {
    if (br.kind === 'service') {
      const railThick = 0.28;
      const railH = 0.95;
      boxes.push({
        id: `${br.id}_rail_n`,
        minX: br.x - br.lengthX * 0.5,
        maxX: br.x + br.lengthX * 0.5,
        minY: br.topY,
        maxY: br.topY + railH,
        minZ: br.z - br.widthZ * 0.5,
        maxZ: br.z - br.widthZ * 0.5 + railThick,
      });
      boxes.push({
        id: `${br.id}_rail_s`,
        minX: br.x - br.lengthX * 0.5,
        maxX: br.x + br.lengthX * 0.5,
        minY: br.topY,
        maxY: br.topY + railH,
        minZ: br.z + br.widthZ * 0.5 - railThick,
        maxZ: br.z + br.widthZ * 0.5,
      });
      for (const sx of br.stanchionXs) {
        boxes.push({
          id: `${br.id}_leg_${sx}_n`,
          minX: sx - 0.35,
          maxX: sx + 0.35,
          minY: br.groundY,
          maxY: br.topY - br.thickness,
          minZ: br.z - br.widthZ * 0.5 - 0.2,
          maxZ: br.z - br.widthZ * 0.5 + 0.5,
        });
        boxes.push({
          id: `${br.id}_leg_${sx}_s`,
          minX: sx - 0.35,
          maxX: sx + 0.35,
          minY: br.groundY,
          maxY: br.topY - br.thickness,
          minZ: br.z + br.widthZ * 0.5 - 0.5,
          maxZ: br.z + br.widthZ * 0.5 + 0.2,
        });
      }
    } else {
      // City Exit Bridge side jersey barriers along West and East edges
      const railThick = 0.65;
      const railH = 1.05;
      boxes.push({
        id: `${br.id}_barrier_w`,
        minX: br.x - br.lengthX * 0.5,
        maxX: br.x - br.lengthX * 0.5 + railThick,
        minY: br.topY,
        maxY: br.topY + railH,
        minZ: br.z - br.widthZ * 0.5,
        maxZ: br.z + br.widthZ * 0.5,
      });
      boxes.push({
        id: `${br.id}_barrier_e`,
        minX: br.x + br.lengthX * 0.5 - railThick,
        maxX: br.x + br.lengthX * 0.5,
        minY: br.topY,
        maxY: br.topY + railH,
        minZ: br.z - br.widthZ * 0.5,
        maxZ: br.z + br.widthZ * 0.5,
      });
    }
  }

  for (const prop of city.props) {
    if (!prop.solid) continue;
    boxes.push({
      id: prop.id,
      minX: prop.x - prop.width * 0.5,
      maxX: prop.x + prop.width * 0.5,
      minY: prop.baseY,
      maxY: prop.baseY + prop.height,
      minZ: prop.z - prop.depth * 0.5,
      maxZ: prop.z + prop.depth * 0.5,
    });
  }

  return boxes;
}

/**
 * Generates dynamic barricade colliders for currently roadblocked City Exit Bridges.
 */
export function buildBridgeBarricadeColliders(city: CityConfig, blockedBridgeIds: string[]): SolidBox[] {
  const out: SolidBox[] = [];
  for (const id of blockedBridgeIds) {
    const br = city.bridges.find((b) => b.id === id && b.kind === 'city_exit');
    if (!br) continue;
    out.push({
      id: `barricade_${br.id}`,
      bridgeId: br.id,
      isBarricade: true,
      minX: br.x - br.lengthX * 0.45,
      maxX: br.x + br.lengthX * 0.45,
      minY: 0,
      maxY: 1.4,
      minZ: (br.gantryZ ?? br.z) - 0.8,
      maxZ: (br.gantryZ ?? br.z) + 0.8,
    });
  }
  return out;
}

export function resolveHorizontalCollisions(
  pos: Vec3,
  radius: number,
  entityHeight: number,
  colliders: SolidBox[]
): { hit: boolean; normalX: number; normalZ: number; hitId: string | null; hitBarricadeBridgeId: string | null } {
  let hit = false;
  let normalX = 0;
  let normalZ = 0;
  let hitId: string | null = null;
  let hitBarricadeBridgeId: string | null = null;

  const minEntityY = pos.y + 0.42;
  const maxEntityY = pos.y + entityHeight;

  for (const box of colliders) {
    if (maxEntityY <= box.minY + 0.05 || minEntityY >= box.maxY - 0.08) {
      continue;
    }

    const closestX = clamp(pos.x, box.minX, box.maxX);
    const closestZ = clamp(pos.z, box.minZ, box.maxZ);
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      let nx = 0;
      let nz = 0;
      let pen = 0;

      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        pen = radius - dist;
      } else {
        const penLeft = Math.abs(pos.x - box.minX);
        const penRight = Math.abs(box.maxX - pos.x);
        const penFront = Math.abs(pos.z - box.minZ);
        const penBack = Math.abs(box.maxZ - pos.z);
        const minPen = Math.min(penLeft, penRight, penFront, penBack);
        if (minPen === penLeft) {
          nx = -1;
          pen = penLeft + radius;
        } else if (minPen === penRight) {
          nx = 1;
          pen = penRight + radius;
        } else if (minPen === penFront) {
          nz = -1;
          pen = penFront + radius;
        } else {
          nz = 1;
          pen = penBack + radius;
        }
      }

      pos.x += nx * pen;
      pos.z += nz * pen;
      normalX = nx;
      normalZ = nz;
      hit = true;
      hitId = box.id;
      if (box.isBarricade && box.bridgeId) {
        hitBarricadeBridgeId = box.bridgeId;
      }
    }
  }

  return { hit, normalX, normalZ, hitId, hitBarricadeBridgeId };
}
