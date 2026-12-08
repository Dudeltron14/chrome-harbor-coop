import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SFX_BANK } from '../../audio/sfxBank';
import { analyzeSound, encodeWav, FFT_SIZE, spectrogram, type SoundReport } from './audioAnalysis';
import { buildModel, listModelIds } from './modelCatalog';

/**
 * Look & Listen viewer page (dev-server only, driven by src/game/harness/look/look.ts via Playwright).
 * Renders a model contact sheet or a sound analysis sheet into #sheet and returns numbers.
 */

export interface ModelStats {
  id: string;
  sizeM: { x: number; y: number; z: number };
  minY: number;
  center: { x: number; z: number };
  meshes: number;
  triangles: number;
  materials: number;
  palette: string[];
  emissive: boolean;
  warnings: string[];
}

const sheet = document.getElementById('sheet') as HTMLCanvasElement;
const status = document.getElementById('status') as HTMLDivElement;
const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

const TILE_W = 520;
const TILE_H = 390;
const VIEWS: { label: string; dir: [number, number, number] }[] = [
  { label: '3/4 front', dir: [0.85, 0.55, 1] },
  { label: 'front (+Z)', dir: [0, 0.12, 1] },
  { label: 'right side (+X)', dir: [1, 0.12, 0] },
  { label: 'back (-Z)', dir: [0, 0.12, -1] },
  { label: 'left side (-X)', dir: [-1, 0.12, 0] },
  { label: 'top (north = -Z up)', dir: [0, 1, 0.0001] },
];

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(TILE_W, TILE_H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; // match the game
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;

function studio(model: THREE.Object3D, extent: number): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8a929a);
  scene.add(new THREE.HemisphereLight(0xe6f0fa, 0x5b5548, 1.1));
  const key = new THREE.DirectionalLight(0xfff1dc, 1.6);
  key.position.set(extent * 2, extent * 3, extent * 2.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const sc = key.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -extent * 1.5;
  sc.right = sc.top = extent * 1.5;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9cc8ff, 0.6);
  rim.position.set(-extent * 2, extent, -extent * 2);
  scene.add(rim);

  // 1 m grid (5 m major lines) — gives the agent a scale reference
  const half = Math.max(2, Math.ceil(extent * 1.2));
  const grid = new THREE.GridHelper(half * 2, half * 2, 0x2b3038, 0x6b727b);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.55;
  scene.add(grid);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), new THREE.ShadowMaterial({ opacity: 0.28 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.001;
  ground.receiveShadow = true;
  scene.add(ground);

  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  scene.add(model);
  return scene;
}

function measure(id: string, model: THREE.Object3D): ModelStats {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  let meshes = 0;
  let triangles = 0;
  let emissive = false;
  const mats = new Set<THREE.Material>();
  const colors = new Map<string, number>();
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    meshes++;
    const g = m.geometry as THREE.BufferGeometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      mats.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (std.color) {
        const hex = `#${std.color.getHexString()}`;
        colors.set(hex, (colors.get(hex) ?? 0) + 1);
      }
      if (std.emissive && std.emissive.getHex() !== 0 && (std.emissiveIntensity ?? 1) > 0) emissive = true;
    }
  });

  const warnings: string[] = [];
  if (meshes === 0 || box.isEmpty()) warnings.push('Model has no visible meshes.');
  if (!box.isEmpty()) {
    if (box.min.y > 0.05) warnings.push(`Floating: lowest point is ${r2(box.min.y)} m above the ground.`);
    if (box.min.y < -0.05) warnings.push(`Sinks ${r2(-box.min.y)} m below the ground.`);
    if (Math.max(size.x, size.y, size.z) > 40) warnings.push('Very large (> 40 m) — check units are metres.');
    if (Math.max(size.x, size.y, size.z) < 0.05) warnings.push('Tiny (< 5 cm) — check units are metres.');
    if (Math.hypot(center.x, center.z) > Math.max(size.x, size.z) * 0.25 + 0.05) warnings.push(`Off-centre: pivot is ${r2(Math.hypot(center.x, center.z))} m from the footprint centre.`);
  }
  if (triangles > 20000) warnings.push(`${Math.round(triangles)} triangles — heavy for the low-poly style.`);

  return {
    id,
    sizeM: { x: r2(size.x), y: r2(size.y), z: r2(size.z) },
    minY: r2(box.min.y),
    center: { x: r2(center.x), z: r2(center.z) },
    meshes,
    triangles: Math.round(triangles),
    materials: mats.size,
    palette: [...colors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c]) => c),
    emissive,
    warnings,
  };
}

function drawModelSheet(id: string, model: THREE.Object3D, stats: ModelStats): void {
  const box = new THREE.Box3().setFromObject(model, true);
  const sphere = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(), 1) : box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(0.15, sphere.radius);
  const scene = studio(model, radius);
  const camera = new THREE.PerspectiveCamera(30, TILE_W / TILE_H, radius * 0.02, radius * 50);
  const dist = (radius / Math.sin(THREE.MathUtils.degToRad(15))) * 1.08;

  const header = 34;
  sheet.width = TILE_W * 3;
  sheet.height = TILE_H * 2 + header;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#15181d';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = '#e5e7eb';
  ctx.font = 'bold 16px system-ui, sans-serif';
  const s = stats.sizeM;
  ctx.fillText(`${id}   ${s.x} × ${s.y} × ${s.z} m (W×H×L)   ${stats.triangles} tris   grid = 1 m${stats.warnings.length ? '   ⚠ ' + stats.warnings.join(' ') : ''}`, 10, 23);

  VIEWS.forEach((view, i) => {
    const d = new THREE.Vector3(...view.dir).normalize();
    camera.position.copy(sphere.center).addScaledVector(d, dist);
    camera.up.set(0, 1, 0);
    if (view.dir[1] > 0.9) camera.up.set(0, 0, -1);
    camera.lookAt(sphere.center);
    renderer.render(scene, camera);
    const x = (i % 3) * TILE_W;
    const y = header + Math.floor(i / 3) * TILE_H;
    ctx.drawImage(renderer.domElement, x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, 170, 24);
    ctx.fillStyle = '#fff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(view.label, x + 7, y + 16);
    ctx.strokeStyle = '#15181d';
    ctx.strokeRect(x + 0.5, y + 0.5, TILE_W - 1, TILE_H - 1);
  });
  scene.remove(model);
}

async function loadGltf(base64: string): Promise<THREE.Object3D> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
  return gltf.scene;
}

async function model(spec: string | { name: string; gltfBase64: string }): Promise<ModelStats> {
  const id = typeof spec === 'string' ? spec : spec.name;
  const obj = typeof spec === 'string' ? buildModel(spec) : await loadGltf(spec.gltfBase64);
  const stats = measure(id, obj);
  drawModelSheet(id, obj, stats);
  return stats;
}

// ---------------------------------------------------------------------------
// Sounds
// ---------------------------------------------------------------------------

const SR = 48000;

async function renderSfx(id: string): Promise<AudioBuffer> {
  const def = SFX_BANK[id];
  if (!def) throw new Error(`Unknown sfx "${id}". Known: ${Object.keys(SFX_BANK).join(', ')}`);
  const ctx = new OfflineAudioContext(2, Math.ceil(SR * (def.durationSec + 0.15)), SR);
  def.render(ctx, ctx.destination, 0);
  return ctx.startRendering();
}

async function decodeFile(base64: string): Promise<AudioBuffer> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new OfflineAudioContext(2, 1, SR).decodeAudioData(bytes.buffer);
}

function heat(v: number): string {
  // black -> indigo -> magenta -> orange -> pale yellow
  const stops = [
    [0, 0, 0],
    [40, 20, 110],
    [180, 40, 140],
    [250, 140, 40],
    [255, 250, 200],
  ];
  const t = Math.max(0, Math.min(0.9999, v)) * (stops.length - 1);
  const i = Math.floor(t);
  const f = t - i;
  const c = stops[i].map((a, k) => Math.round(a + (stops[i + 1][k] - a) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function drawSoundSheet(name: string, chans: Float32Array[], sr: number, rep: SoundReport): void {
  const W = 1400;
  const HEAD = 70;
  const WAVE = 170;
  const SPEC = 430;
  const AXIS = 26;
  const LEFT = 60;
  sheet.width = W;
  sheet.height = HEAD + WAVE + SPEC + AXIS;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#15181d';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = '#e5e7eb';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`${name} — ${rep.summary}`, 10, 22);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(
    `${rep.durationSec}s · peak ${rep.peakDbfs} dBFS · RMS ${rep.rmsDbfs} dBFS · attack ${rep.attackMs} ms · centroid ${rep.spectrum.centroidHz} Hz${rep.pitch ? ` · pitch ${rep.pitch.hz} Hz (${rep.pitch.note})` : ''}`,
    10,
    42
  );
  if (rep.warnings.length) {
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`⚠ ${rep.warnings.join('  ')}`, 10, 61);
  }

  const plotW = W - LEFT - 10;
  const n = chans[0].length;
  // Waveform (min/max per column, per channel overlaid)
  const wy = HEAD + WAVE / 2;
  ctx.strokeStyle = '#3b4250';
  ctx.beginPath();
  ctx.moveTo(LEFT, wy);
  ctx.lineTo(LEFT + plotW, wy);
  ctx.stroke();
  const colors = ['rgba(56,189,248,0.85)', 'rgba(244,114,182,0.6)'];
  chans.slice(0, 2).forEach((ch, c) => {
    ctx.fillStyle = colors[c];
    for (let x = 0; x < plotW; x++) {
      const s0 = Math.floor((x * n) / plotW);
      const s1 = Math.max(s0 + 1, Math.floor(((x + 1) * n) / plotW));
      let mn = 0;
      let mx = 0;
      for (let i = s0; i < s1; i++) {
        if (ch[i] < mn) mn = ch[i];
        if (ch[i] > mx) mx = ch[i];
      }
      ctx.fillRect(LEFT + x, wy - mx * (WAVE / 2 - 6), 1, Math.max(1, (mx - mn) * (WAVE / 2 - 6)));
    }
  });
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('wave', 8, wy + 4);

  // Spectrogram, log-frequency 30 Hz .. min(20k, nyquist)
  const mono = new Float32Array(n);
  for (const ch of chans) for (let i = 0; i < n; i++) mono[i] += ch[i] / chans.length;
  const frames = spectrogram(mono);
  const sy = HEAD + WAVE;
  const fMin = 30;
  const fMax = Math.min(20000, sr / 2);
  const binHz = sr / FFT_SIZE;
  const colW = plotW / frames.length;
  for (let row = 0; row < SPEC; row++) {
    const fHi = fMin * Math.pow(fMax / fMin, 1 - row / SPEC);
    const fLo = fMin * Math.pow(fMax / fMin, 1 - (row + 1) / SPEC);
    const b0 = Math.max(1, Math.floor(fLo / binHz));
    const b1 = Math.max(b0 + 1, Math.ceil(fHi / binHz));
    frames.forEach((f, fi) => {
      let m = 0;
      for (let b = b0; b < b1 && b < f.length; b++) m = Math.max(m, f[b]);
      const dbv = m > 0 ? 20 * Math.log10(m) : -120;
      ctx.fillStyle = heat((dbv + 100) / 90);
      ctx.fillRect(LEFT + fi * colW, sy + row, Math.ceil(colW) + 0.5, 1);
    });
  }
  ctx.fillStyle = '#9ca3af';
  ctx.font = '12px system-ui, sans-serif';
  for (const f of [50, 100, 250, 500, 1000, 2000, 4000, 8000, 16000]) {
    if (f > fMax) continue;
    const y = sy + SPEC * (1 - Math.log(f / fMin) / Math.log(fMax / fMin));
    ctx.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, 8, y + 4);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(LEFT, y, plotW, 1);
    ctx.fillStyle = '#9ca3af';
  }
  ctx.fillText('Hz', 8, sy + SPEC - 4);
  // Time axis
  const dur = n / sr;
  const step = dur <= 0.5 ? 0.05 : dur <= 2 ? 0.25 : dur <= 8 ? 1 : 5;
  for (let t = 0; t <= dur + 1e-6; t += step) {
    const x = LEFT + (t / dur) * plotW;
    ctx.fillRect(x, sy + SPEC, 1, 5);
    ctx.fillText(`${Math.round(t * 100) / 100}s`, x - 10, sy + SPEC + 19);
  }
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function sound(spec: string | { name: string; fileBase64: string }): Promise<{ report: SoundReport; wavBase64: string }> {
  const name = typeof spec === 'string' ? spec : spec.name;
  let buf: AudioBuffer;
  if (typeof spec === 'string') {
    if (!spec.startsWith('sfx:')) throw new Error('Sound spec must be sfx:<id> or an audio file path');
    buf = await renderSfx(spec.slice(4));
  } else {
    buf = await decodeFile(spec.fileBase64);
  }
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const report = analyzeSound(chans, buf.sampleRate);
  drawSoundSheet(name, chans, buf.sampleRate, report);
  return { report, wavBase64: toBase64(encodeWav(chans, buf.sampleRate)) };
}

declare global {
  interface Window {
    __LOOK__?: {
      model: typeof model;
      sound: typeof sound;
      list: () => { models: string[]; sounds: { id: string; description: string }[] };
    };
  }
}

window.__LOOK__ = {
  model,
  sound,
  list: () => ({
    models: listModelIds(),
    sounds: Object.entries(SFX_BANK).map(([id, d]) => ({ id: `sfx:${id}`, description: d.description })),
  }),
};
status.remove(); // keep screenshots clean
