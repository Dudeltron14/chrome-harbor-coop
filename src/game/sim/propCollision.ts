import type { CityConfig } from '../data/types';
import { PROP_ASSETS, propColliderBox, type PropAssetId } from '../data/propLibrary';
import { streetLayout } from '../data/streetLayout';
import { clamp, type SolidBox } from './math';
import { corners, makeRigidProp, stepRigidProp, strike, type RigidProp } from './propPhysics';

/**
 * Collision for the prop library's placed props. Rigid props (phone booths, planters, dumpsters) always
 * block. Light props (lamps, hydrants, news boxes, benches, bins, dock pallets, drums, bollards) block anyone
 * on foot, but any moving vehicle breaks them loose: they fly off as rigid bodies (propPhysics.ts), tumbling,
 * bouncing and sliding to rest, and the vehicle loses the momentum it gave them. Lying debris gets kicked
 * again by the next car through. They stand back up where they were after RESPAWN_SEC once the spot is clear.
 */

export const KNOCK_SPEED = 1; // m/s: any moving vehicle tips a light prop over (only rigid props stop a car)
/** kg per unit of a vehicle archetype's relative mass (the sedan is 1.0) */
export const VEHICLE_KG = 1300;
/** how much faster than the car the struck point of a loose prop leaves (a bumper bounces it ahead) */
const BOUNCE = 1.3;
const BUMPER_Y = 0.55;
const STRIKE_COOLDOWN = 0.3; // s between strikes on the same piece of debris
const DEFLECT = 0.45; // sideways share of a strike, away from the car's centreline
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
  /** while knocked: the prop flying or lying as a rigid body */
  rigid: RigidProp | null;
  /** where it stands, to break it loose from: base position, yaw, collider size */
  rest: { x: number; y: number; z: number; yaw: number; w: number; h: number; d: number };
}

interface Mover {
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
}

/** A vehicle as props see it: its footprint box (width x length, turned by yaw), height and mass (kg) */
export interface CarBody extends Mover {
  yaw: number;
  width: number;
  length: number;
  height: number;
  mass: number;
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
      const a = PROP_ASSETS[p.asset];
      const rest = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, w: a.variantWidth?.[p.variant] ?? a.collider!.w, h: a.collider!.h, d: a.collider!.d };
      this.bodies.push({ id: p.id, asset: p.asset, box, knockable: a.knockable, knockedUntil: 0, rigid: null, rest });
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
    this.rigidCache ??= this.bodies.filter((b) => !b.knockable).map((b) => b.box);
    return this.rigidCache;
  }

  private rigidCache: SolidBox[] | null = null;

  isKnocked(id: string): boolean {
    return (this.bodies.find((b) => b.id === id)?.knockedUntil ?? 0) > 0;
  }

  /**
   * Break loose the light props each moving vehicle is about to hit, and kick debris already lying in its
   * way. Call before stepping vehicle physics, so the prop is out of the way and does not stop the car. A
   * vehicle tests its real footprint (an oriented box), so a lamp only goes when the car touches it; the car
   * loses the momentum it hands the prop. Returns the ids broken loose this step.
   */
  knockByVehicles(vehicles: readonly CarBody[], now: number, dt: number): string[] {
    const knocked: string[] = [];
    for (const v of vehicles) {
      const speed = Math.hypot(v.vel.x, v.vel.z);
      if (speed < KNOCK_SPEED) continue;
      const ahead = { ...v, pos: { x: v.pos.x + v.vel.x * dt, y: v.pos.y, z: v.pos.z + v.vel.z * dt } };
      for (const b of this.bodies) {
        if (!b.knockable) continue;
        let hitPoint: { x: number; y: number; z: number };
        if (b.rigid) {
          // debris: kicked when one of its corners (or its middle) is inside the car's footprint; shoved
          // through its centre of mass
          if (now - b.rigid.lastStruck < STRIKE_COOLDOWN) continue;
          const pts = [...corners(b.rigid), b.rigid.pos];
          if (!pts.some((c) => insideFootprint(ahead, c, 0.1))) continue;
          hitPoint = { ...b.rigid.pos };
        } else {
          const box = b.box;
          if (!carOverlap(ahead, box, 0.1)) continue;
          const r = b.rest;
          b.rigid = makeRigidProp(r.x, r.y, r.z, r.yaw, r.w, r.h, r.d, PROP_ASSETS[b.asset].mass ?? 40);
          knocked.push(b.id);
          // struck at bumper height, square on through the middle of the face toward the car (any sideways
          // offset would spin a thin pole like a top about its own axis instead of felling it)
          const nx = v.vel.x / speed;
          const nz = v.vel.z / speed;
          const reach = (Math.abs(nx) * (box.maxX - box.minX) + Math.abs(nz) * (box.maxZ - box.minZ)) / 2;
          // a bolted post is held at its foot while the bumper bends it over, so it folds forward around its
          // base (pushed above its middle); a loose prop is struck at bumper height
          const tall = b.rigid.half.y > 0.8 && (PROP_ASSETS[b.asset].anchored ?? 1) < 1;
          const y = tall ? b.rigid.pos.y + b.rigid.half.y * 0.35 : Math.min(box.maxY, v.pos.y + BUMPER_Y);
          hitPoint = { x: (box.minX + box.maxX) / 2 - nx * reach, y, z: (box.minZ + box.maxZ) / 2 - nz * reach };
        }
        b.knockedUntil = now + RESPAWN_SEC;
        b.rigid.awakeFor = 0;
        // bumper bounce, less what goes into shearing a bolted prop off when it first breaks loose
        const transfer = BOUNCE * (knocked.includes(b.id) ? (PROP_ASSETS[b.asset].anchored ?? 1) : 1);
        // a bumper glances things off to the side they were hit on, so nothing rides along in front of the car
        const rx = Math.cos(v.yaw);
        const rz = -Math.sin(v.yaw);
        const lateral = (b.rigid.pos.x - v.pos.x) * rx + (b.rigid.pos.z - v.pos.z) * rz;
        const sideSign = Math.abs(lateral) > 0.05 ? Math.sign(lateral) : b.id.length % 2 ? 1 : -1;
        const push = { x: v.vel.x + rx * sideSign * speed * DEFLECT, y: 0, z: v.vel.z + rz * sideSign * speed * DEFLECT };
        // through the middle of the prop along the push (an offset across it would spin a thin pole like a top)
        const pl = Math.hypot(push.x, push.z);
        hitPoint = { x: b.rigid.pos.x - (push.x / pl) * 0.05, y: hitPoint.y, z: b.rigid.pos.z - (push.z / pl) * 0.05 };
        const J = strike(b.rigid, push, hitPoint, transfer);
        b.rigid.lastStruck = now;
        v.vel.x -= J.x / v.mass;
        v.vel.z -= J.z / v.mass;
      }
    }
    if (knocked.length) this.solidCache = null;
    return knocked;
  }

  /** Step the flying and sliding debris (rigid bodies against the ground, buildings and rigid props) */
  stepDebris(city: CityConfig, walls: readonly SolidBox[], dt: number): void {
    let all: SolidBox[] | null = null;
    for (const b of this.bodies) {
      if (!b.rigid || b.rigid.asleep) continue;
      all ??= [...walls, ...this.rigid()];
      stepRigidProp(b.rigid, city, all, dt);
    }
  }

  /** Debris still moving (renderers redraw these every frame) */
  get moving(): number {
    return this.bodies.reduce((n, b) => n + (b.rigid && !b.rigid.asleep ? 1 : 0), 0);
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
      b.rigid = null;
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

/** A point inside a vehicle's footprint (grown by margin) and below its roof */
function insideFootprint(v: CarBody, c: { x: number; y: number; z: number }, margin: number): boolean {
  if (c.y > v.pos.y + v.height || c.y < v.pos.y - 0.3) return false;
  const dx = c.x - v.pos.x;
  const dz = c.z - v.pos.z;
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  return Math.abs(dx * fz - dz * fx) < v.width / 2 + margin && Math.abs(dx * fx + dz * fz) < v.length / 2 + margin;
}
