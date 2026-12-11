import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { parseWords } from '../commands';

/**
 * Look & Listen — lets an agent SEE and "HEAR" the game.
 *
 *   npm run look -- list
 *   npm run look -- model vehicle:sedan item:cyber_stash path/to/new_model.glb
 *   npm run look -- ui phone hideout top-right --do "cheat dirty=25000 heat=2"
 *   npm run look -- scene --view exit_bridges:approach --view car:side --hide-hud
 *   npm run look -- scene --do "goto fence --fast"
 *   npm run look -- sound sfx:cash_in path/to/new_sound.wav
 *
 * Output: PNG contact sheets / screenshots (+ .wav renders for sounds) in agent-captures/<mode>/,
 * and a JSON report on stdout with file paths, measurements, warnings, and page errors.
 * Open the PNG with your image-reading tool to look at it.
 *
 * Options: --size 1280x720  --do "<harness cmd>" (repeatable, runs before ui/scene captures)
 *          --view <target>:<angle> (scene, repeatable)  --hour <0-24> (pin lighting clock)  --hide-hud  --out <dir>  --headed
 *          --district legacy (load the old town; Harbor City is the default map, #176)
 *          --browser chromium|msedge|chrome
 *          --gpu (render on the machine's GPU instead of SwiftShader: SwiftShader leaks far geometry through near walls, #118)
 *          --query <k=v> (repeatable: extra game URL query, e.g. sessions=3 for a returning player's HUD)
 */

const ROOT = process.cwd();
const VIEWER_PATH = '/src/game/harness/look/viewer.html';

const UI_TARGETS: Record<string, { selector: string | null; panel?: 'phone' | 'hideout' | 'map' | 'help' | 'debug' }> = {
  hud: { selector: null },
  compass: { selector: '.sr-compass' },
  'top-left': { selector: '.sr-top-left' },
  'top-right': { selector: '.sr-top-right' },
  'bottom-left': { selector: '.sr-bottom-left' },
  'bottom-right': { selector: '.sr-bottom-right' },
  prompt: { selector: '.sr-prompt' },
  phone: { selector: '.sr-phone-modal', panel: 'phone' },
  hideout: { selector: '.sr-hq-modal', panel: 'hideout' },
  map: { selector: '.sr-gps-overlay', panel: 'map' },
  gps: { selector: '.sr-gps' },
  help: { selector: '.sr-help', panel: 'help' },
  debug: { selector: '.sr-debug-bar', panel: 'debug' },
};
const SCENE_TARGETS = ['car', 'garage_bridge', 'plaza_ramp', 'canal_stunt', 'exit_bridges', 'outskirts_bays', 'rooftop_ramp', 'city'];
const SCENE_ANGLES = ['approach', 'side', 'ground', 'overview'];

interface Args {
  mode: string;
  targets: string[];
  doCmds: string[];
  views: string[];
  hideHud: boolean;
  district?: string;
  headed: boolean;
  /** Render through the machine's GPU (ANGLE Metal on macOS, the platform default elsewhere) instead of SwiftShader */
  gpu: boolean;
  browser?: string;
  hour?: number;
  /** Extra URL query for the game page, e.g. sessions=3 (repeatable) */
  query: string[];
  size: { width: number; height: number };
  out: string;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { mode: argv[0] ?? 'help', targets: [], doCmds: [], views: [], hideHud: false, headed: false, gpu: false, query: [], size: { width: 1280, height: 720 }, out: resolve(ROOT, 'agent-captures') };
  for (let i = 1; i < argv.length; i++) {
    const w = argv[i];
    if (w === '--do') a.doCmds.push(argv[++i]);
    else if (w === '--view') a.views.push(argv[++i]);
    else if (w === '--hide-hud') a.hideHud = true;
    else if (w === '--hour') a.hour = Number(argv[++i]);
    else if (w === '--district') a.district = argv[++i];
    else if (w === '--query') a.query.push(argv[++i]);
    else if (w === '--headed') a.headed = true;
    else if (w === '--gpu') a.gpu = true;
    else if (w === '--browser') a.browser = argv[++i];
    else if (w === '--out') a.out = resolve(argv[++i]);
    else if (w === '--size') {
      const [width, height] = argv[++i].split('x').map(Number);
      a.size = { width, height };
    } else a.targets.push(w);
  }
  return a;
}

const slug = (s: string) => s.replace(/[^a-z0-9._+-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'capture';

async function launch(args: Args): Promise<Browser> {
  // Swiftshader keeps WebGL working on machines/CI runners without a GPU
  // SwiftShader needs no GPU, but at the horizon it lets far geometry through near walls as stray dots (#118), so
  // judge interiors with --gpu on a machine that has one.
  const gl = args.gpu
    ? [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'default'}`, '--enable-gpu']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const opts = { headless: !args.headed, args: [...gl, '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] };
  const order = args.browser ? [args.browser] : ['chromium', 'msedge', 'chrome'];
  const errors: string[] = [];
  for (const b of order) {
    try {
      return await chromium.launch(b === 'chromium' ? opts : { ...opts, channel: b });
    } catch (err) {
      errors.push(`${b}: ${String(err).split('\n')[0]}`);
    }
  }
  throw new Error(`No browser could be launched. Run "npx playwright install chromium".\n${errors.join('\n')}`);
}

async function startVite(): Promise<{ server: ViteDevServer; url: string }> {
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 5290, strictPort: false, host: '127.0.0.1' } });
  await server.listen();
  const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:5290/';
  return { server, url: url.replace(/\/$/, '') };
}

function collectErrors(page: Page): string[] {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|Failed to load resource.*404/.test(m.text() + (m.location()?.url ?? ''))) errs.push(`console: ${m.text()}`);
  });
  return errs;
}

async function openGame(page: Page, base: string, args: Args): Promise<unknown[]> {
  await page.goto(`${base}/?paused=1&room=look-${Date.now()}${args.hideHud ? '&hideHud=1' : ''}${args.hour !== undefined ? `&hour=${args.hour}` : ''}${args.district ? `&district=${encodeURIComponent(args.district)}` : ''}${args.query.map((q) => `&${q}`).join('')}`);
  await page.waitForFunction(() => Boolean(window.__HARBOR_HEAT_DEBUG__), null, { timeout: 60_000 });
  const results: unknown[] = [];
  for (const line of args.doCmds) {
    const cmd = line.trim().startsWith('{') ? JSON.parse(line) : parseWords(line.trim().split(/\s+/));
    const res = (await page.evaluate((c) => window.__HARBOR_HEAT_DEBUG__!.runCommand(c), cmd)) as { ok: boolean; cmd: string; result?: unknown; error?: string };
    results.push({ do: line, ok: res.ok, result: res.result, error: res.error });
  }
  await page.evaluate(() => window.__HARBOR_HEAT_DEBUG__!.renderNow());
  return results;
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!['list', 'model', 'ui', 'scene', 'sound'].includes(args.mode)) {
    console.log(readFileSync(new URL(import.meta.url), 'utf-8').split('*/')[0].replace(/^[\s\S]*?\/\*\*/, '').replace(/^ \* ?/gm, ''));
    return;
  }

  const { server, url } = await startVite();
  const browser = await launch(args);
  const page = await browser.newPage({ viewport: args.size });
  const pageErrors = collectErrors(page);
  const outDir = resolve(args.out, args.mode);
  mkdirSync(outDir, { recursive: true });
  const report: Record<string, unknown>[] = [];

  try {
    if (args.mode === 'list' || args.mode === 'model' || args.mode === 'sound') {
      await page.goto(`${url}${VIEWER_PATH}`);
      await page.waitForFunction(() => Boolean(window.__LOOK__), null, { timeout: 60_000 });
    }

    if (args.mode === 'list') {
      const lists = await page.evaluate(() => window.__LOOK__!.list());
      console.log(JSON.stringify({ ...lists, ui: Object.keys(UI_TARGETS), sceneViews: SCENE_TARGETS.flatMap((t) => SCENE_ANGLES.map((a) => `${t}:${a}`)) }, null, 1));
      return;
    }

    if (args.mode === 'model') {
      for (const t of args.targets.length ? args.targets : ['vehicle:sedan']) {
        const ext = extname(t).toLowerCase();
        const spec = ext === '.glb' || ext === '.gltf' ? { name: basename(t), gltfBase64: readFileSync(resolve(t)).toString('base64') } : t;
        const image = resolve(outDir, `${slug(t)}.png`);
        try {
          const stats = await page.evaluate((s) => window.__LOOK__!.model(s), spec);
          await page.locator('#sheet').screenshot({ path: image });
          report.push({ target: t, image, ...stats });
        } catch (err) {
          report.push({ target: t, error: String(err).split('\n')[0] });
        }
      }
    }

    if (args.mode === 'sound') {
      for (const t of args.targets.length ? args.targets : ['sfx:ui_click']) {
        const spec = t.startsWith('sfx:') ? t : { name: basename(t), fileBase64: readFileSync(resolve(t)).toString('base64') };
        const image = resolve(outDir, `${slug(t)}.png`);
        const wav = resolve(outDir, `${slug(t)}.wav`);
        try {
          const { report: rep, wavBase64 } = await page.evaluate((s) => window.__LOOK__!.sound(s), spec);
          await page.locator('#sheet').screenshot({ path: image });
          writeFileSync(wav, Buffer.from(wavBase64, 'base64'));
          report.push({ target: t, image, wav, ...rep });
        } catch (err) {
          report.push({ target: t, error: String(err).split('\n')[0] });
        }
      }
    }

    if (args.mode === 'ui') {
      const setup = await openGame(page, url, args);
      if (setup.length) report.push({ setup });
      for (const t of args.targets.length ? args.targets : ['hud']) {
        const def = UI_TARGETS[t];
        const image = resolve(outDir, `${slug(t)}.png`);
        if (!def) {
          report.push({ target: t, error: `Unknown UI target. Try: ${Object.keys(UI_TARGETS).join(', ')}` });
          continue;
        }
        await page.evaluate((p) => window.__HARBOR_HEAT_DEBUG__!.openPanel(p ?? null), def.panel ?? null);
        await settle(page);
        try {
          if (def.selector) {
            const loc = page.locator(def.selector).first();
            const visible = await loc.isVisible();
            if (!visible) throw new Error(`${def.selector} is not visible in the current game state`);
            const box = await loc.boundingBox();
            const text = (await loc.innerText()).replace(/\s+\n/g, '\n').trim();
            await loc.screenshot({ path: image });
            report.push({ target: t, image, box, text: text.slice(0, 1500), ...(text ? {} : { warning: 'Element is empty in the current game state — set it up with --do first.' }) });
          } else {
            await page.screenshot({ path: image });
            report.push({ target: t, image, viewport: args.size });
          }
        } catch (err) {
          report.push({ target: t, error: String(err).split('\n')[0] });
        }
      }
    }

    if (args.mode === 'scene') {
      const setup = await openGame(page, url, args);
      if (setup.length) report.push({ setup });
      for (const v of args.views.length ? args.views : ['play']) {
        if (v.startsWith('pose:')) {
          const pose = v.slice(5).split(',').map(Number);
          await page.evaluate((p) => window.__HARBOR_HEAT_DEBUG__!.setFreePose(p), pose);
          await settle(page);
          const image = resolve(outDir, `pose_${pose.slice(0, 3).join('_')}.png`);
          await page.screenshot({ path: image });
          report.push({ view: v, image });
          continue;
        }
        const [target, angle = 'approach'] = v.split(':');
        if (v !== 'play' && (!SCENE_TARGETS.includes(target) || !SCENE_ANGLES.includes(angle))) {
          report.push({ view: v, error: `Unknown view. Targets: ${SCENE_TARGETS.join(', ')}; angles: ${SCENE_ANGLES.join(', ')}` });
          continue;
        }
        await page.evaluate(([t, a]) => window.__HARBOR_HEAT_DEBUG__!.setVerificationView((t === 'play' ? null : t) as never, a as never), [target, angle]);
        await settle(page);
        const image = resolve(outDir, `${slug(v)}.png`);
        await page.screenshot({ path: image });
        const state = await page.evaluate(() => window.__HARBOR_HEAT_DEBUG__!.getStateSummary());
        report.push({ view: v, image, state });
      }
    }
  } finally {
    if (pageErrors.length) report.push({ pageErrors: [...new Set(pageErrors)].slice(0, 20) });
    if (args.mode !== 'list') console.log(JSON.stringify(report, null, 1));
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
