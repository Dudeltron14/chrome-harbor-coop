import type { BuildingDef, CityConfig, RoadDef } from './types';
import type { PropAssetId, PropInstance } from './propLibrary';
import { findStreetLampPositions, isInsideRoad } from './streetLamps';

/**
 * Where the street dressing goes: sidewalk runs, building entrances, and every placed prop (street lamps,
 * street furniture, dumpsters, dock clutter) as instances of the prop library. Deterministic and free of
 * rendering code, so the renderer, the sim and the camera all see the same props for every player and load.
 */

export const SIDEWALK_W = 3.0;
export const SIDEWALK_TOP = 0.08;

/** Deterministic PRNG so the dressing is identical for every player and every load. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export const rectOf = (x: number, z: number, w: number, d: number, pad = 0): Rect => ({ x0: x - w / 2 - pad, x1: x + w / 2 + pad, z0: z - d / 2 - pad, z1: z + d / 2 + pad });
export const inRect = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
/** (lx, lz) in a frame at (x, z) turned by yaw, to world (x, z) */
export const localToWorld = (x: number, z: number, yaw: number, lx: number, lz: number) => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz] as const;

export interface SidewalkRun {
  road: RoadDef;
  side: number;
  a: number;
  b: number;
}

/** A building's street entrance: the face nearest a road, its centre and the yaw its fittings face out along. */
export interface Entrance {
  building: BuildingDef;
  index: number;
  fx: number;
  fz: number;
  yaw: number;
  faceW: number;
  tall: boolean;
}

/** The places dressing keeps clear of, shared with the renderer's ground breakup. */
export interface KeepClear {
  inRoad: (x: number, z: number, pad?: number, skip?: number) => boolean;
  inCanal: (z: number, pad?: number) => boolean;
  inWorld: (x: number, z: number, pad?: number) => boolean;
  buildingRects: Rect[];
  blockers: Rect[];
  circles: { x: number; z: number; r: number }[];
}

/** The spot just outside a door, kept free of solid props so nothing ever blocks a way in */
export interface Doorway {
  buildingId: string;
  x: number;
  z: number;
  r: number;
}

export interface StreetLayout {
  keep: KeepClear;
  sidewalkRuns: SidewalkRun[];
  entrances: Entrance[];
  doorways: Doorway[];
  props: PropInstance[];
}

const cache = new WeakMap<CityConfig, StreetLayout>();

/** Keep-clear radius around a validated Site route: the largest solid prop's half-diagonal (~1.1 m) plus 0.3 m */
const ROUTE_CLEAR = 1.5;

/** The street layout for a city, computed once per city config. */

export function streetLayout(city: CityConfig): StreetLayout {
  let layout = cache.get(city);
  if (!layout) cache.set(city, (layout = buildLayout(city)));
  return layout;
}

function buildLayout(city: CityConfig): StreetLayout {
  const rand = rng(0x86_0086);
  const props: PropInstance[] = [];
  const put = (asset: PropAssetId, x: number, y: number, z: number, yaw: number, variant = 0) => {
    props.push({ id: `${asset}_${props.length}`, asset, x, y, z, yaw, variant });
  };

  /* ---------------- what to keep clear of ---------------- */
  const roads = city.roads;
  const roadRects = roads.map((r) => rectOf(r.x, r.z, r.width, r.depth));
  const inRoad = (x: number, z: number, pad = 0, skip = -1) => roads.some((r, i) => i !== skip && isInsideRoad(r, x, z, pad));
  // no sidewalks, kerbs or kerbside furniture on circular cul-de-sacs, dirt tracks or landing strips
  const runwayIds = new Set(city.landingStrips?.map((strip) => strip.id));
  const noKerb = (r: RoadDef) => r.shape === 'circle' || r.surface === 'dirt' || runwayIds.has(r.id);
  const buildingRects = city.buildings.map((bd) => rectOf(bd.x, bd.z, bd.width, bd.depth));
  const interiorRects = city.buildings.filter((bd) => bd.interior).map((bd) => rectOf(bd.x, bd.z, bd.width, bd.depth, 1.5));
  const blockers: Rect[] = [
    ...city.decks.map((d) => rectOf(d.x, d.z, d.width, d.depth, 1)),
    ...city.pillars.map((p) => rectOf(p.x, p.z, p.width, p.depth, 1)),
    ...city.ramps.map((r) => {
      const len = Math.abs(r.dirX) > Math.abs(r.dirZ) ? [r.length, r.width] : [r.width, r.length];
      return rectOf(r.x, r.z, len[0], len[1], 2);
    }),
    ...city.props.map((p) => rectOf(p.x, p.z, p.width, p.depth, 1.2)),
  ];
  const circles: { x: number; z: number; r: number }[] = [
    ...city.freightNodes.map((n) => ({ x: n.x, z: n.z, r: n.radius + 2.5 })),
    ...city.frontBusinesses.map((f) => ({ x: f.x, z: f.z, r: 4 })),
    ...city.spawns.map((s) => ({ x: s.x, z: s.z, r: 4 })),
    ...city.heistNodes.map((h) => ({ x: h.x, z: h.z, r: 4 })),
    ...city.secretTriggers.map((t) => ({ x: (t as { x: number }).x, z: (t as { z: number }).z, r: 6 })),
    ...city.garageBays.map((g) => ({ x: g.x, z: g.z, r: 4 })),
  ];
  const inCanal = (z: number, pad = 2) => z > city.canalMinZ - pad && z < city.canalMaxZ + pad;
  const inWorld = (x: number, z: number, pad = 3) => Math.abs(x) < city.worldHalfX - pad && Math.abs(z) < city.worldHalfZ - pad;
  const placed: { x: number; z: number }[] = [];
  const clear = (x: number, z: number, opts: { building?: number; spacing?: number } = {}) => {
    if (!inWorld(x, z) || inCanal(z, 3) || inRoad(x, z, 0.3)) return false;
    if (buildingRects.some((r) => inRect({ x0: r.x0 - (opts.building ?? 0.4), x1: r.x1 + (opts.building ?? 0.4), z0: r.z0 - (opts.building ?? 0.4), z1: r.z1 + (opts.building ?? 0.4) }, x, z))) return false;
    if (blockers.some((r) => inRect(r, x, z))) return false;
    if (circles.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) return false;
    const sp = opts.spacing ?? 3;
    return !placed.some((p) => Math.hypot(x - p.x, z - p.z) < sp);
  };

  /* ---------------- street lamps: every 26 m along both kerbs ---------------- */
  // the axis each lamp's kerb runs along, so a lamp that has to move off a doorway slides along its own kerb
  const kerbAxis = new Map<PropInstance, 'x' | 'z'>();
  const inAnyRoad = (x: number, z: number, skip: number) =>
    roads.some((r, i) => i !== skip && Math.abs(x - r.x) < r.width / 2 + 0.2 && Math.abs(z - r.z) < r.depth / 2 + 0.2);
  const circularRoads = roads.some((r) => r.shape === 'circle');
  if (circularRoads) {
    for (const lamp of findStreetLampPositions(city)) {
      put('street_lamp', lamp.x, 0, lamp.z, 0);
      if (lamp.axis) kerbAxis.set(props[props.length - 1], lamp.axis);
    }
  }
  if (!circularRoads) roads.forEach((r, ri) => {
    const step = 26;
    if (r.orientation === 'ns') {
      for (let z = r.z - r.depth / 2 + 8; z < r.z + r.depth / 2 - 4; z += step) {
        for (const side of [-1, 1]) {
          const x = r.x + side * (r.width / 2 + 0.7);
          if (!inAnyRoad(x, z, ri)) {
            put('street_lamp', x, 0, z + (side > 0 ? step / 2 : 0), 0);
            kerbAxis.set(props[props.length - 1], 'z');
          }
        }
      }
    } else {
      for (let x = r.x - r.width / 2 + 8; x < r.x + r.width / 2 - 4; x += step) {
        for (const side of [-1, 1]) {
          const z = r.z + side * (r.depth / 2 + 0.7);
          if (!inAnyRoad(x, z, ri)) {
            put('street_lamp', x + (side > 0 ? step / 2 : 0), 0, z, 0);
            kerbAxis.set(props[props.length - 1], 'x');
          }
        }
      }
    }
  });

  /* ---------------- sidewalk runs ---------------- */
  // Each road gets a sidewalk on both sides, cut wherever it would cross another road, the canal, a ramp,
  // a garage deck or a walk-in interior. Runs are sampled every metre.
  const sidewalkRuns: SidewalkRun[] = [];
  roads.forEach((r, ri) => {
    if (noKerb(r)) return;
    const ns = r.orientation === 'ns';
    const half = (ns ? r.depth : r.width) / 2;
    const off = (ns ? r.width : r.depth) / 2 + SIDEWALK_W / 2;
    for (const side of [-1, 1]) {
      let start: number | null = null;
      for (let t = -half; t <= half + 0.001; t += 1) {
        const x = ns ? r.x + side * off : r.x + t;
        const z = ns ? r.z + t : r.z + side * off;
        const ok =
          !inRoad(x, z, SIDEWALK_W / 2, ri) &&
          !inCanal(z, 1) &&
          inWorld(x, z, 1.5) &&
          !interiorRects.some((rc) => inRect(rc, x, z)) &&
          !blockers.slice(0, city.decks.length + city.pillars.length + city.ramps.length).some((rc) => inRect(rc, x, z));
        if (ok && start === null) start = t;
        if ((!ok || t + 1 > half + 0.001) && start !== null) {
          const end = ok ? t : t - 1;
          if (end - start >= 2) sidewalkRuns.push({ road: r, side, a: start, b: end });
          start = null;
        }
      }
    }
  });

  /* ---------------- building entrances (before the furniture, which keeps clear of every door) ---------------- */
  const entrances: Entrance[] = [];
  const doorways: Doorway[] = [];
  // walk-in buildings: the door is centred on the interior's door side
  const DOOR_NORMAL = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] } as const;
  for (const bd of city.buildings) {
    if (!bd.interior || bd.baseY > 0.5) continue;
    const sides = new Set([bd.interior.doorSide, bd.interior.secondaryDoorSide, ...(bd.interior.additionalDoorSides ?? [])]);
    for (const side of sides) {
      if (!side) continue;
      const [nx, nz] = DOOR_NORMAL[side];
      const off = bd.interior.doorOffsets?.[side] ?? 0; // along the wall: +x on north/south walls, +z on east/west
      doorways.push({ buildingId: bd.id, x: bd.x + nx * (bd.width / 2 + 1.6) + (nz ? off : 0), z: bd.z + nz * (bd.depth / 2 + 1.6) + (nx ? off : 0), r: (bd.interior.doorSizes?.[side]?.width ?? bd.interior.doorWidth) / 2 + 2 });
    }
  }
  const backs: { bd: BuildingDef; back: { nx: number; nz: number } }[] = [];
  const distToRoad = (x: number, z: number) =>
    Math.min(...roadRects.map((rc) => Math.hypot(Math.max(rc.x0 - x, 0, x - rc.x1), Math.max(rc.z0 - z, 0, z - rc.z1))));
  city.buildings.forEach((bd, i) => {
    if (bd.interior || bd.houseRoof || bd.shopfront || bd.baseY > 0.5 || bd.width < 5 || bd.depth < 5) return;
    // the face nearest a road gets the entrance
    const faces = [
      { nx: 0, nz: 1, w: bd.width },
      { nx: 0, nz: -1, w: bd.width },
      { nx: 1, nz: 0, w: bd.depth },
      { nx: -1, nz: 0, w: bd.depth },
    ].map((f) => ({ ...f, d: distToRoad(bd.x + f.nx * (bd.width / 2 + 3), bd.z + f.nz * (bd.depth / 2 + 3)) }));
    faces.sort((a, c) => a.d - c.d);
    const f = faces[0];
    if (f.d > 14) return;
    const e = { building: bd, index: i, fx: bd.x + f.nx * (bd.width / 2), fz: bd.z + f.nz * (bd.depth / 2), yaw: Math.atan2(f.nx, f.nz), faceW: f.w, tall: bd.height > 14 };
    entrances.push(e);
    // keep the doorway and the path out to the kerb free of furniture (solid props must never block a door)
    const [dx, dz] = localToWorld(e.fx, e.fz, e.yaw, 0, 1.6);
    doorways.push({ buildingId: bd.id, x: dx, z: dz, r: (e.tall ? 2.6 : 1.6) / 2 + 2 });
    backs.push({ bd, back: faces[faces.length - 1] });
  });

  circles.push(...doorways); // keep every doorway clear of the furniture placed below
  // ...and every validated route from the road to a Site node (front doors, back doors, carry-out routes),
  // sampled each metre at ground level, wide enough for the biggest prop plus the validator's 0.3 m (#121)
  const routeClear: { x: number; z: number; r: number }[] = [];
  for (const site of city.sites) {
    for (const node of Object.values(site.nodes)) {
      if (!node.approach) continue;
      const road = city.roadGraph.find(({ id }) => id === node.approach!.roadNodeId);
      if (!road) continue;
      const pts = [{ x: road.x, y: 0, z: road.z }, ...node.approach.via, { x: node.x, y: node.baseY, z: node.z }];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          if (a.y + (b.y - a.y) * t > 0.5) continue; // props only stand at street level
          routeClear.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, r: ROUTE_CLEAR });
        }
      }
    }
  }
  circles.push(...routeClear);
  // Street lamps were placed before doors and routes were known. A lamp standing in front of a door or on a
  // route slides along its kerb until it's clear (keeping the light), and only goes if no spot nearby works.
  const keepOut = [...doorways, ...routeClear];
  // ...and lamps also stay out of the view of a Quick Stop's shop front: the strip as wide as its front,
  // (and a little past each corner) from the front wall out across the kerb, so no pole stands in front of the sign
  const shopFronts: Rect[] = city.buildings.flatMap((bd) => {
    if (bd.interior?.role !== 'quick_stop' || bd.baseY > 0.5) return [];
    const [nx, nz] = DOOR_NORMAL[bd.interior.doorSide];
    const hw = bd.width / 2;
    const hd = bd.depth / 2;
    const reach = 22;
    const wing = 3; // past the corners too, so a pole beside the shop doesn't cut the sign from an angle
    if (nz) {
      const z0 = bd.z + nz * hd;
      return [{ x0: bd.x - hw - wing, x1: bd.x + hw + wing, z0: Math.min(z0, z0 + nz * reach), z1: Math.max(z0, z0 + nz * reach) }];
    }
    const x0 = bd.x + nx * hw;
    return [{ x0: Math.min(x0, x0 + nx * reach), x1: Math.max(x0, x0 + nx * reach), z0: bd.z - hd - wing, z1: bd.z + hd + wing }];
  });
  const inHardKeepOut = (x: number, z: number) => keepOut.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  const inKeepOut = (x: number, z: number) => inHardKeepOut(x, z) || shopFronts.some((r) => inRect(r, x, z));
  for (let i = props.length - 1; i >= 0; i--) {
    const lamp = props[i];
    if (lamp.asset !== 'street_lamp' || !inKeepOut(lamp.x, lamp.z)) continue;
    // slide along the kerb only (never across it, onto the sidewalk or into a lot), both ways at each distance;
    // a lamp on a cul-de-sac ring has no straight kerb, so it gives way instead
    const axis = kerbAxis.get(lamp);
    const along = axis === 'x';
    let moved = false;
    for (let d = 1; d <= 10 && !moved && axis; d++) {
      for (const [dx, dz] of along ? [[d, 0], [-d, 0]] : [[0, d], [0, -d]]) {
        const x = lamp.x + dx;
        const z = lamp.z + dz;
        const inBuilding = buildingRects.some((r) => x > r.x0 - 0.5 && x < r.x1 + 0.5 && z > r.z0 - 0.5 && z < r.z1 + 0.5);
        const nearLamp = props.some((p, j) => j !== i && p.asset === 'street_lamp' && Math.hypot(p.x - x, p.z - z) < 8);
        if (!inKeepOut(x, z) && !inRoad(x, z, 0.2) && !inBuilding && inWorld(x, z) && !nearLamp) {
          lamp.x = x;
          lamp.z = z;
          moved = true;
          break;
        }
      }
    }
    // a lamp only in a shop front's view keeps its light where it stands if it can't slide clear;
    // only a door or a route forces one out
    if (!moved && inHardKeepOut(lamp.x, lamp.z)) props.splice(i, 1);
  }

  /* ---------------- street furniture along the sidewalks ---------------- */
  // asset, weight, clearance radius
  const STREET: [PropAssetId, number, number][] = [
    ['hydrant', 3, 2.5],
    ['news_boxes', 2, 3],
    ['phone_booth', 1.2, 3.5],
    ['bench', 2, 3],
    ['bin', 3, 2.5],
    ['planter', 2, 3],
    ['litter', 3, 2],
  ];
  const totalW = STREET.reduce((s, p) => s + p[1], 0);
  const pick = () => {
    let t = rand() * totalW;
    for (const p of STREET) if ((t -= p[1]) <= 0) return p;
    return STREET[0];
  };
  for (const run of sidewalkRuns) {
    const r = run.road;
    const ns = r.orientation === 'ns';
    const off = (ns ? r.width : r.depth) / 2 + 2.2; // lamps stand at +0.7 m; furniture sits nearer the shopfronts
    // furniture faces the road: +Z of the prop points from the sidewalk toward the kerb
    const yaw = ns ? (run.side > 0 ? -Math.PI / 2 : Math.PI / 2) : run.side > 0 ? Math.PI : 0;
    for (let t = run.a + 3 + rand() * 4; t < run.b - 2; t += 6 + rand() * 7) {
      const x = ns ? r.x + run.side * off : r.x + t;
      const z = ns ? r.z + t : r.z + run.side * off;
      const [asset, , rad] = pick();
      if (!clear(x, z, { building: 0.2, spacing: rad })) continue;
      put(asset, x, SIDEWALK_TOP, z, yaw, asset === 'news_boxes' ? (rand() < 0.5 ? 0 : 1) : 0);
      placed.push({ x, z });
    }
  }

  /* ---------------- dumpsters against a side wall away from each entrance ---------------- */
  for (const { bd, back } of backs) {
    const along = back.nx === 0 ? bd.width : bd.depth;
    const ox = bd.x + back.nx * (bd.width / 2 + 1.0) + (back.nx === 0 ? along * 0.25 : 0);
    const oz = bd.z + back.nz * (bd.depth / 2 + 1.0) + (back.nz === 0 ? along * 0.25 : 0);
    if (clear(ox, oz, { building: 0, spacing: 3 })) {
      put('dumpster', ox, 0, oz, Math.atan2(back.nx, back.nz));
      placed.push({ x: ox, z: oz });
    }
  }

  /* ---------------- dock clutter at freight drop-offs and pickups ---------------- */
  const DOCK: PropAssetId[] = ['pallet_stack', 'drum_row', 'bollard_pair'];
  for (const n of city.freightNodes) {
    if (n.kind !== 'dropoff' && n.kind !== 'pickup') continue;
    const ring = n.radius + 2.6;
    const items = 6;
    for (let i = 0; i < items; i++) {
      const a = (i / items) * Math.PI * 2 + rand() * 0.5;
      const x = n.x + Math.cos(a) * (ring + rand() * 2);
      const z = n.z + Math.sin(a) * (ring + rand() * 2);
      if (!inWorld(x, z) || inCanal(z, 1) || inRoad(x, z, 0.5)) continue;
      if (buildingRects.some((r) => inRect(r, x, z)) || blockers.some((r) => inRect(r, x, z))) continue;
      if (placed.some((p) => Math.hypot(x - p.x, z - p.z) < 2.2)) continue;
      const asset = DOCK[i % 3];
      put(asset, x, n.baseY, z, a + Math.PI / 2, asset === 'pallet_stack' && rand() < 0.6 ? 1 : 0);
      placed.push({ x, z });
    }
  }

  return { keep: { inRoad, inCanal, inWorld, buildingRects, blockers, circles }, sidewalkRuns, entrances, doorways, props };
}
