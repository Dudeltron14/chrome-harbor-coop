import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nightGlowSignature } from './atmosphere';

/**
 * Static scene batching: the city is built from hundreds of small boxes, each its own mesh with its own
 * material, so a frame costs ~800 draw calls (twice that with shadows) for under 30k triangles, and the
 * renderer spends its time on per-call overhead rather than drawing. This merges the static part of a
 * built scene, after it is built, into one mesh per (material look, shadow flags, map cell).
 *
 * Anything runtime code holds on to is left alone: pass those objects (and materials) in `keep`; every
 * Object3D and Material reachable from the given handle values is kept as is, with its whole subtree.
 * Map cells keep frustum culling working, so geometry behind the camera is still skipped.
 */

const CELL = 80;

export interface BatchStats {
  meshesBefore: number;
  meshesMerged: number;
  batches: number;
}

/** Collects every Object3D and Material reachable from runtime handles (arrays, maps, plain objects). */
function collectKept(values: unknown[], objects: Set<THREE.Object3D>, materials: Set<THREE.Material>): void {
  const seen = new Set<unknown>();
  const visit = (v: unknown, depth: number): void => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 4) return;
    seen.add(v);
    if (v instanceof THREE.Object3D) {
      v.traverse((o) => {
        objects.add(o);
        const m = (o as THREE.Mesh).material;
        if (m) for (const mm of Array.isArray(m) ? m : [m]) materials.add(mm);
      });
      return;
    }
    if (v instanceof THREE.Material) {
      materials.add(v);
      return;
    }
    if (v instanceof Map) {
      for (const x of v.values()) visit(x, depth + 1);
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) visit(x, depth + 1);
      return;
    }
    for (const x of Object.values(v)) visit(x, depth + 1);
  };
  for (const v of values) visit(v, 0);
}

/** Look of a material: two materials with the same key render identically, so their meshes can share one. */
function materialKey(m: THREE.Material): string | null {
  if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshBasicMaterial)) return null;
  const parts: (string | number | boolean)[] = [
    m.type, m.color.getHexString(), m.side, m.transparent, m.opacity, m.depthWrite, m.depthTest, m.toneMapped, m.fog,
    m.vertexColors, m.blending, m.alphaTest, m.map?.uuid ?? '-', m.visible,
    m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits,
    // the scene is batched at its daytime values: materials that only differ after dark must stay apart
    nightGlowSignature(m),
  ];
  if (m instanceof THREE.MeshStandardMaterial) {
    parts.push(m.roughness, m.metalness, m.flatShading, m.emissive.getHexString(), m.emissiveIntensity, m.emissiveMap?.uuid ?? '-', m.envMapIntensity);
  }
  // Materials with custom shader hooks or extra maps are never shared.
  if (m.onBeforeCompile.toString() !== THREE.Material.prototype.onBeforeCompile.toString()) return null;
  if ((m as THREE.MeshStandardMaterial).normalMap || (m as THREE.MeshStandardMaterial).alphaMap) return null;
  return parts.join('|');
}

export function batchStaticMeshes(root: THREE.Object3D, keep: unknown[]): BatchStats {
  const keptObjects = new Set<THREE.Object3D>();
  const keptMaterials = new Set<THREE.Material>();
  collectKept(keep, keptObjects, keptMaterials);
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const canonical = new Map<string, THREE.Material>();
  const groups = new Map<string, { material: THREE.Material; cast: boolean; receive: boolean; order: number; parts: THREE.BufferGeometry[]; sources: THREE.Mesh[] }>();
  let meshesBefore = 0;
  const center = new THREE.Vector3();

  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshesBefore++;
    if (keptObjects.has(mesh)) return;
    if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (Array.isArray(mesh.material) || keptMaterials.has(mesh.material)) return;
    if (mesh.morphTargetInfluences?.length || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    // hidden anywhere up the chain: runtime code may reveal it later
    for (let p: THREE.Object3D | null = mesh; p && p !== root; p = p.parent) if (!p.visible) return;
    // transparent surfaces need per-object depth sorting
    if (mesh.material.transparent) return;
    const key = materialKey(mesh.material);
    if (key === null) return;

    let material = canonical.get(key);
    if (!material) {
      material = mesh.material;
      canonical.set(key, material);
    }
    const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld));
    // flat-shaded geometry carries no useful normals; keep the attribute set uniform for merging
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((geo.attributes.position.count) * 2), 2));
    geo.morphAttributes = {};
    geo.clearGroups();

    mesh.getWorldPosition(center);
    const cell = `${Math.floor(center.x / CELL)},${Math.floor(center.z / CELL)}`;
    const gk = `${key}#${mesh.castShadow}${mesh.receiveShadow}#${mesh.renderOrder}#${cell}`;
    let g = groups.get(gk);
    if (!g) {
      g = { material, cast: mesh.castShadow, receive: mesh.receiveShadow, order: mesh.renderOrder, parts: [], sources: [] };
      groups.set(gk, g);
    }
    g.parts.push(geo);
    g.sources.push(mesh);
  });

  let meshesMerged = 0;
  let batches = 0;
  for (const g of groups.values()) {
    if (g.sources.length < 2) continue;
    const merged = mergeGeometries(g.parts, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const batch = new THREE.Mesh(merged, g.material);
    batch.name = 'static-batch';
    batch.castShadow = g.cast;
    batch.receiveShadow = g.receive;
    batch.renderOrder = g.order;
    batch.matrixAutoUpdate = false;
    root.add(batch);
    batch.updateMatrix();
    for (const m of g.sources) {
      m.removeFromParent();
      meshesMerged++;
    }
    batches++;
  }
  // the per-mesh copies were only inputs to the merge
  for (const g of groups.values()) for (const p of g.parts) p.dispose();
  root.updateMatrixWorld(true);
  return { meshesBefore, meshesMerged, batches };
}
