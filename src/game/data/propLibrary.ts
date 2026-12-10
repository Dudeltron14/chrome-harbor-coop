import type { SolidBox } from '../sim/math';

/**
 * Prop library: the reusable street assets placed around the world (lamps, street furniture, dock clutter).
 *
 * Each asset is declared once here with its collision footprint and whether a car knocks it over. The layout
 * (`streetLayout.ts`) places instances of these assets; the renderer draws every instance from the asset's
 * parts (`render/propMeshes.ts`), and the sim and camera build colliders from the same instances. To add a new
 * prop to the world, add it here and give it parts in `propMeshes.ts`: it then draws and collides everywhere.
 *
 * Frame: an asset's +Z points from the sidewalk toward the kerb (furniture faces the road); y = 0 is its base.
 */
export type PropAssetId =
  | 'street_lamp'
  | 'hydrant'
  | 'news_boxes'
  | 'phone_booth'
  | 'bench'
  | 'bin'
  | 'planter'
  | 'litter'
  | 'dumpster'
  | 'pallet_stack'
  | 'drum_row'
  | 'bollard_pair';

/** Collision footprint in the asset's own frame: w along local X, d along local Z, h up from the base. */
export interface PropCollider {
  w: number;
  d: number;
  h: number;
}

export interface PropAsset {
  label: string;
  /** null: decoration only (litter), nothing collides with it */
  collider: PropCollider | null;
  /** Light props (lamps, hydrants, bins, benches) are knocked flat by a car; the rest stay rigid. */
  knockable: boolean;
  /** Per-variant collider width, for assets whose size varies (a row of 2 or 3 news boxes) */
  variantWidth?: readonly number[];
  /** kg: a knockable prop flies as a rigid body of this mass once a vehicle breaks it loose */
  mass?: number;
  /** share of a hit that reaches a prop bolted down (the rest goes into shearing it off); default 1, loose */
  anchored?: number;
}

export const PROP_ASSETS: Record<PropAssetId, PropAsset> = {
  street_lamp: { label: 'Sodium street lamp', collider: { w: 0.3, d: 0.3, h: 7.2 }, knockable: true, mass: 120, anchored: 0.55 },
  hydrant: { label: 'Fire hydrant', collider: { w: 0.45, d: 0.35, h: 0.75 }, knockable: true, mass: 90, anchored: 0.35 },
  news_boxes: { label: 'News boxes', collider: { w: 1.1, d: 0.45, h: 0.95 }, knockable: true, mass: 40, variantWidth: [1.1, 1.65] },
  phone_booth: { label: 'Phone booth', collider: { w: 0.95, d: 0.95, h: 2.4 }, knockable: false },
  bench: { label: 'Bench', collider: { w: 1.75, d: 0.5, h: 0.9 }, knockable: true, mass: 45 },
  bin: { label: 'Litter bin', collider: { w: 0.56, d: 0.56, h: 0.9 }, knockable: true, mass: 14 },
  planter: { label: 'Concrete planter', collider: { w: 1.2, d: 1.2, h: 1.3 }, knockable: false },
  litter: { label: 'Litter', collider: null, knockable: false },
  dumpster: { label: 'Dumpster', collider: { w: 1.95, d: 1.15, h: 1.25 }, knockable: false },
  pallet_stack: { label: 'Pallet stack', collider: { w: 1.2, d: 1.0, h: 1.05 }, knockable: true, mass: 70 },
  drum_row: { label: 'Oil drums', collider: { w: 1.85, d: 0.6, h: 0.9 }, knockable: true, mass: 60 },
  bollard_pair: { label: 'Steel bollards', collider: { w: 1.66, d: 0.26, h: 1.0 }, knockable: true, mass: 50, anchored: 0.5 },
};

/** One placed prop. `id` is stable for every player and load (the layout is deterministic). */
export interface PropInstance {
  id: string;
  asset: PropAssetId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  variant: number;
}

/** World-space box around a placed prop's collision footprint (its yawed footprint's bounds), or null. */
export function propColliderBox(p: PropInstance): SolidBox | null {
  const a = PROP_ASSETS[p.asset];
  if (!a.collider) return null;
  const w = a.variantWidth?.[p.variant] ?? a.collider.w;
  const c = Math.abs(Math.cos(p.yaw));
  const s = Math.abs(Math.sin(p.yaw));
  const hx = (w * c + a.collider.d * s) / 2;
  const hz = (w * s + a.collider.d * c) / 2;
  return { id: p.id, minX: p.x - hx, maxX: p.x + hx, minY: p.y, maxY: p.y + a.collider.h, minZ: p.z - hz, maxZ: p.z + hz };
}
