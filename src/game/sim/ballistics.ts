import type { AgentState, CityConfig, RampDef, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { sampleRampSurface, type SolidBox } from './math';

/** Upright cylinder used as a person's hitbox (metres). */
export const AGENT_HIT_RADIUS = 0.38;
export const AGENT_HIT_HEIGHT = 1.8;

export interface RayHit {
  /** Distance along the ray (metres) */
  t: number;
  point: Vec3;
  kind: 'agent' | 'vehicle' | 'world' | 'none';
  agent: AgentState | null;
  vehicle: VehicleState | null;
}

export interface RayWorld {
  /** Walls, props, barricades, and walkable floor slabs (see buildShotFloorBoxes) */
  colliders: readonly SolidBox[];
  /** Sloped ramp surfaces, tested by sampling along the ray */
  ramps?: readonly RampDef[];
  vehicles: readonly VehicleState[];
  agents: readonly AgentState[];
  /** Never hit this agent (the shooter) */
  ignoreAgentId: string | null;
}

/** Slab test: distance where the ray enters the box, or null. A ray starting inside a box ignores that box. */
function rayAabb(o: Vec3, d: Vec3, minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number, maxT: number): number | null {
  let t0 = 0;
  let t1 = maxT;
  const axes: [number, number, number, number][] = [
    [o.x, d.x, minX, maxX],
    [o.y, d.y, minY, maxY],
    [o.z, d.z, minZ, maxZ],
  ];
  for (const [oa, da, lo, hi] of axes) {
    if (Math.abs(da) < 1e-9) {
      if (oa < lo || oa > hi) return null;
      continue;
    }
    let ta = (lo - oa) / da;
    let tb = (hi - oa) / da;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return t0 > 0 ? t0 : null;
}

/**
 * First entry of the ray into a capped upright cylinder (a person), or null: through the side wall, or through
 * the top/bottom cap (steep shots from a deck above, straight up/down rays). A ray that starts inside the body
 * hits at t = 0 only if it is heading into it (point-blank target in front); one heading out (a bystander
 * touching the shooter from behind or beside) is ignored.
 */
function rayCylinder(o: Vec3, d: Vec3, cx: number, cz: number, y0: number, y1: number, r: number, maxT: number): number | null {
  const ox = o.x - cx;
  const oz = o.z - cz;
  const r2 = r * r;
  const a = d.x * d.x + d.z * d.z;
  if (ox * ox + oz * oz <= r2 && o.y >= y0 && o.y <= y1) {
    // Heading into it: the body's axis lies ahead along the shot (5 cm margin, so someone exactly beside the
    // shooter, or behind, never counts).
    return ox * d.x + oz * d.z < -0.05 * Math.sqrt(a) ? 0 : null;
  }
  let best: number | null = null;
  const take = (t: number) => {
    if (t > 0 && t <= maxT && (best === null || t < best)) best = t;
  };
  // Side wall
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z);
    const c = ox * ox + oz * oz - r2;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      const y = o.y + d.y * t;
      if (y >= y0 && y <= y1) take(t);
    }
  }
  // Caps: the top when coming down from above, the bottom when coming up from below
  if (Math.abs(d.y) > 1e-9) {
    const capY = d.y < 0 ? y1 : y0;
    const t = (capY - o.y) / d.y;
    const px = ox + d.x * t;
    const pz = oz + d.z * t;
    if (px * px + pz * pz <= r2) take(t);
  }
  return best;
}

/**
 * Casts a ray (unit `dir`) up to `maxDist` and returns the first thing it meets: a wall or prop (static
 * colliders and bridge barricades), a vehicle body (a shot into an occupied car hits its driver), a person
 * on foot, or the ground plane. Hits closer than `minDist` are skipped (camera rays start behind the player).
 */
export function castRay(world: RayWorld, origin: Vec3, dir: Vec3, maxDist: number, minDist = 0): RayHit {
  let best: RayHit = { t: maxDist, point: at(origin, dir, maxDist), kind: 'none', agent: null, vehicle: null };
  const consider = (t: number | null, kind: RayHit['kind'], agent: AgentState | null, vehicle: VehicleState | null) => {
    if (t === null || t < minDist || t >= best.t || (t === best.t && best.kind !== 'none')) return;
    best = { t, point: at(origin, dir, t), kind, agent, vehicle };
  };

  for (const b of world.colliders) {
    consider(rayAabb(origin, dir, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ, best.t), 'world', null, null);
  }

  for (const v of world.vehicles) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    if (!spec) continue;
    // Into the car's own frame (x = across, z = along), where its body is an axis-aligned box.
    const c = Math.cos(v.yaw);
    const s = Math.sin(v.yaw);
    const rx = origin.x - v.pos.x;
    const rz = origin.z - v.pos.z;
    const lo = { x: rx * c - rz * s, y: origin.y, z: rx * s + rz * c };
    const ld = { x: dir.x * c - dir.z * s, y: dir.y, z: dir.x * s + dir.z * c };
    const hw = spec.width * 0.5;
    const hl = spec.length * 0.5;
    const t = rayAabb(lo, ld, -hw, hw, v.pos.y, v.pos.y + spec.height, -hl, hl, best.t);
    if (t === null) continue;
    const driver = v.driverId ? world.agents.find((a) => a.id === v.driverId && a.alive && a.id !== world.ignoreAgentId) ?? null : null;
    consider(t, driver ? 'agent' : 'vehicle', driver, v);
  }

  for (const a of world.agents) {
    if (!a.alive || a.vehicleId || a.id === world.ignoreAgentId) continue;
    consider(rayCylinder(origin, dir, a.pos.x, a.pos.z, a.pos.y, a.pos.y + AGENT_HIT_HEIGHT, AGENT_HIT_RADIUS, best.t), 'agent', a, null);
  }

  // Ground plane (street level); raised decks and bridges are slabs in `colliders`, ramps are sampled.
  if (dir.y < -1e-6) consider(-origin.y / dir.y, 'world', null, null);
  for (const r of world.ramps ?? []) consider(rayRamp(origin, dir, r, Math.min(best.t, maxDist)), 'world', null, null);

  return best;
}

/**
 * Where the ray first enters a ramp's solid wedge (base level up to the sloped surface), or null: down through
 * the driving surface, or level through the tall back face or a side. Sampled every 0.25 m, then bisected to
 * the entry point. A ray that starts inside the wedge only counts if it leaves and enters again.
 */
function rayRamp(o: Vec3, d: Vec3, r: RampDef, maxT: number): number | null {
  // Skip ramps the ray passes nowhere near (distance in plan view from the ramp centre to the ray).
  const reach = Math.hypot(r.length, r.width) * 0.5 + 0.5;
  const hz = Math.hypot(d.x, d.z);
  if (hz > 1e-6) {
    const tc = ((r.x - o.x) * d.x + (r.z - o.z) * d.z) / (hz * hz);
    const t = Math.max(0, Math.min(maxT, tc));
    if (Math.hypot(o.x + d.x * t - r.x, o.z + d.z * t - r.z) > reach) return null;
  } else if (Math.hypot(o.x - r.x, o.z - r.z) > reach) {
    return null;
  }
  const inside = (t: number): boolean => {
    const hit = sampleRampSurface(r, o.x + d.x * t, o.z + d.z * t);
    if (!hit) return false;
    const y = o.y + d.y * t;
    return y <= hit.y && y >= r.baseY;
  };
  const step = 0.25;
  let prevT = 0;
  let prevIn = inside(0);
  for (let t = step; t <= maxT + step - 1e-6; t += step) {
    const tt = Math.min(t, maxT);
    const cur = inside(tt);
    if (cur && !prevIn) {
      let lo = prevT;
      let hi = tt;
      for (let i = 0; i < 14; i++) {
        const m = (lo + hi) * 0.5;
        if (inside(m)) hi = m;
        else lo = m;
      }
      return hi;
    }
    prevT = tt;
    prevIn = cur;
    if (tt >= maxT) break;
  }
  return null;
}

/** Garage deck and bridge floors as thin solid slabs, so bullets stop on (and under) them. */
export function buildShotFloorBoxes(city: CityConfig): SolidBox[] {
  const out: SolidBox[] = [];
  for (const d of city.decks) {
    out.push({ id: `${d.id}_floor`, minX: d.x - d.width * 0.5, maxX: d.x + d.width * 0.5, minY: d.topY - Math.max(0.15, d.thickness), maxY: d.topY, minZ: d.z - d.depth * 0.5, maxZ: d.z + d.depth * 0.5 });
  }
  for (const br of city.bridges) {
    out.push({ id: `${br.id}_floor`, minX: br.x - br.lengthX * 0.5, maxX: br.x + br.lengthX * 0.5, minY: br.topY - Math.max(0.15, br.thickness), maxY: br.topY, minZ: br.z - br.widthZ * 0.5, maxZ: br.z + br.widthZ * 0.5 });
  }
  return out;
}

function at(o: Vec3, d: Vec3, t: number): Vec3 {
  return { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
}
