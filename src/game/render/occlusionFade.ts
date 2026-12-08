import * as THREE from 'three';

/** Opacity a vehicle fades to while it stands between the camera and the player. */
export const OCCLUDER_ALPHA = 0.42;

interface FadeEntry {
  mat: THREE.Material;
  opacity: number;
  transparent: boolean;
}

interface FadeState {
  alpha: number;
  solid: boolean;
  entries: FadeEntry[];
}

/** Which faded object first claimed each material, so a material shared between objects is never ghosted twice. */
const materialOwner = new WeakMap<THREE.Material, THREE.Object3D>();

/**
 * Eases an object's see-through amount toward `targetAlpha` (1 = solid). Materials are faded in place, so
 * rig handles that animate them (sirens, impact flash) keep working; a material already claimed by another
 * object is cloned for this one so props sharing it never ghost along. The originals' transparency/depth
 * settings are restored once it is solid again (no sorting cost at rest).
 */
export function easeObjectFade(root: THREE.Object3D, targetAlpha: number, rate = 0.22): void {
  let state = root.userData.occlusionFade as FadeState | undefined;
  if (!state) {
    if (targetAlpha >= 0.999) return;
    const entries: FadeEntry[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const claim = (m: THREE.Material) => {
        const owner = materialOwner.get(m);
        if (owner === root) return m;
        const c = owner ? m.clone() : m;
        materialOwner.set(c, root);
        entries.push({ mat: c, opacity: c.opacity, transparent: c.transparent });
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(claim) : claim(mesh.material);
    });
    state = { alpha: 1, solid: true, entries };
    root.userData.occlusionFade = state;
  }

  const next = state.alpha + (targetAlpha - state.alpha) * rate;
  state.alpha = Math.abs(next - targetAlpha) < 0.01 ? targetAlpha : next;
  const solid = state.alpha >= 0.999;
  if (solid && state.solid) return;
  const flipped = solid !== state.solid;
  state.solid = solid;
  for (const e of state.entries) {
    if (flipped) e.mat.needsUpdate = true;
    e.mat.transparent = solid ? e.transparent : true;
    e.mat.opacity = solid ? e.opacity : e.opacity * state.alpha;
  }
}
