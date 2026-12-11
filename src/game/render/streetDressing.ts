import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityConfig } from '../data/types';
import { inRect, localToWorld, rng, SIDEWALK_TOP, SIDEWALK_W, streetLayout } from '../data/streetLayout';
import { glowsAtNight } from './atmosphere';
import { buildPropMeshes, type PropMeshes } from './propMeshes';

/**
 * Street set dressing (#33): sidewalks with kerbs, painted edge lines, building entrances and awnings,
 * street furniture (hydrants, news boxes, phone booths, benches, bins, planters, dumpsters), litter,
 * broken-up ground (grass, dirt and gravel lots) and dock clutter around freight drop-offs.
 *
 * Where things go comes from the shared street layout (`data/streetLayout.ts`); the props themselves are
 * prop-library assets drawn as instanced meshes (`propMeshes.ts`). Sidewalks, kerbs, edge lines, entrances,
 * ground breakup and litter are static and merged into one mesh per material.
 */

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

export interface StreetDressing {
  group: THREE.Group;
  /** The prop-library instances (street furniture, dumpsters, dock clutter), poseable one by one */
  props: PropMeshes;
}

export function buildStreetDressing(city: CityConfig): StreetDressing {
  const root = new THREE.Group();
  root.name = 'street-dressing';
  const layout = streetLayout(city);
  const { inRoad, inCanal, buildingRects, blockers, circles } = layout.keep;
  const rand = rng(0x86_0087); // litter and ground breakup only: placement comes from the layout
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

  /* ---------------- sidewalks, kerbs and edge lines ---------------- */
  for (const run of layout.sidewalkRuns) {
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
  const runwayIds = new Set(city.landingStrips?.map((strip) => strip.id));
  city.roads.forEach((r, ri) => {
    if (r.shape === 'circle' || r.surface === 'dirt' || runwayIds.has(r.id)) return; // no edge lines on cul-de-sacs, dirt or strips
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

  /* ---------------- prop-library street furniture, dumpsters and dock clutter ---------------- */
  const props = buildPropMeshes(layout.props, M);
  root.add(props.group);

  /* ---------------- litter (decoration only) ---------------- */
  type PropFn = (x: number, z: number, yaw: number) => void;
  const local = localToWorld;
  const y0 = SIDEWALK_TOP;
  const litter: PropFn = (x, z, yaw) => {
    for (let i = 0; i < 3; i++) {
      const [px, pz] = local(x, z, yaw, (rand() - 0.5) * 1.6, (rand() - 0.5) * 1.2);
      if (rand() < 0.6) b.box(0.22, 0.01, 0.16, M.paper, px, y0 + 0.006, pz, rand() * 6);
      else b.add(UNIT_CYL, M.can, px, y0 + 0.035, pz, rand() * 6, 0.07, 0.12, 0.07, Math.PI / 2);
    }
  };
  for (const p of layout.props) if (p.asset === 'litter') litter(p.x, p.z, p.yaw);

  /* ---------------- building entrances and awnings ---------------- */
  for (const e of layout.entrances) {
    const { fx, fz, yaw, tall } = e;
    const i = e.index;
    const f = { w: e.faceW };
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
  }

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

  b.build(root);
  return { group: root, props };
}
