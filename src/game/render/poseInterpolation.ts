import type { AgentState, VehicleState } from '../data/types';

/**
 * Render-side pose interpolation for the fixed 60 Hz sim.
 *
 * The sim advances in whole 1/60 s steps, but the display refreshes on its own clock (60, 120, 144 Hz...).
 * Drawing the latest sim state directly makes moving cars and people advance in uneven jumps: some frames
 * run no sim step and repeat the last pose, others run two. Instead each entity is drawn between its pose
 * before and after the latest step, blended by how far real time has run into the next step. This adds at
 * most one sim step (16.7 ms) of display latency and makes motion even on every refresh rate.
 */

interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

/** A jump larger than this between two sim steps (metres) is a teleport/respawn: snap instead of sliding. */
const SNAP_DIST = 4;

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export class PoseInterpolator {
  private prev = new Map<string, Pose>();
  /** Blend factor for the current render: 0 = pose before the latest step, 1 = the latest sim pose. */
  public alpha = 1;

  /** Call immediately before each sim step: remembers every pose the step is about to change. */
  public capture(vehicles: readonly VehicleState[], agents: readonly AgentState[]): void {
    for (const v of vehicles) this.store(v.id, v.pos, v.yaw, v.pitch, v.roll);
    for (const a of agents) this.store(a.id, a.pos, a.yaw, a.pitch, 0);
  }

  /** The vehicle as it should be drawn this frame (the same object when no blending applies). */
  public vehicle(v: VehicleState): VehicleState {
    const p = this.blendable(v.id, v.pos);
    if (!p) return v;
    const t = this.alpha;
    return {
      ...v,
      pos: { x: p.x + (v.pos.x - p.x) * t, y: p.y + (v.pos.y - p.y) * t, z: p.z + (v.pos.z - p.z) * t },
      yaw: lerpAngle(p.yaw, v.yaw, t),
      pitch: p.pitch + (v.pitch - p.pitch) * t,
      roll: p.roll + (v.roll - p.roll) * t,
    };
  }

  /**
   * The agent as it should be drawn this frame. `keepFacing` leaves yaw/pitch at the latest value: the
   * local player's look direction follows the mouse directly and must not trail it by a step.
   */
  public agent<T extends AgentState>(a: T, keepFacing = false): T {
    const p = this.blendable(a.id, a.pos);
    if (!p) return a;
    const t = this.alpha;
    return {
      ...a,
      pos: { x: p.x + (a.pos.x - p.x) * t, y: p.y + (a.pos.y - p.y) * t, z: p.z + (a.pos.z - p.z) * t },
      yaw: keepFacing ? a.yaw : lerpAngle(p.yaw, a.yaw, t),
      pitch: keepFacing ? a.pitch : p.pitch + (a.pitch - p.pitch) * t,
    };
  }

  private store(id: string, pos: { x: number; y: number; z: number }, yaw: number, pitch: number, roll: number): void {
    const p = this.prev.get(id);
    if (p) {
      p.x = pos.x;
      p.y = pos.y;
      p.z = pos.z;
      p.yaw = yaw;
      p.pitch = pitch;
      p.roll = roll;
    } else {
      this.prev.set(id, { x: pos.x, y: pos.y, z: pos.z, yaw, pitch, roll });
    }
  }

  private blendable(id: string, pos: { x: number; y: number; z: number }): Pose | null {
    if (this.alpha >= 1) return null;
    const p = this.prev.get(id);
    if (!p) return null;
    const dx = pos.x - p.x;
    const dy = pos.y - p.y;
    const dz = pos.z - p.z;
    return dx * dx + dy * dy + dz * dz > SNAP_DIST * SNAP_DIST ? null : p;
  }
}
