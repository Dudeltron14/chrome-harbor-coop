import type { CityConfig } from '../data/types';
import { querySupportSurface, type SolidBox } from './math';

/**
 * Rigid-body physics for street props a vehicle has broken loose: each one is a box with mass and a box
 * inertia tensor. It flies under gravity, tumbles from where it was hit, and bounces and slides on the
 * ground and against building walls through impulses at its eight corners (restitution + Coulomb friction),
 * then falls asleep once it settles. Deterministic, so every run of a scenario plays out the same.
 */

export type V3 = { x: number; y: number; z: number };
/** unit quaternion (w, x, y, z) */
export type Quat = { w: number; x: number; y: number; z: number };

export const GRAVITY = 9.81;
const RESTITUTION = 0.25;
const FRICTION = 0.55;
const LINEAR_DAMP = 0.02; // per second, air drag
const ANGULAR_DAMP = 0.25;
const SUBSTEPS = 2;
const SLEEP_SPEED = 0.18;
const SLEEP_SPIN = 0.35;
const SLEEP_AFTER = 0.4; // s below both thresholds
const MAX_AWAKE = 12; // s: settle for good, however it lies
const WATER_SINK = 1.2; // m below the surface a prop sinks to in the canal
const MAX_SPEED = 30; // m/s: debris never outruns a car at full tilt
const MAX_SPIN = 20; // rad/s

export interface RigidProp {
  /** centre of mass, world */
  pos: V3;
  vel: V3;
  q: Quat;
  /** angular velocity, world */
  ang: V3;
  /** half extents in the body frame (x width, y height, z depth) */
  half: V3;
  mass: number;
  /** inverse principal moments of inertia, body frame */
  invI: V3;
  asleep: boolean;
  calmFor: number;
  awakeFor: number;
  /** sim time of the last vehicle strike (a pinned prop is not struck again every tick) */
  lastStruck: number;
}

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a: V3) => Math.hypot(a.x, a.y, a.z);

/** rotate v by q */
export function rotate(q: Quat, v: V3): V3 {
  const u = { x: q.x, y: q.y, z: q.z };
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q.w)), cross(u, t));
}
let touching = false;
const conj = (q: Quat): Quat => ({ w: q.w, x: -q.x, y: -q.y, z: -q.z });

/** world inverse inertia applied to a world vector: R · I⁻¹ · Rᵀ · v */
function applyInvI(b: RigidProp, v: V3): V3 {
  const local = rotate(conj(b.q), v);
  return rotate(b.q, { x: local.x * b.invI.x, y: local.y * b.invI.y, z: local.z * b.invI.z });
}

/** A prop standing at (x, y, z) turned by yaw, with its box size and mass, as a resting rigid body */
export function makeRigidProp(x: number, y: number, z: number, yaw: number, w: number, h: number, d: number, mass: number): RigidProp {
  const m12 = mass / 12;
  return {
    pos: { x, y: y + h / 2, z },
    vel: { x: 0, y: 0, z: 0 },
    q: { w: Math.cos(yaw / 2), x: 0, y: Math.sin(yaw / 2), z: 0 },
    ang: { x: 0, y: 0, z: 0 },
    half: { x: w / 2, y: h / 2, z: d / 2 },
    mass,
    invI: { x: 1 / (m12 * (h * h + d * d)), y: 1 / (m12 * (w * w + d * d)), z: 1 / (m12 * (w * w + h * h)) },
    asleep: false,
    calmFor: 0,
    awakeFor: 0,
    lastStruck: -Infinity,
  };
}

/** Apply an impulse J (N·s) at world point p */
export function applyImpulse(b: RigidProp, J: V3, p: V3): void {
  b.vel = add(b.vel, scale(J, 1 / b.mass));
  b.ang = add(b.ang, applyInvI(b, cross(sub(p, b.pos), J)));
}

/** Effective mass denominator for an impulse along unit n at offset r from the centre of mass */
function impulseDenominator(b: RigidProp, r: V3, n: V3): number {
  return 1 / b.mass + dot(n, cross(applyInvI(b, cross(r, n)), r));
}

/**
 * Hit by a vehicle moving at `carVel` at world point `p`: the impulse that sends the struck point off at
 * `transfer` times the car's speed along its travel (plus a small upward pop off the bumper). Returns it, so
 * the caller can take the same momentum off the car.
 */
export function strike(b: RigidProp, carVel: V3, p: V3, transfer: number): V3 {
  const speed = Math.hypot(carVel.x, carVel.z);
  if (speed < 1e-3) return { x: 0, y: 0, z: 0 };
  const n = { x: carVel.x / speed, y: 0, z: carVel.z / speed };
  const r = sub(p, b.pos);
  const vPoint = add(b.vel, cross(b.ang, r));
  const want = speed * transfer - dot(vPoint, n);
  if (want <= 0) return { x: 0, y: 0, z: 0 };
  const j = want / impulseDenominator(b, r, n);
  // short props bounce up off the bumper; a tall post has its base swept out and topples instead
  const pop = b.half.y < 0.8 ? b.mass * Math.min(2.2, speed * 0.12) : 0;
  const J = { x: n.x * j, y: pop, z: n.z * j };
  applyImpulse(b, J, p);
  b.asleep = false;
  b.calmFor = 0;
  return J;
}

/** The eight corners of the box, world */
export function corners(b: RigidProp): V3[] {
  const out: V3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    out.push(add(b.pos, rotate(b.q, { x: sx * b.half.x, y: sy * b.half.y, z: sz * b.half.z })));
  }
  return out;
}

/** Resolve one contact at world point c with surface normal n and penetration depth */
function contact(b: RigidProp, c: V3, n: V3, depth: number): void {
  touching = true;
  const r = sub(c, b.pos);
  const vc = add(b.vel, cross(b.ang, r));
  const vn = dot(vc, n);
  // push out of the surface (split across corners: each moves the body a share of its own depth)
  b.pos = add(b.pos, scale(n, Math.max(0, depth - 0.004) * 0.6)); // a few mm of slack keeps resting contacts from jittering
  if (vn >= 0) return;
  const jn = (-(1 + (vn < -1.5 ? RESTITUTION : 0)) * vn) / impulseDenominator(b, r, n);
  applyImpulse(b, scale(n, jn), c);
  // friction against the sliding direction, at most mu times the normal impulse
  const vc2 = add(b.vel, cross(b.ang, r));
  const vt = sub(vc2, scale(n, dot(vc2, n)));
  const st = len(vt);
  if (st < 1e-4) return;
  const t = scale(vt, 1 / st);
  const jt = Math.min(st / impulseDenominator(b, r, t), FRICTION * jn);
  applyImpulse(b, scale(t, -jt), c);
}

/** Step one awake body: gravity, motion, ground and wall contacts, sleep */
export function stepRigidProp(b: RigidProp, city: CityConfig, walls: readonly SolidBox[], dt: number): void {
  if (b.asleep) return;
  const h = dt / SUBSTEPS;
  const reach = len(b.half) + 1;
  const startPos = b.pos;
  const startQ = b.q;
  for (let s = 0; s < SUBSTEPS; s++) {
    b.vel.y -= GRAVITY * h;
    const sp = len(b.vel);
    if (sp > MAX_SPEED) b.vel = scale(b.vel, MAX_SPEED / sp);
    const spin = len(b.ang);
    if (spin > MAX_SPIN) b.ang = scale(b.ang, MAX_SPIN / spin);
    b.vel = scale(b.vel, 1 - LINEAR_DAMP * h);
    b.ang = scale(b.ang, 1 - ANGULAR_DAMP * h);
    b.pos = add(b.pos, scale(b.vel, h));
    // q += ½ · (0, ω) · q · h
    const { w, x, y, z } = b.q;
    const o = b.ang;
    const nq = {
      w: w + 0.5 * h * (-o.x * x - o.y * y - o.z * z),
      x: x + 0.5 * h * (o.x * w + o.y * z - o.z * y),
      y: y + 0.5 * h * (o.y * w + o.z * x - o.x * z),
      z: z + 0.5 * h * (o.z * w + o.x * y - o.y * x),
    };
    const ql = Math.hypot(nq.w, nq.x, nq.y, nq.z);
    b.q = { w: nq.w / ql, x: nq.x / ql, y: nq.y / ql, z: nq.z / ql };

    touching = false;
    const near = walls.filter((c) => b.pos.x > c.minX - reach && b.pos.x < c.maxX + reach && b.pos.z > c.minZ - reach && b.pos.z < c.maxZ + reach && b.pos.y > c.minY - reach && b.pos.y < c.maxY + reach);
    for (const c of corners(b)) {
      // the ground (or the canal bed a little under the water)
      const surf = querySupportSurface(city, c.x, c.z, b.pos.y);
      const floor = surf.isWater ? surf.y - WATER_SINK : surf.y;
      if (c.y < floor) contact(b, c, { x: 0, y: 1, z: 0 }, floor - c.y);
      // building walls: out along the shallowest side
      for (const wbox of near) {
        if (c.x <= wbox.minX || c.x >= wbox.maxX || c.z <= wbox.minZ || c.z >= wbox.maxZ || c.y <= wbox.minY || c.y >= wbox.maxY) continue;
        const pens: [number, V3][] = [
          [c.x - wbox.minX, { x: -1, y: 0, z: 0 }],
          [wbox.maxX - c.x, { x: 1, y: 0, z: 0 }],
          [c.z - wbox.minZ, { x: 0, y: 0, z: -1 }],
          [wbox.maxZ - c.z, { x: 0, y: 0, z: 1 }],
          [wbox.maxY - c.y, { x: 0, y: 1, z: 0 }],
        ];
        pens.sort((a, b2) => a[0] - b2[0]);
        contact(b, c, pens[0][1], pens[0][0]);
      }
    }
    // resting on something and nearly still: bleed off the last rocking so it settles instead of buzzing
    if (touching && len(b.vel) < 0.6 && len(b.ang) < 1.5) {
      b.vel = scale(b.vel, 0.9);
      b.ang = scale(b.ang, 0.85);
    }
  }
  b.awakeFor += dt;
  // judged by how far it actually moved and turned this step (instantaneous velocities flicker as gravity
  // and the ground contact trade impulses every substep)
  const moved = len(sub(b.pos, startPos)) / dt;
  const qd = Math.min(1, Math.abs(startQ.w * b.q.w + startQ.x * b.q.x + startQ.y * b.q.y + startQ.z * b.q.z));
  const turned = (2 * Math.acos(qd)) / dt;
  const calm = moved < SLEEP_SPEED && turned < SLEEP_SPIN;
  b.calmFor = calm ? b.calmFor + dt : 0;
  if (b.calmFor > SLEEP_AFTER || b.awakeFor > MAX_AWAKE) {
    b.asleep = true;
    b.vel = { x: 0, y: 0, z: 0 };
    b.ang = { x: 0, y: 0, z: 0 };
  }
}
