import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { CityConfig } from '../data/types';
import { streetLayout } from '../data/streetLayout';

/**
 * Harbor Heat lighting engine — 1980s harbor town with a full day/night cycle.
 *
 * One 24 h clock (driven by the game's day timer) moves the sun, colours the sky, fog and
 * ambient light from keyframes (pastel morning, hard noon, golden hour, magenta sunset,
 * navy night), and fades every glowing thing (windows, sodium street lamps, storefront neon)
 * in at dusk. Post: height fog with sun in-scatter, bloom, warm film grade with grain.
 */

/** 1980s storefront-neon palette (pink, teal, sunset orange, butter yellow, violet, mint). */
export const PALETTE = {
  neon: [0xff5fa2, 0x2fe6d0, 0xff9a3c, 0xffd166, 0xa06bff, 0x7dffb0] as const,
  sodium: 0xffa040,
};

/** Light albedo grade: a touch of warmth and saturation; lighting does the rest. */
export function eraGrade(hex: number): number {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.12), hsl.l * 0.94);
  c.lerp(new THREE.Color(0xffe8cc), 0.05);
  return c.getHex();
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}


/* ---------------- glow registry: everything that should light up at night ---------------- */

type Glowable = { emissiveIntensity?: number; opacity?: number };
const glowRegistry: { target: Glowable; key: 'emissiveIntensity' | 'opacity'; day: number; night: number }[] = [];
const glowSignatures = new WeakMap<object, string>();
/**
 * How a material's glow changes over the day ('' if it never changes). Two materials look the same at every
 * hour only if their current values and this signature both match; the static batcher keys on it.
 */
export function nightGlowSignature(target: object): string {
  return glowSignatures.get(target) ?? '';
}
/** Register a material so its glow follows the day/night cycle. */
export function glowsAtNight<T extends Glowable>(target: T, key: 'emissiveIntensity' | 'opacity', day: number, night: number): T {
  glowRegistry.push({ target, key, day, night });
  glowSignatures.set(target, `${glowSignatures.get(target) ?? ''}${key}:${day}>${night};`);
  target[key] = day;
  return target;
}

/* ---------------- facades ---------------- */

let windowTex: THREE.CanvasTexture | null = null;
let facadeTex: THREE.CanvasTexture | null = null;
const N = 8;
const CS = 32;
function windowRect(cx: number, cy: number): [number, number, number, number] {
  return [cx * CS + 5, cy * CS + 6, CS - 12, CS - 14];
}

/** Night emissive window grid: warm tungsten/sodium with the odd TV-blue and neon-pink room. */
export function getWindowTexture(): THREE.CanvasTexture {
  if (windowTex) return windowTex;
  const c = document.createElement('canvas');
  c.width = N * CS;
  c.height = N * CS;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  const pal: [number[], number][] = [
    [[255, 176, 90], 0.42], [[255, 220, 160], 0.3], [[140, 190, 255], 0.14], [[255, 110, 180], 0.08], [[120, 255, 210], 0.06],
  ];
  const pick = (r: number) => {
    let acc = 0;
    for (const [col, w] of pal) { acc += w; if (r <= acc) return col; }
    return pal[0][0];
  };
  for (let cy = 0; cy < N; cy++) {
    for (let cx = 0; cx < N; cx++) {
      const r = hash(cx * 7 + cy * 13 + 1);
      if (r < 0.45) continue;
      const col = pick(hash(cx * 3.3 + cy * 5.1 + 9));
      const bright = 0.3 + 0.7 * Math.pow(hash(cx * 11 + cy * 17 + 4), 1.6);
      const [x, y, w, h] = windowRect(cx, cy);
      g.fillStyle = `rgb(${(col[0] * bright) | 0},${(col[1] * bright) | 0},${(col[2] * bright) | 0})`;
      g.fillRect(x, y, w, h);
      if (r > 0.9) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x, y + h * 0.55, w, h * 0.45); } // half-drawn blind
    }
  }
  windowTex = finishTex(c);
  return windowTex;
}

/** Daytime facade albedo: light wall with framed glass windows, sills and a slight sky reflection. */
export function getFacadeTexture(): THREE.CanvasTexture {
  if (facadeTex) return facadeTex;
  const c = document.createElement('canvas');
  c.width = N * CS;
  c.height = N * CS;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4efe6';
  g.fillRect(0, 0, c.width, c.height);
  for (let cy = 0; cy < N; cy++) {
    // horizontal floor band
    g.fillStyle = 'rgba(120,100,90,0.18)';
    g.fillRect(0, cy * CS + CS - 4, c.width, 3);
    for (let cx = 0; cx < N; cx++) {
      const [x, y, w, h] = windowRect(cx, cy);
      g.fillStyle = '#cfc6b8'; // frame
      g.fillRect(x - 2, y - 2, w + 4, h + 4);
      const grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#8fb3cf');
      grad.addColorStop(1, '#3b4d63');
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.22)'; // glint
      g.fillRect(x + 2, y + 2, w * 0.35, 2);
      g.fillStyle = '#e8e0d2'; // sill
      g.fillRect(x - 3, y + h + 1, w + 6, 2);
    }
  }
  facadeTex = finishTex(c);
  return facadeTex;
}

function finishTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

/** Rescale BoxGeometry UVs to world metres so the window tile repeats at a constant size. Roof/floor sample a dark texel. */
export function applyWindowUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const face = [
    [d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      if (face[f][0] === 0) uv.setXY(idx, 0.01, 0.01);
      else uv.setXY(idx, (uv.getX(idx) * face[f][0]) / 24 + f * 0.37, (uv.getY(idx) * face[f][1]) / 28);
    }
  }
  uv.needsUpdate = true;
}

export function createWindowMaterial(baseColor: number, glow = 1.5): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: eraGrade(baseColor),
    map: getFacadeTexture(),
    roughness: 0.82,
    metalness: 0.05,
    emissive: 0xffffff,
    emissiveMap: getWindowTexture(),
    flatShading: true,
  });
  return glowsAtNight(m, 'emissiveIntensity', 0.0, glow);
}

/** Neon tube: a lit-but-dim coloured tube by day, full glow at night. */
export function neonMaterial(color: number, intensity = 2.4): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), emissive: color, flatShading: true, roughness: 0.4 });
  return glowsAtNight(m, 'emissiveIntensity', intensity * 0.18, intensity);
}

const signCache = new Map<string, THREE.CanvasTexture>();
/** Glowing neon text sign texture (black bg; use as emissiveMap). */
export function createNeonSignTexture(text: string, colorHex: number): THREE.CanvasTexture {
  const key = `${text}|${colorHex}`;
  const hit = signCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 128);
  const col = '#' + colorHex.toString(16).padStart(6, '0');
  g.font = 'bold 64px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let label = text.toUpperCase();
  while (g.measureText(label).width > 470 && label.length > 4) label = label.slice(0, -1);
  g.strokeStyle = col;
  g.lineWidth = 4;
  g.strokeRect(8, 8, 496, 112);
  g.shadowColor = col;
  g.shadowBlur = 18;
  g.fillStyle = col;
  g.fillText(label, 256, 68);
  g.shadowBlur = 0;
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.55;
  g.fillText(label, 256, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  signCache.set(key, t);
  return t;
}

export function createNeonSign(text: string, colorHex: number, width: number): THREE.Mesh {
  const tex = createNeonSignTexture(text, colorHex);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a22, emissive: 0xffffff, emissiveMap: tex });
  glowsAtNight(mat, 'emissiveIntensity', 0.55, 2.2);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), mat);
  const haloMat = new THREE.MeshBasicMaterial({ map: radialTexture(), color: new THREE.Color(colorHex).multiplyScalar(0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  glowsAtNight(haloMat, 'opacity', 0, 0.3);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(width * 2.1, width * 0.95), haloMat);
  halo.position.z = 0.06;
  halo.renderOrder = 3;
  sign.add(halo);
  return sign;
}

let radialTex: THREE.CanvasTexture | null = null;
/** Soft inverse-square style falloff blob (no hard edge). */
function radialTexture(): THREE.CanvasTexture {
  if (radialTex) return radialTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  const edge = 1 / (1 + 16);
  for (let i = 0; i <= 20; i++) {
    const r = i / 20;
    const a = Math.max(0, (1 / (1 + r * r * 16) - edge) / (1 - edge)) * (1 - r * r * r);
    grad.addColorStop(r, `rgba(255,255,255,${a.toFixed(3)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  radialTex = new THREE.CanvasTexture(c);
  return radialTex;
}

/* ---------------- sky ---------------- */

export interface SkyUniforms {
  zenith: { value: THREE.Color };
  horizon: { value: THREE.Color };
  fogCol: { value: THREE.Color };
  sunDir: { value: THREE.Vector3 };
  sunCol: { value: THREE.Color };
  night: { value: number };
  time: { value: number };
}

/** Procedural sky: gradient, big soft 1980s sun with retro bands near the horizon, sunlit clouds, stars and moon at night. */
export function createSkyDome(): THREE.Mesh {
  const uniforms: SkyUniforms = {
    zenith: { value: new THREE.Color(0x3d7fd8) },
    horizon: { value: new THREE.Color(0xbfe0ff) },
    fogCol: { value: new THREE.Color(0xc8d8e8) },
    sunDir: { value: new THREE.Vector3(0.3, 0.6, 0.5).normalize() },
    sunCol: { value: new THREE.Color(0xfff4e0) },
    night: { value: 0 },
    time: atmoTime,
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 zenith, horizon, fogCol, sunDir, sunCol; uniform float night, time;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float t = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(horizon, zenith, pow(t, 0.45));
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        float sunUp = smoothstep(-0.12, 0.05, sunDir.y);
        // warm scatter around the sun, strongest near the horizon (golden hour / sunset)
        col += sunCol * (pow(sd, 6.0) * 0.35 + pow(sd, 48.0) * 0.6) * sunUp * (0.6 + 0.8 * exp(-t * 4.0));
        // sunlit clouds drifting slowly
        vec2 cuv = d.xz / (d.y + 0.25) + vec2(time * 0.004, 0.0);
        float c = fbm(cuv * 0.8 + 3.0) * 0.7 + fbm(cuv * 2.6 - 4.0) * 0.35;
        float cloud = smoothstep(0.5, 0.82, c) * smoothstep(0.02, 0.22, d.y);
        vec3 cloudCol = mix(mix(zenith, vec3(1.0), 0.55), sunCol * 1.15 + vec3(0.12, 0.05, 0.12), pow(sd, 3.0) * sunUp);
        cloudCol = mix(cloudCol, vec3(0.06, 0.06, 0.12), night * 0.85);
        col = mix(col, cloudCol, cloud * 0.75);
        // the sun disc: big, soft, with retro horizontal cut-outs when it sits low
        float disc = smoothstep(0.9975, 0.9988, sd);
        float low = smoothstep(0.25, 0.0, sunDir.y);
        float bands = step(0.45, fract((d.y - sunDir.y) * 140.0)) + step(0.0, d.y - sunDir.y + 0.004);
        disc *= mix(1.0, clamp(bands, 0.0, 1.0), low) * sunUp * (1.0 - cloud * 0.6);
        col = mix(col, sunCol * 2.6 + vec3(0.3, 0.15, 0.1), disc);
        // night: stars + moon
        vec2 sp = vec2(atan(d.z, d.x) * 140.0, d.y * 300.0);
        float star = step(0.994, h21(floor(sp))) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5));
        col += vec3(0.85, 0.9, 1.0) * star * 1.6 * smoothstep(0.1, 0.4, d.y) * night * (1.0 - cloud);
        vec3 moonDir = normalize(vec3(-0.45, 0.5, -0.74));
        float md = dot(d, moonDir);
        col += vec3(0.85, 0.9, 1.0) * smoothstep(0.9988, 0.9993, md) * 2.0 * night;
        col += vec3(0.25, 0.3, 0.55) * pow(max(md, 0.0), 60.0) * 0.6 * night;
        // melt into the fog at the horizon line
        col = mix(fogCol, col, smoothstep(-0.02, 0.06, d.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(620, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.userData.sky = uniforms;
  return m;
}

/** Ring of distant skyline blocks beyond the bay, swallowed by haze for depth. */
export function createDistantSkyline(city: CityConfig): THREE.Group {
  const g = new THREE.Group();
  const mat = createWindowMaterial(0xb8b0a8, 1.1);
  const n = 90;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash(i) * 0.05;
    if (city.northSkyline && Math.sin(a) < -0.22) continue;
    const rx = city.worldHalfX + 70 + hash(i + 50) * 110;
    const rz = city.worldHalfZ + 70 + hash(i + 90) * 110;
    const w = 18 + hash(i + 3) * 26;
    const d = 18 + hash(i + 7) * 26;
    const h = 20 + hash(i + 11) * 80 * (0.4 + 0.6 * hash(i + 17));
    const geo = new THREE.BoxGeometry(w, h, d);
    applyWindowUVs(geo, w, h, d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(Math.cos(a) * rx, h * 0.5 - 4, Math.sin(a) * rz);
    m.rotation.y = hash(i + 23) * 3;
    g.add(m);
  }
  for (const tower of city.northSkyline ?? []) {
    const geometry = new THREE.BoxGeometry(tower.width, tower.height, tower.depth);
    if (!tower.windowless) applyWindowUVs(geometry, tower.width, tower.height, tower.depth);
    const material = tower.windowless
      ? new THREE.MeshStandardMaterial({ color: eraGrade(tower.color), roughness: 0.9 })
      : createWindowMaterial(tower.color, 1.1);
    const body = new THREE.Mesh(geometry, material);
    body.position.set(tower.x, tower.height / 2 - 0.35, tower.z);
    g.add(body);
    if (tower.capHeight) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(tower.width * 0.67, tower.capHeight, tower.depth * 0.72),
        new THREE.MeshStandardMaterial({ color: eraGrade(tower.color), roughness: 0.82 }),
      );
      cap.position.set(tower.x, tower.height + tower.capHeight / 2 - 0.35, tower.z);
      g.add(cap);
    }
  }
  // Ground apron under the ring: the play area's ground slabs end ~20 m past the world edge, so without it the
  // skyline floated on bare sky from any raised viewpoint (rooftops, garage deck, ramp jumps). Four slabs frame
  // the play area (never overlapping its ground or the canal) and run out past the farthest tower; they sit a
  // little below street level so the seam is out of sight, and the haze swallows their far edge.
  const innerX = city.worldHalfX + 20;
  const innerZ = city.worldHalfZ + 20;
  const outer = Math.max(city.worldHalfX, city.worldHalfZ) + 320;
  const apronMat = new THREE.MeshStandardMaterial({ color: eraGrade(0xa39f94), roughness: 0.96, metalness: 0.02, flatShading: true });
  const apronY = -0.35;
  const slab = (x0: number, x1: number, z0: number, z1: number) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.5, z1 - z0), apronMat);
    s.position.set((x0 + x1) * 0.5, apronY - 0.25, (z0 + z1) * 0.5);
    s.receiveShadow = true;
    g.add(s);
  };
  slab(-outer, outer, -outer, -innerZ); // north
  slab(-outer, outer, innerZ, outer); // south
  slab(-outer, -innerX, -innerZ, innerZ); // west
  slab(innerX, outer, -innerZ, innerZ); // east
  return g;
}

/* ---------------- street lighting ---------------- */

export interface StreetLighting {
  group: THREE.Group;
  /** Pose one lamp (by prop id) with this world matrix of its base; `lit` false puts its pool and cone out */
  setLampPose(id: string, world: THREE.Matrix4, lit: boolean): void;
}

/** Sodium-vapour street lamps: dark by day, warm pools and soft cones after dusk. */
export function createStreetLighting(city: CityConfig): StreetLighting {
  const group = new THREE.Group();
  // lamp positions are prop-library 'street_lamp' instances from the shared street layout
  const lamps = streetLayout(city).props.filter((p) => p.asset === 'street_lamp');
  const n = lamps.length;
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7, 6);
  poleGeo.translate(0, 3.5, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x5a5d63, roughness: 0.55, metalness: 0.6 }), n);
  const headMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, emissive: PALETTE.sodium });
  glowsAtNight(headMat, 'emissiveIntensity', 0, 4);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.25, 0.5), headMat, n);
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: radialTexture(), color: PALETTE.sodium, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  glowsAtNight(poolMat, 'opacity', 0, 0.42);
  // the pools lie over the 8 cm sidewalks as well as the road: lift them above the kerb tops and bias the
  // depth test so they never sink under the paving or z-fight at distance
  poolMat.polygonOffset = true;
  poolMat.polygonOffsetFactor = -4;
  poolMat.polygonOffsetUnits = -8;
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, n);
  const cones = createLampCones(n);
  const mtx = new THREE.Matrix4();
  const col = new THREE.Color(PALETTE.sodium);
  lamps.forEach((l, i) => {
    mtx.makeTranslation(l.x, 0, l.z);
    poles.setMatrixAt(i, mtx);
    mtx.makeTranslation(l.x, 7.1, l.z);
    heads.setMatrixAt(i, mtx);
    mtx.makeScale(26, 1, 26).setPosition(l.x, 0.12, l.z);
    pools.setMatrixAt(i, mtx);
    mtx.makeTranslation(l.x, 0, l.z);
    cones.setMatrixAt(i, mtx);
    cones.setColorAt(i, col);
  });
  poles.castShadow = true;
  pools.renderOrder = 2;
  cones.renderOrder = 3;
  cones.frustumCulled = false;
  group.add(poles, heads, pools, cones);
  const index = new Map(lamps.map((l, i) => [l.id, i]));
  const headOffset = new THREE.Matrix4().makeTranslation(0, 7.1, 0);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  // a knocked-over lamp is dark: its lit head is swapped for an unlit one
  const deadHeads = new THREE.InstancedMesh(heads.geometry, new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 }), n);
  for (let i = 0; i < n; i++) deadHeads.setMatrixAt(i, hidden);
  deadHeads.frustumCulled = false; // its bounds start as the hidden instances at the origin
  group.add(deadHeads);
  return {
    group,
    setLampPose(id, world, lit) {
      const i = index.get(id);
      if (i === undefined) return;
      const l = lamps[i];
      poles.setMatrixAt(i, world);
      mtx.copy(world).multiply(headOffset);
      heads.setMatrixAt(i, lit ? mtx : hidden);
      deadHeads.setMatrixAt(i, lit ? hidden : mtx);
      pools.setMatrixAt(i, lit ? mtx.makeScale(26, 1, 26).setPosition(l.x, 0.12, l.z) : hidden);
      cones.setMatrixAt(i, lit ? mtx.makeTranslation(l.x, 0, l.z) : hidden);
      for (const m of [poles, heads, deadHeads, pools, cones]) m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Soft volumetric light cones hanging under each lamp head (additive, fades toward the ground and at the silhouette). */
function createLampCones(n: number): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(0.25, 4.2, 7, 14, 1, true);
  geo.translate(0, 3.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { lampGlow: lampGlowU },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vCol; varying float vY; varying float vFace;
      void main(){
        vY = position.y / 7.0;
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(1.0);
        #endif
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vFace = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vY; varying float vFace; uniform float lampGlow;
      void main(){
        float a = pow(vY, 1.8) * pow(vFace, 2.2) * 0.2 * lampGlow;
        gl_FragColor = vec4(vCol * a * 1.6, 1.0);
      }`,
  });
  return new THREE.InstancedMesh(geo, mat, n);
}

/** Shared animation clock for shader-driven atmosphere elements (seconds). */
export const atmoTime = { value: 0 };

/* ---------------- post pipeline ---------------- */

export interface PostFx {
  render: () => void;
  setSize: (w: number, h: number) => void;
  /** Adds a screen effect (e.g. speed blur) after bloom and before the film grade. */
  addEffect: (pass: Pass) => void;
}

const FS_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Shared per-frame atmosphere state written by the time-of-day rig and read by the post passes. */
const fogColU = { value: new THREE.Color(0xc8d8e8) };
const sunDirU = { value: new THREE.Vector3(0.3, 0.6, 0.5).normalize() };
const sunColU = { value: new THREE.Color(0xfff4e0) };
const nightU = { value: 0 };
const fogDensityU = { value: 1 };

/** Scene render into a depth target + exponential height fog with sun in-scatter and aerial perspective. */
class AtmospherePass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, w: number, h: number) {
    super();
    // No MSAA here: a multisampled target with a depth texture fails to resolve on real D3D11/ANGLE GPUs
    // (the whole scene renders black), even though SwiftShader captures look fine.
    this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    this.target.depthTexture = new THREE.DepthTexture(w, h);
    this.target.depthTexture.type = THREE.UnsignedIntType;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        invProj: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() },
        fogCol: fogColU,
        sunDir: sunDirU,
        sunCol: sunColU,
        night: nightU,
        density: fogDensityU,
      },
      vertexShader: FS_VERT,
      defines: { HDR_MAX: '64.0' },
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tColor, tDepth;
        uniform mat4 invProj, camWorld;
        uniform vec3 camPos, fogCol, sunDir, sunCol;
        uniform float night, density;
        vec3 worldAt(vec2 uv, float d){
          vec4 v = invProj * vec4(uv*2.-1., d*2.-1., 1.); v /= v.w;
          return (camWorld * v).xyz;
        }
        // One NaN/Inf pixel in this half-float buffer (a highlight past the half-float range, a degenerate
        // normal) is smeared by the bloom mip chain into large black blocks for that frame: the black flash
        // players reported (#30). Scrub it here, before bloom. clamp() drops NaN on most GPUs; isnan/isinf
        // catch the rest.
        vec3 finite(vec3 c){
          if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
          return clamp(c, vec3(0.0), vec3(HDR_MAX));
        }
        void main(){
          vec3 col = finite(texture2D(tColor, vUv).rgb);
          float d = texture2D(tDepth, vUv).x;
          if (d >= 0.99999) { gl_FragColor = vec4(col, 1.0); return; }
          vec3 P = worldAt(vUv, d);
          vec3 ray = P - camPos;
          float dist = length(ray);
          vec3 rd = ray / dist;
          float a = 0.0032 * density, b = 0.03;
          float k = b * rd.y * dist;
          float integ = abs(b * rd.y) < 1e-4 ? dist : (1. - exp(-k)) / (b * rd.y);
          float od = a * exp(-b * camPos.y) * integ + 0.00045 * density * dist;
          float f = 1. - exp(-od);
          float sunUp = smoothstep(-0.1, 0.08, sunDir.y);
          float scatter = pow(max(dot(rd, normalize(sunDir)), 0.0), 8.0) * sunUp;
          vec3 fogC = fogCol + sunCol * scatter * 0.55;
          col = mix(col, fogC, f);
          gl_FragColor = vec4(finite(col), 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w: number, h: number): void { this.target.setSize(w, h); }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget): void {
    const cam = this.camera;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, cam);
    cam.updateMatrixWorld();
    const u = this.mat.uniforms;
    u.invProj.value.copy(cam.projectionMatrixInverse);
    u.camWorld.value.copy(cam.matrixWorld);
    u.camPos.value.setFromMatrixPosition(cam.matrixWorld);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

/** Warm 1980s film grade: gentle S-curve, warm highlights / cool-violet night shadows, grain, soft vignette. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, time: atmoTime, night: nightU },
  vertexShader: FS_VERT,
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time, night;
    float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 off = (uv - 0.5) * 0.0012;
      vec3 col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      float l = dot(col, vec3(.2126, .7152, .0722));
      vec3 shadowTint = mix(vec3(1.02, 0.98, 1.04), vec3(0.92, 0.9, 1.12), night);
      vec3 highTint = mix(vec3(1.06, 1.0, 0.9), vec3(1.08, 0.98, 0.92), night);
      col *= mix(shadowTint, highTint, smoothstep(0.05, 0.8, l));
      col = mix(vec3(l), col, 1.1);
      col += vec3(0.012, 0.008, 0.02) * (1.0 - smoothstep(0.0, 0.25, l)); // lifted film blacks
      float v = smoothstep(1.1, 0.4, length((uv - 0.5) * vec2(1.0, 0.85)));
      col *= 0.72 + 0.28 * v;
      col += (h21(uv * 913.0 + fract(time * 23.0)) - 0.5) * 0.018; // film grain
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/** HDR post pipeline: fog pass -> bloom (stronger at night) -> film grade -> tone-mapped output. */
export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): PostFx {
  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(pr);
  const atmo = new AtmospherePass(scene, camera, size.x * pr, size.y * pr);
  composer.addPass(atmo);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.35, 0.55, 0.9);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  let last = performance.now();
  const resize = (w: number, h: number) => {
    composer.setSize(w, h);
    atmo.setSize(w * pr, h * pr);
  };
  resize(size.x, size.y);
  return {
    render: () => {
      const now = performance.now();
      atmoTime.value += Math.min(0.1, (now - last) / 1000);
      last = now;
      bloom.strength = 0.22 + 0.5 * nightU.value;
      bloom.threshold = 0.95 - 0.12 * nightU.value;
      composer.render();
    },
    setSize: resize,
    addEffect: (pass: Pass) => composer.insertPass(pass, composer.passes.indexOf(grade)),
  };
}

/* ---------------- time of day ---------------- */

interface Key {
  h: number;
  zenith: number;
  horizon: number;
  fog: number;
  sun: number;
  sunI: number;
  hemiSky: number;
  hemiGround: number;
  hemiI: number;
  exposure: number;
  night: number;
  fogDensity: number;
}

// prettier-ignore
const KEYS: Key[] = [
  { h: 0,    zenith: 0x060a1e, horizon: 0x24204a, fog: 0x1a1a34, sun: 0x8aa6ff, sunI: 0.35, hemiSky: 0x3a4a8a, hemiGround: 0x1a1430, hemiI: 0.5,  exposure: 1.0,  night: 1,    fogDensity: 0.75 },
  { h: 4.8,  zenith: 0x0c1030, horizon: 0x40285a, fog: 0x2a2148, sun: 0x8aa6ff, sunI: 0.3,  hemiSky: 0x4a4a8a, hemiGround: 0x201838, hemiI: 0.5,  exposure: 1.0,  night: 0.95, fogDensity: 0.8 },
  { h: 6.3,  zenith: 0x40548f, horizon: 0xff9a78, fog: 0xd49a92, sun: 0xffa070, sunI: 1.3,  hemiSky: 0x9fb0dc, hemiGround: 0x5a4444, hemiI: 0.55, exposure: 1.0,  night: 0.3,  fogDensity: 0.9 },
  { h: 8,    zenith: 0x4f86d0, horizon: 0xffd2ae, fog: 0xdccbbb, sun: 0xffd6a8, sunI: 2.2,  hemiSky: 0xb0cdf2, hemiGround: 0x6b5a48, hemiI: 0.5,  exposure: 0.88,  night: 0,    fogDensity: 0.55 },
  { h: 12,   zenith: 0x3a7cd6, horizon: 0xc4e2ff, fog: 0xcbdcec, sun: 0xfff4e2, sunI: 3.2,  hemiSky: 0xbcd8ff, hemiGround: 0x7a6a58, hemiI: 0.5, exposure: 0.88,  night: 0,    fogDensity: 0.4 },
  { h: 16,   zenith: 0x4a80cc, horizon: 0xffdcb0, fog: 0xdccab4, sun: 0xffe0b4, sunI: 2.4,  hemiSky: 0xb6cbea, hemiGround: 0x75604a, hemiI: 0.5,  exposure: 0.88,  night: 0,    fogDensity: 0.45 },
  { h: 18,   zenith: 0x3f509c, horizon: 0xff9958, fog: 0xe2967c, sun: 0xff8a40, sunI: 1.8,  hemiSky: 0x9c8cc8, hemiGround: 0x6a4848, hemiI: 0.55, exposure: 1.02, night: 0.12, fogDensity: 0.6 },
  { h: 19.3, zenith: 0x2a2a6c, horizon: 0xff5f7a, fog: 0x9c5a8c, sun: 0xff5a3a, sunI: 0.8,  hemiSky: 0x7a6ab0, hemiGround: 0x4a3048, hemiI: 0.5,  exposure: 1.04, night: 0.55, fogDensity: 0.65 },
  { h: 20.6, zenith: 0x121845, horizon: 0x6c3a86, fog: 0x3a2a5c, sun: 0x8aa6ff, sunI: 0.35, hemiSky: 0x4a4a8a, hemiGround: 0x201838, hemiI: 0.5,  exposure: 1.0,  night: 0.92, fogDensity: 0.7 },
];

const lampGlowU = { value: 0 };
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
function lerpHex(a: number, b: number, t: number, out: THREE.Color): THREE.Color {
  return out.copy(tmpA.setHex(a)).lerp(tmpB.setHex(b), t);
}

/** Sample the keyframe track at an hour in [0, 24). */
function sampleKeys(hour: number): Key & { t: number; a: Key; b: Key } {
  const h = ((hour % 24) + 24) % 24;
  let i = KEYS.length - 1;
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k].h <= h) i = k;
  const a = KEYS[i];
  const b = KEYS[(i + 1) % KEYS.length];
  const span = ((b.h - a.h + 24) % 24) || 24;
  const t = (((h - a.h + 24) % 24) / span);
  const s = t * t * (3 - 2 * t);
  const n = (x: number, y: number) => x + (y - x) * s;
  return { ...a, t: s, a, b, sunI: n(a.sunI, b.sunI), hemiI: n(a.hemiI, b.hemiI), exposure: n(a.exposure, b.exposure), night: n(a.night, b.night), fogDensity: n(a.fogDensity, b.fogDensity) };
}

/** Sun direction for an hour: rises in the east (+X), arcs over the south (+Z), sets in the west; the moon stands in at night. */
export function sunDirection(hour: number, out = new THREE.Vector3()): THREE.Vector3 {
  const h = ((hour % 24) + 24) % 24;
  const a = ((h - 6) / 13.6) * Math.PI; // 06:00 sunrise .. ~19:36 sunset
  if (a > -0.15 && a < Math.PI + 0.15) return out.set(Math.cos(a), Math.sin(a) * 0.9, 0.55).normalize();
  return out.set(-0.45, 0.62, -0.64).normalize(); // moon
}

export interface TimeOfDayLighting {
  /** Set the clock (hours, 0-24) and the point the shadow frustum should follow. */
  update: (hour: number, focus: THREE.Vector3) => void;
  sun: THREE.DirectionalLight;
}

export function createTimeOfDayLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer, sky: THREE.Mesh): TimeOfDayLighting {
  const skyU = sky.userData.sky as SkyUniforms;
  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x7a6a58, 0.65);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 420;
  const d = 95;
  Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const fog = new THREE.FogExp2(0xcbdcec, 0.0009);
  scene.fog = fog;
  scene.background = new THREE.Color(0xcbdcec);
  const dir = new THREE.Vector3();
  const c = new THREE.Color();
  const texel = (2 * d) / 2048;

  const update = (hour: number, focus: THREE.Vector3) => {
    const k = sampleKeys(hour);
    const { a, b, t } = k;
    sunDirection(hour, dir);
    // snap the shadow frustum to texels so shadows do not shimmer while moving
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    sun.target.position.set(fx, 0, fz);
    sun.position.set(fx + dir.x * 200, dir.y * 200, fz + dir.z * 200);
    sun.color.copy(lerpHex(a.sun, b.sun, t, c));
    sun.intensity = k.sunI * Math.min(1, Math.max(0.15, dir.y * 3));
    hemi.color.copy(lerpHex(a.hemiSky, b.hemiSky, t, c));
    hemi.groundColor.copy(lerpHex(a.hemiGround, b.hemiGround, t, c));
    hemi.intensity = k.hemiI;
    renderer.toneMappingExposure = k.exposure;
    lerpHex(a.fog, b.fog, t, fog.color);
    fog.density = 0.0009 * k.fogDensity;
    (scene.background as THREE.Color).copy(fog.color);
    lerpHex(a.zenith, b.zenith, t, skyU.zenith.value);
    lerpHex(a.horizon, b.horizon, t, skyU.horizon.value);
    skyU.fogCol.value.copy(fog.color);
    skyU.sunDir.value.copy(sunDirection(hour));
    skyU.sunCol.value.copy(sun.color);
    skyU.night.value = k.night;
    fogColU.value.copy(fog.color);
    sunDirU.value.copy(skyU.sunDir.value);
    sunColU.value.copy(sun.color);
    nightU.value = k.night;
    fogDensityU.value = k.fogDensity;
    // lamps switch on through dusk; everything else glows with the night factor
    const glow = Math.min(1, Math.max(0, (k.night - 0.08) / 0.5));
    lampGlowU.value = glow;
    for (const g of glowRegistry) g.target[g.key] = g.day + (g.night - g.day) * glow;
  };
  update(12, new THREE.Vector3());
  return { update, sun };
}
