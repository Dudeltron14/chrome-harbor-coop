import { formatGameClock } from '../modes/economy';
import type { AgentState, ItemKind, PlayerInput, UtilityToolId, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createEmptyPlayerInput } from '../sim/botAI';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { clamp, distXZ, getDistrictAt, isInOutskirts, normalizeAngle } from '../sim/math';
import { findRoadPath } from '../sim/pathfinding';
import { GameSimulation } from '../sim/simulation';

/**
 * Headless Agent Play Harness
 * ---------------------------
 * Wraps the authoritative GameSimulation so an AI agent (or a test) can play Harbor Heat
 * without a browser: read a compact JSON observation, press buttons, hold raw inputs, and
 * use a road-graph autopilot (`goto`) to travel between named points of interest.
 *
 * Everything goes through the same PlayerInput the keyboard produces — the harness never
 * edits game state directly, except via the explicitly-named `cheat*` helpers.
 */

export const TICK_DT = 1 / 60;

/** One-tick button presses, mirroring the keyboard bindings in src/game/index.ts */
export type ButtonAction =
  | 'interact' // E
  | 'enter_exit' // F
  | 'drop' // G
  | 'hand_off' // T
  | 'toggle_mask' // X
  | 'fire' // Left-click on foot (aims along the agent's yaw/pitch; draws the pistol if it is in another slot)
  | 'jump' // Space on foot
  | 'recover' // R (only works at Heat 0)
  | 'lock' // K
  | 'shift_up'
  | 'shift_down'
  | 'slot_1'
  | 'slot_2'
  | 'slot_3';

/** Continuous input held for a duration (W/S = throttle, A/D = steer in a vehicle / strafe on foot, +strafe = right) */
export interface HoldInput {
  throttle?: number;
  steer?: number;
  strafe?: number;
  handbrake?: boolean;
  boost?: boolean;
  sprint?: boolean;
  /** Hold aim (right mouse) on foot */
  aim?: boolean;
  /** Turn on foot by this many degrees (positive = clockwise / to the right) */
  turnDeg?: number;
}

/** Hideout terminal / burner phone actions (the HUD buttons) */
export type MenuAction =
  | 'accept_freight'
  | 'buy_sidearm'
  | 'pay_debt'
  | 'take_stash'
  | 'take_hidden'
  | 'end_day'
  | 'repair_respray'
  | 'ram_bumper'
  | 'upgrade_estate'
  | 'hire_ai_fleet'
  | 'toggle_smuggling'
  | `buy_tool:${UtilityToolId}`
  | `buy_rack:${'money_printer' | 'cyber_bench' | 'power_cooler'}`
  | `buy_front:${string}`;

export interface PointOfInterest {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  /** For walk-in interiors: a point just outside the doorway to path through */
  doorway?: { x: number; z: number };
  /** Interior doorway is wide enough to drive a vehicle through (e.g. Hideout Bay 1) */
  driveIn?: boolean;
}

export interface GotoOptions {
  /** Give up after this many simulated seconds (default 90) */
  timeoutSec?: number;
  /** Arrival radius in metres (default 2.5 on foot, 6 in a vehicle) */
  radius?: number;
  /** Sprint on foot / boost in vehicles on straights */
  fast?: boolean;
  /** When driving to a walk-in interior with a narrow door: park at the door, exit, and walk in (default true) */
  walkInside?: boolean;
}

export interface GotoResult {
  status: 'arrived' | 'timeout' | 'stuck' | 'busted' | 'unknown_target';
  target?: string;
  simSeconds: number;
  distanceRemaining: number;
  /** Set when goto parked a vehicle at a doorway and continued on foot */
  parkedVehicleId?: string;
  note?: string;
}

export interface HarnessOptions {
  /** Seed Math.random for reproducible runs (raids, item spills, peer ids) */
  seed?: number;
  roomId?: string;
  /** Attach to an existing (e.g. live in-browser) simulation instead of creating one */
  sim?: GameSimulation;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Compass bearing in degrees: 0 = North (-Z), 90 = East (+X) — matches the HUD compass bar */
export function compassBearing(from: Vec3, to: { x: number; z: number }): number {
  const deg = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
}

function headingFromYaw(yaw: number): number {
  const deg = (Math.atan2(Math.sin(yaw), -Math.cos(yaw)) * 180) / Math.PI;
  return Math.round((deg + 360) % 360);
}

function relativeDirection(selfYaw: number, from: Vec3, to: { x: number; z: number }): string {
  const targetYaw = Math.atan2(to.x - from.x, to.z - from.z);
  const diff = normalizeAngle(targetYaw - selfYaw);
  const a = Math.abs(diff);
  if (a < Math.PI / 6) return 'ahead';
  if (a > (5 * Math.PI) / 6) return 'behind';
  // Positive yaw delta turns toward screen-left (see stepAgentOnFoot: yaw -= lookDeltaX)
  return diff > 0 ? 'left' : 'right';
}

/** mulberry32 PRNG */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class AgentHarness {
  public sim: GameSimulation;
  private seenEventIds = new Set<number>();
  private readonly roomId: string;
  private readonly attached: boolean;

  constructor(opts: HarnessOptions = {}) {
    if (opts.seed !== undefined) Math.random = seededRandom(opts.seed);
    this.roomId = opts.roomId ?? `agent-harness-${Date.now()}`;
    this.attached = Boolean(opts.sim);
    this.sim = opts.sim ?? new GameSimulation(this.roomId);
  }

  /** Start a fresh session (new career, world respawned) */
  public reset(seed?: number): void {
    if (seed !== undefined) Math.random = seededRandom(seed);
    if (this.attached) {
      // The renderer holds this sim instance — respawn the world in place instead of replacing it
      this.sim.resetWorld();
    } else {
      this.sim.dispose();
      this.sim = new GameSimulation(this.roomId);
    }
    this.seenEventIds.clear();
  }

  public dispose(): void {
    if (!this.attached) this.sim.dispose();
  }

  // ---------------------------------------------------------------------------
  // Time & input
  // ---------------------------------------------------------------------------

  /** Advance the simulation with an idle (or given) input */
  public wait(seconds: number, input: Partial<PlayerInput> = {}): void {
    const ticks = Math.max(1, Math.round(seconds / TICK_DT));
    const inp = { ...createEmptyPlayerInput(), ...input };
    for (let i = 0; i < ticks; i++) this.sim.step(inp, TICK_DT);
  }

  /** Press a button for exactly one tick, then let the world settle briefly */
  public press(action: ButtonAction): void {
    const inp = createEmptyPlayerInput();
    switch (action) {
      case 'interact': inp.interact = true; break;
      case 'enter_exit': inp.enterExitVehicle = true; break;
      case 'drop': inp.drop = true; break;
      case 'hand_off': inp.trade = true; break;
      case 'toggle_mask': inp.toggleMask = true; break;
      case 'fire': inp.fireSidearm = true; break;
      case 'jump': inp.jump = true; break;
      case 'recover': inp.recover = true; break;
      case 'lock': inp.lockCar = true; break;
      case 'shift_up': inp.shiftUp = true; break;
      case 'shift_down': inp.shiftDown = true; break;
      case 'slot_1': inp.selectSlot = 0; break;
      case 'slot_2': inp.selectSlot = 1; break;
      case 'slot_3': inp.selectSlot = 2; break;
      default: throw new Error(`Unknown button: ${String(action)}`);
    }
    this.sim.step(inp, TICK_DT);
    this.wait(0.1);
  }

  /** Hold continuous input (driving / walking) for a duration */
  public hold(input: HoldInput, seconds: number): void {
    const ticks = Math.max(1, Math.round(seconds / TICK_DT));
    const turnPerTick = input.turnDeg ? ((input.turnDeg * Math.PI) / 180 / ticks) : 0;
    for (let i = 0; i < ticks; i++) {
      const inp = createEmptyPlayerInput();
      inp.throttle = input.throttle ?? 0;
      inp.steer = input.steer ?? 0;
      inp.strafe = input.strafe ?? 0;
      inp.handbrake = Boolean(input.handbrake);
      inp.boost = Boolean(input.boost);
      inp.sprint = Boolean(input.sprint);
      inp.aim = Boolean(input.aim);
      // On foot, yaw -= lookDeltaX * 0.0026 (mouse look). Clockwise = yaw decreasing.
      if (turnPerTick) inp.lookDeltaX = turnPerTick / 0.0026;
      this.sim.step(inp, TICK_DT);
    }
  }

  /** Trigger a hideout terminal / burner phone button exactly like the HUD does */
  public menu(action: MenuAction): void {
    const s = this.sim;
    if (action.startsWith('buy_tool:')) s.hideoutBuyTool(action.slice(9) as UtilityToolId);
    else if (action.startsWith('buy_rack:')) s.hideoutBuyRack(action.slice(9) as 'money_printer' | 'cyber_bench' | 'power_cooler');
    else if (action.startsWith('buy_front:')) s.hideoutBuyFront(action.slice(10));
    else {
      const map: Record<string, () => void> = {
        accept_freight: () => s.hideoutAcceptFreightJob(),
        buy_sidearm: () => s.hideoutBuySidearm(),
        pay_debt: () => s.payDebt(),
        take_stash: () => s.hideoutTakeStash(),
        take_hidden: () => s.hideoutTakeHidden(),
        end_day: () => s.hideoutEndDayAndPayRent(),
        repair_respray: () => s.hideoutRepairAndRespray(),
        ram_bumper: () => s.hideoutEquipRamBumper(),
        upgrade_estate: () => s.hideoutUpgradeRealEstate(),
        hire_ai_fleet: () => s.hideoutHireAiFleet(),
        toggle_smuggling: () => s.hideoutToggleSmuggling(),
      };
      const fn = map[action];
      if (!fn) throw new Error(`Unknown menu action: ${action}`);
      fn();
    }
    this.wait(0.1);
  }

  // ---------------------------------------------------------------------------
  // Points of interest & autopilot
  // ---------------------------------------------------------------------------

  /** Every named place an agent can travel to with `goto` */
  public listPOIs(): PointOfInterest[] {
    const city = this.sim.city;
    const pois: PointOfInterest[] = [];

    for (const b of city.buildings) {
      if (!b.interior) continue;
      const off = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[b.interior.doorSide];
      const half = (off[0] !== 0 ? b.width : b.depth) * 0.5;
      pois.push({
        id: b.id,
        name: b.name,
        kind: `interior:${b.interior.role}`,
        x: b.x,
        y: b.baseY,
        z: b.z,
        doorway: { x: b.x + off[0] * (half + 3), z: b.z + off[1] * (half + 3) },
        driveIn: b.interior.doorWidth >= 7,
      });
    }
    for (const h of city.heistNodes) pois.push({ id: h.id, name: h.name, kind: `heist:tier${h.tier}`, x: h.x, y: h.baseY, z: h.z });
    for (const f of city.freightNodes) pois.push({ id: f.id, name: f.name, kind: f.kind, x: f.x, y: f.baseY, z: f.z });
    for (const f of city.frontBusinesses) pois.push({ id: f.id, name: f.name, kind: `front:${f.kind}`, x: f.x, y: f.baseY, z: f.z });
    for (const st of city.secretTriggers) pois.push({ id: st.id, name: st.name, kind: 'secret_stash', x: st.x, y: st.baseY, z: st.z });
    for (const br of city.bridges.filter((b) => b.kind === 'city_exit')) {
      pois.push({ id: br.id, name: br.name, kind: 'exit_bridge', x: br.x, y: br.topY, z: br.z });
    }
    for (const gb of city.garageBays) pois.push({ id: `bay_${gb.bayIndex}`, name: `Garage Bay ${gb.bayIndex} apron`, kind: 'garage_bay', x: gb.x, y: 0, z: gb.z });

    // Spots that sit inside a walk-in interior (e.g. bank vault / lab heists) inherit its doorway
    const interiors = pois.filter((p) => p.kind.startsWith('interior:'));
    for (const p of pois) {
      if (p.doorway) continue;
      const host = city.buildings.find(
        (b) => b.interior && Math.abs(p.x - b.x) < b.width * 0.5 && Math.abs(p.z - b.z) < b.depth * 0.5
      );
      const hostPoi = host ? interiors.find((i) => i.id === host.id) : undefined;
      if (hostPoi) {
        p.doorway = hostPoi.doorway;
        p.driveIn = hostPoi.driveIn;
      }
    }
    return pois;
  }

  private static readonly ALIASES: Record<string, string> = {
    bank: 'bldg_clearing_bank',
    lab: 'bldg_synchem_lab',
    laundromat: 'bldg_front_laundromat',
    chop_shop: 'chop_outskirts',
    recycling: 'recycle_outskirts',
    city_hall: 'recycle_outskirts',
  };

  /**
   * Resolve a goto target: POI id, alias (hideout, fence, bank, lab, chop_shop, recycling),
   * 'job' (current freight/taxi leg), 'waypoint' (pinned map waypoint), a vehicle/item id,
   * or literal coordinates "x,z".
   */
  public resolveTarget(target: string): PointOfInterest | null {
    const coord = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(target);
    if (coord) return { id: target, name: `(${coord[1]}, ${coord[2]})`, kind: 'coords', x: Number(coord[1]), y: 0, z: Number(coord[2]) };

    const career = this.sim.career;
    if (target === 'job') {
      const job = career.activeFreightJob;
      if (!job) return null;
      const nodeId = job.pickedUp ? job.dropoffNodeId : job.pickupNodeId;
      return this.listPOIs().find((p) => p.id === nodeId) ?? null;
    }
    if (target === 'waypoint') {
      const wp = career.pinnedWaypoint;
      return wp ? { id: 'waypoint', name: wp.label, kind: 'waypoint', x: wp.x, y: 0, z: wp.z } : null;
    }

    // rear:<vehicleId> = the spot behind a vehicle's bumper where [E] loads/unloads its trunk
    if (target.startsWith('rear:')) {
      const car = this.sim.vehicles.find((c) => c.id === target.slice(5));
      if (!car) return null;
      const spec = VEHICLE_ARCHETYPES[car.archetype];
      const back = spec.length * 0.5 + 0.55;
      return { id: target, name: `${car.label} rear bumper`, kind: 'vehicle_rear', x: car.pos.x - Math.sin(car.yaw) * back, y: car.pos.y, z: car.pos.z - Math.cos(car.yaw) * back };
    }

    const placed = target === 'fence' || target === 'hideout' ? this.sim.city.placements[target]?.siteId : undefined;
    const id = placed ?? AgentHarness.ALIASES[target] ?? target;
    const poi = this.listPOIs().find((p) => p.id === id);
    if (poi) return poi;

    const v = this.sim.vehicles.find((c) => c.id === id);
    if (v) return { id: v.id, name: v.label, kind: 'vehicle', x: v.pos.x, y: v.pos.y, z: v.pos.z };
    const it = this.sim.items.find((i) => i.id === id && !i.consumed);
    if (it) return { id: it.id, name: it.label, kind: 'item', x: it.pos.x, y: it.pos.y, z: it.pos.z };
    return null;
  }

  /**
   * Autopilot: drive (if in a vehicle) or walk to a target along the road graph, honoring
   * blocked bridges, then approach directly (through the doorway for walk-in interiors).
   * Produces ordinary PlayerInput every tick — the same controls a human uses.
   */
  public goto(target: string, opts: GotoOptions = {}): GotoResult {
    const poi = this.resolveTarget(target);
    if (!poi) return { status: 'unknown_target', target, simSeconds: 0, distanceRemaining: -1 };

    const local = this.sim.getLocalAgent();
    const inVehicle = () => this.sim.getLocalVehicle();
    const driving = Boolean(inVehicle());
    // Vehicles can't fit through narrow doors: drive to the doorway, then (by default) hop out and walk in.
    const parkAtDoor = driving && Boolean(poi.doorway) && !poi.driveIn;
    const driveGoal = parkAtDoor ? { x: poi.doorway!.x, y: 0, z: poi.doorway!.z } : { x: poi.x, y: poi.y, z: poi.z };
    const finalPt = driveGoal;
    const radius = opts.radius ?? (driving ? 6 : 2.5);
    const timeoutTicks = Math.round((opts.timeoutSec ?? 90) / TICK_DT);

    // Build waypoint chain: leave current interior -> road graph (if far) -> doorway -> target
    // `must` waypoints (doorways) are never skipped — cutting a corner there means walking into a wall.
    const waypoints: { x: number; z: number; final?: boolean; must?: boolean }[] = [];
    if (local.insideBuildingId && local.insideBuildingId !== poi.id) {
      const here = this.listPOIs().find((p) => p.id === local.insideBuildingId);
      if (here?.doorway) {
        waypoints.push({ x: here.x, z: here.z, must: true }); // re-center first so the doorway line is clear
        waypoints.push({ ...here.doorway, must: true });
      }
    }
    const approach = poi.doorway ? { x: poi.doorway.x, y: 0, z: poi.doorway.z } : finalPt;
    if (distXZ(local.pos, finalPt) > 40) {
      for (const n of findRoadPath(this.sim.city, local.pos, approach, this.sim.career.blockedBridgeIds)) waypoints.push({ x: n.x, z: n.z });
    }
    if (poi.doorway && !parkAtDoor) waypoints.push({ ...poi.doorway, must: true });
    waypoints.push({ x: finalPt.x, z: finalPt.z, final: true });

    const startEvents = new Set(this.sim.sandbox.eventLog.map((e) => e.id));
    let wpIdx = 0;
    let stuckChecks = 0;
    let bestWpDist = Infinity;
    let lastWpIdx = -1;
    let unstickTicks = 0;
    let ticks = 0;

    for (; ticks < timeoutTicks; ticks++) {
      const me = this.sim.getLocalAgent();
      const v = inVehicle();
      const pos = me.pos;

      if (this.sim.sandbox.eventLog.some((e) => !startEvents.has(e.id) && e.text.startsWith('BUSTED'))) {
        return { status: 'busted', target: poi.id, simSeconds: round1(ticks * TICK_DT), distanceRemaining: round1(distXZ(me.pos, finalPt)) };
      }

      // Skip waypoints we've effectively passed
      while (wpIdx < waypoints.length - 1) {
        const cur = waypoints[wpIdx];
        const next = waypoints[wpIdx + 1];
        const reach = v ? 9 : 1.6;
        const dCur = Math.hypot(cur.x - pos.x, cur.z - pos.z);
        const passed = !cur.must && Math.hypot(next.x - pos.x, next.z - pos.z) < Math.hypot(next.x - cur.x, next.z - cur.z);
        if (dCur < (cur.must ? Math.min(reach, 2.2) : reach) || passed) wpIdx++;
        else break;
      }

      const wp = waypoints[wpIdx];
      const dFinal = distXZ(pos, finalPt);
      const speed = v ? Math.abs(v.speed) : 0;
      if (dFinal <= radius && (!v || speed < 1.5)) {
        this.wait(0.05);
        const elapsed = round1(ticks * TICK_DT);
        if (parkAtDoor && opts.walkInside !== false) {
          this.press('enter_exit');
          const rest = this.goto(poi.id, { ...opts, timeoutSec: Math.max(10, (opts.timeoutSec ?? 90) - elapsed) });
          return { ...rest, simSeconds: round1(elapsed + rest.simSeconds), parkedVehicleId: v?.id };
        }
        return { status: 'arrived', target: poi.id, simSeconds: elapsed, distanceRemaining: round1(dFinal) };
      }
      if (v && v.disabled) {
        return { status: 'stuck', target: poi.id, simSeconds: round1(ticks * TICK_DT), distanceRemaining: round1(dFinal), note: 'vehicle disabled — exit (enter_exit) and walk, or repair' };
      }

      // Stuck detection: every 3 simulated seconds we must have closed >= 1 m on the current waypoint
      const dWpNow = Math.hypot(wp.x - pos.x, wp.z - pos.z);
      if (wpIdx !== lastWpIdx) {
        lastWpIdx = wpIdx;
        bestWpDist = dWpNow;
        stuckChecks = 0;
      }
      if (ticks > 0 && ticks % 180 === 0) {
        if (dWpNow > bestWpDist - 1.0) {
          stuckChecks++;
          unstickTicks = 70;
          if (stuckChecks >= 4) {
            return { status: 'stuck', target: poi.id, simSeconds: round1(ticks * TICK_DT), distanceRemaining: round1(dFinal) };
          }
        } else {
          stuckChecks = 0;
        }
        bestWpDist = Math.min(bestWpDist, dWpNow);
      }

      const inp = createEmptyPlayerInput();
      // On foot, walk around parked cars instead of into them (they are solid bodies).
      // Driving, steer around the rigid props that stop a car (phone booths, planters, dumpsters).
      const steerPt = v ? this.footDetour(pos, wp, VEHICLE_ARCHETYPES[v.archetype].width / 2 + 0.4) : this.footDetour(pos, wp);
      const targetYaw = Math.atan2(steerPt.x - pos.x, steerPt.z - pos.z);

      if (v) {
        const diff = normalizeAngle(targetYaw - v.yaw);
        if (unstickTicks > 0) {
          unstickTicks--;
          inp.throttle = -1;
          inp.steer = clamp(diff * 1.45, -1, 1); // reverse while turning toward target
        } else {
          const dWp = Math.hypot(wp.x - pos.x, wp.z - pos.z);
          const sharp = Math.abs(diff) > 1.25;
          const desired = wp.final ? clamp(dWp * 0.55, 2.5, 16) : sharp ? 7 : 16;
          inp.steer = clamp(-diff * 1.45, -1, 1);
          if (wp.final && dFinal <= radius) {
            inp.throttle = v.speed > 0.5 ? -1 : 0;
            inp.handbrake = true;
          } else {
            inp.throttle = v.speed < desired ? (sharp ? 0.4 : 1) : v.speed > desired + 3 ? -0.6 : 0.15;
            inp.handbrake = sharp && v.speed > 10;
            inp.boost = Boolean(opts.fast) && !wp.final && Math.abs(diff) < 0.2 && dWp > 40;
          }
        }
      } else {
        const diff = normalizeAngle(targetYaw - me.yaw);
        inp.lookDeltaX = -diff / 0.0026; // face the waypoint (mouse look)
        if (unstickTicks > 0) {
          unstickTicks--;
          inp.strafe = Math.floor(ticks / 240) % 2 === 0 ? 1 : -1;
          inp.throttle = -0.5;
        } else {
          inp.throttle = 1;
          inp.sprint = Boolean(opts.fast);
        }
      }
      this.sim.step(inp, TICK_DT);
    }

    const me = this.sim.getLocalAgent();
    return { status: 'timeout', target: poi.id, simSeconds: round1(ticks * TICK_DT), distanceRemaining: round1(distXZ(me.pos, finalPt)) };
  }

  /**
   * When a car body sits between an on-foot agent and its waypoint, returns the car corner to walk to first
   * (the shorter way round); otherwise the waypoint itself.
   */
  /** Steer around obstacles in the way: parked cars and solid props on foot; with `pad` (driving), only rigid props, padded by it */
  private footDetour(pos: Vec3, wp: { x: number; z: number }, pad = 0): { x: number; z: number } {
    const segHits = (ax: number, az: number, bx: number, bz: number, ex: number, ez: number): boolean => {
      // Slab test of segment A->B against the box |x|<ex, |z|<ez (local coordinates)
      let t0 = 0;
      let t1 = 1;
      const d = [bx - ax, bz - az];
      const o = [ax, az];
      const e = [ex, ez];
      for (let i = 0; i < 2; i++) {
        if (Math.abs(d[i]) < 1e-9) {
          if (Math.abs(o[i]) >= e[i]) return false;
          continue;
        }
        let ta = (-e[i] - o[i]) / d[i];
        let tb = (e[i] - o[i]) / d[i];
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) return false;
      }
      return true;
    };
    // Obstacles to walk around: parked cars, and solid street props (benches, drums, bollards, ...)
    const obstacles: { x: number; z: number; yaw: number; w: number; l: number }[] = [];
    for (const car of pad ? [] : this.sim.vehicles) {
      const spec = VEHICLE_ARCHETYPES[car.archetype];
      if (spec && !car.driverId) obstacles.push({ x: car.pos.x, z: car.pos.z, yaw: car.yaw, w: spec.width, l: spec.length });
    }
    for (const box of pad ? this.sim.props.rigid() : this.sim.props.solid()) {
      const x = (box.minX + box.maxX) / 2;
      const z = (box.minZ + box.maxZ) / 2;
      if (box.maxY - box.minY > 0.5 && Math.hypot(x - pos.x, z - pos.z) < 12 + pad * 4) obstacles.push({ x, z, yaw: 0, w: box.maxX - box.minX + pad * 2, l: box.maxZ - box.minZ + pad * 2 });
    }
    let best: { x: number; z: number } | null = null;
    let bestBlockDist = Infinity;
    for (const ob of obstacles) {
      const cd = Math.hypot(ob.x - pos.x, ob.z - pos.z);
      if (cd > 12 + pad * 4 || cd > bestBlockDist) continue;
      const fx = Math.sin(ob.yaw);
      const fz = Math.cos(ob.yaw);
      const rx = Math.cos(ob.yaw);
      const rz = -Math.sin(ob.yaw);
      const toLocal = (x: number, z: number) => [(x - ob.x) * rx + (z - ob.z) * rz, (x - ob.x) * fx + (z - ob.z) * fz];
      const [px, pz] = toLocal(pos.x, pos.z);
      const [wx, wz] = toLocal(wp.x, wp.z);
      const ex = ob.w * 0.5 + 0.3;
      const ez = ob.l * 0.5 + 0.3;
      if (Math.abs(wx) < ex && Math.abs(wz) < ez) continue; // walking to the obstacle itself (e.g. the car)
      if (!segHits(px, pz, wx, wz, ex, ez)) continue;
      const cx = ob.w * 0.5 + 0.95;
      const cz = ob.l * 0.5 + 0.95;
      let pick: number[] | null = null;
      let pickLen = Infinity;
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const kx = sx * cx;
        const kz = sz * cz;
        if (Math.hypot(kx - px, kz - pz) < 0.6 || segHits(px, pz, kx, kz, ex, ez)) continue;
        // never detour via a corner that is inside a wall (a car parked against a building)
        const cwx = ob.x + rx * kx + fx * kz;
        const cwz = ob.z + rz * kx + fz * kz;
        if (this.sim.staticColliders.some((w) => w.maxY - w.minY > 0.5 && w.minY < pos.y + 1.5 && w.maxY > pos.y + 0.3 && cwx > w.minX - 0.4 && cwx < w.maxX + 0.4 && cwz > w.minZ - 0.4 && cwz < w.maxZ + 0.4)) continue;
        const len = Math.hypot(kx - px, kz - pz) + Math.hypot(wx - kx, wz - kz) + (segHits(kx, kz, wx, wz, ex, ez) ? 4 : 0);
        if (len < pickLen) {
          pickLen = len;
          pick = [kx, kz];
        }
      }
      if (!pick) continue;
      bestBlockDist = cd;
      best = { x: ob.x + rx * pick[0] + fx * pick[1], z: ob.z + rz * pick[0] + fz * pick[1] };
    }
    return best ?? wp;
  }

  // ---------------------------------------------------------------------------
  // Observation
  // ---------------------------------------------------------------------------

  /**
   * Compact, JSON-safe view of what the player can see and do right now.
   * `events` only contains HUD event-log lines not returned by a previous observe().
   */
  public observe(nearbyRadius = 45) {
    const snap = this.sim.getSnapshot();
    const me = snap.localAgent;
    const v = snap.localVehicle;
    const c = snap.career;
    const items = this.sim.items;
    const itemLabel = (id: string | null) => (id ? items.find((i) => i.id === id)?.label ?? id : null);

    const events = [...snap.hud.eventLog]
      .reverse()
      .filter((e) => !this.seenEventIds.has(e.id))
      .map((e) => {
        this.seenEventIds.add(e.id);
        return `[${e.tone}] ${e.text}`;
      });

    const near = (p: { x: number; z: number }) => ({
      dist: round1(distXZ(me.pos, { x: p.x, y: 0, z: p.z })),
      bearing: compassBearing(me.pos, p),
      dir: relativeDirection(v ? v.yaw : me.yaw, me.pos, p),
    });

    const nearbyVehicles = this.sim.vehicles
      .filter((o) => o.id !== v?.id && distXZ(o.pos, me.pos) <= nearbyRadius)
      .map((o) => ({
        id: o.id,
        label: o.label,
        type: o.archetype,
        ...near(o.pos),
        driver: o.driverId ? (this.sim.agents.find((a) => a.id === o.driverId)?.name ?? o.driverId) : null,
        yours: o.ownerId === me.id,
        stolen: o.isStolen,
        locked: o.locked,
      }))
      .sort((a, b) => a.dist - b.dist);

    const nearbyItems = items
      .filter((i) => !i.consumed && !i.holderId && !i.inVehicleTrunkId && distXZ(i.pos, me.pos) <= nearbyRadius)
      .map((i) => ({ id: i.id, label: i.label, kind: i.kind, value: i.value, ...near(i.pos) }))
      .sort((a, b) => a.dist - b.dist);

    const nearbyAgents = this.sim.agents
      .filter((a) => a.id !== me.id && a.alive && distXZ(a.pos, me.pos) <= nearbyRadius)
      .map((a) => ({
        id: a.id,
        name: a.name,
        role: a.isPolice ? 'police' : a.isFleetDriver ? 'fleet_driver' : a.gang ? `gang:${a.gang}` : 'civilian',
        hostile: Boolean(a.botHostileToLocal) || (a.isPolice && c.heat > 0),
        inVehicle: Boolean(a.vehicleId),
        ...near(a.pos),
      }))
      .sort((a, b) => a.dist - b.dist);

    const nearbyPlaces = this.listPOIs()
      .map((p) => ({ id: p.id, name: p.name, kind: p.kind, ...near(p) }))
      .filter((p) => p.dist <= Math.max(nearbyRadius, 80))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 8);

    const job = c.activeFreightJob;
    return {
      t: round1(this.sim.elapsedSec),
      player: {
        pos: { x: round1(me.pos.x), y: round1(me.pos.y), z: round1(me.pos.z) },
        heading: headingFromYaw(v ? v.yaw : me.yaw),
        mode: v ? 'driving' : 'on_foot',
        district: getDistrictAt(this.sim.city, me.pos.x, me.pos.z),
        zone: isInOutskirts(this.sim.city, me.pos.z) ? 'outskirts' : 'city',
        inside: me.insideBuildingId,
        health: me.health,
        masked: me.masked,
        hands: me.slots.map((s, i) => (i === me.activeSlot ? `*${itemLabel(s) ?? 'empty'}` : itemLabel(s) ?? 'empty')),
        tools: (Object.keys(me.utilityBelt) as UtilityToolId[]).filter((t) => me.utilityBelt[t]),
      },
      vehicle: v ? this.describeVehicle(v) : null,
      wallet: {
        clean: c.cleanCash, // Wallet: on you
        bank: c.bankCash,
        dirty: c.dirtyCash, // on you
        stash: c.hideoutDirtyCash, // at your hideout
        debt: c.loanSharkDebt,
        rent: c.dailyRent,
        week: c.week,
        day: c.day,
        dayProgress: round1(c.dayTimeSec / c.dayLengthSec),
        clock: formatGameClock(c),
      },
      heat: c.heat,
      blockedBridges: c.blockedBridgeIds,
      bustedTimer: round1(c.bustedTimer),
      job: job
        ? { title: job.title, kind: job.kind, pickedUp: job.pickedUp, next: job.pickedUp ? job.dropoffNodeId : job.pickupNodeId, payout: job.payoutClean }
        : null,
      heist: snap.activeHeist ? { name: snap.activeHeist.label, progress: round1(snap.activeHeist.progress) } : null,
      raid: c.activeRaid ? { front: c.activeRaid.frontName, secondsLeft: Math.ceil(c.activeRaid.timeRemainingSec) } : null,
      prompt: snap.contextPrompt,
      events,
      nearby: { vehicles: nearbyVehicles.slice(0, 6), items: nearbyItems.slice(0, 8), agents: nearbyAgents.slice(0, 6), places: nearbyPlaces },
    };
  }

  private describeVehicle(v: VehicleState) {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    return {
      id: v.id,
      label: v.label,
      type: v.archetype,
      speedKmh: Math.round(Math.abs(v.speed) * 3.6),
      health: Math.round((v.health / v.maxHealth) * 100),
      disabled: v.disabled,
      boost: Math.round(v.boost),
      trunk: v.trunkSlots.map((id) => this.sim.items.find((i) => i.id === id)?.label ?? id),
      trunkCapacity: spec.trunkCapacity,
      canHoldBulk: spec.canHoldBulk,
      stolen: v.isStolen,
    };
  }

  // ---------------------------------------------------------------------------
  // Cheats (test setup only — clearly separated from normal play)
  // ---------------------------------------------------------------------------

  public cheatTeleport(x: number, z: number, y = 0, yaw?: number): void {
    const v = this.sim.getLocalVehicle();
    const me = this.sim.getLocalAgent();
    if (yaw !== undefined) me.yaw = yaw;
    if (v) {
      v.pos = { x, y, z };
      v.vel = { x: 0, y: 0, z: 0 };
    }
    me.pos = { x, y, z };
    me.vel = { x: 0, y: 0, z: 0 };
    this.wait(0.1);
  }

  public cheatCash(clean?: number, dirty?: number): void {
    if (clean !== undefined) this.sim.career.cleanCash = clean;
    if (dirty !== undefined) this.sim.career.dirtyCash = dirty;
  }

  public cheatHeat(heat: number): void {
    this.sim.career.heat = 0;
    if (heat > 0) this.sim.addHeat(heat);
  }

  public cheatGiveItem(kind: ItemKind): string | null {
    const me: AgentState = this.sim.getLocalAgent();
    const it = createItem(kind, me.pos);
    this.sim.items.push(it);
    return giveItemToAgent(me, it) ? it.id : null;
  }

  /** Test setup: add a player-owned vehicle (new careers only start with the crew sedan). */
  /**
   * Spawns a vehicle near the player, in the first spot with no other vehicle within 6 m. Next to the car the
   * player just left, a tie for "nearest" would decide which one [E] enters (#94).
   */
  public cheatGiveVehicle(archetype: VehicleArchetypeId): string {
    const me = this.sim.getLocalAgent();
    const offsets: [number, number][] = [[6, 6], [-6, 6], [6, -6], [-6, -6], [10, 0], [-10, 0], [0, 10], [0, -10], [12, 12], [-12, -12]];
    const clear = (x: number, z: number) => !this.sim.vehicles.some((v) => Math.hypot(v.pos.x - x, v.pos.z - z) < 6);
    const [dx, dz] = offsets.find(([ox, oz]) => clear(me.pos.x + ox, me.pos.z + oz)) ?? offsets[0];
    const car = this.sim.spawnPlayerVehicle(archetype, { x: me.pos.x + dx, z: me.pos.z + dz });
    return car.id;
  }

  public cheatGiveTool(tool: UtilityToolId): void {
    this.sim.getLocalAgent().utilityBelt[tool] = true;
  }
}
