import type { ItemKind, UtilityToolId, VehicleArchetypeId } from '../data/types';
import { AgentHarness, type ButtonAction, type GotoOptions, type HoldInput, type MenuAction } from './agentHarness';

/**
 * JSON command protocol shared by the HTTP server, the CLI client, and script files.
 * Every command returns `{ ok, result?, error?, obs }` where `obs` is a fresh observation
 * (only new HUD events since the previous observation are included).
 */
export type HarnessCommand =
  | { cmd: 'help' }
  | { cmd: 'observe'; radius?: number }
  | { cmd: 'pois' }
  | { cmd: 'press'; button: ButtonAction }
  | { cmd: 'hold'; input: HoldInput; seconds: number }
  | { cmd: 'wait'; seconds: number }
  | ({ cmd: 'goto'; target: string } & GotoOptions)
  | { cmd: 'menu'; action: MenuAction }
  | { cmd: 'reset'; seed?: number }
  | { cmd: 'cheat'; teleport?: { x: number; z: number; y?: number; yaw?: number }; clean?: number; dirty?: number; heat?: number; exposure?: number; raidAtSec?: number; giveItem?: ItemKind; giveTool?: UtilityToolId; giveVehicle?: VehicleArchetypeId };

export interface CommandResponse {
  ok: boolean;
  cmd: string;
  result?: unknown;
  error?: string;
  obs?: ReturnType<AgentHarness['observe']>;
}

export const HELP = {
  about: 'Harbor Heat headless agent harness. Send JSON commands; each response includes a fresh observation (obs).',
  commands: {
    observe: '{cmd:"observe", radius?:45} — what you see: player, vehicle, wallet, heat, job, prompt, new events, nearby vehicles/items/agents/places',
    pois: '{cmd:"pois"} — every named place you can goto (interiors, heists, freight/chop/recycling/taxi, fronts, secret stashes, bridges, bays)',
    goto: '{cmd:"goto", target, timeoutSec?:90, radius?, fast?:false, walkInside?:true} — autopilot along roads. target = POI id | alias (hideout, fence, bank, lab, laundromat, chop_shop, recycling) | job | waypoint | vehicle/item id | "x,z"',
    press: '{cmd:"press", button} — one-tick button: interact(E) enter_exit(F) drop(G) hand_off(T) toggle_mask(X) fire jump(Space) recover(R) lock(K) shift_up shift_down slot_1..3',
    hold: '{cmd:"hold", input:{throttle?,steer?,strafe?,handbrake?,boost?,sprint?,aim?,turnDeg?}, seconds} — raw driving/walking. steer>0 turns RIGHT in a vehicle; turnDeg>0 turns right on foot',
    wait: '{cmd:"wait", seconds} — let time pass (heists progress while you stay close, heat cools in Outskirts)',
    menu: '{cmd:"menu", action} — HUD buttons: accept_freight buy_sidearm pay_debt take_stash take_hidden end_day repair_respray ram_bumper upgrade_estate hire_ai_fleet toggle_smuggling buy_tool:<mask|lockpick|keycard|jammer|drill> buy_rack:<money_printer|cyber_bench|power_cooler> buy_front:<front_id>',
    reset: '{cmd:"reset", seed?} — fresh career & world',
    cheat: '{cmd:"cheat", teleport?:{x,z}, clean?, dirty?, heat?, exposure?, raidAtSec? (schedule a hideout raid at this day-clock second; 0 = now), giveItem?, giveTool?, giveVehicle?:coupe|sedan|van|truck} — test setup only; do not use when judging normal play',
  },
  tips: [
    'Bearings are compass degrees: 0 = North (toward the city core, -Z), 90 = East. dir = ahead/left/right/behind relative to you.',
    'The prompt field shows what [E]/[F]/[T] would do right now.',
    'Outskirts (south of the canal) is safe: heat cools there and police cannot bust you.',
    'Heat >= 3 barricades 2 of 3 exit bridges; goto routes around blockedBridges automatically.',
  ],
};

export function runCommand(h: AgentHarness, c: HarnessCommand): CommandResponse {
  try {
    let result: unknown;
    switch (c.cmd) {
      case 'help':
        return { ok: true, cmd: c.cmd, result: HELP };
      case 'observe':
        return { ok: true, cmd: c.cmd, obs: h.observe(c.radius) };
      case 'pois':
        result = h.listPOIs().map((p) => ({ id: p.id, name: p.name, kind: p.kind, x: p.x, z: p.z }));
        break;
      case 'press':
        h.press(c.button);
        break;
      case 'hold':
        h.hold(c.input ?? {}, Number(c.seconds ?? 1));
        break;
      case 'wait':
        h.wait(Number(c.seconds ?? 1));
        break;
      case 'goto': {
        const { cmd: _cmd, target, ...opts } = c;
        result = h.goto(String(target), opts);
        break;
      }
      case 'menu':
        h.menu(c.action);
        break;
      case 'reset':
        h.reset(c.seed);
        break;
      case 'cheat': {
        const done: string[] = [];
        if (c.teleport) {
          h.cheatTeleport(Number(c.teleport.x), Number(c.teleport.z), c.teleport.y, c.teleport.yaw);
          done.push('teleport');
        }
        if (c.clean !== undefined || c.dirty !== undefined) {
          h.cheatCash(c.clean, c.dirty);
          done.push('cash');
        }
        if (c.heat !== undefined) {
          h.cheatHeat(Number(c.heat));
          done.push('heat');
        }
        if (c.exposure !== undefined) {
          h.sim.career.exposure = Number(c.exposure);
          done.push('exposure');
        }
        if (c.raidAtSec !== undefined) {
          h.sim.career.hideoutRaidAtSec = Number(c.raidAtSec);
          done.push('raid');
        }
        if (c.giveItem) done.push(`item:${h.cheatGiveItem(c.giveItem) ?? 'hands full'}`);
        if (c.giveVehicle) done.push(`vehicle:${h.cheatGiveVehicle(c.giveVehicle)}`);
        if (c.giveTool) {
          h.cheatGiveTool(c.giveTool);
          done.push(`tool:${c.giveTool}`);
        }
        result = done;
        break;
      }
      default:
        return { ok: false, cmd: String((c as { cmd?: string }).cmd), error: 'Unknown command. Send {"cmd":"help"}.' };
    }
    return { ok: true, cmd: c.cmd, result, obs: h.observe() };
  } catch (err) {
    return { ok: false, cmd: String(c.cmd), error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Parse CLI-style words into a command, e.g.
 *   goto fence --fast           press interact          hold throttle=1 steer=0.3 for=2
 *   wait 5                      menu buy_tool:drill     cheat dirty=20000 heat=3 give=cyber_stash
 *   reset 42                    observe                 pois
 */
export function parseWords(words: string[]): HarnessCommand {
  const [cmd, ...rest] = words;
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (const w of rest) {
    if (w.startsWith('--')) flags[w.slice(2)] = true;
    else if (w.includes('=')) {
      const [k, v] = w.split('=');
      flags[k] = v;
    } else positional.push(w);
  }
  const num = (v: unknown) => (v === undefined || v === true ? undefined : Number(v));
  const bool = (v: unknown) => v === true || v === 'true' || v === '1';

  switch (cmd) {
    case undefined:
    case 'help':
      return { cmd: 'help' };
    case 'observe':
    case 'obs':
      return { cmd: 'observe', radius: num(flags.radius) };
    case 'pois':
      return { cmd: 'pois' };
    case 'press':
      return { cmd: 'press', button: positional[0] as ButtonAction };
    case 'wait':
      return { cmd: 'wait', seconds: Number(positional[0] ?? flags.for ?? 1) };
    case 'hold':
      return {
        cmd: 'hold',
        seconds: Number(flags.for ?? positional[0] ?? 1),
        input: {
          throttle: num(flags.throttle),
          steer: num(flags.steer),
          strafe: num(flags.strafe),
          turnDeg: num(flags.turn),
          handbrake: bool(flags.handbrake),
          boost: bool(flags.boost),
          sprint: bool(flags.sprint),
          aim: bool(flags.aim),
        },
      };
    case 'goto':
      return {
        cmd: 'goto',
        target: positional.join(' '),
        timeoutSec: num(flags.timeout),
        radius: num(flags.radius),
        fast: bool(flags.fast),
        walkInside: flags['stay-in-car'] ? false : undefined,
      };
    case 'menu':
      return { cmd: 'menu', action: positional[0] as MenuAction };
    case 'reset':
      return { cmd: 'reset', seed: num(positional[0] ?? flags.seed) };
    case 'cheat': {
      const tp = typeof flags.teleport === 'string' ? flags.teleport.split(',').map(Number) : null;
      return {
        cmd: 'cheat',
        teleport: tp ? { x: tp[0], z: tp[1], ...(tp.length > 2 ? { y: tp[2] } : {}), ...(tp.length > 3 ? { yaw: tp[3] } : {}) } : undefined,
        clean: num(flags.clean),
        dirty: num(flags.dirty),
        heat: num(flags.heat),
        exposure: num(flags.exposure),
        raidAtSec: num(flags.raid),
        giveItem: typeof flags.give === 'string' ? (flags.give as ItemKind) : undefined,
        giveTool: typeof flags.tool === 'string' ? (flags.tool as UtilityToolId) : undefined,
        giveVehicle: typeof flags.vehicle === 'string' ? (flags.vehicle as VehicleArchetypeId) : undefined,
      };
    }
    default:
      return { cmd } as unknown as HarnessCommand;
  }
}
