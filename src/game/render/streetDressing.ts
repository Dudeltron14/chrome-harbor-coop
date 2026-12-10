import { isInsideRoad } from '../data/streetLamps';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingDef, CityConfig, RoadDef } from '../data/types';
import { glowsAtNight } from './atmosphere';

/**
 * Street set dressing (#33): sidewalks with kerbs, painted edge lines, building entrances and awnings,
 * street furniture (hydrants, news boxes, phone booths, benches, bins, planters, dumpsters), litter,
 * broken-up ground (grass, dirt and gravel lots) and dock clutter around freight drop-offs.
 *
 * Purely visual: nothing here collides or enters CityConfig, so spatial validation is unaffected. Everything
 * is merged into one mesh per material, so the whole layer costs a handful of draw calls.
 */

const SIDEWALK_W = 3.0;
const SIDEWALK_TOP = 0.08;

/** Deterministic PRNG so the dressing is identical for every player and every load. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Collects transformed geometry per material and merges it into one mesh each. */
class Batch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0): void {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()) as THREE.BufferGeometry;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    this.e.set(pitch, yaw, 0, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this.m);
    let list = this.parts.get(mat);
    if (!list) this.parts.set(mat, (list = []));
    list.push(g);
  }
  box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, yaw = 0, pitch = 0): void {
    this.add(UNIT_BOX, mat, x, y, z, yaw, w, h, d, pitch);
  }
  build(root: THREE.Group, shadows = true): void {
    for (const [mat, geos] of this.parts) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadows && !(mat as THREE.MeshStandardMaterial).transparent;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      root.add(mesh);
      for (const g of geos) g.dispose();
    }
    this.parts.clear();
  }
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const UNIT_BUSH = new THREE.DodecahedronGeometry(0.5, 0);

const mat = (color: number, roughness = 0.8, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const glowMat = (color: number, day: number, night: number) => {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: day, roughness: 0.5 });
  glowsAtNight(m, 'emissiveIntensity', day, night);
  return m;
};

/** Street furniture: a faint glow of its own colour after dark only (none by day), standing in for the
 *  bounce light a real street gets, so small props still read against the dark ground (#76) */
const NIGHT_LIFT = 0.35;
const prop = (color: number, roughness = 0.8, metalness = 0.05) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: color, emissiveIntensity: 0 });
  glowsAtNight(m, 'emissiveIntensity', 0, NIGHT_LIFT);
  return m;
};

type Rect = { x0: number; x1: number; z0: number; z1: number };
const rectOf = (x: number, z: number, w: number, d: number, pad = 0): Rect => ({ x0: x - w / 2 - pad, x1: x + w / 2 + pad, z0: z - d / 2 - pad, z1: z + d / 2 + pad });
const inRect = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

export function buildStreetDressing(city: CityConfig): THREE.Group {
  const root = new THREE.Group();
  root.name = 'street-dressing';
  const rand = rng(0x86_0086);
  const b = new Batch();

  const M = {
    sidewalk: mat(0x8c8a84, 0.93, 0.02),
    kerb: prop(0x6b6a66, 0.9, 0.04),
    edgeLine: prop(0xe8e4d8, 0.7, 0.02),
    grass: mat(0x6f8a4a, 0.97, 0), // light enough to stay green, not a black hole, under the night lamps
    dirt: mat(0x6f6252, 0.97, 0),
    gravel: mat(0x86817a, 0.96, 0.02),
    lotTar: mat(0x45454a, 0.9, 0.02),
    lotLine: mat(0xd8d2c0, 0.7, 0.02),
    hydrant: prop(0xc62828, 0.55, 0.2),
    newsBlue: prop(0x1f5fbf, 0.5, 0.25),
    newsYellow: prop(0xe8b31c, 0.5, 0.2),
    newsWindow: prop(0xd9dde3, 0.3, 0.1),
    boothFrame: mat(0x2b2f36, 0.5, 0.5),
    boothGlass: new THREE.MeshStandardMaterial({ color: 0x9fc3d9, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.45 }),
    boothSign: glowMat(0x4fa8ff, 0.4, 1.6),
    benchWood: prop(0x7a4f2c, 0.85, 0.02),
    iron: prop(0x26292e, 0.6, 0.6),
    binGreen: prop(0x2f5a3a, 0.7, 0.15),
    concrete: prop(0x9a968e, 0.92, 0.02),
    bush: prop(0x3f6b34, 0.95, 0),
    dumpster: prop(0x2c5d46, 0.7, 0.3),
    dumpsterLid: prop(0x1b1e22, 0.8, 0.2),
    paper: prop(0xe6e1d6, 0.95, 0),
    can: prop(0xb8bec6, 0.35, 0.7),
    door: mat(0x1a1d24, 0.6, 0.3),
    doorGlow: glowMat(0xffc977, 0.25, 1.8),
    frame: prop(0x3a3d44, 0.6, 0.4),
    pallet: prop(0x9a7448, 0.9, 0),
    carton: prop(0xb38b5d, 0.9, 0),
    drum: prop(0x2f61a8, 0.6, 0.35),
    drumRed: prop(0xa8322f, 0.6, 0.35),
    bollard: prop(0xe2b51a, 0.6, 0.2),
    container: prop(0xa8452d, 0.75, 0.35),
  };
  const AWNINGS = [0xd9475f, 0x2f8f83, 0xe39b2d, 0x3f6fd1, 0x8c4fc0].map((c) => prop(c, 0.75, 0.02));
  const awningStripe = prop(0xf2ece0, 0.75, 0.02);

  /* ---------------- what to keep clear of ---------------- */
  const roads = city.roads;
  const runwayIds = new Set(city.landingStrips?.map((strip) => strip.id));
  const roadRects = roads.map((r) => rectOf(r.x, r.z, r.width, r.depth));
  const inRoad = (x: number, z: number, pad = 0, skip = -1) => roads.some((r, i) => i !== skip && isInsideRoad(r, x, z, pad));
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

  /* ---------------- sidewalks, kerbs and edge lines ---------------- */
  // Each road gets a sidewalk on both sides, cut wherever it would cross another road, the canal, a ramp,
  // a garage deck or a walk-in interior. Runs are sampled every metre and merged into strips.
  const sidewalkRuns: { road: RoadDef; side: number; a: number; b: number }[] = [];
  roads.forEach((r, ri) => {
    if (r.shape === 'circle' || r.surface === 'dirt' || runwayIds.has(r.id)) return;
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
  for (const run of sidewalkRuns) {
    const r = run.road;
    const ns = r.orientation === 'ns';
    const len = run.b - run.a + 1;
    const mid = (run.a + run.b) / 2;
    const off = (ns ? r.width : r.depth) / 2 + SIDEWALK_W / 2;
    const cx = ns ? r.x + run.side * off : r.x + mid;
    const cz = ns ? r.z + mid : r.z + run.side * off;
    b.box(ns ? SIDEWALK_W : len, SIDEWALK_TOP, ns ? len : SIDEWALK_W, M.sidewalk, cx, SIDEWALK_TOP / 2, cz);
    // kerb lip on the road edge
    const kx = ns ? r.x + run.side * ((r.width / 2) + 0.1) : cx;
    const kz = ns ? cz : r.z + run.side * ((r.depth / 2) + 0.1);
    b.box(ns ? 0.2 : len, SIDEWALK_TOP + 0.03, ns ? len : 0.2, M.kerb, kx, (SIDEWALK_TOP + 0.03) / 2, kz);
    // paving joints every 3 m
    for (let t = run.a + 1.5; t < run.b; t += 3) {
      const jx = ns ? cx : r.x + t;
      const jz = ns ? r.z + t : cz;
      b.box(ns ? SIDEWALK_W - 0.3 : 0.05, 0.004, ns ? 0.05 : SIDEWALK_W - 0.3, M.kerb, jx, SIDEWALK_TOP + 0.002, jz);
    }
  }
  // solid white edge lines, 0.5 m inside each road edge, broken at junctions (same width everywhere)
  roads.forEach((r, ri) => {
    if (r.shape === 'circle' || r.surface === 'dirt' || runwayIds.has(r.id)) return;
    const ns = r.orientation === 'ns';
    const half = (ns ? r.depth : r.width) / 2;
    const off = (ns ? r.width : r.depth) / 2 - 0.5;
    for (const side of [-1, 1]) {
      let start: number | null = null;
      for (let t = -half; t <= half + 0.001; t += 1) {
        const x = ns ? r.x + side * off : r.x + t;
        const z = ns ? r.z + t : r.z + side * off;
        const ok = !inRoad(x, z, 1.0, ri) && !inCanal(z, 0);
        if (ok && start === null) start = t;
        if ((!ok || t + 1 > half + 0.001) && start !== null) {
          const end = ok ? t : t - 1;
          if (end - start >= 2) {
            const m = (start + end) / 2;
            const len = end - start;
            b.box(ns ? 0.16 : len, 0.012, ns ? len : 0.16, M.edgeLine, ns ? x : r.x + m, 0.031, ns ? r.z + m : z);
          }
          start = null;
        }
      }
    }
  });

  /* ---------------- street furniture along the sidewalks ---------------- */
  type PropFn = (x: number, z: number, yaw: number) => void;
  const local = (x: number, z: number, yaw: number, lx: number, lz: number) => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz] as const;
  const y0 = SIDEWALK_TOP;
  const hydrant: PropFn = (x, z, yaw) => {
    b.add(UNIT_CYL, M.hydrant, x, y0 + 0.3, z, yaw, 0.26, 0.6, 0.26);
    b.add(UNIT_CYL, M.hydrant, x, y0 + 0.66, z, yaw, 0.2, 0.14, 0.2);
    for (const s of [-1, 1]) {
      const [nx, nz] = local(x, z, yaw, s * 0.17, 0);
      b.box(0.12, 0.1, 0.1, M.hydrant, nx, y0 + 0.42, nz, yaw);
    }
  };
  const newsBoxes: PropFn = (x, z, yaw) => {
    [M.newsBlue, M.newsYellow, M.newsBlue].slice(0, 2 + Math.floor(rand() * 2)).forEach((m, i) => {
      const [px, pz] = local(x, z, yaw, (i - 0.5) * 0.55, 0);
      b.box(0.48, 0.95, 0.42, m, px, y0 + 0.475, pz, yaw);
      const [wx, wz] = local(x, z, yaw, (i - 0.5) * 0.55, 0.215);
      b.box(0.34, 0.26, 0.02, M.newsWindow, wx, y0 + 0.7, wz, yaw);
    });
  };
  const phoneBooth: PropFn = (x, z, yaw) => {
    for (const [lx, lz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
      const [px, pz] = local(x, z, yaw, lx, lz);
      b.box(0.08, 2.3, 0.08, M.boothFrame, px, y0 + 1.15, pz, yaw);
    }
    b.box(0.92, 0.1, 0.92, M.boothFrame, x, y0 + 2.33, z, yaw);
    b.box(0.92, 0.22, 0.94, M.boothSign, x, y0 + 2.18, z, yaw);
    b.box(0.86, 1.8, 0.86, M.boothGlass, x, y0 + 1.15, z, yaw);
    const [tx, tz] = local(x, z, yaw, 0, -0.32);
    b.box(0.3, 0.45, 0.14, M.iron, tx, y0 + 1.3, tz, yaw);
  };
  const bench: PropFn = (x, z, yaw) => {
    b.box(1.7, 0.06, 0.45, M.benchWood, x, y0 + 0.45, z, yaw);
    const [bx, bz] = local(x, z, yaw, 0, -0.24);
    b.box(1.7, 0.4, 0.05, M.benchWood, bx, y0 + 0.72, bz, yaw, -0.15);
    for (const s of [-0.75, 0.75]) {
      const [lx, lz] = local(x, z, yaw, s, 0);
      b.box(0.06, 0.45, 0.45, M.iron, lx, y0 + 0.225, lz, yaw);
    }
  };
  const bin: PropFn = (x, z, yaw) => {
    b.add(UNIT_CYL, M.binGreen, x, y0 + 0.42, z, yaw, 0.52, 0.84, 0.52);
    b.add(UNIT_CYL, M.iron, x, y0 + 0.86, z, yaw, 0.56, 0.05, 0.56);
  };
  const planter: PropFn = (x, z, yaw) => {
    b.box(1.2, 0.5, 1.2, M.concrete, x, y0 + 0.25, z, yaw);
    b.add(UNIT_BUSH, M.bush, x, y0 + 0.85, z, yaw * 3, 1.15, 0.9, 1.15);
  };
  const litter: PropFn = (x, z, yaw) => {
    for (let i = 0; i < 3; i++) {
      const [px, pz] = local(x, z, yaw, (rand() - 0.5) * 1.6, (rand() - 0.5) * 1.2);
      if (rand() < 0.6) b.box(0.22, 0.01, 0.16, M.paper, px, y0 + 0.006, pz, rand() * 6);
      else b.add(UNIT_CYL, M.can, px, y0 + 0.035, pz, rand() * 6, 0.07, 0.12, 0.07, Math.PI / 2);
    }
  };
  const STREET: [PropFn, number, number][] = [
    // fn, weight, clearance radius
    [hydrant, 3, 2.5],
    [newsBoxes, 2, 3],
    [phoneBooth, 1.2, 3.5],
    [bench, 2, 3],
    [bin, 3, 2.5],
    [planter, 2, 3],
    [litter, 3, 2],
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
      const [fn, , rad] = pick();
      if (!clear(x, z, { building: 0.2, spacing: rad })) continue;
      fn(x, z, yaw);
      placed.push({ x, z });
    }
  }

  /* ---------------- building entrances, awnings and dumpsters ---------------- */
  const distToRoad = (x: number, z: number) =>
    Math.min(...roadRects.map((rc) => Math.hypot(Math.max(rc.x0 - x, 0, x - rc.x1), Math.max(rc.z0 - z, 0, z - rc.z1))));
  city.buildings.forEach((bd: BuildingDef, i) => {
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
    const yaw = Math.atan2(f.nx, f.nz); // +Z of the fittings points out of the face
    const fx = bd.x + f.nx * (bd.width / 2);
    const fz = bd.z + f.nz * (bd.depth / 2);
    const tall = bd.height > 14;
    const doorW = tall ? 2.6 : 1.6;
    const [dx, dz] = local(fx, fz, yaw, 0, 0.06);
    b.box(doorW + 0.3, 2.75, 0.1, M.frame, dx, 1.375, dz, yaw);
    const [gx, gz] = local(fx, fz, yaw, 0, 0.12);
    b.box(doorW, 2.5, 0.04, M.door, gx, 1.25, gz, yaw);
    const [lx, lz] = local(fx, fz, yaw, 0, 0.15);
    b.box(doorW * 0.9, 0.12, 0.02, M.doorGlow, lx, 2.3, lz, yaw);
    // side windows flanking the door on shops
    if (!tall && f.w > 7) {
      for (const s of [-1, 1]) {
        const [wx, wz] = local(fx, fz, yaw, s * (doorW / 2 + 1.5), 0.08);
        b.box(2.2, 1.5, 0.05, M.doorGlow, wx, 1.4, wz, yaw);
        const [mx, mz] = local(fx, fz, yaw, s * (doorW / 2 + 1.5), 0.11);
        b.box(0.06, 1.5, 0.04, M.frame, mx, 1.4, mz, yaw);
      }
    }
    // a striped awning (shops) or a flat canopy (towers) over the entrance
    const awW = tall ? doorW + 2.2 : Math.min(f.w - 1, doorW + 6.4);
    const [ax, az] = local(fx, fz, yaw, 0, 0.75);
    if (tall) b.box(awW, 0.22, 1.6, M.frame, ax, 3.3, az, yaw);
    else {
      const awMat = AWNINGS[i % AWNINGS.length];
      const n = Math.max(3, Math.round(awW / 0.9));
      for (let k = 0; k < n; k++) {
        const [sx, sz] = local(fx, fz, yaw, -awW / 2 + (k + 0.5) * (awW / n), 0.75);
        b.box(awW / n + 0.002, 0.06, 1.55, k % 2 ? awningStripe : awMat, sx, 3.05, sz, yaw, 0.38);
      }
      const [vx, vz] = local(fx, fz, yaw, 0, 1.48);
      b.box(awW, 0.28, 0.04, awMat, vx, 2.62, vz, yaw);
    }
    // a dumpster against a side wall away from the entrance
    const back = faces[faces.length - 1];
    const along = back.nx === 0 ? bd.width : bd.depth;
    const ox = bd.x + back.nx * (bd.width / 2 + 1.0) + (back.nx === 0 ? along * 0.25 : 0);
    const oz = bd.z + back.nz * (bd.depth / 2 + 1.0) + (back.nz === 0 ? along * 0.25 : 0);
    if (clear(ox, oz, { building: 0, spacing: 3 })) {
      const dy = Math.atan2(back.nx, back.nz);
      b.box(1.9, 1.15, 1.1, M.dumpster, ox, 0.6, oz, dy);
      const [lx2, lz2] = local(ox, oz, dy, 0, -0.05);
      b.box(1.95, 0.08, 1.15, M.dumpsterLid, lx2, 1.22, lz2, dy, -0.08);
      b.add(UNIT_BUSH, M.dumpsterLid, ox + 1.3 * Math.cos(dy), 0.25, oz - 1.3 * Math.sin(dy), 0, 0.6, 0.5, 0.55);
      placed.push({ x: ox, z: oz });
    }
  });

  /* ---------------- ground breakup: grass, dirt and gravel lots ---------------- */
  const CELL = 6;
  const kinds = [M.grass, M.dirt, M.gravel, M.lotTar, M.grass];
  const cellKinds = new Map<string, THREE.Material>();
  const groundHalfX = city.groundDressingHalfX ?? city.worldHalfX;
  const groundHalfZ = city.groundDressingHalfZ ?? city.worldHalfZ;
  for (let x = -city.worldHalfX + CELL; x < city.worldHalfX - CELL; x += CELL)
    for (let z = -city.worldHalfZ + CELL; z < city.worldHalfZ - CELL; z += CELL) {
      const cx = x + CELL / 2;
      const cz = z + CELL / 2;
      if ((Math.abs(cx) > groundHalfX || Math.abs(cz) > groundHalfZ) && !city.districts.some((district) =>
        x >= district.minX && x + CELL <= district.maxX && z >= district.minZ && z + CELL <= district.maxZ
      )) continue;
      if (city.districts.some((district) => district.naturalGround &&
        cx >= district.minX && cx <= district.maxX && cz >= district.minZ && cz <= district.maxZ
      )) continue;
      const corners = [[x, z], [x + CELL, z], [x, z + CELL], [x + CELL, z + CELL], [cx, cz]];
      const free = corners.every(([px, pz]) =>
        !inRoad(px, pz, SIDEWALK_W + 0.6) &&
        !inCanal(pz, 3) &&
        !buildingRects.some((r) => inRect({ x0: r.x0 - 1, x1: r.x1 + 1, z0: r.z0 - 1, z1: r.z1 + 1 }, px, pz)) &&
        !blockers.some((r) => inRect(r, px, pz)) &&
        !circles.some((c) => Math.hypot(px - c.x, pz - c.z) < c.r)
      );
      if (!free) continue;
      const k = (Math.abs(Math.floor(cx / 30) * 7 + Math.floor(cz / 30) * 13) >>> 0) % kinds.length;
      const m = kinds[k];
      cellKinds.set(`${x},${z}`, m);
      b.box(CELL, 0.03, CELL, m, cx, 0.015, cz);
      if (m === M.lotTar) {
        for (let s = 0; s < 3; s++) b.box(0.12, 0.006, 4.2, M.lotLine, x + 1 + s * 2.2, 0.033, cz);
      } else if (m === M.grass && rand() < 0.3) {
        b.add(UNIT_BUSH, M.bush, cx + (rand() - 0.5) * 3, 0.35, cz + (rand() - 0.5) * 3, rand() * 6, 1.2, 0.8, 1.2);
      } else if (m === M.dirt && rand() < 0.25) {
        litter(cx, cz, rand() * 6);
      }
    }

  // Grass beds and tarmac lots go near-black at night and read as holes in the ground: give each patch a pale
  // concrete edge on its outer sides only (not between neighbouring cells of the same kind), so it has a rim.
  const RIM = 0.18;
  for (const [key, m] of cellKinds) {
    if (m !== M.grass && m !== M.lotTar) continue;
    const [x, z] = key.split(',').map(Number);
    const same = (dx: number, dz: number) => cellKinds.get(`${x + dx * CELL},${z + dz * CELL}`) === m;
    if (!same(0, -1)) b.box(CELL, 0.06, RIM, M.sidewalk, x + CELL / 2, 0.03, z + RIM / 2);
    if (!same(0, 1)) b.box(CELL, 0.06, RIM, M.sidewalk, x + CELL / 2, 0.03, z + CELL - RIM / 2);
    if (!same(-1, 0)) b.box(RIM, 0.06, CELL, M.sidewalk, x + RIM / 2, 0.03, z + CELL / 2);
    if (!same(1, 0)) b.box(RIM, 0.06, CELL, M.sidewalk, x + CELL - RIM / 2, 0.03, z + CELL / 2);
  }

  /* ---------------- dock clutter at freight drop-offs and pickups ---------------- */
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
      const yaw = a + Math.PI / 2;
      const by = n.baseY;
      const kind = i % 3;
      if (kind === 0) {
        // pallet stack with cartons
        b.box(1.2, 0.14, 1.0, M.pallet, x, by + 0.07, z, yaw);
        b.box(1.1, 0.5, 0.9, M.carton, x, by + 0.39, z, yaw);
        if (rand() < 0.6) b.box(0.9, 0.4, 0.7, M.carton, x, by + 0.84, z, yaw + 0.2);
      } else if (kind === 1) {
        // oil drums
        for (let d = 0; d < 3; d++) {
          const [px, pz] = local(x, z, yaw, (d - 1) * 0.62, rand() * 0.2);
          b.add(UNIT_CYL, d === 1 ? M.drumRed : M.drum, px, by + 0.45, pz, 0, 0.58, 0.9, 0.58);
        }
      } else {
        // yellow bollards
        for (let d = 0; d < 2; d++) {
          const [px, pz] = local(x, z, yaw, (d - 0.5) * 1.4, 0);
          b.add(UNIT_CYL, M.bollard, px, by + 0.5, pz, 0, 0.26, 1.0, 0.26);
        }
      }
      placed.push({ x, z });
    }
  }

  b.build(root);
  return root;
}
