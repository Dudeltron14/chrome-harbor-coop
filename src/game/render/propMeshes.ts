import * as THREE from 'three';
import { PROP_ASSETS, type PropAssetId, type PropInstance } from '../data/propLibrary';

/**
 * How each prop-library asset looks: a list of parts (box, cylinder or bush) in the asset's own frame
 * (+Z toward the kerb, y = 0 at its base). Every part of every asset is one InstancedMesh, so the whole
 * library costs a few dozen draw calls and any single prop can be moved or tipped over (`setPose`).
 *
 * Street lamps are drawn by the street lighting (`atmosphere.ts`) with their light pools and cones, and
 * litter is scattered decoration drawn with the static dressing; neither has parts here.
 */

type Shape = 'box' | 'cyl' | 'bush';
/** Material keys the caller supplies (the dressing's shared materials, night lift included). */
export type PropMaterialKey =
  | 'hydrant' | 'newsBlue' | 'newsYellow' | 'newsWindow' | 'boothFrame' | 'boothGlass' | 'boothSign' | 'benchWood' | 'iron'
  | 'binGreen' | 'concrete' | 'bush' | 'dumpster' | 'dumpsterLid' | 'pallet' | 'carton' | 'drum' | 'drumRed' | 'bollard';

interface Part {
  shape: Shape;
  mat: PropMaterialKey;
  /** size (x, y, z) */
  s: [number, number, number];
  /** position (x, y, z) in the asset frame */
  p: [number, number, number];
  yaw?: number;
  pitch?: number;
  /** only drawn for these variants (default: all) */
  variants?: number[];
}

const newsRow = (n: number, variant: number): Part[] =>
  Array.from({ length: n }, (_, i) => {
    const lx = (i - (n - 1) / 2) * 0.55;
    return [
      { shape: 'box', mat: i === 1 ? 'newsYellow' : 'newsBlue', s: [0.48, 0.95, 0.42], p: [lx, 0.475, 0], variants: [variant] },
      { shape: 'box', mat: 'newsWindow', s: [0.34, 0.26, 0.02], p: [lx, 0.7, 0.215], variants: [variant] },
    ] as Part[];
  }).flat();

export const PROP_PARTS: Partial<Record<PropAssetId, Part[]>> = {
  hydrant: [
    { shape: 'cyl', mat: 'hydrant', s: [0.26, 0.6, 0.26], p: [0, 0.3, 0] },
    { shape: 'cyl', mat: 'hydrant', s: [0.2, 0.14, 0.2], p: [0, 0.66, 0] },
    { shape: 'box', mat: 'hydrant', s: [0.12, 0.1, 0.1], p: [-0.17, 0.42, 0] },
    { shape: 'box', mat: 'hydrant', s: [0.12, 0.1, 0.1], p: [0.17, 0.42, 0] },
  ],
  news_boxes: [...newsRow(2, 0), ...newsRow(3, 1)],
  phone_booth: [
    ...[[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]].map(([x, z]): Part => ({ shape: 'box', mat: 'boothFrame', s: [0.08, 2.3, 0.08], p: [x, 1.15, z] })),
    { shape: 'box', mat: 'boothFrame', s: [0.92, 0.1, 0.92], p: [0, 2.33, 0] },
    { shape: 'box', mat: 'boothSign', s: [0.92, 0.22, 0.94], p: [0, 2.18, 0] },
    { shape: 'box', mat: 'boothGlass', s: [0.86, 1.8, 0.86], p: [0, 1.15, 0] },
    { shape: 'box', mat: 'iron', s: [0.3, 0.45, 0.14], p: [0, 1.3, -0.32] },
  ],
  bench: [
    { shape: 'box', mat: 'benchWood', s: [1.7, 0.06, 0.45], p: [0, 0.45, 0] },
    { shape: 'box', mat: 'benchWood', s: [1.7, 0.4, 0.05], p: [0, 0.72, -0.24], pitch: -0.15 },
    { shape: 'box', mat: 'iron', s: [0.06, 0.45, 0.45], p: [-0.75, 0.225, 0] },
    { shape: 'box', mat: 'iron', s: [0.06, 0.45, 0.45], p: [0.75, 0.225, 0] },
  ],
  bin: [
    { shape: 'cyl', mat: 'binGreen', s: [0.52, 0.84, 0.52], p: [0, 0.42, 0] },
    { shape: 'cyl', mat: 'iron', s: [0.56, 0.05, 0.56], p: [0, 0.86, 0] },
  ],
  planter: [
    { shape: 'box', mat: 'concrete', s: [1.2, 0.5, 1.2], p: [0, 0.25, 0] },
    { shape: 'bush', mat: 'bush', s: [1.15, 0.9, 1.15], p: [0, 0.85, 0] },
  ],
  dumpster: [
    { shape: 'box', mat: 'dumpster', s: [1.9, 1.15, 1.1], p: [0, 0.6, 0] },
    { shape: 'box', mat: 'dumpsterLid', s: [1.95, 0.08, 1.15], p: [0, 1.22, -0.05], pitch: -0.08 },
    { shape: 'bush', mat: 'dumpsterLid', s: [0.6, 0.5, 0.55], p: [1.3, 0.25, 0] },
  ],
  pallet_stack: [
    { shape: 'box', mat: 'pallet', s: [1.2, 0.14, 1.0], p: [0, 0.07, 0] },
    { shape: 'box', mat: 'carton', s: [1.1, 0.5, 0.9], p: [0, 0.39, 0] },
    { shape: 'box', mat: 'carton', s: [0.9, 0.4, 0.7], p: [0, 0.84, 0], yaw: 0.2, variants: [1] },
  ],
  drum_row: [-1, 0, 1].map((d): Part => ({ shape: 'cyl', mat: d === 0 ? 'drumRed' : 'drum', s: [0.58, 0.9, 0.58], p: [d * 0.62, 0.45, 0] })),
  bollard_pair: [-0.7, 0.7].map((x): Part => ({ shape: 'cyl', mat: 'bollard', s: [0.26, 1.0, 0.26], p: [x, 0.5, 0] })),
};

const UNIT: Record<Shape, THREE.BufferGeometry> = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  bush: new THREE.DodecahedronGeometry(0.5, 0),
};

/** A part's geometry with its size, tilt and offset baked in: instance matrices then only place the prop. */
function partGeometry(part: Part): THREE.BufferGeometry {
  const g = UNIT[part.shape].clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...part.p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(part.pitch ?? 0, part.yaw ?? 0, 0, 'YXZ')),
    new THREE.Vector3(...part.s)
  );
  g.applyMatrix4(m);
  return g;
}

export interface PropMeshes {
  group: THREE.Group;
  /** Place one prop's parts with this world matrix (its standing pose is translate(x, y, z) · rotateY(yaw)). */
  setPose(id: string, world: THREE.Matrix4): void;
  /** The standing pose of a placed prop */
  restPose(id: string, out: THREE.Matrix4): THREE.Matrix4;
}

/** Draws every instance that has parts, one InstancedMesh per asset part. */
export function buildPropMeshes(instances: readonly PropInstance[], materials: Record<PropMaterialKey, THREE.Material>): PropMeshes {
  const group = new THREE.Group();
  group.name = 'prop-library';
  const slots = new Map<string, { mesh: THREE.InstancedMesh; index: number }[]>();
  const byId = new Map(instances.map((p) => [p.id, p]));
  const rest = (p: PropInstance, out: THREE.Matrix4) => out.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z);
  const mtx = new THREE.Matrix4();
  for (const [asset, parts] of Object.entries(PROP_PARTS) as [PropAssetId, Part[]][]) {
    for (const part of parts) {
      const owners = instances.filter((p) => p.asset === asset && (!part.variants || part.variants.includes(p.variant)));
      if (!owners.length) continue;
      const mat = materials[part.mat];
      const mesh = new THREE.InstancedMesh(partGeometry(part), mat, owners.length);
      mesh.name = `${asset}:${part.mat}`;
      mesh.castShadow = !(mat as THREE.MeshStandardMaterial).transparent;
      mesh.receiveShadow = true;
      owners.forEach((p, i) => {
        mesh.setMatrixAt(i, rest(p, mtx));
        let list = slots.get(p.id);
        if (!list) slots.set(p.id, (list = []));
        list.push({ mesh, index: i });
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return {
    group,
    setPose(id, world) {
      for (const { mesh, index } of slots.get(id) ?? []) {
        mesh.setMatrixAt(index, world);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    restPose(id, out) {
      const p = byId.get(id);
      return p ? rest(p, out) : out.identity();
    },
  };
}

/** What the renderer needs to know about a prop's knocked state (the sim's PropBody fits) */
export interface PropFallState {
  id: string;
  knockedUntil: number;
  knockedAt: number;
  fallYaw: number;
}

const FALL_SEC = 0.45;
const _a = new THREE.Matrix4();
const _b = new THREE.Matrix4();

/**
 * A prop's world matrix: standing, or falling and then lying flat toward `fallYaw`. It tips about its leading
 * bottom edge, so it never sinks into the ground. Returns true while the fall is still animating.
 */
export function propPose(p: PropInstance, s: PropFallState | undefined, now: number, out: THREE.Matrix4): boolean {
  if (!s || s.knockedUntil === 0) {
    out.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z);
    return false;
  }
  const t = Math.min(1, Math.max(0, (now - s.knockedAt) / FALL_SEC));
  const angle = (t * t * Math.PI) / 2; // accelerates like a falling post
  const asset = PROP_ASSETS[p.asset];
  const w = asset.variantWidth?.[p.variant] ?? asset.collider?.w ?? 0.3;
  const d = asset.collider?.d ?? 0.3;
  const rel = p.yaw - s.fallYaw;
  const e = (Math.abs(w * Math.sin(rel)) + Math.abs(d * Math.cos(rel))) / 2; // half extent along the fall
  // T(pos) · Ry(fall) · T(0,0,e) · Rx(angle) · T(0,0,-e) · Ry(rel)
  out.makeTranslation(p.x, p.y, p.z).multiply(_a.makeRotationY(s.fallYaw)).multiply(_a.makeTranslation(0, 0, e));
  out.multiply(_b.makeRotationX(angle)).multiply(_a.makeTranslation(0, 0, -e)).multiply(_b.makeRotationY(rel));
  return t < 1;
}
