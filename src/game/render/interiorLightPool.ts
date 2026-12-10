import * as THREE from 'three';

/**
 * Interior point lights, drawn through a fixed pool (#130).
 *
 * three.js evaluates every point light in the scene for every lit pixel, wherever the camera is, so each Big Score
 * interior (a dozen or more lights each) made the whole map more expensive to draw. The city's point lights become
 * data instead: each frame the pool's lights take the colour, intensity, range and position of the nearest ones
 * within `range` of the camera. The scene's light count never changes, so no material has to recompile as the
 * player moves, and the per-pixel cost stays at `size` lights however many interiors the map has.
 *
 * Lights fade out over the last `fade` metres of `range`, so a light leaving the pool is already dark. With `size`
 * at least the most lights ever within `range` of one spot, nothing near the camera looks different. `root` must sit
 * at the world origin (the pool's lights are placed in its frame at the sources' world positions).
 */
export interface InteriorLightPool {
  /** Number of city point lights the pool draws from. */
  readonly sourceCount: number;
  /** Fill the pool from the lights nearest `camera`. */
  update: (camera: THREE.Vector3) => void;
}

interface Source {
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
  decay: number;
  d2: number;
}

export function createInteriorLightPool(root: THREE.Object3D, size = 32, range = 150, fade = 30): InteriorLightPool {
  root.updateMatrixWorld(true);
  const found: THREE.PointLight[] = [];
  root.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) found.push(o as THREE.PointLight);
  });
  const sources: Source[] = found.map((l) => ({
    pos: l.getWorldPosition(new THREE.Vector3()),
    color: l.color.clone(),
    intensity: l.intensity,
    distance: l.distance,
    decay: l.decay,
    d2: 0,
  }));
  // A city with no more lights than the pool keeps its own lights: pooling would only add lights to evaluate.
  if (found.length <= size) return { sourceCount: found.length, update: () => {} };
  for (const l of found) l.removeFromParent();

  const pool: THREE.PointLight[] = [];
  for (let i = 0; i < size; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 1, 2);
    l.name = `interior_light_pool_${i}`;
    pool.push(l);
    root.add(l);
  }

  const near: Source[] = [];
  const update = (camera: THREE.Vector3) => {
    near.length = 0;
    for (const s of sources) {
      s.d2 = (s.pos.x - camera.x) ** 2 + (s.pos.y - camera.y) ** 2 + (s.pos.z - camera.z) ** 2;
      if (s.d2 < range * range) near.push(s);
    }
    if (near.length > size) near.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < size; i++) {
      const l = pool[i];
      const s = near[i];
      if (!s) {
        l.intensity = 0;
        continue;
      }
      const d = Math.sqrt(s.d2);
      const k = Math.min(1, (range - d) / fade);
      l.position.copy(s.pos);
      l.color.copy(s.color);
      l.intensity = s.intensity * k * k * (3 - 2 * k);
      l.distance = s.distance;
      l.decay = s.decay;
    }
  };
  return { sourceCount: sources.length, update };
}
