import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import type { CommandResponse, HarnessCommand } from '../commands';

/**
 * Record a video of the AI agent playing a gameplay loop in the real, rendered game.
 *
 *   npm run record -- freight           # -> agent-captures/video/freight.webm
 *   npm run record -- freight --headed
 *
 * The page runs paused (`?paused=1`); this script advances the sim in small slices through the
 * harness `runCommand` API and lets the browser render between slices, so the video shows the
 * same autopilot the scenario tests use. Video is paced by render speed, not wall-clock time.
 */

const SLICE_SEC = 0.15; // sim seconds per rendered slice
const W = 960;
const H = 540;

async function launch(headed: boolean): Promise<Browser> {
  const opts = { headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  for (const channel of [undefined, 'msedge', 'chrome'] as const) {
    try {
      return await chromium.launch(channel ? { ...opts, channel } : opts);
    } catch {
      /* try next */
    }
  }
  throw new Error('No browser could be launched. Run "npx playwright install chromium".');
}

class Driver {
  constructor(private page: Page) {}

  async run(cmd: HarnessCommand): Promise<CommandResponse> {
    const res = (await this.page.evaluate((c) => window.__CHROME_HARBOR_DEBUG__!.runCommand(c), cmd)) as CommandResponse;
    if (!res.ok) throw new Error(`${cmd.cmd} failed: ${res.error}`);
    return res;
  }

  async caption(text: string): Promise<void> {
    await this.page.evaluate((t) => {
      let el = document.getElementById('agent-caption');
      if (!el) {
        el = document.createElement('div');
        el.id = 'agent-caption';
        el.style.cssText =
          'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99;background:rgba(0,0,0,.72);color:#fde68a;font:700 18px monospace;padding:6px 16px;border-radius:6px;border:1px solid rgba(253,230,138,.5)';
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text);
  }

  /** Autopilot toward a target in short slices so every slice gets rendered into the video. */
  async goto(target: string, opts: { fast?: boolean; radius?: number; maxSec?: number } = {}): Promise<string> {
    let elapsed = 0;
    const maxSec = opts.maxSec ?? 240;
    while (elapsed < maxSec) {
      const res = await this.run({ cmd: 'goto', target, timeoutSec: SLICE_SEC, fast: opts.fast, radius: opts.radius });
      const status = (res.result as { status: string }).status;
      elapsed += SLICE_SEC;
      if (status !== 'timeout') return status;
      await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    }
    return 'timeout';
  }

  async wait(seconds: number): Promise<void> {
    for (let t = 0; t < seconds; t += SLICE_SEC) {
      await this.run({ cmd: 'wait', seconds: SLICE_SEC });
      await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    }
  }
}

async function freight(d: Driver): Promise<string[]> {
  const log: string[] = [];
  const must = (status: string, what: string) => {
    log.push(`${what}: ${status}`);
    if (status !== 'arrived') throw new Error(`${what} -> ${status}`);
  };
  await d.caption('Burner phone: accept a freight pallet job');
  let obs = (await d.run({ cmd: 'menu', action: 'accept_freight' })).obs!;
  log.push(`job: ${JSON.stringify(obs.job)}`);
  await d.wait(1.5);

  await d.caption('Driving to the pallet pickup');
  must(await d.goto('job', { fast: true }), 'drive to pickup');
  if (obs.vehicle || (await d.run({ cmd: 'observe' })).obs!.vehicle) await d.run({ cmd: 'press', button: 'enter_exit' });

  await d.caption('On foot: find and grab the pallet');
  obs = (await d.run({ cmd: 'observe' })).obs!;
  const pallet = obs.nearby.items.find((i) => i.kind === 'freight_pallet');
  if (!pallet) throw new Error('pallet not found at pickup');
  must(await d.goto(pallet.id, { radius: 2 }), 'walk to pallet');
  await d.run({ cmd: 'press', button: 'interact' });
  await d.wait(0.6);

  await d.caption('Carrying the pallet to the docks');
  const before = (await d.run({ cmd: 'observe' })).obs!.wallet.clean;
  // the job target disappears the moment the pallet is delivered, so "unknown_target" here means done
  const carry = await d.goto('job', { maxSec: 300 });
  log.push(`carry to dropoff: ${carry}`);
  if (carry !== 'arrived' && carry !== 'unknown_target') throw new Error(`carry to dropoff -> ${carry}`);
  await d.wait(0.6);
  const after = (await d.run({ cmd: 'observe' })).obs!;
  log.push(`paid: +$${after.wallet.clean - before}`);
  await d.caption(`Delivered! +$${after.wallet.clean - before} clean cash`);
  await d.wait(2.5);
  return log;
}

const LOOPS: Record<string, (d: Driver) => Promise<string[]>> = { freight };

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const name = argv.find((a) => !a.startsWith('--')) ?? 'freight';
  const headed = argv.includes('--headed');
  const loop = LOOPS[name];
  if (!loop) throw new Error(`unknown loop "${name}". Available: ${Object.keys(LOOPS).join(', ')}`);

  const outDir = path.resolve('agent-captures', 'video');
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({ root: process.cwd(), logLevel: 'error', server: { port: 5290, strictPort: false, host: '127.0.0.1' } });
  await server.listen();
  const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5290/').replace(/\/$/, '');
  const browser = await launch(headed);
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: outDir, size: { width: W, height: H } } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('pageerror:', e.message));
    await page.goto(`${base}/?paused=1&room=rec-${Date.now()}`);
    await page.waitForFunction(() => Boolean(window.__CHROME_HARBOR_DEBUG__), null, { timeout: 60_000 });
    await page.evaluate(() => window.__CHROME_HARBOR_DEBUG__!.renderNow());
    const d = new Driver(page);
    await d.caption(`AI agent plays: ${name}`);
    await d.wait(1.5);
    const log = await loop(d);
    const video = page.video();
    await ctx.close();
    const file = path.join(outDir, `${name}.webm`);
    if (video) renameSync(await video.path(), file);
    console.log(log.join('\n'));
    console.log(`video: ${file}`);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
