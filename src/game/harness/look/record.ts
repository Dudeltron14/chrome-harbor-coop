import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import type { CommandResponse, HarnessCommand } from '../commands';
import type { VehicleArchetypeId } from '../../data/types';
import { CITY_CONFIG } from '../../data/cityConfig';
import { resolveCityPlacementVec3 } from '../../data/sites';
import { streetLayout } from '../../data/streetLayout';

/**
 * Record a video of the AI agent playing a gameplay loop in the real, rendered game.
 *
 *   npm run record -- freight           # -> agent-captures/video/freight.webm
 *   npm run record -- freight --headed
 *   npm run record -- jumps --fps60 --clip --gpu   # the crew sedan off each stunt ramp (jump feel)
 *   npm run record -- freight --stills=agent-captures/stills   # also save PNG frames at the key beats
 *   npm run record -- freight --fps60      # true 60 fps: one rendered frame per 1/60 s of sim time (960x540 low-memory; --full for 1280x720)
 *                                          #   -> agent-captures/review-videos/freight-60fps.webm (needs ffmpeg)
 *
 * The page runs paused (`?paused=1`); this script advances the sim in small slices through the
 * harness `runCommand` API and lets the browser render between slices, so the video shows the
 * same autopilot the scenario tests use. Video is paced by render speed, not wall-clock time.
 */

let SLICE_SEC = 0.15; // sim seconds per rendered slice (1/60 in --fps60 mode)
let W = 1280;
let H = 720;
/** Low-memory capture (default with --fps60): 960x540, JPEG frames, one lean renderer process. */
let LITE = false;
/** --gpu: a visible Edge/Chrome window on the real graphics card (much faster than SwiftShader). */
let GPU = false;
/** --clip: capture 60 fps frames only around each loop's key moments; fast-forward the rest. */
let CLIP = false;

async function launch(headed: boolean): Promise<Browser> {
  const lean = LITE
    ? ['--renderer-process-limit=1', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-gpu-shader-disk-cache', '--disable-dev-shm-usage']
    : [];
  const opts = GPU
    ? { headless: false, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', `--window-size=${W},${H + 120}`, ...lean] }
    : { headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...lean] };
  for (const channel of (GPU ? ['msedge', 'chrome', undefined] : [undefined, 'msedge', 'chrome']) as (string | undefined)[]) {
    try {
      return await chromium.launch(channel ? { ...opts, channel } : opts);
    } catch {
      /* try next */
    }
  }
  throw new Error('No browser could be launched. Run "npx playwright install chromium".');
}

class Driver {
  private stillN = 0;
  private frameN = 0;
  /** In --clip mode frames are only captured while this is on (loops switch it with rec()). */
  private capture = !CLIP;
  constructor(private page: Page, private stillsDir: string | null = null, private framesDir: string | null = null) {}

  /** Start/stop capturing frames (only matters with --clip; otherwise every frame is captured). */
  rec(on: boolean): void {
    if (CLIP) this.capture = on;
  }

  /** Sim seconds per step: 1/60 while capturing 60 fps frames, coarse while fast-forwarding. */
  get slice(): number {
    return this.framesDir && !this.capture ? 0.25 : SLICE_SEC;
  }

  /** Wait for the browser to render the current sim state; in --fps60 mode also save it as the next video frame. */
  async frame(): Promise<void> {
    if (this.framesDir && !this.capture) return; // fast-forwarding between clips: nothing to draw or save
    await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
    if (!this.framesDir) return;
    const f = path.join(this.framesDir, `f${String(this.frameN++).padStart(6, '0')}.${LITE ? 'jpg' : 'png'}`);
    await this.page.screenshot(LITE ? { path: f, type: 'jpeg', quality: 88 } : { path: f });
  }

  /** Save the current rendered frame as a PNG (only with --stills=<dir>). */
  async still(name: string): Promise<void> {
    if (!this.stillsDir) return;
    this.stillN++;
    await this.page.screenshot({ path: path.join(this.stillsDir, `${String(this.stillN).padStart(2, '0')}_${name}.png`) });
  }

  async run(cmd: HarnessCommand): Promise<CommandResponse> {
    const res = (await this.page.evaluate((c) => window.__HARBOR_HEAT_DEBUG__!.runCommand(c), cmd)) as CommandResponse;
    if (!res.ok) throw new Error(`${cmd.cmd} failed: ${res.error}`);
    return res;
  }

  async caption(text: string): Promise<void> {
    await this.page.evaluate((t) => {
      let el = document.getElementById('agent-caption');
      if (!el) {
        el = document.createElement('div');
        el.id = 'agent-caption';
        // A small chapter chip under the compass, clear of the game's own HUD (hotbar, prompt, controls strip)
        el.style.cssText =
          'position:fixed;left:50%;top:44px;transform:translateX(-50%);z-index:99;background:rgba(12,8,20,.6);color:rgba(253,230,138,.85);font:700 11px monospace;letter-spacing:.08em;text-transform:uppercase;padding:3px 10px;border-radius:3px;pointer-events:none';
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text);
  }

  /** Autopilot toward a target in short slices so every slice gets rendered into the video. */
  async goto(
    target: string,
    opts: { fast?: boolean; radius?: number; maxSec?: number; onSlice?: (elapsedSec: number, obs: NonNullable<CommandResponse['obs']>) => Promise<void> } = {}
  ): Promise<string> {
    let elapsed = 0;
    const maxSec = opts.maxSec ?? 240;
    while (elapsed < maxSec) {
      const step = this.slice;
      const res = await this.run({ cmd: 'goto', target, timeoutSec: step, fast: opts.fast, radius: opts.radius });
      const status = (res.result as { status: string }).status;
      elapsed += step;
      if (status !== 'timeout') return status;
      await this.frame();
      if (opts.onSlice && res.obs) await opts.onSlice(elapsed, res.obs);
    }
    return 'timeout';
  }

  /** Hold driving/walking input in short slices so every slice gets rendered into the video. */
  async hold(input: Extract<HarnessCommand, { cmd: 'hold' }>['input'], seconds: number): Promise<void> {
    for (let t = 0; t < seconds; ) {
      const step = this.slice;
      await this.run({ cmd: 'hold', input, seconds: step });
      await this.frame();
      t += step;
    }
  }

  /** Fixed free camera [x,y,z,lookX,lookY,lookZ], or null to hand the view back to the chase camera. */
  async freeCam(pose: number[] | null): Promise<void> {
    await this.page.evaluate((p) => window.__HARBOR_HEAT_DEBUG__!.setFreePose(p), pose);
  }

  async hud(visible: boolean): Promise<void> {
    await this.page.evaluate((v) => window.__HARBOR_HEAT_DEBUG__!.setHudVisible(v), visible);
  }

  /** Put the player's car at a spot, facing `yaw`, at rest (debug hook). */
  async placeCar(x: number, y: number, z: number, yaw: number): Promise<void> {
    await this.page.evaluate(([px, py, pz, pyaw]) => window.__HARBOR_HEAT_DEBUG__!.teleportLocalCar(px, py, pz, pyaw), [x, y, z, yaw]);
  }

  async wait(seconds: number): Promise<void> {
    for (let t = 0; t < seconds; ) {
      const step = this.slice;
      await this.run({ cmd: 'wait', seconds: step });
      await this.frame();
      t += step;
    }
  }
}

async function freight(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const must = (status: string, what: string) => {
    log.push(`${what}: ${status}`);
    if (status !== 'arrived') throw new Error(`${what} -> ${status}`);
  };
  const press = (button: 'interact' | 'enter_exit') => d.run({ cmd: 'press', button });
  const obs = async () => (await d.run({ cmd: 'observe' })).obs!;

  await d.caption('Sedans cannot haul bulk freight: get the cargo van');
  await press('enter_exit');
  const vanId = ((await d.run({ cmd: 'cheat', giveVehicle: 'van' })).result as string[])[0].replace('vehicle:', '');
  must(await d.goto(vanId, { radius: 3 }), 'walk to van');
  await press('enter_exit');

  await d.caption('Accept a freight pallet job');
  let o = (await d.run({ cmd: 'menu', action: 'accept_freight' })).obs!;
  log.push(`job: ${JSON.stringify(o.job)}`);
  await d.wait(1.5);

  await d.caption('Driving the van to the pallet pickup');
  must(await d.goto('job', { fast: true }), 'drive to pickup');
  await press('enter_exit');

  await d.caption('Grab the pallet');
  o = await obs();
  const pallet = o.nearby.items.find((i) => i.kind === 'freight_pallet');
  if (!pallet) throw new Error('pallet not found at pickup');
  must(await d.goto(pallet.id, { radius: 2 }), 'walk to pallet');
  d.rec(true); // clip 1: grab, carry to the rear doors, load
  await press('interact');
  await d.wait(0.3);
  await d.still('pickup');
  await d.wait(0.3);

  await d.caption('Load it into the van trunk');
  must(await d.goto(`rear:${vanId}`, { radius: 1.2 }), 'walk to rear bumper');
  await press('interact');
  await d.wait(0.5);
  await d.still('load_preview');
  await press('interact');
  await d.caption('Pallet loaded');
  await d.wait(0.6);
  await d.still('loading');
  await d.wait(0.2);

  d.rec(false);
  await d.caption('Back in the van: deliver to the docks');
  // Agents are pushed out of car bodies, so a van's centre is ~3 m from where you can stand at its side.
  must(await d.goto(vanId, { radius: 3.6 }), 'walk back to van');
  await press('enter_exit');
  await d.wait(0.5);
  const before = (await obs()).wallet.clean;
  d.rec(true); // clip 2: pulling away with the load
  let lastFast = -99;
  let fastShots = 0;
  // the job target disappears the moment the pallet is delivered, so "unknown_target" here means done
  const drive = await d.goto('job', {
    fast: true,
    maxSec: 300,
    onSlice: async (sec, ob) => {
      if (sec > 4) d.rec(false);
      // a few frames at speed for the speed-feel check
      const kmh = ob.vehicle?.speedKmh ?? 0;
      if (kmh >= 60 && sec - lastFast > 5 && fastShots < 4) {
        lastFast = sec;
        fastShots++;
        await d.still(`fast_${kmh}kmh`);
      }
    },
  });
  log.push(`drive to dropoff: ${drive}`);
  d.rec(true); // clip 3: arrival, unload, payout
  if (drive !== 'arrived' && drive !== 'unknown_target') throw new Error(`drive to dropoff -> ${drive}`);
  // the load comes out once the van has stopped in the bay
  for (let i = 0; i < 60 && (await obs()).wallet.clean <= before; i++) await d.wait(0.1);
  await d.caption('Delivered at the docks');
  await d.wait(0.8);
  await d.still('unloading'); // the load comes out of the hold; the payout fires as it touches down
  await d.wait(1.15);
  await d.still('payout_burst');
  await d.wait(0.6);
  await d.still('payout');
  await d.wait(0.6);
  await d.still('payout_settled');
  await d.wait(0.9);
  await d.still('wallet_landed');
  const paid = (await obs()).wallet.clean - before;
  log.push(`paid: +$${paid}`);
  if (paid <= 0) throw new Error('no payout');
  await d.wait(0.9);
  return log;
}

/** Playwright's bundled ffmpeg (png in, VP9 out) or one on PATH. */
function findFfmpeg(): string {
  // prefer a full ffmpeg on PATH: Playwright's bundled build can't read image sequences
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return 'ffmpeg';
  } catch {
    /* fall back to Playwright's */
  }
  const root = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  try {
    for (const d of readdirSync(root)) {
      if (!d.startsWith('ffmpeg')) continue;
      for (const exe of ['ffmpeg-win64.exe', 'ffmpeg-linux', 'ffmpeg-mac']) {
        const f = path.join(root, d, exe);
        try {
          execFileSync(f, ['-version'], { stdio: 'ignore' });
          return f;
        } catch {
          /* next */
        }
      }
    }
  } catch {
    /* no playwright cache */
  }
  return 'ffmpeg';
}

/** Vehicle showcase (#32): walk up to each archetype, then drive it a short way under the chase camera. */
async function vehicles(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const press = (button: 'interact' | 'enter_exit') => d.run({ cmd: 'press', button });
  const inVehicle = async () => Boolean((await d.run({ cmd: 'observe' })).obs!.vehicle);
  const lineup: [VehicleArchetypeId, string, string][] = [
    ['coupe', 'Getaway coupe: low wedge, pop-up lamps, rear wing', 'fence'],
    ['sedan', 'Crew sedan: three-box, chrome bumpers, quad lamps', 'bank'],
    ['police', 'Police cruiser: black-and-white, lightbar, push bar', 'laundromat'],
    ['van', 'Cargo van: Harbor Freight livery, barn doors', 'hideout'],
    ['truck', 'Box truck: tall freight box, dual rear wheels', 'recycling'],
  ];
  for (const [arch, label, dest] of lineup) {
    if (await inVehicle()) {
      await press('enter_exit');
      await d.wait(0.6);
    }
    const id = ((await d.run({ cmd: 'cheat', giveVehicle: arch })).result as string[])[0].replace('vehicle:', '');
    await d.caption(label);
    d.rec(false);
    const walk = await d.goto(id, { radius: 3.6, maxSec: 20 });
    log.push(`${arch} walk: ${walk}`);
    d.rec(true); // clip: the parked car, getting in, pulling away
    await d.wait(0.8);
    await d.still(`${arch}_parked`);
    await press('enter_exit');
    await d.wait(0.6);
    const entered = (await d.run({ cmd: 'observe' })).obs!.vehicle?.id;
    if (entered !== id) log.push(`${arch}: entered ${entered ?? 'nothing'} instead of ${id}`);
    const drive = await d.goto(dest, { fast: true, maxSec: CLIP ? 3.5 : 7 });
    log.push(`${arch} drive: ${drive}`);
    await d.still(`${arch}_driving`);
    d.rec(false);
  }
  return log;
}

async function streets(d: Driver): Promise<string[]> {
  const log: string[] = [];
  if ((await d.run({ cmd: 'observe' })).obs!.vehicle) {
    await d.run({ cmd: 'press', button: 'enter_exit' });
    await d.wait(0.6);
  }
  // each stop: get there (fast-forwarded in --clip mode), then a short recorded walk along the sidewalk
  const stops: [string, string, string][] = [
    ['11,-100', '11,-86', 'Chrome Blvd sidewalk: kerbs and street furniture'],
    ['11,-74', '11,-60', 'Shopfronts: entrances, awnings, lit windows'],
    ['-34,-33', '-20,-33', 'Midtown Cross St'],
    ['-60,58', '-72,58', 'Waterfront Cargo Apron: pallets, drums, bollards'],
  ];
  for (const [i, [from, to, label]] of stops.entries()) {
    d.rec(false);
    const st = await d.goto(from, { radius: 1.5, maxSec: 60, fast: true });
    log.push(`${from}: ${st}`);
    await d.caption(label);
    d.rec(true);
    await d.wait(0.5);
    const walk = await d.goto(to, { radius: 1.2, maxSec: 9, fast: true });
    log.push(`${to}: ${walk}`);
    await d.still(`street_${i + 1}`);
    await d.wait(0.4);
  }
  d.rec(false);
  return log;
}

/** Chase camera through the multi-level parking garage: ground floor, up both ramps to the top deck and out (#30). */
async function garage(d: Driver): Promise<string[]> {
  const log: string[] = [];
  d.rec(false);
  const start = resolveCityPlacementVec3(CITY_CONFIG, 'garage_drive_in');
  await d.run({ cmd: 'cheat', teleport: { x: start.x, z: start.z } });
  await d.wait(0.5);
  d.rec(true);
  const route: [string, string][] = [
    ['26,-70', 'Into the parking garage, ground floor'],
    ['26,-95', 'Up the ramp to deck 1'],
    ['40,-95', 'Deck 1'],
    ['42,-86', 'Up the ramp to the top deck'],
    ['42,-68', 'Up the ramp to the top deck'],
    ['34,-66', 'Top deck'],
  ];
  for (const [wp, label] of route) {
    await d.caption(label);
    const st = await d.goto(wp, { radius: 2.5, maxSec: 20 });
    log.push(`${wp}: ${st}`);
    await d.still(`garage_${wp.replace(/[,-]/g, '_')}`);
  }
  await d.wait(0.8);
  d.rec(false);
  return log;
}

/** Chase camera driving along a kerb through the street lamps and furniture: light props get knocked flat (prop library). */
async function props(d: Driver): Promise<string[]> {
  const log: string[] = [];
  d.rec(false);
  // the first lamp on a long north-south road: drive north to south along its kerb line, over the lamps
  const lamp = streetLayout(CITY_CONFIG).props.find(
    (p) => p.asset === 'street_lamp' && CITY_CONFIG.roads.some((r) => r.orientation === 'ns' && Math.abs(Math.abs(p.x - r.x) - (r.width / 2 + 0.7)) < 0.01 && Math.abs(p.z - r.z) < r.depth / 2 - 25)
  )!;
  const road = CITY_CONFIG.roads.find((r) => r.orientation === 'ns' && Math.abs(Math.abs(lamp.x - r.x) - (r.width / 2 + 0.7)) < 0.01)!;
  await d.run({ cmd: 'cheat', teleport: { x: lamp.x + Math.sign(road.x - lamp.x) * 0.9, z: lamp.z + 16 } });
  await d.wait(0.6);
  d.rec(true);
  await d.caption('Driving along the kerb: lamps and street furniture get knocked flat');
  await d.hold({ throttle: 1 }, 4.5);
  await d.still('props_after');
  await d.hold({ throttle: 0, handbrake: true }, 1.2);
  d.rec(false);
  log.push(`started at ${lamp.id}`);
  return log;
}

/**
 * The crew sedan off each stunt ramp at full throttle (#135): W held up the run-up and released at take-off, so the
 * flight shows the car's natural arc. Same inputs on any build, for before/after reviews of jump feel.
 */
async function jumps(d: Driver): Promise<string[]> {
  const log: string[] = [];
  // run-up (m) and when the sedan leaves the lip (s), measured in the sim
  const runs: [string, string, number, number][] = [
    ['ramp_rooftop_sky', 'Rooftop sky ramp', 30, 2.1],
    ['ramp_canal_stunt', 'Canal crossing', 48, 2.8],
    ['ramp_plaza', 'Plaza ramp', 60, 3.2],
    ['ramp_alley', 'Alley ramp', 60, 3.1],
  ];
  await d.hud(false); // judge the car, not the HUD
  for (const [id, label, runUp, takeOff] of runs) {
    const r = CITY_CONFIG.ramps.find((ramp) => ramp.id === id)!;
    const back = r.length / 2 + runUp;
    // each jump twice: from the chase camera, then from the side. The side camera runs alongside the car at a
    // fixed height (it follows along the run, not up and down), so the rise, hang and drop read against the skyline.
    const sideCam = (p: { x: number; z: number }, y: number) => [p.x + r.dirZ * 16, r.topY + 1.5, p.z - r.dirX * 16, p.x + r.dirX * 2, y, p.z + r.dirZ * 2];
    for (const view of ['chase', 'side'] as const) {
      d.rec(false);
      const sx = r.x - r.dirX * back;
      const sz = r.z - r.dirZ * back;
      await d.freeCam(view === 'side' ? sideCam({ x: sx, z: sz }, r.baseY) : null);
      await d.placeCar(sx, r.baseY, sz, Math.atan2(r.dirX, r.dirZ));
      await d.wait(0.4);
      await d.caption(`${label} (${view})`);
      d.rec(true);
      for (let t = 0; t < takeOff + 2.6; t += d.slice) {
        const res = await d.run({ cmd: 'hold', input: { throttle: t < takeOff ? 1 : 0 }, seconds: d.slice });
        const p = res.obs?.player.pos;
        if (view === 'side' && p) await d.freeCam(sideCam(p, p.y + 0.6));
        await d.frame();
      }
      await d.still(`jump_${id}_${view}`);
      d.rec(false);
      log.push(`${id} ${view}: ${JSON.stringify((await d.run({ cmd: 'observe' })).obs!.vehicle)}`);
    }
    await d.freeCam(null);
  }
  await d.hud(true);
  return log;
}

const LOOPS: Record<string, (d: Driver) => Promise<string[]>> = { freight, vehicles, streets, garage, props, jumps };

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const name = argv.find((a) => !a.startsWith('--')) ?? 'freight';
  const headed = argv.includes('--headed');
  const stillsArg = argv.find((a) => a.startsWith('--stills='));
  const stillsDir = stillsArg ? path.resolve(stillsArg.slice('--stills='.length)) : null;
  const fps60 = argv.includes('--fps60');
  GPU = argv.includes('--gpu');
  CLIP = fps60 && argv.includes('--clip');
  LITE = argv.includes('--lite') || (fps60 && !argv.includes('--full'));
  if (LITE) {
    W = 960;
    H = 540;
  }
  const framesDir = fps60 ? path.join(os.tmpdir(), `hh-frames-${name}-${process.pid}`) : null;
  if (framesDir) {
    SLICE_SEC = 1 / 60;
    rmSync(framesDir, { recursive: true, force: true });
    mkdirSync(framesDir, { recursive: true });
  }
  if (stillsDir) mkdirSync(stillsDir, { recursive: true });
  const loop = LOOPS[name];
  if (!loop) throw new Error(`unknown loop "${name}". Available: ${Object.keys(LOOPS).join(', ')}`);

  const outDir = path.resolve('agent-captures', 'video');
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 5290, strictPort: false, host: '127.0.0.1', hmr: false, watch: null } }); // no reloads if sources change mid-recording
  await server.listen();
  const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5290/').replace(/\/$/, '');
  const browser = await launch(headed);
  try {
    const ctx = await browser.newContext(
      fps60 ? { viewport: { width: W, height: H } } : { viewport: { width: W, height: H }, recordVideo: { dir: outDir, size: { width: W, height: H } } }
    );
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('pageerror:', e.message));
    // (a cold dev server can take well over 30 s to serve the first load on a busy machine)
    await page.goto(`${base}/?paused=1&room=rec-${Date.now()}`, { timeout: 120_000 });
    await page.waitForFunction(() => Boolean(window.__HARBOR_HEAT_DEBUG__), null, { timeout: 60_000 });
    await page.evaluate(() => window.__HARBOR_HEAT_DEBUG__!.renderNow());
    const d = new Driver(page, stillsDir, framesDir);
    await d.caption(`AI agent plays: ${name}`);
    await d.wait(1.5);
    const log = await loop(d);
    const video = page.video();
    await ctx.close();
    console.log(log.join('\n'));
    if (framesDir) {
      const reviewDir = path.resolve('agent-captures', 'review-videos');
      mkdirSync(reviewDir, { recursive: true });
      const file = path.join(reviewDir, `${name}-60fps.webm`);
      const n = readdirSync(framesDir).length;
      execFileSync(findFfmpeg(), ['-y', '-loglevel', 'error', '-framerate', '60', '-i', path.join(framesDir, LITE ? 'f%06d.jpg' : 'f%06d.png'), '-c:v', 'libvpx-vp9', '-b:v', '4M', '-deadline', 'realtime', '-cpu-used', '6', '-pix_fmt', 'yuv420p', file]);
      rmSync(framesDir, { recursive: true, force: true });
      console.log(`video (60 fps, ${n} frames, ${(n / 60).toFixed(1)} s): ${file}`);
    } else {
      const file = path.join(outDir, `${name}.webm`);
      if (video) renameSync(await video.path(), file);
      console.log(`video: ${file}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
