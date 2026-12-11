import * as THREE from 'three';
import { eraGrade, glowsAtNight } from './atmosphere';

/** Old Town Precinct & Evidence Lockup (#105) dressing, in the building's local metres (see data/evidenceLockup.ts). */
export function dressEvidenceLockup(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const stone = std(0xc9bfa8, 0.85);
  const blue = std(0x2f5fa0, 0.55);
  const navy = std(0x1c2c4a, 0.6);
  const gold = std(0xd6a24a, 0.35, 0.65);
  const steel = std(0x6a767c, 0.4, 0.55);
  const darkSteel = std(0x3b4246, 0.45, 0.5);
  const wood = std(0x5a3f2e, 0.7);
  const gunmetal = std(0x2b2f33, 0.35, 0.7);
  const black = std(0x16161a, 0.5);
  const white = std(0xf1efe8, 0.85);
  const kraft = std(0xb08a5a, 0.95);
  const cardboard = std(0x9a7a52, 0.95);
  const cash = std(0x6d9a5a, 0.8);
  const rubber = std(0x161616, 0.9);
  const hazard = [std(0xe0b429, 0.6), std(0x1d1d1d, 0.6)];
  const led = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const readerGlow = new THREE.MeshBasicMaterial({ color: 0x46ff8c });
  const opal = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
  const tubeGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xe8f0ff, roughness: 0.4 }), 'emissiveIntensity', 0.6, 1.6);
  const warmGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xe8e2c8), emissive: 0xffe2a8, roughness: 0.9 }), 'emissiveIntensity', 0.35, 1.1);
  const blueLamp = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x7fb0ff, emissive: 0x3d7dff, roughness: 0.3 }), 'emissiveIntensity', 0.8, 2.8);
  const redLamp = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff6a5a, emissive: 0xff2a1a, roughness: 0.3 }), 'emissiveIntensity', 0.8, 2.8);
  const beacon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, roughness: 0.4 }), 'emissiveIntensity', 0.8, 3);
  const headlamp = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff0c0, roughness: 0.3 }), 'emissiveIntensity', 0.3, 1.4);
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false });
  const deskGlass = new THREE.MeshStandardMaterial({ color: 0x7fb4c0, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.42, depthWrite: false });
  const glare = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false });
  /** Night windows: warm rooms with blinds half down, cool fluorescent offices, and dim rooms */
  const winMat = (emissive: number, night: number, blinds: number) => {
    const m = new THREE.MeshStandardMaterial({ color: eraGrade(0x6f8ea6), emissive, roughness: 0.08, metalness: 0.5 });
    if (typeof document !== 'undefined' && blinds > 0) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#8a8070';
      for (let y = 0; y < 64 * blinds; y += 5) ctx.fillRect(0, y, 64, 2);
      m.emissiveMap = new THREE.CanvasTexture(c);
    }
    return glowsAtNight(m, 'emissiveIntensity', 0.02, night);
  };
  const winGlasses = [winMat(0xffd89a, 0.75, 0.5), winMat(0xdcecff, 0.9, 0), winMat(0xffc880, 0.22, 0.9), winMat(0xffe6b0, 0.6, 0.3)];
  const winGlass = winGlasses[0];
  const wireMats = new Map<string, THREE.Material>();
  const wire = (w: number, h: number) => {
    const key = `${w.toFixed(2)}x${h.toFixed(2)}`;
    if (typeof document === 'undefined') return mesh;
    let m = wireMats.get(key);
    if (m) return m;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = 'rgba(200,208,212,0.95)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 32); ctx.lineTo(32, 0); ctx.lineTo(64, 32); ctx.lineTo(32, 64); ctx.closePath();
    ctx.stroke();
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(w / 0.18, h / 0.18);
    m = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 });
    wireMats.set(key, m);
    return m;
  };
  const wirePanel = (w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wire(w, h));
    p.position.set(x, y, z);
    p.rotation.y = yaw;
    group.add(p);
    return p;
  };
  const mesh = new THREE.MeshStandardMaterial({ color: eraGrade(0x9aa3a6), roughness: 0.6, metalness: 0.4, transparent: true, opacity: 0.3, depthWrite: false });

  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const cyl = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', seg = 16) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    group.add(m);
    return m;
  };
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number) => {
    const l = new THREE.PointLight(color, intensity, distance, 1.6);
    l.position.set(x, y, z);
    group.add(l);
  };
  const canvasFace = (draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number, x: number, y: number, z: number, yaw: number,
    transparent = false) => {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(32, Math.round(512 * (h / w)));
    draw(canvas.getContext('2d')!);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent, depthWrite: !transparent }));
    face.position.set(x, y, z);
    face.rotation.y = yaw;
    group.add(face);
  };
  /** A plate on a wall; yaw is the direction it faces (0 = +z) */
  const placard = (title: string, subtitle: string, width: number, x: number, y: number, z: number, yaw = 0, bg = '#1c2c4a') => {
    const backing = box(darkSteel, width, 0.62, 0.1, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, ctx.canvas.height);
      ctx.strokeStyle = '#d6a24a';
      ctx.lineWidth = 5;
      ctx.strokeRect(8, 8, 496, ctx.canvas.height - 16);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 40px Arial';
      ctx.fillText(title, 256, ctx.canvas.height * 0.46, 478);
      ctx.fillStyle = '#d6dce8';
      ctx.font = 'bold 22px Arial';
      ctx.fillText(subtitle, 256, ctx.canvas.height * 0.78, 478);
    }, width, 0.62, x + Math.sin(yaw) * 0.055, y, z + Math.cos(yaw) * 0.055, yaw);
  };
  /** The precinct's board: white on police blue, a gold star at each end */
  const sign = (title: string, subtitle: string, width: number, height: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(navy, width, height, 0.16, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#2f5fa0';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#1c2c4a';
      ctx.fillRect(0, h * 0.78, 512, h * 0.22);
      const star = (cx: number) => {
        ctx.fillStyle = '#e8c06a';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 ? h * 0.11 : h * 0.27;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          ctx.lineTo(cx + Math.cos(a) * r, h * 0.4 + Math.sin(a) * r);
        }
        ctx.fill();
      };
      star(h * 0.4);
      star(512 - h * 0.4);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.round(h * 0.34)}px Arial Black, Arial`;
      ctx.fillText(title, 256, h * 0.53, 512 - h * 1.7);
      ctx.fillStyle = '#e8c06a';
      ctx.font = `bold ${Math.round(h * 0.13)}px Arial`;
      ctx.fillText(subtitle, 256, h * 0.94, 490);
    }, width, height, x + Math.sin(yaw) * 0.09, y, z + Math.cos(yaw) * 0.09, yaw);
  };
  const reader = (x: number, y: number, z: number, nx: number, nz: number) => {
    const across = nx !== 0;
    box(std(0x1d2224, 0.5, 0.4), across ? 0.1 : 0.42, 0.62, across ? 0.42 : 0.1, x, y, z);
    box(blue, across ? 0.11 : 0.46, 0.05, across ? 0.46 : 0.11, x, y + 0.34, z);
    box(readerGlow, across ? 0.02 : 0.28, 0.07, across ? 0.28 : 0.02, x + nx * 0.06, y + 0.17, z + nz * 0.06);
    box(led, 0.05, 0.05, 0.05, x + nx * 0.06, y - 0.12, z + nz * 0.06);
  };
  const frame = (mat: THREE.Material, alongX: boolean, a: number, b: number, at: number, base = 0, depth = 0.5) => {
    for (const s of [a, b]) box(mat, alongX ? 0.14 : depth, 3.06, alongX ? depth : 0.14, alongX ? s : at, base + 1.53, alongX ? at : s);
    box(mat, alongX ? b - a + 0.14 : depth, 0.14, alongX ? depth : b - a + 0.14, alongX ? (a + b) / 2 : at, base + 3, alongX ? at : (a + b) / 2);
  };
  const decal = (text: string, color: string, w: number, h: number, x: number, z: number, yaw: number, font = 'bold 92px Arial') => {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.max(32, Math.round(512 * (h / w)));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, c.height / 2, 490);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, yaw);
    m.position.set(x, 0.09, z);
    group.add(m);
  };
  /** One texture per colour: a white label with a red EVIDENCE stamp, for boxes and bags */
  const tagMats = new Map<number, THREE.Material>();
  const tagged = (base: number) => {
    if (typeof document === 'undefined') return std(base, 0.9);
    let m = tagMats.get(base);
    if (m) return m;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#' + new THREE.Color(eraGrade(base)).getHexString();
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#f1efe8';
    ctx.fillRect(18, 34, 92, 60);
    ctx.fillStyle = '#c0281e';
    ctx.font = 'bold 19px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('EVIDENCE', 64, 58);
    ctx.fillStyle = '#333';
    ctx.fillRect(28, 68, 72, 4);
    ctx.fillRect(28, 78, 52, 4);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.MeshStandardMaterial({ map, roughness: 0.9 });
    tagMats.set(base, m);
    return m;
  };
  let cashFace: THREE.Material = cash;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#5f8f4f';
    ctx.fillRect(0, 0, 64, 32);
    ctx.fillStyle = '#e8f0d8';
    ctx.font = 'bold 26px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('$', 20, 26);
    ctx.fillText('$', 46, 26);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    cashFace = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
  }
  const brick = (x: number, y: number, z: number, along = true) => {
    box(cashFace, along ? 0.32 : 0.16, 0.1, along ? 0.16 : 0.32, x, y + 0.05, z);
    box(white, along ? 0.05 : 0.17, 0.105, along ? 0.17 : 0.05, x, y + 0.05, z);
  };

  /* ---------------- outside: the shell ---------------- */
  // a stone plinth (broken at the doorways), a stone band at the floor line, a cornice; darker brick pilasters
  for (const [w, d, x, z] of [
    [14.3, 0.3, -9.05, 13.12], [14.3, 0.3, 9.05, 13.12], [14.3, 0.3, -9.05, -13.12], [14.3, 0.3, 9.05, -13.12],
    [0.3, 26.4, 16.12, 0], [0.3, 11.3, -16.12, -7.35], [0.3, 11.3, -16.12, 7.35],
  ] as const) box(stone, w, 0.8, d, x, 0.4, z);
  for (const [w, d, x, z] of [[32.4, 0.3, 0, -13.12], [32.4, 0.3, 0, 13.12], [0.3, 26.4, -16.12, 0], [0.3, 26.4, 16.12, 0]] as const) {
    box(stone, w + 0.3, 0.45, d + 0.3, x, 8.85, z);
    box(stone, w + 0.04, 0.3, d + 0.04, x, 4.5, z);
  }
  const brickDark = std(0x86493a, 0.85);
  for (const z of [-13.2, 13.2]) for (const x of [-12, -6, 6, 12]) box(brickDark, 0.6, 8.6, 0.2, x, 4.3, z);
  for (const x of [-16.2, 16.2]) for (const z of [-8, 8]) box(brickDark, 0.2, 8.6, 0.6, x, 4.3, z);
  // tall upper windows, lit at night; barred slits low on the cells' wall; records' windows
  for (const [k, [x, z]] of ([[-9, 13.06], [9, 13.06], [-14, 13.06], [14, 13.06], [-9, -13.06], [9, -13.06], [-3, -13.06], [3, -13.06]] as const).entries()) {
    box(winGlasses[k % 4], 2.2, 2.2, 0.06, x, 6.6, z);
    box(stone, 2.6, 0.16, 0.3, x, 5.42, z);
    box(stone, 2.6, 0.16, 0.3, x, 7.78, z);
    box(stone, 0.1, 2.2, 0.1, x, 6.6, z + (z > 0 ? 0.04 : -0.04));
    box(stone, 2.2, 0.1, 0.1, x, 6.9, z + (z > 0 ? 0.04 : -0.04));
  }
  for (const z of [-6, 6]) {
    box(winGlasses[z < 0 ? 1 : 2], 0.06, 2.2, 2.2, -16.06, 6.6, z);
    box(stone, 0.1, 2.2, 0.1, -16.1, 6.6, z);
    box(stone, 0.1, 0.1, 2.2, -16.1, 6.9, z);
    box(stone, 0.3, 0.16, 2.6, -16.06, 5.42, z);
  }
  for (const x of [8, 11, 14]) {
    box(black, 0.9, 0.35, 0.06, x, 2.6, 13.06);
    for (let i = 0; i < 5; i++) box(steel, 0.04, 0.35, 0.05, x - 0.36 + i * 0.18, 2.6, 13.1);
  }
  for (const x of [-9, -12.5]) {
    box(x < -10 ? winGlasses[3] : winGlass, 2, 1.6, 0.06, x, 1.9, 13.06);
    box(stone, 2.3, 0.14, 0.3, x, 1.05, 13.1);
  }

  for (const [x, z] of [[-14, 12.62], [9, 12.62], [14, 12.62], [-9, -12.62], [-3, -12.62]] as const) {
    const zi = z > 0 ? z - 0.06 : z + 0.06;
    box(winGlasses[1], 2.2, 2.2, 0.03, x, 6.6, zi);
    for (const [w, h, dx, dy] of [[2.5, 0.16, 0, -1.18], [2.5, 0.16, 0, 1.18], [0.16, 2.5, -1.18, 0], [0.16, 2.5, 1.18, 0], [0.08, 2.2, 0, 0]] as const) {
      box(stone, w, h, 0.1, x + dx, 6.6 + dy, zi);
    }
  }

  /* ---------------- the front (south): the public entrance ---------------- */
  // a portico: two stone columns, an entablature, the precinct's board, blue globe lamps beside the door
  for (const x of [-3.2, 3.2]) {
    cyl(stone, 0.32, 4.1, x, 2.05, 14.6, 'y', 14);
    box(stone, 0.9, 0.25, 0.9, x, 0.12, 14.6);
    box(stone, 0.85, 0.25, 0.85, x, 4.1, 14.6);
  }
  box(stone, 8, 0.6, 2.2, 0, 4.5, 14.1);
  box(blue, 8.04, 0.12, 2.24, 0, 4.2, 14.1);
  sign('OLD TOWN PRECINCT', 'HARBOR CITY POLICE DEPARTMENT  ·  EST. 1921', 11, 1.8, 0, 6.3, 13.12, 0);
  for (const x of [-2.4, 2.4]) {
    box(darkSteel, 0.1, 0.5, 0.25, x, 2.5, 13.2);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), blueLamp);
    globe.position.set(x, 2.75, 13.4);
    group.add(globe);
    box(gold, 0.3, 0.06, 0.3, x, 3.05, 13.4);
  }
  light(0x9cc0ff, 5, 9, 0, 3.4, 15.4);
  light(0xfff0d0, 4, 8, 0, 3.8, 14.6);
  frame(gold, true, -1.86, 1.86, 12.86);
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.clearRect(0, 0, 512, h);
    ctx.fillStyle = '#e8c06a';
    ctx.font = `bold ${Math.round(h * 0.55)}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('POLICE', 256, h * 0.72, 480);
  }, 2.6, 0.5, 0, 3.5, 13.1, 0, true);
  // a flagpole and a notice case by the steps
  cyl(steel, 0.06, 9, 6.8, 4.5, 15.2, 'y', 8);
  box(std(0x2f5fa0, 0.8), 1.6, 1, 0.02, 7.6, 8.3, 15.2);
  box(wood, 1.2, 1.6, 0.15, -5.4, 1.6, 13.2);
  box(white, 1.0, 1.3, 0.02, -5.4, 1.6, 13.29);
  for (let i = 0; i < 3; i++) box(std([0xc0281e, 0x2f5fa0, 0x333333][i], 0.8), 0.25, 0.32, 0.01, -5.72 + i * 0.32, 1.85, 13.3);
  decal('POLICE VEHICLES ONLY', '#e8e2cc', 5, 0.55, 9, 18, 0, 'bold 56px Arial');

  /* ---------------- the side door (west, the alley) and the back door (north, the sally port) ---------------- */
  frame(darkSteel, false, -1.86, 1.86, -15.86);
  reader(-16.25, 1.4, -2.4, -1, 0);
  const sideLeaf = box(std(0x56606a, 0.5, 0.5), 0.07, 2.9, 1.7, -15.1, 1.45, -1.0);
  sideLeaf.rotation.y = 1.0;
  placard('PRECINCT STAFF', 'KEYCARD ONLY  ·  NO ENTRY', 3, -16.24, 3.7, 0, -Math.PI / 2);
  box(darkSteel, 0.5, 0.1, 1.2, -16.45, 3.25, 0);
  box(warmGlow, 0.3, 0.08, 0.5, -16.6, 3.17, 0);
  light(0xffe0b0, 3, 7, -17, 3, 0);
  frame(darkSteel, true, -1.86, 1.86, -12.86);
  for (const x of [-1.86, 1.86]) for (let i = 0; i < 7; i++) box(hazard[i % 2], 0.16, 0.4, 0.04, x, 0.2 + i * 0.4, -13.14);
  reader(2.4, 1.4, -13.25, 0, -1);
  const backLeaf = box(std(0x56606a, 0.5, 0.5), 1.7, 2.9, 0.07, 1.1, 1.45, -12.1);
  backLeaf.rotation.y = -0.9;
  sign('SALLY PORT', 'PRISONER TRANSFER  ·  STAFF ONLY', 4.4, 0.85, 0, 3.9, -13.22, Math.PI);
  placard('CCTV IN OPERATION', 'THIS DOOR IS MONITORED', 1.9, -3.2, 2.2, -13.24, Math.PI, '#20282a');
  box(darkSteel, 1.2, 0.1, 0.5, 0, 3.25, -13.45);
  box(warmGlow, 0.5, 0.08, 0.3, 0, 3.17, -13.6);
  light(0xffe0b0, 4, 8, 0, 3.2, -14.4);

  /* ---------------- the sally port ---------------- */
  for (const [x0, z0, x1, z1] of [[-22, -40, 18, -40], [18, -40, 18, -13], [-22, -40, -22, -31], [-22, -25, -22, -13], [-22, -13, -16, -13], [16, -13, 18, -13]] as const) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const alongX = z0 === z1;
    box(mesh, alongX ? len : 0.03, 2.2, alongX ? 0.03 : len, (x0 + x1) / 2, 1.2, (z0 + z1) / 2);
    const n = Math.max(1, Math.round(len / 2.3));
    for (let i = 0; i <= n; i++) box(steel, 0.08, 2.9, 0.08, x0 + ((x1 - x0) * i) / n, 1.45, z0 + ((z1 - z0) * i) / n);
    for (const dy of [2.45, 2.65, 2.85]) box(darkSteel, alongX ? len : 0.02, 0.02, alongX ? 0.02 : len, (x0 + x1) / 2, dy, (z0 + z1) / 2);
    box(steel, alongX ? len : 0.05, 0.05, alongX ? 0.05 : len, (x0 + x1) / 2, 2.32, (z0 + z1) / 2);
  }
  // the gate: heavy posts with red lamps, the leaf run back outside the fence, a sign
  for (const z of [-31, -25]) {
    box(darkSteel, 0.35, 3.4, 0.35, -22, 1.7, z);
    box(redLamp, 0.2, 0.2, 0.2, -22, 3.5, z);
  }
  box(mesh, 0.03, 2, 6, -22.5, 1.1, -34.2);
  box(steel, 0.08, 0.1, 6, -22.5, 2.1, -34.2);
  box(steel, 0.08, 0.1, 6, -22.5, 0.2, -34.2);
  placard('SALLY PORT', 'AUTHORIZED VEHICLES ONLY', 2.8, -22.12, 2.3, -22.8, -Math.PI / 2);
  box(navy, 0.5, 1.1, 0.5, -23, 0.55, -24.4);
  const boom = new THREE.Group();
  boom.position.set(-23, 1.15, -24.4);
  boom.rotation.x = 1.2;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 1.2), i % 2 ? white : std(0xc8281e, 0.6));
    seg.position.z = -0.6 - i * 1.2;
    boom.add(seg);
  }
  group.add(boom);
  // the patrol car over its solid box: white doors, a black body and roof, a red and blue bar, wheels, POLICE
  const PX = 8;
  const PZ = -28;
  const carBlack = std(0x1a1c22, 0.4, 0.3);
  const carGlass = std(0x2a3a48, 0.1, 0.4);
  // the body wraps the solid box (2 x 4.6, 1 m tall); hood and trunk sit low, the cabin rises above them
  box(carBlack, 2.06, 0.66, 4.66, PX, 0.69, PZ);
  box(white, 2.1, 0.5, 2.2, PX, 0.72, PZ + 0.05);
  box(carBlack, 1.96, 0.06, 1.4, PX, 1.04, PZ + 1.55);
  box(carBlack, 1.96, 0.06, 1.0, PX, 1.04, PZ - 1.75);
  box(carGlass, 1.74, 0.46, 2.0, PX, 1.26, PZ - 0.15);
  for (const z of [-0.6, 0.3]) box(white, 1.78, 0.44, 0.1, PX, 1.26, PZ + z);
  box(white, 1.8, 0.07, 1.85, PX, 1.52, PZ - 0.15);
  const shield = box(carGlass, 1.7, 0.06, 0.62, PX, 1.26, PZ + 1.03);
  shield.rotation.x = -0.95;
  const rear = box(carGlass, 1.7, 0.06, 0.5, PX, 1.26, PZ - 1.32);
  rear.rotation.x = 1.0;
  box(black, 1.5, 0.1, 0.36, PX, 1.6, PZ - 0.15);
  box(redLamp, 0.7, 0.16, 0.32, PX - 0.38, 1.71, PZ - 0.15);
  box(blueLamp, 0.7, 0.16, 0.32, PX + 0.38, 1.71, PZ - 0.15);
  box(darkSteel, 1.4, 0.4, 0.08, PX, 0.6, PZ + 2.4);
  for (const sx of [-1, 1]) box(redLamp, 0.4, 0.14, 0.04, PX + sx * 0.7, 0.85, PZ - 2.345);
  box(darkSteel, 2.14, 0.18, 0.2, PX, 0.42, PZ + 2.38);
  box(darkSteel, 2.14, 0.18, 0.2, PX, 0.42, PZ - 2.38);
  for (const sx of [-1, 1]) for (const dz of [-1.5, 1.5]) cyl(rubber, 0.38, 0.3, PX + sx * 1.0, 0.38, PZ + dz, 'x', 14);
  for (const sx of [-1, 1]) box(headlamp, 0.3, 0.15, 0.04, PX + sx * 0.6, 0.85, PZ + 2.345);
  for (const sx of [-1, 1]) {
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.clearRect(0, 0, 512, h);
      ctx.fillStyle = '#1c2c4a';
      ctx.font = `bold ${Math.round(h * 0.6)}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText('POLICE', 256, h * 0.72, 480);
    }, 1.8, 0.4, PX + sx * 1.06, 0.72, PZ + 0.2, sx * Math.PI / 2, true);
  }
  // the van spot by the back door, a floodlight pole, the dumpster
  box(std(0x46505a, 0.9), 4.2, 0.01, 7.2, -8, 0.072, -26);
  for (const x of [-10, -6]) box(hazard[0], 0.3, 0.012, 7.3, x, 0.08, -26);
  for (const z of [-29.6, -22.4]) box(hazard[0], 4.3, 0.012, 0.3, -8, 0.08, z);
  for (let i = 0; i < 5; i++) {
    const hatch = box(hazard[0], 0.22, 0.012, 1.3, -9.4 + i * 0.7, 0.081, -29);
    hatch.rotation.y = 0.7;
  }
  for (const x of [-9.1, -6.9]) box(std(0xb8b4a8, 0.9), 1.1, 0.15, 0.25, x, 0.075, -29.2);
  box(steel, 0.1, 2.4, 0.1, -10.6, 1.2, -29.8);
  for (const yaw of [0, Math.PI]) placard('VAN BAY', 'PRISONER TRANSPORT', 1.6, -10.6, 2.2, -29.8 + Math.cos(yaw) * 0.06, yaw, '#20282a');
  decal('VAN BAY', '#e0b429', 3.4, 1.1, -8, -24.2, 0, 'bold 150px Arial');
  decal('PRISONER TRANSPORT', '#e0b429', 3.6, 0.55, -8, -27.8, 0, 'bold 60px Arial');
  for (const x of [-10.6, -5.4]) {
    cyl(std(0xe0b429, 0.6), 0.14, 1, x, 0.5, -22.2, 'y', 10);
    box(black, 0.3, 0.06, 0.3, x, 0.85, -22.2);
  }
  light(0xffe8c0, 5, 10, -8, 3.4, -21.6);
  box(darkSteel, 0.22, 7.5, 0.22, 16.6, 3.75, -38.6);
  box(darkSteel, 1.6, 0.12, 0.12, 15.9, 7.45, -38.6);
  box(tubeGlow, 0.9, 0.12, 0.45, 15.3, 7.35, -38.6);
  light(0xf4f8ff, 10, 20, 14, 6.6, -34);
  box(std(0x2d5a76, 0.6, 0.2), 3.3, 0.1, 1.7, 12, 1.56, -15);
  for (const x of [10.8, 12, 13.2]) box(std(0x2d5a76, 0.6, 0.2), 0.1, 1.3, 1.65, x, 0.8, -15);

  /* ---------------- the fire stair (east) and the roof ---------------- */
  for (const [x, z, top] of [[16.3, 9.7, 4.25], [23.7, 6.2, 4.25], [16.3, -8.3, 8.65], [23.7, -6.2, 8.65]] as const) box(steel, 0.18, top, 0.18, x, top / 2, z);
  for (const [y, z] of [[1.6, -3], [3.9, 3], [6.2, -1], [8.3, -5]] as const) box(steel, 8, 0.14, 0.14, 20, y, z);
  placard('FIRE STAIR', 'ROOF ACCESS  ·  KEEP CLEAR', 2.6, 16.13, 2.4, -10.2, Math.PI / 2, '#20282a');
  for (const [y, z] of [[2.2, -4], [2.2, 4], [4.4, 8], [6.6, -2], [6.6, 4], [8.8, -7.3]] as const) {
    box(darkSteel, 1.6, 0.16, 0.16, 16.9, y, z);
    box(darkSteel, 0.1, 0.5, 0.5, 16.14, y, z);
  }
  light(0xffe0b0, 3, 7, 19, 6.4, 8);
  for (const z of [-8.4, -6.2]) {
    box(darkSteel, 8, 0.3, 0.1, 20, 8.72, z);
    const brace = box(steel, 4, 0.14, 0.14, 17.8, 7.55, z);
    brace.rotation.z = 0.6;
    box(darkSteel, 0.1, 0.8, 0.4, 16.12, 6.4, z);
  }
  box(darkSteel, 0.1, 0.3, 2.4, 23.95, 8.72, -7.3);
  box(steel, 0.26, 0.4, 2.8, 16.13, 8.45, -7.3);
  // the outer posts are tied back to the wall at both floors, with a cross brace between them
  for (const z of [-8.3, -6.2]) for (const y of [4.4, 6.7]) box(steel, 7.6, 0.14, 0.14, 19.9, y, z);
  for (const s of [-1, 1]) {
    const x = box(steel, 0.12, 2.6, 0.12, 23.7, 6.7, -7.25);
    x.rotation.x = s * 0.68;
  }
  box(std(0x5f6466, 0.6, 0.4), 1.0, 0.04, 2.6, 15.7, 9.02, -7.3);
  for (const z of [-9, -4.8]) box(stone, 0.6, 0.9, 0.6, 15.85, 9.45, z);
  const HX = -11;
  const HZ = -7;
  for (const [w, d, x, z] of [[2.7, 0.2, HX, HZ - 1.35], [2.7, 0.2, HX, HZ + 1.35], [0.2, 2.7, HX - 1.35, HZ], [0.2, 2.7, HX + 1.35, HZ]] as const) {
    for (let i = 0; i < 6; i++) box(hazard[i % 2], w > d ? w / 6 : d, 0.6, w > d ? d : d / 6, w > d ? x - w / 2 + w / 12 + (i * w) / 6 : x, 9.3, w > d ? z : z - d / 2 + d / 12 + (i * d) / 6);
  }
  // the hatch lid stands open on two hinges at its south edge, with a frame and a handle
  const lid = new THREE.Group();
  lid.position.set(HX, 9.62, HZ + 1.35);
  lid.rotation.x = 1.3;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 2.4), std(0xaab3b6, 0.45, 0.4));
  plate.position.z = -1.2;
  const rim = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 0.12), darkSteel);
  rim.position.z = -2.4;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), gold);
  handle.position.set(0, 0.1, -2.2);
  lid.add(plate, rim, handle);
  group.add(lid);
  for (const dx of [-0.9, 0.9]) cyl(darkSteel, 0.08, 0.3, HX + dx, 9.62, HZ + 1.35, 'x', 10);
  for (const [w, d, dx, dz] of [[2.8, 0.16, 0, -1.33], [2.8, 0.16, 0, 1.33], [0.16, 2.8, -1.33, 0], [0.16, 2.8, 1.33, 0]] as const) box(darkSteel, w, 0.03, d, HX + dx, 8.635, HZ + dz);
  for (const [w, d, dx, dz] of [[2.5, 0.03, 0, -1.235], [2.5, 0.03, 0, 1.235], [0.03, 2.5, -1.235, 0], [0.03, 2.5, 1.235, 0]] as const) box(darkSteel, w, 0.36, d, HX + dx, 8.83, HZ + dz);
  box(beacon, 0.3, 0.3, 0.3, HX - 1.6, 9.6, HZ - 2);
  for (const dx of [-1, 1]) box(steel, 0.1, 1.6, 0.1, HX + dx, 9.8, HZ - 1.65);
  sign('ROOF HATCH', 'SECURITY BELOW  ·  ALARMED', 2.6, 1.0, HX, 10.9, HZ - 1.67, 0);
  // the precinct's radio mast, fan tops on the plant units, a capping on the parapet
  for (const [dx, dz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) box(steel, 0.05, 6, 0.05, 10 + dx, 12, 9 + dz);
  for (let i = 0; i < 8; i++) for (const s of [-0.25, 0.25]) {
    box(steel, 0.5, 0.04, 0.04, 10, 9.4 + i * 0.75, 9 + s);
    box(steel, 0.04, 0.04, 0.5, 10 + s, 9.4 + i * 0.75, 9);
  }
  box(beacon, 0.22, 0.22, 0.22, 10, 15.2, 9);
  box(std(0xb8bcbc, 0.5, 0.4), 10, 0.5, 0.6, -2, 9.25, -2.5);
  for (const [x, z] of [[-8, 8], [8, -6], [12, 6]] as const) {
    cyl(std(0xb8bcbc, 0.5, 0.4), 0.3, 1.2, x, 9.6, z, 'y', 12);
    box(darkSteel, 0.8, 0.1, 0.8, x, 10.25, z);
  }
  for (const [x, z] of [[4, 2], [-4, 6]] as const) {
    cyl(black, 0.7, 0.08, x, 10.45, z, 'y', 20);
    for (let i = 0; i < 6; i++) box(steel, 2.4, 0.05, 0.05, x, 9.6 + i * 0.13, z + 1.02);
  }
  for (const [w, d, x, z] of [[32, 0.5, 0, 12.85], [32, 0.5, 0, -12.85], [0.5, 26, -15.85, 0], [0.5, 17.8, 15.85, 4.1], [0.5, 4, 15.85, -11]] as const) box(stone, w, 0.08, d, x, 9.74, z);

  /* ---------------- inside: the lobby ---------------- */
  // terrazzo floor with a gold star set in it, the front desk behind bulletproof glass, benches, wanted posters
  box(std(0xd8d0bc, 0.7), 11.6, 0.02, 7.6, 0, 0.06, 9);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#c9a24e';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 50 : 120;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    }
    ctx.fill();
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const starFloor = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    starFloor.rotation.x = -Math.PI / 2;
    starFloor.position.set(0, 0.08, 9);
    group.add(starFloor);
  }
  box(deskGlass, 9.6, 1.85, 0.05, -1.2, 2.1, 5.1);
  for (const x of [-4.8, -2.4, 0, 2.4]) {
    for (const [dx, w] of [[-0.3, 0.08], [-0.12, 0.03], [0.5, 0.05]] as const) {
      const g = box(glare, w, 1.5, 0.01, x + dx, 2.15, 5.14);
      g.rotation.z = 0.5;
    }
  }
  box(darkSteel, 9.8, 0.14, 0.2, -1.2, 3.06, 5);
  for (const x of [-6, -3.6, -1.2, 1.2, 3.6]) box(darkSteel, 0.1, 1.9, 0.12, x, 2.1, 5.05);
  for (const x of [-4.4, 0]) {
    box(steel, 0.7, 0.06, 0.5, x, 1.2, 5.45);
    cyl(steel, 0.14, 0.03, x, 1.6, 5.13, 'z', 14);
  }
  box(wood, 9.6, 0.08, 0.7, -1.2, 1.17, 5);
  sign('FRONT DESK', 'REPORTS  ·  PROPERTY  ·  BAIL', 5, 0.9, -1.2, 3.75, 5.1, 0);
  box(std(0x3a3a3a, 0.5), 0.3, 0.12, 0.2, -3, 1.27, 4.8);
  box(white, 0.45, 0.04, 0.32, -1.6, 1.23, 4.8);
  box(std(0xcfc8b0, 0.6), 0.5, 0.4, 0.45, 1.6, 1.41, 4.85);
  box(std(0x2a4a3a, 0.2), 0.36, 0.26, 0.02, 1.6, 1.45, 5.08);
  box(black, 0.5, 0.08, 0.5, 0, 0.5, 4.2);
  box(black, 0.5, 0.55, 0.08, 0, 0.8, 3.95);
  // the clerk's side: in-trays, files, a mug, a rolodex, a radio, a pigeonhole sorter, a stack of forms
  for (const [x, n] of [[-4.4, 3], [-3.75, 2], [0.7, 4]] as const) {
    for (let k = 0; k < n; k++) box(k % 2 ? white : kraft, 0.36, 0.03, 0.26, x, 1.24 + k * 0.035, 4.82);
  }
  box(std(0x2d5a8a, 0.5), 0.12, 0.13, 0.12, -2.4, 1.28, 4.78);
  cyl(darkSteel, 0.1, 0.12, -0.6, 1.28, 4.82, 'x', 12);
  box(darkSteel, 0.36, 0.2, 0.22, 2.6, 1.31, 4.82);
  box(steel, 0.02, 0.4, 0.02, 2.72, 1.6, 4.82);
  box(wood, 0.9, 0.7, 0.3, -5.4, 1.56, 4.85);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) if ((r + c) % 3) box(white, 0.18, 0.04, 0.2, -5.73 + c * 0.22, 1.32 + r * 0.22, 4.64);
  box(std(0x7d8a8c, 0.6, 0.3), 0.7, 1.1, 0.6, -4.6, 0.55, 3.9);
  for (let k = 0; k < 2; k++) box(steel, 0.4, 0.04, 0.02, -4.6, 0.4 + k * 0.45, 4.21);
  const gateLeaf = new THREE.Group();
  gateLeaf.position.set(3.65, 0, 5);
  gateLeaf.rotation.y = Math.PI / 2 + 0.25;
  for (const y of [0.2, 1.05]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.06), steel);
    rail.position.set(1.1, y, 0);
    gateLeaf.add(rail);
  }
  for (let i = 0; i <= 8; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.85, 0.04), steel);
    bar.position.set(0.05 + i * 0.27, 0.62, 0);
    gateLeaf.add(bar);
  }
  group.add(gateLeaf);
  reader(3.75, 1.4, 5.38, 0, 1);
  frame(darkSteel, true, 3.6, 6, 5, 0, 0.3);
  placard('AUTHORIZED PERSONNEL', 'KEYCARD  ·  SQUAD ROOM', 2.3, 4.8, 3.6, 5.2, 0);
  for (const x of [-5.3, 5.3]) {
    box(wood, 0.6, 0.08, 3, x, 0.48, 10.5);
    box(wood, 0.08, 0.6, 3, x + (x < 0 ? -0.28 : 0.28), 0.8, 10.5);
    for (const dz of [-1.3, 1.3]) box(darkSteel, 0.5, 0.45, 0.06, x, 0.22, 10.5 + dz);
  }
  sign('SERVING OLD TOWN', 'IN MEMORY OF OFFICERS LOST IN THE LINE OF DUTY', 5.4, 0.9, 5.82, 3.6, 9, -Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    box(gold, 0.05, 0.9, 0.7, 5.82, 2.1, 7.2 + i * 1.2);
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = ['#d9c9a3', '#cfc6b0', '#d6c3a0', '#c8bea8'][i];
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#1c2c4a';
      ctx.beginPath();
      ctx.ellipse(256, h + 40, 230, h * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8c06a';
      ctx.fillRect(220, h * 0.72, 24, 30);
      ctx.fillStyle = ['#c99a78', '#8a5a40', '#d8a888', '#b07a58'][i];
      ctx.beginPath();
      ctx.ellipse(256, h * 0.42, 95, 120, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c2c4a';
      ctx.fillRect(150, h * 0.2 - 30, 212, 70);
      ctx.fillRect(130, h * 0.2 + 30, 252, 22);
      ctx.fillStyle = '#d6a24a';
      ctx.fillRect(240, h * 0.2 - 10, 32, 30);
    }, 0.56, 0.76, 5.78, 2.1, 7.2 + i * 1.2, -Math.PI / 2);
    box(gold, 0.03, 0.1, 0.4, 5.81, 1.55, 7.2 + i * 1.2);
  }
  box(std(0x3f6b34, 0.9), 0.6, 0.6, 0.6, 5.3, 0.3, 12.2);
  for (let i = 0; i < 3; i++) {
    canvasFace((ctx) => {
      ctx.fillStyle = '#efe6cf';
      ctx.fillRect(0, 0, 512, ctx.canvas.height);
      ctx.fillStyle = '#2a2a2a';
      ctx.font = 'bold 90px Georgia';
      ctx.textAlign = 'center';
      ctx.fillText('WANTED', 256, 110);
      ctx.fillStyle = '#7a7266';
      ctx.fillRect(140, 150, 232, 260);
      ctx.fillStyle = '#2a2a2a';
      ctx.font = 'bold 44px Arial';
      ctx.fillText(['$5,000', '$2,500', '$1,000'][i], 256, 480);
    }, 0.7, 0.95, -5.83, 1.9, 7 + i * 1.6, Math.PI / 2);
  }
  for (const z of [7, 11]) {
    box(darkSteel, 0.24, 0.08, 2.0, 0, 8.6, z);
    box(tubeGlow, 0.14, 0.04, 1.8, 0, 8.54, z);
  }
  light(0xfff6e0, 10, 11, 0, 3.6, 9);
  light(0xfff6e0, 5, 7, -1, 3.2, 3.6);

  /* ---------------- the holding cells ---------------- */
  for (let i = 0; i < 58; i++) box(steel, 0.05, 3, 0.05, 6.15 + i * 0.165, 1.5, 5);
  for (const y of [0.1, 1.5, 2.95]) box(steel, 9.6, 0.08, 0.08, 10.82, y, 5);
  for (const [x, n] of [[7.6, 1], [10.8, 2], [14, 3]] as const) {
    frame(darkSteel, true, x - 0.6, x + 0.6, 5, 0, 0.2);
    placard(`HOLDING ${n}`, 'NO CONTACT', 1.4, x, 3.35, 4.9, Math.PI);
    box(std(0x5a6a7a, 0.9), 1.7, 0.12, 0.6, x, 0.56, 11.9);
    box(steel, 0.5, 0.45, 0.5, x + 0.6, 0.23, 8.4);
    box(steel, 0.45, 0.12, 0.4, x - 0.6, 0.9, 12.4);
  }
  light(0xe8f0ff, 8, 10, 10.8, 3.2, 9);
  for (const x of [7.6, 10.8, 14]) {
    box(darkSteel, 0.6, 0.2, 0.15, x, 2.6, 12.55);
    box(warmGlow, 0.5, 0.12, 0.06, x, 2.52, 12.47);
  }
  for (const x of [8, 12]) {
    box(darkSteel, 0.24, 0.08, 2.0, x, 8.6, 9);
    box(tubeGlow, 0.14, 0.04, 1.8, x, 8.54, 9);
  }

  /* ---------------- the records office ---------------- */
  for (let i = 0; i < 10; i++) {
    box(std(0x7d8a8c, 0.6, 0.3), 0.75, 1.9, 0.68, -15 + i * 0.8, 0.95, 12.2);
    for (let k = 0; k < 4; k++) box(steel, 0.5, 0.04, 0.02, -15 + i * 0.8, 0.3 + k * 0.45, 11.85);
  }
  for (let i = 0; i < 12; i++) box(cardboard, 0.5, 0.35, 0.4, -14.5 + (i % 4) * 0.55, 0.18 + Math.floor(i / 4) * 0.36, 7.2);
  // box shelving along the records office's north wall, a desk lamp and a typewriter on the sorting table
  for (let row = 0; row < 4; row++) {
    box(steel, 8.6, 0.05, 0.6, -10.8, 0.35 + row * 0.55, -0.45);
    for (let i = 0; i < 12; i++) if ((i + row) % 5 !== 3) box(cardboard, 0.5, 0.36, 0.42, -14.65 + (i % 6) * 0.64 + (i < 6 ? 0 : 4.3), 0.56 + row * 0.55, -0.45);
  }
  for (const dx of [-4.3, 0, 4.3]) box(steel, 0.06, 2.3, 0.6, -10.8 + dx, 1.15, -0.45);
  box(std(0x2a5a3a, 0.5), 0.2, 0.4, 0.2, -10.4, 1.06, 5.2);
  box(warmGlow, 0.3, 0.12, 0.3, -10.4, 1.3, 5.2);
  box(black, 0.45, 0.2, 0.35, -11.5, 0.95, 5);
  box(white, 0.3, 0.02, 0.4, -12.2, 0.87, 5);
  placard('RECORDS', 'CASE FILES  ·  1979 – 1986', 2.4, -10.82, 3.3, -0.83, 0);
  box(wood, 1.8, 0.06, 0.9, -8, 0.78, 9.5);
  for (const dx of [-0.8, 0.8]) box(darkSteel, 0.06, 0.75, 0.8, -8 + dx, 0.38, 9.5);
  box(std(0xcfc8b0, 0.6), 0.5, 0.4, 0.45, -8.3, 1.01, 9.4);
  box(black, 0.5, 0.08, 0.5, -8, 0.5, 10.5);
  box(black, 0.5, 0.55, 0.08, -8, 0.8, 10.75);
  for (let i = 0; i < 6; i++) box(cardboard, 0.5, 0.35, 0.4, -9.6 + (i % 3) * 0.55, 0.18 + Math.floor(i / 3) * 0.36, 11.4);
  box(opal, 1.6, 0.03, 0.2, -11, 4.2, 6);
  light(0xfff0d0, 6, 9, -11, 3.6, 6);

  /* ---------------- the squad room ---------------- */
  box(std(0x5a5f62, 0.8), 21.4, 0.02, 17.4, 4.82, 0.06, -3.82);
  for (const [x, z] of [[1, -4], [8.5, -1], [8.5, -5.5], [1, -8.5], [5, -8.5], [1.4, -1], [5.4, -5.6]] as const) {
    box(wood, 2.9, 0.06, 1.5, x, 1.28, z);
    for (let k = 0; k < 3; k++) box(k % 2 ? white : kraft, 0.34, 0.04, 0.26, x - 1.15, 1.33 + k * 0.045, z + 0.1);
    box(std(0xe8e6de, 0.5), 0.1, 0.12, 0.1, x + 0.55, 1.37, z - 0.15);
    box(std(0x2f5fa0, 0.6), 0.3, 0.02, 0.22, x - 0.4, 1.32, z + 0.15);
    box(warmGlow, 0.25, 0.3, 0.25, x + 1.2, 1.46, z);
    for (const s of [-1, 1]) {
      box(black, 0.5, 0.08, 0.5, x - s * 0.7, 0.5, z + s * 1.05);
      box(black, 0.5, 0.5, 0.08, x - s * 0.7, 0.8, z + s * 1.28);
      box(steel, 0.06, 0.45, 0.06, x - s * 0.7, 0.24, z + s * 1.05);
    }
    box(std(0x8a9096, 0.7), 2.8, 0.5, 0.06, x, 1.56, z);
    for (const s of [-1, 1]) {
      box(std(0x3a3a3a, 0.5), 0.45, 0.18, 0.4, x + s * 0.8, 1.4, z + s * 0.35);
      box(black, 0.22, 0.12, 0.2, x - s * 0.9, 1.37, z - s * 0.4);
      box(white, 0.3, 0.06, 0.22, x + s * 0.2, 1.34, z - s * 0.4);
    }
  }
  box(wood, 2.3, 0.06, 1.1, -3.6, 1.13, 2.6);
  for (const s of [-1, 1]) {
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#f4f4ee';
      ctx.fillRect(0, 0, 512, h);
      ctx.strokeStyle = '#2f5fa0';
      ctx.lineWidth = 5;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(30, 40 + i * 40); ctx.lineTo(200 + (i % 3) * 70, 40 + i * 40); ctx.stroke(); }
      ctx.strokeStyle = '#c0281e';
      ctx.strokeRect(330, 30, 140, 120);
    }, 1.9, 1.0, 4.4, 1.25, -0.6 + s * 0.11, s > 0 ? 0 : Math.PI);
  }
  for (const dx of [-0.95, 0.95]) for (const dz of [-0.25, 0.25]) cyl(rubber, 0.06, 0.05, 4.4 + dx, 0.06, -0.6 + dz, 'x', 8);
  for (let k = 0; k < 3; k++) box(tagged(0x9a7a52), 0.84, 0.32, 0.84, 11.8, 0.17 + k * 0.33, -3.2);
  box(std(0xd8d4c8, 0.6), 0.84, 0.3, 0.84, 12, 0.98, -6);
  box(std(0x3a3a3a, 0.5), 0.6, 0.05, 0.5, 12, 1.15, -6);
  box(white, 0.3, 0.04, 0.4, 11.5, 0.9, -6);
  for (let k = 0; k < 3; k++) box(kraft, 0.36, 0.26, 0.26, 12, 0.14 + k * 0.27, -6.6);
  box(darkSteel, 0.4, 0.5, 0.35, -5.5, 1.25, -4.2);
  box(std(0x3a2a1a, 0.3, 0.2), 0.16, 0.18, 0.16, -5.5, 1.1, -4.0);
  for (let i = 0; i < 4; i++) box(std([0xe8e6de, 0xc0281e, 0x2f5fa0, 0xe8e6de][i], 0.5), 0.1, 0.12, 0.1, -5.5, 1.06, -3.5 + i * 0.16);
  cyl(std(0x9ad0ff, 0.1, 0.1), 0.16, 0.45, -5.5, 1.3, -2.8, 'y', 12);
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#e8e2cc';
    ctx.fillRect(0, 0, 512, h);
    ctx.fillStyle = '#7fb0d8';
    ctx.fillRect(20, 60, 472, h - 80);
    ctx.fillStyle = '#c9c2a8';
    ctx.fillRect(60, 80, 240, h - 140);
    ctx.fillRect(330, 110, 130, 90);
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(60 + i * 45, 80); ctx.lineTo(60 + i * 45, h - 60); ctx.stroke(); }
    ctx.fillStyle = '#c0281e';
    for (const [x, y] of [[110, 140], [200, 220], [380, 150], [250, 120]]) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#1c2c4a';
    ctx.font = 'bold 40px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('HARBOR CITY  ·  OLD TOWN BEAT', 256, 45, 490);
  }, 3.2, 1.8, 15.6, 6.6, -3, -Math.PI / 2);
  box(gold, 0.6, 0.12, 0.05, -3.6, 1.24, 3.12);
  // the case board on the north wall: photos, red string, a city map
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#b08a5a';
    ctx.fillRect(0, 0, 512, h);
    ctx.fillStyle = '#e8e2cc';
    ctx.fillRect(300, 20, 190, h - 40);
    ctx.strokeStyle = '#2f5fa0';
    ctx.lineWidth = 6;
    ctx.strokeRect(320, 40, 150, h - 80);
    const pins = [[60, 50], [150, 120], [70, 170], [210, 60]];
    for (const [x, y] of pins) {
      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(x - 30, y - 30, 60, 70);
      ctx.fillStyle = '#7a7266';
      ctx.fillRect(x - 22, y - 22, 44, 40);
    }
    ctx.strokeStyle = '#c0281e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(60, 50);
    for (const [x, y] of pins.slice(1)) ctx.lineTo(x, y);
    ctx.lineTo(390, 120);
    ctx.stroke();
    ctx.fillStyle = '#1c2c4a';
    ctx.font = 'bold 30px Arial';
    ctx.fillText('ACTIVE CASES', 20, h - 14);
  }, 4.4, 1.9, 2.5, 2.1, -12.6, 0);
  sign('SQUAD ROOM', 'OLD TOWN DETECTIVES', 4, 0.8, 9.5, 3.4, -12.6, 0);
  sign('HCPD', 'TO PROTECT AND SERVE  ·  OLD TOWN', 7, 1.6, 4, 7, -12.6, 0);
  for (const x of [-2, 8, 12]) {
    box(std(0x7d8a8c, 0.6, 0.3), 0.9, 1.3, 0.45, x, 5.15, -12.35);
    box(steel, 0.5, 0.04, 0.02, x, 5.45, -12.12);
  }
  box(wood, 2.2, 0.08, 0.5, 3, 4.95, -12.3);
  for (const x of [2.2, 3.8]) box(darkSteel, 0.06, 0.45, 0.4, x, 4.73, -12.3);
  for (const [x, t] of [[15.55, 'DUTY ROSTER'], [15.55, 'MOST WANTED']] as const) {
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#e8e2cc';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#1c2c4a';
      ctx.fillRect(0, 0, 512, 70);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 44px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(t, 256, 52);
      ctx.fillStyle = '#555';
      for (let i = 0; i < 6; i++) ctx.fillRect(40, 100 + i * 50, 300 + (i % 3) * 40, 14);
    }, 2.4, 1.6, x, t === 'DUTY ROSTER' ? 6.4 : 2.4, t === 'DUTY ROSTER' ? 6 : 9.6, -Math.PI / 2);
  }
  light(0xfff0d0, 6, 10, 4, 7.2, -11.6);
  box(std(0x7a1a1a, 0.5), 0.35, 0.4, 0.3, 3, 1.2, -11.6);
  for (let i = 0; i < 4; i++) box(white, 0.1, 0.12, 0.1, 4 + i * 0.25, 1.06, -11.5);
  // the squad-room stair: steel stringers, rising north
  const stairLen = Math.hypot(12, UPPER_Y);
  for (const dx of [-1.28, 1.28]) {
    const stringer = box(darkSteel, 0.12, 0.4, stairLen, 14.2 + dx, UPPER_Y / 2, -4.5);
    stringer.rotation.x = Math.atan2(UPPER_Y, 12);
  }
  for (const [x, z] of [[-1, -1], [5, -1], [11, -1], [-1, -8], [5, -8], [11, -8]] as const) {
    box(darkSteel, 0.24, 0.08, 2.4, x, 8.4, z);
    box(tubeGlow, 0.14, 0.04, 2.2, x, 8.34, z);
  }
  light(0xf4f8ff, 22, 18, 2, 7.6, -3);
  light(0xf4f8ff, 18, 16, 10, 7.6, -6);
  light(0xfff0d0, 8, 10, 2, 3.6, -9);

  /* ---------------- the evidence cage ---------------- */
  box(std(0x6a6e70, 0.8), 9.6, 0.02, 11.6, -10.82, 0.06, -6.82);
  wirePanel(3.6, 4.2, -5.97, 2.1, -10.82, Math.PI / 2);
  wirePanel(5.5, 4.2, -5.97, 2.1, -3.8, Math.PI / 2);
  const cageDoor = new THREE.Group();
  cageDoor.position.set(-6, 0, -9.05);
  cageDoor.rotation.y = 0.9;
  const doorPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.8), wire(2.3, 2.8));
  doorPanel.position.set(1.15, 1.45, 0);
  const doorRails = [0.05, 1.45, 2.85].map((y) => {
    const r = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 0.06), steel);
    r.position.set(1.15, y, 0);
    return r;
  });
  const doorStile = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.85, 0.06), steel);
  doorStile.position.set(2.3, 1.45, 0);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.12), gold);
  lock.position.set(2.2, 1.2, 0.06);
  const hingeStile = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.85, 0.08), steel);
  hingeStile.position.set(0.04, 1.45, 0);
  const kick = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.7, 0.03), darkSteel);
  kick.position.set(1.15, 0.4, 0);
  const pull = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), hazard[0]);
  pull.position.set(2.05, 1.2, 0.1);
  cageDoor.add(doorPanel, ...doorRails, doorStile, lock, hingeStile, kick, pull);
  for (const y of [0.5, 2.4]) cyl(darkSteel, 0.06, 0.25, -6, y, -9.05, 'y', 10);
  group.add(cageDoor);
  for (const z of [-12.6, -9.05, -6.55, -1]) box(steel, 0.1, 4.2, 0.1, -6, 2.1, z);
  box(steel, 0.12, 0.12, 11.6, -6, 4.2, -6.82);
  frame(hazard[0], false, -9.05, -6.55, -6, 0, 0.3);
  placard('CAGE DOOR', 'SIGN IN WITH THE PROPERTY CLERK', 2.4, -5.85, 3.55, -7.8, Math.PI / 2, '#20282a');
  for (let i = 0; i < 6; i++) box(hazard[i % 2], 0.3, 0.012, 0.42, -6, 0.075, -8.85 + i * 0.42);
  box(darkSteel, 0.12, 0.3, 0.2, -5.85, 1.2, -6.2);
  box(gold, 0.12, 0.16, 0.12, -5.82, 1.05, -6.2);
  reader(-5.88, 1.4, -9.5, 1, 0);
  placard('EVIDENCE', 'SIGN IN  ·  SIGN OUT  ·  CHAIN OF CUSTODY', 3, -5.88, 3.4, -4.2, Math.PI / 2);
  // the shelves: boxes and bags with red EVIDENCE tags, bricks of seized cash, wrapped packages, guns
  for (const z of [-11.6, -2.2]) {
    const face = z < -6 ? 1 : -1;
    for (let row = 0; row < 4; row++) {
      box(steel, 7, 0.05, 0.95, -11.4, 0.33 + row * 0.6, z);
      for (let i = 0; i < 9; i++) {
        const x = -14.3 + i * 0.72;
        const kind = (i + row) % 4;
        if (kind === 0) box(tagged(0x9a7a52), 0.5, 0.36, 0.45, x, 0.55 + row * 0.6, z);
        else if (kind === 1) box(tagged(0xb08a5a), 0.42, 0.3, 0.12, x, 0.51 + row * 0.6, z + face * 0.2);
        else if (kind === 2) for (let k = 0; k < 3; k++) brick(x, 0.36 + row * 0.6 + k * 0.1, z, false);
        else {
          // a pistol stood on its side in a white tray, so its profile faces the aisle
          box(white, 0.5, 0.03, 0.36, x, 0.37 + row * 0.6, z);
          box(gunmetal, 0.4, 0.1, 0.05, x + 0.03, 0.62 + row * 0.6, z + face * 0.1);
          const grip = box(gunmetal, 0.1, 0.22, 0.05, x - 0.1, 0.49 + row * 0.6, z + face * 0.1);
          grip.rotation.z = -0.3;
          box(gunmetal, 0.12, 0.03, 0.05, x + 0.02, 0.52 + row * 0.6, z + face * 0.1);
          box(std(0xc0281e, 0.6), 0.1, 0.14, 0.01, x + 0.18, 0.47 + row * 0.6, z + face * 0.13);
        }
      }
    }
    for (const dx of [-3.45, 3.45]) box(steel, 0.06, 2.4, 0.95, -11.4 + dx, 1.2, z);
  }
  box(kraft, 0.6, 0.4, 0.5, -15, 1.25, -6.6);
  box(tagged(0x9a7a52), 0.5, 0.36, 0.45, -15, 1.25, -7.2);
  box(wood, 1, 0.06, 0.6, -7.2, 1.0, -11.9);
  box(white, 0.4, 0.02, 0.3, -7.2, 1.04, -11.9);
  // the gun board on the cage's back wall: firearms in outline, each with a tag; rifles stood in racks either side
  box(std(0xd8cfb8, 0.9), 0.04, 1.5, 3.6, -15.6, 2.2, -6.8);
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#d8cfb8';
    ctx.fillRect(0, 0, 512, h);
    ctx.fillStyle = '#b8ae96';
    for (let y = 10; y < h; y += 18) for (let x = 10; x < 512; x += 18) ctx.fillRect(x, y, 3, 3);
    const pistol = (x: number, y: number, s: number) => {
      ctx.fillStyle = '#2b2f33';
      ctx.fillRect(x, y, 90 * s, 22 * s);
      ctx.save();
      ctx.translate(x + 12 * s, y + 18 * s);
      ctx.rotate(0.3);
      ctx.fillRect(0, 0, 22 * s, 48 * s);
      ctx.restore();
      ctx.strokeStyle = '#2b2f33';
      ctx.lineWidth = 4 * s;
      ctx.strokeRect(x + 34 * s, y + 22 * s, 18 * s, 14 * s);
      ctx.fillStyle = '#c0281e';
      ctx.fillRect(x + 70 * s, y + 30 * s, 22 * s, 26 * s);
    };
    pistol(40, 15, 1);
    pistol(210, 15, 1);
    pistol(380, 15, 1);
    const shotgun = (y: number) => {
      ctx.fillStyle = '#5a3f2e';
      ctx.beginPath();
      ctx.moveTo(30, y + 10); ctx.lineTo(130, y); ctx.lineTo(130, y + 26); ctx.lineTo(30, y + 44); ctx.fill();
      ctx.fillStyle = '#2b2f33';
      ctx.fillRect(130, y, 120, 24);
      ctx.fillRect(250, y + 4, 230, 10);
      ctx.fillStyle = '#5a3f2e';
      ctx.fillRect(290, y + 14, 90, 12);
      ctx.fillStyle = '#c0281e';
      ctx.fillRect(170, y + 28, 26, 20);
    };
    shotgun(h * 0.45);
    shotgun(h * 0.72);
  }, 3.6, 1.5, -15.57, 2.2, -6.8, Math.PI / 2);
  for (const z0 of [-10.2, -4.6]) {
    box(wood, 0.4, 0.15, 1.4, -15.35, 0.15, z0 + 0.6);
    box(wood, 0.12, 0.1, 1.4, -15.5, 1.35, z0 + 0.6);
    for (let i = 0; i < 4; i++) {
      const z = z0 + 0.15 + i * 0.3;
      box(wood, 0.06, 0.4, 0.14, -15.35, 0.42, z);
      box(gunmetal, 0.06, 0.38, 0.09, -15.35, 0.8, z);
      box(black, 0.05, 0.2, 0.06, -15.3, 0.78, z + 0.08);
      box(gunmetal, 0.04, 0.6, 0.04, -15.35, 1.28, z);
      box(std(0xc0281e, 0.6), 0.01, 0.12, 0.08, -15.31, 0.5, z);
    }
  }
  for (const z of [-10, -3.6]) {
    box(darkSteel, 2.4, 0.08, 0.24, -11, 4.15, z);
    box(tubeGlow, 2.2, 0.04, 0.14, -11, 4.1, z);
  }
  box(opal, 2.4, 0.03, 0.2, -11, 4.2, -7);
  light(0xf4f8ff, 16, 12, -11, 3.6, -7);
  light(0xf4f8ff, 8, 8, -11, 3.4, -10.5);
  light(0xf4f8ff, 8, 8, -11, 3.4, -3.2);

  /* ---------------- upstairs: the security room and the locker room ---------------- */
  const feeds = ['LOBBY', 'DESK GATE', 'CELLS', 'CAGE DOOR', 'EVIDENCE', 'RECORDS', 'FRONT', 'ALLEY', 'SALLY PORT'];
  for (let n = 0; n < 9; n++) {
    const z = -9 + (n % 3) * 1.1;
    const y = 5.8 + Math.floor(n / 3) * 0.72;
    box(black, 0.2, 0.64, 1.0, -15.45, y, z);
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#0d1a14';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#2d4a3a';
      ctx.fillRect(40, h * 0.55, 432, h * 0.45);
      ctx.fillStyle = '#4b7a60';
      if (n === 2) for (let k = 0; k < 9; k++) ctx.fillRect(60 + k * 44, h * 0.25, 10, h * 0.6);
      else if (n === 4) for (let k = 0; k < 4; k++) ctx.fillRect(60, h * 0.25 + k * h * 0.17, 380, h * 0.08);
      else { ctx.fillRect(190, h * 0.2, 130, h * 0.7); ctx.fillStyle = '#9cffc2'; ctx.fillRect(330, h * 0.5, 14, 22); }
      ctx.fillStyle = '#9cffc2';
      ctx.font = 'bold 40px monospace';
      ctx.fillText(`CAM ${n + 1} ${feeds[n]}`, 16, 52);
    }, 0.9, 0.55, -15.34, y, z, Math.PI / 2);
  }
  box(std(0x2a2a2a, 0.5), 0.4, 0.05, 0.6, -14.7, 5.42, -7);
  box(black, 0.6, 0.12, 0.6, -13.4, 5.05, -7);
  box(black, 0.12, 0.7, 0.6, -13.75, 5.45, -7);
  box(std(0x3a3a3a, 0.5), 0.3, 0.12, 0.2, -12, 5.36, -3.4);
  box(white, 0.3, 0.02, 0.4, -12.7, 5.31, -3.4);
  for (const dx of [-0.4, 0.4]) box(steel, 0.06, 5.1, 0.06, HX + dx, 7.05, HZ - 1.15);
  for (let i = 0; i < 10; i++) box(steel, 0.8, 0.05, 0.05, HX, 4.9 + i * 0.5, HZ - 1.15);
  placard('SECURITY', 'AUTHORIZED STAFF ONLY', 2.2, -5.83, 7.6, -6, Math.PI / 2, '#20282a');
  box(new THREE.MeshBasicMaterial({ color: 0xa8c8d8 }), 0.04, 1.3, 2.8, -5.84, 6.3, -3.2);
  for (let i = 0; i < 4; i++) box(std(0xd8d2c0, 0.7), 0.03, 0.05, 2.7, -5.81, 6.85 - i * 0.12, -3.2);
  for (const [h, d, dy, dz] of [[0.12, 3.0, 0.7, 0], [0.12, 3.0, -0.7, 0], [1.5, 0.12, 0, -1.45], [1.5, 0.12, 0, 1.45]] as const) box(darkSteel, 0.1, h, d, -5.8, 6.3 + dy, -3.2 + dz);
  reader(-5.83, 5.9, -10.1, 1, 0);
  box(opal, 0.2, 0.03, 1.5, -12, 8.2, -3);
  light(0xf4f8ff, 9, 9, -12, 7.6, -4);
  for (let i = 0; i < 9; i++) {
    box(std(0x4a5a7a, 0.6, 0.2), 0.04, 1.9, 0.72, -14.88, 5.5, 2.85 + i * 0.75);
    box(steel, 0.02, 0.12, 0.04, -14.86, 5.6, 3.05 + i * 0.75);
  }
  box(wood, 0.5, 0.45, 3, -13.6, 4.73, 6);
  for (const dz of [-0.8, 0.8]) box(black, 0.5, 0.5, 0.5, -10.5, 4.75, 8 + dz);
  box(std(0x30404a, 0.15, 0.4), 3, 1.4, 0.05, -10.5, 6.4, 12.58);
  box(opal, 1.6, 0.03, 0.2, -11, 8.2, 6);
  light(0xfff0d0, 6, 9, -11, 7.6, 6);

  /* ---------------- cameras (data/evidenceLockup.ts camera_* nodes) ---------------- */
  const camWhite = std(0xece8df, 0.45);
  for (const [x, y, z, yaw] of [[5.4, 3.2, 12.3, -0.75], [1.9, 3.3, 5.5, 0.25], [-4.5, 3.4, -12.3, -0.25], [-15.3, 3.4, -12.3, 0.25],
    [-15.3, 3.2, 12.3, 0.75], [4.8, 3.8, 13.4, 0], [-16.4, 3.4, 3.4, -0.5], [3.4, 3.6, -13.4, 1], [-21.6, 2.8, -39.6, 0.75]] as const) {
    box(steel, 0.1, 1.1, 0.1, x, y + 0.6, z);
    const back = new THREE.Group();
    back.position.set(x, y + 0.5, z);
    back.rotation.y = yaw * Math.PI;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.35), steel);
    arm.position.z = -0.18;
    const plateB = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), steel);
    plateB.position.z = -0.36;
    back.add(arm, plateB);
    const outside = Math.abs(x) > 16 || Math.abs(z) > 13;
    // wall plates only on the outside cameras, which hang off the walls; inside ones hang from their poles
    if (outside) group.add(back);
    const camScale = outside ? 2.0 : 1.35;
    back.scale.setScalar(camScale);
    const cam = new THREE.Group();
    cam.position.set(x, y, z);
    cam.rotation.y = yaw * Math.PI;
    cam.rotation.x = -0.35;
    cam.scale.setScalar(camScale);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.8), camWhite);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.9), darkSteel);
    hood.position.set(0, 0.165, 0.04);
    cam.add(hood);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.06), std(0x111111, 0.2));
    lens.position.z = 0.42;
    const tally = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), led);
    tally.position.set(0.12, 0.12, 0.3);
    cam.add(body, lens, tally);
    group.add(cam);
  }
}

const UPPER_Y = 4.5;
