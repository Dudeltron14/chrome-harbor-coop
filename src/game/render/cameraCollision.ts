import type { CityConfig, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { buildBridgeBarricadeColliders, querySupportSurface, type SolidBox } from '../sim/math';

/** What the camera boom can collide with: static city solids, live vehicles and the ground height. */
export interface CameraCollisionWorld {
  getColliders(): readonly SolidBox[];
  getVehicles(): readonly VehicleState[];
  /** Walkable surface height under (x, z) for a probe at height y. */
  groundAt(x: number, z: number, y: number): number;
}

/**
 * Slabs a car drives on but the lens must stay under or over: garage decks and bridge decks (#30). The sim
 * treats them as walkable surfaces, not solids, so without these the boom passes through the floor above.
 */
export function buildCameraSlabColliders(city: CityConfig): SolidBox[] {
  const out: SolidBox[] = [];
  for (const d of city.decks) {
    out.push({ id: `${d.id}_slab`, minX: d.x - d.width / 2, maxX: d.x + d.width / 2, minY: d.topY - d.thickness, maxY: d.topY, minZ: d.z - d.depth / 2, maxZ: d.z + d.depth / 2 });
  }
  for (const br of city.bridges) {
    if (br.topY - br.thickness <= br.groundY + 0.5) continue; // flush with the ground: nothing to be under
    out.push({ id: `${br.id}_slab`, minX: br.x - br.lengthX / 2, maxX: br.x + br.lengthX / 2, minY: br.topY - br.thickness, maxY: br.topY, minZ: br.z - br.widthZ / 2, maxZ: br.z + br.widthZ / 2 });
  }
  return out;
}

/**
 * The play camera's view of the world: the sim's solids plus the overhead slabs and any raised bridge
 * barricades, live vehicles, and the ground under the lens. Shared by the game and the camera scenarios.
 */
export function createCameraCollisionWorld(
  city: CityConfig,
  staticColliders: readonly SolidBox[],
  getVehicles: () => readonly VehicleState[],
  getBlockedBridgeIds: () => readonly string[]
): CameraCollisionWorld {
  const base = [...staticColliders, ...buildCameraSlabColliders(city)];
  let key = '';
  let colliders: readonly SolidBox[] = base;
  return {
    getColliders: () => {
      const ids = getBlockedBridgeIds();
      const k = ids.join('|');
      if (k !== key) {
        key = k;
        const barricades = buildBridgeBarricadeColliders(city, [...ids]);
        colliders = barricades.length > 0 ? [...base, ...barricades] : base;
      }
      return colliders;
    },
    getVehicles,
    // Only surfaces at or just above the lens count as its ground. The sim's 1.25 m step-up would otherwise
    // "ground" a lens under a garage deck onto the deck's top, out of sight of the car below (#30).
    groundAt: (x, z, y) => querySupportSurface(city, x, z, y - 1.25 + LENS_GROUND_TOLERANCE).y,
  };
}

/** How far below a surface the lens may already be and still be lifted back onto it (a sagging boom on a ramp) */
const LENS_GROUND_TOLERANCE = 0.3;

/** Underside of the lowest solid directly above (x, z) that starts higher than y, or Infinity in the open. */
export function ceilingAbove(world: CameraCollisionWorld, x: number, z: number, y: number): number {
  let best = Infinity;
  for (const b of world.getColliders()) {
    if (b.minY > y && b.minY < best && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) best = b.minY;
  }
  return best;
}

/** Camera "sphere" radius used to inflate every obstacle so the near plane never pokes into a wall. */
export const CAMERA_PROBE_RADIUS = 0.32;
/** A vehicle this close (metres, beyond its body) to the lens is ghosted even if it hides nothing. */
const NEAR_LENS_MARGIN = 1.3;

interface Ray {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  len: number;
}

/**
 * Slab test of a ray against an axis-aligned box inflated by `r`.
 * Returns the entry distance along the ray, or Infinity when the ray misses or starts inside the box
 * (a pivot already inside a solid, e.g. the player hugging a wall, must not collapse the boom to zero).
 */
function rayVsBox(ray: Ray, minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, r: number): number {
  let tEnter = -Infinity;
  let tExit = Infinity;
  const o = [ray.ox, ray.oy, ray.oz];
  const d = [ray.dx, ray.dy, ray.dz];
  const lo = [minX - r, minY - r, minZ - r];
  const hi = [maxX + r, maxY + r, maxZ + r];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return Infinity;
      continue;
    }
    let t1 = (lo[i] - o[i]) / d[i];
    let t2 = (hi[i] - o[i]) / d[i];
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tEnter) tEnter = t1;
    if (t2 < tExit) tExit = t2;
    if (tEnter > tExit) return Infinity;
  }
  if (tEnter < 0 || tEnter > ray.len) return Infinity;
  return tEnter;
}

/**
 * Casts the camera boom from `pivot` toward `target` and returns the free distance before it would touch
 * a building, wall, pillar, parapet, rail or solid prop (inflated by the probe radius).
 * Vehicles are not boom obstacles: they move and sit right next to the player at every trunk, so pulling
 * the boom in for them collapses the view to the back of the head. They are handled by
 * `vehicleClearanceY` (the lens never sits inside one) and `collectOccludingVehicles` (see-through fade).
 */
export function castCameraBoom(
  world: CameraCollisionWorld,
  pivot: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number }
): { dist: number; len: number; hitId: string | null } {
  const dx = target.x - pivot.x;
  const dy = target.y - pivot.y;
  const dz = target.z - pivot.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return { dist: len, len, hitId: null };
  const ray: Ray = { ox: pivot.x, oy: pivot.y, oz: pivot.z, dx: dx / len, dy: dy / len, dz: dz / len, len };
  const r = CAMERA_PROBE_RADIUS;

  // Broadphase bounds of the swept segment
  const bMinX = Math.min(pivot.x, target.x) - r;
  const bMaxX = Math.max(pivot.x, target.x) + r;
  const bMinY = Math.min(pivot.y, target.y) - r;
  const bMaxY = Math.max(pivot.y, target.y) + r;
  const bMinZ = Math.min(pivot.z, target.z) - r;
  const bMaxZ = Math.max(pivot.z, target.z) + r;

  let best = len;
  let hitId: string | null = null;
  for (const b of world.getColliders()) {
    if (b.maxX < bMinX || b.minX > bMaxX || b.maxY < bMinY || b.minY > bMaxY || b.maxZ < bMinZ || b.minZ > bMaxZ) continue;
    const t = rayVsBox(ray, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ, r);
    if (t < best) {
      best = t;
      hitId = b.id;
    }
  }

  return { dist: best, len, hitId };
}

interface VehicleLocal {
  v: VehicleState;
  hw: number;
  hl: number;
  h: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
}

function toVehicleLocal(v: VehicleState): VehicleLocal | null {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  if (!spec) return null;
  return {
    v,
    hw: spec.width * 0.5,
    hl: spec.length * 0.5,
    h: spec.height,
    fx: Math.sin(v.yaw),
    fz: Math.cos(v.yaw),
    rx: Math.cos(v.yaw),
    rz: -Math.sin(v.yaw),
  };
}

/**
 * Lowest height the lens may sit at (x, z) so it is not inside any vehicle body (inflated by the probe
 * radius). Returns -Infinity when no vehicle is underneath. Vehicles under or right beside the lens are
 * added to `under` (a roof filling the bottom of the frame is ghosted like any other occluder).
 */
export function vehicleClearanceY(
  world: CameraCollisionWorld,
  p: { x: number; y: number; z: number },
  ignoreVehicleId: string | null,
  under?: Set<string>
): number {
  const r = CAMERA_PROBE_RADIUS + 0.12;
  const roofGap = 0.75;
  let minY = -Infinity;
  for (const v of world.getVehicles()) {
    if (v.id === ignoreVehicleId) continue;
    const dx = p.x - v.pos.x;
    const dz = p.z - v.pos.z;
    if (dx * dx + dz * dz > 49) continue;
    const L = toVehicleLocal(v);
    if (!L) continue;
    const lx = dx * L.rx + dz * L.rz;
    const lz = dx * L.fx + dz * L.fz;
    if (p.y < v.pos.y - r) continue;
    // A body within arm's reach of the lens fills a third of the frame: ghost it.
    const near = Math.abs(lx) < L.hw + NEAR_LENS_MARGIN && Math.abs(lz) < L.hl + NEAR_LENS_MARGIN;
    if (near && p.y < v.pos.y + L.h + roofGap + 0.8) under?.add(v.id);
    if (Math.abs(lx) > L.hw + r || Math.abs(lz) > L.hl + r) continue;
    minY = Math.max(minY, v.pos.y + L.h + roofGap);
  }
  return minY;
}

/**
 * Adds to `out` every vehicle whose body crosses the sight line from the lens to the framed subject, so the
 * renderer can ghost it instead of letting a van hide the player at the trunk.
 */
export function collectOccludingVehicles(
  world: CameraCollisionWorld,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  ignoreVehicleId: string | null,
  out: Set<string>
): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-3) return;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;
  for (const v of world.getVehicles()) {
    if (v.id === ignoreVehicleId) continue;
    const L = toVehicleLocal(v);
    if (!L) continue;
    const reach = Math.max(L.hl, L.hw);
    // Segment-vs-circle broadphase in XZ
    const cx = v.pos.x - from.x;
    const cz = v.pos.z - from.z;
    const flat = Math.hypot(ux, uz) || 1;
    const along = Math.max(0, Math.min(len * flat, (cx * ux + cz * uz) / flat));
    const nx = from.x + (ux / flat) * along - v.pos.x;
    const nz = from.z + (uz / flat) * along - v.pos.z;
    if (nx * nx + nz * nz > reach * reach) continue;
    const px = from.x - v.pos.x;
    const pz = from.z - v.pos.z;
    const local: Ray = {
      ox: px * L.rx + pz * L.rz,
      oy: from.y - v.pos.y,
      oz: px * L.fx + pz * L.fz,
      dx: ux * L.rx + uz * L.rz,
      dy: uy,
      dz: ux * L.fx + uz * L.fz,
      len,
    };
    // Slightly shrunk box: grazing a bumper corner should not ghost the whole car.
    if (rayVsBox(local, -L.hw, L.hw, 0, L.h, -L.hl, L.hl, -0.08) < Infinity) out.add(v.id);
  }
}

/**
 * Adds to `out` every vehicle whose body is within `maxGap` metres (horizontally) of the lens and ahead of it
 * along `viewDir`: a car that close fills a corner of the frame and clutters the shot even when it hides
 * nothing, so the renderer ghosts it.
 */
export function collectForegroundVehicles(
  world: CameraCollisionWorld,
  lens: { x: number; y: number; z: number },
  viewDir: { x: number; z: number },
  maxGap: number,
  out: Set<string>,
  ignoreVehicleId: string | null = null
): void {
  const vl = Math.hypot(viewDir.x, viewDir.z) || 1;
  for (const v of world.getVehicles()) {
    if (v.id === ignoreVehicleId) continue;
    const dx = lens.x - v.pos.x;
    const dz = lens.z - v.pos.z;
    if (dx * dx + dz * dz > 100) continue;
    const L = toVehicleLocal(v);
    if (!L) continue;
    // The lens must be above the street side of the roof line to see the car as foreground at all.
    if (lens.y > v.pos.y + L.h + 4) continue;
    const lx = Math.abs(dx * L.rx + dz * L.rz) - L.hw;
    const lz = Math.abs(dx * L.fx + dz * L.fz) - L.hl;
    if (Math.hypot(Math.max(0, lx), Math.max(0, lz)) > maxGap) continue;
    // Ahead of the lens (centre in front of the camera plane).
    if ((-dx * viewDir.x - dz * viewDir.z) / vl < 0.3) continue;
    out.add(v.id);
  }
}

/**
 * Horizontal gap (metres) between point `p` and the nearest vehicle body footprint (a lens hovering over a
 * roof still sees mostly roof). 0 when inside a footprint; Infinity when none is within 10 m.
 */
export function nearestVehicleGap(world: CameraCollisionWorld, p: { x: number; y: number; z: number }, ignoreVehicleId: string | null = null): number {
  let best = Infinity;
  for (const v of world.getVehicles()) {
    if (v.id === ignoreVehicleId) continue;
    const dx = p.x - v.pos.x;
    const dz = p.z - v.pos.z;
    if (dx * dx + dz * dz > 100) continue;
    const L = toVehicleLocal(v);
    if (!L) continue;
    const lx = Math.abs(dx * L.rx + dz * L.rz) - L.hw;
    const lz = Math.abs(dx * L.fx + dz * L.fz) - L.hl;
    const gap = Math.hypot(Math.max(0, lx), Math.max(0, lz));
    if (gap < best) best = gap;
  }
  return best;
}

/** True when the sight line from `from` to `to` crosses any vehicle body (other than `ignoreVehicleId`). */
export function sightBlockedByVehicle(
  world: CameraCollisionWorld,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  ignoreVehicleId: string | null = null
): boolean {
  const hits = new Set<string>();
  collectOccludingVehicles(world, from, to, ignoreVehicleId, hits);
  return hits.size > 0;
}

/** True when the sight line from `from` to `to` passes through a building, wall or solid prop. */
export function sightBlockedByCity(world: CameraCollisionWorld, from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
  const hit = castCameraBoom(world, from, to);
  return hit.dist < hit.len - 0.05;
}
