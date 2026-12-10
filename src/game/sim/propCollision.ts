import type { CityConfig } from '../data/types';
import { PROP_ASSETS, propColliderBox, type PropAssetId } from '../data/propLibrary';
import { streetLayout } from '../data/streetLayout';
import { clamp, type SolidBox } from './math';

/**
 * Collision for the prop library's placed props. Rigid props (phone booths, planters, dumpsters) always
 * block. Light props (lamps, hydrants, news boxes, benches, bins, dock pallets, drums, bollards) block anyone
 * on foot, but any moving vehicle knocks them flat and loses only a little speed; they stand back up after
 * RESPAWN_SEC once nothing is in the way.
 */

export const KNOCK_SPEED = 1; // m/s: any moving vehicle tips a light prop over (only rigid props stop a car)
export const KNOCK_SPEED_KEEP = 0.92; // fraction of speed a vehicle keeps per prop it knocks over
export const RESPAWN_SEC = 90;
/** Rigid props big enough for the chase camera to keep its lens out of (thin bollards are left out) */
const CAMERA_ASSETS: ReadonlySet<PropAssetId> = new Set(['phone_booth', 'planter', 'dumpster', 'pallet_stack']);

export interface PropBody {
  id: string;
  asset: PropAssetId;
  box: SolidBox;
  knockable: boolean;
  /** sim time the prop stands back up; 0 while standing */
  knockedUntil: number;
  /** sim time it was knocked over (for the fall animation) */
  knockedAt: number;
  /** world yaw it fell toward (the knocking vehicle's direction of travel) */
  fallYaw: number;
}

interface Mover {
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
}

/** A vehicle as props see it: its footprint box (width x length, turned by yaw) and height */
export interface CarBody extends Mover {
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export class PropField {
  readonly bodies: PropBody[];
  /** Rigid props for the chase camera's collision world */
  readonly cameraBoxes: SolidBox[];
  private solidCache: SolidBox[] | null = null;

  constructor(city: CityConfig) {
    this.bodies = [];
    for (const p of streetLayout(city).props) {
      const box = propColliderBox(p);
      if (!box) continue;
      this.bodies.push({ id: p.id, asset: p.asset, box, knockable: PROP_ASSETS[p.asset].knockable, knockedUntil: 0, knockedAt: 0, fallYaw: 0 });
    }
    this.cameraBoxes = this.bodies.filter((b) => CAMERA_ASSETS.has(b.asset)).map((b) => b.box);
  }

  /** Every prop that blocks right now: rigid props plus light props that are standing */
  solid(): SolidBox[] {
    if (!this.solidCache) this.solidCache = this.bodies.filter((b) => b.knockedUntil === 0).map((b) => b.box);
    return this.solidCache;
  }

  /** Props that stop a vehicle (the rest get knocked over) */
  rigid(): SolidBox[] {
    return this.bodies.filter((b) => !b.knockable).map((b) => b.box);
  }

  isKnocked(id: string): boolean {
    return (this.bodies.find((b) => b.id === id)?.knockedUntil ?? 0) > 0;
  }

  /**
   * Knock over the light props each fast vehicle is about to hit. Call before stepping vehicle physics, so
   * the prop is out of the way and does not stop the car. Vehicles test their real footprint (an oriented
   * box), not the round body they use against buildings, so a lamp only falls when the car touches it.
   */
  knockByVehicles(vehicles: readonly CarBody[], now: number, dt: number): string[] {
    const knocked: string[] = [];
    for (const v of vehicles) {
      const speed = Math.hypot(v.vel.x, v.vel.z);
      if (speed < KNOCK_SPEED) continue;
      const ahead = { ...v, pos: { x: v.pos.x + v.vel.x * dt, y: v.pos.y, z: v.pos.z + v.vel.z * dt } };
      for (const b of this.bodies) {
        if (!b.knockable || b.knockedUntil > 0 || !carOverlap(ahead, b.box, 0.1)) continue;
        b.knockedUntil = now + RESPAWN_SEC;
        b.knockedAt = now;
        b.fallYaw = Math.atan2(v.vel.x, v.vel.z);
        v.vel.x *= KNOCK_SPEED_KEEP;
        v.vel.z *= KNOCK_SPEED_KEEP;
        knocked.push(b.id);
      }
    }
    if (knocked.length) this.solidCache = null;
    return knocked;
  }

  /**
   * After vehicle physics: push each vehicle out of the standing props it overlaps (rigid props, and a light
   * prop a parked car rolled into) and take away its speed into them.
   */
  blockVehicles(vehicles: readonly CarBody[]): void {
    for (const v of vehicles) {
      for (const b of this.bodies) {
        if (b.knockedUntil > 0) continue;
        const mtv = carOverlap(v, b.box, 0);
        if (!mtv) continue;
        v.pos.x += mtv.nx * mtv.depth;
        v.pos.z += mtv.nz * mtv.depth;
        const vn = v.vel.x * mtv.nx + v.vel.z * mtv.nz;
        if (vn < 0) {
          v.vel.x -= mtv.nx * vn * 1.3;
          v.vel.z -= mtv.nz * vn * 1.3;
          v.vel.x *= 0.85;
          v.vel.z *= 0.85;
        }
      }
    }
  }

  /** Stand knocked props back up once their time is up and nothing stands in their footprint */
  respawn(now: number, occupants: readonly Mover[], radius = 1.9): void {
    for (const b of this.bodies) {
      if (b.knockedUntil === 0 || now < b.knockedUntil) continue;
      if (occupants.some((o) => overlaps(b.box, o.pos.x, o.pos.y, o.pos.z, radius, 2))) continue;
      b.knockedUntil = 0;
      this.solidCache = null;
    }
  }
}

/** A vertical cylinder (x, z, radius, from y up height) overlapping a box, with the same height bands as the movers' collisions */
function overlaps(box: SolidBox, x: number, y: number, z: number, radius: number, height: number): boolean {
  if (y + height <= box.minY + 0.05 || y + 0.42 >= box.maxY - 0.08) return false;
  const dx = x - clamp(x, box.minX, box.maxX);
  const dz = z - clamp(z, box.minZ, box.maxZ);
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Separating-axis test of a vehicle's footprint against a prop box (with the same height bands as the movers'
 * collisions). Returns the shortest push (unit normal away from the prop, and depth) or null when apart.
 */
function carOverlap(v: CarBody, box: SolidBox, margin: number): { nx: number; nz: number; depth: number } | null {
  if (v.pos.y + v.height <= box.minY + 0.05 || v.pos.y + 0.3 >= box.maxY - 0.08) return null;
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  const hw = v.width / 2 + margin;
  const hl = v.length / 2 + margin;
  const bx = (box.minX + box.maxX) / 2;
  const bz = (box.minZ + box.maxZ) / 2;
  const bhx = (box.maxX - box.minX) / 2;
  const bhz = (box.maxZ - box.minZ) / 2;
  const dx = v.pos.x - bx;
  const dz = v.pos.z - bz;
  let best: { nx: number; nz: number; depth: number } | null = null;
  // axes: world x, world z, car right, car forward
  for (const [ax, az] of [[1, 0], [0, 1], [fz, -fx], [fx, fz]]) {
    const carR = hw * Math.abs(ax * fz - az * fx) + hl * Math.abs(ax * fx + az * fz);
    const boxR = bhx * Math.abs(ax) + bhz * Math.abs(az);
    const d = dx * ax + dz * az;
    const depth = carR + boxR - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: d >= 0 ? ax : -ax, nz: d >= 0 ? az : -az, depth };
  }
  return best;
}
