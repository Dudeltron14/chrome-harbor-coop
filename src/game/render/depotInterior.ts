import * as THREE from 'three';
import { eraGrade, glowsAtNight } from './atmosphere';

/** Harborline Armored Transport (#104) dressing, in the building's local metres (see data/armoredDepot.ts). */
export function dressArmoredDepot(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const concrete = std(0x8f8b82, 0.9);
  const navy = std(0x1e2c44, 0.6);
  const amber = std(0xd99a2b, 0.55);
  const steel = std(0x6a767c, 0.4, 0.55);
  const darkSteel = std(0x3b4246, 0.45, 0.5);
  const rubber = std(0x161616, 0.9);
  const black = std(0x16161a, 0.5);
  const white = std(0xf1efe8, 0.85);
  const cash = std(0x6d9a5a, 0.8);
  const canvasBag = std(0xb9ad8a, 0.95);
  const coinBag = std(0x8a7a5a, 0.9);
  const truckGreen = std(0x74806f, 0.6, 0.25);
  const glassDark = std(0x1c2a30, 0.15, 0.4);
  const boxCream = std(0xd8d0bc, 0.6, 0.15);
  const hazard = [std(0xe0b429, 0.6), std(0x1d1d1d, 0.6)];
  const led = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const readerGlow = new THREE.MeshBasicMaterial({ color: 0x46ff8c });
  const opal = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
  const tubeGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xe8f0ff, roughness: 0.4 }), 'emissiveIntensity', 0.6, 1.6);
  const warmGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xe8e2c8), emissive: 0xffe2a8, roughness: 0.9 }), 'emissiveIntensity', 0.35, 1.1);
  const beacon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, roughness: 0.4 }), 'emissiveIntensity', 0.8, 3);
  const headlamp = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff0c0, roughness: 0.3 }), 'emissiveIntensity', 0.3, 1.4);
  const signTube = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xffb040, emissive: 0xff9a20, roughness: 0.3 }), 'emissiveIntensity', 0.5, 1.1);
  const amberLamp = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xffb040, emissive: 0xff9a20, roughness: 0.3 }), 'emissiveIntensity', 0.6, 2.4);
  const bulkGlass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false });
  const lobbyGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0x30404a), emissive: 0xffe6b0, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55, depthWrite: false }), 'emissiveIntensity', 0.04, 0.55);
  const sackMats = new Map<THREE.Material, THREE.Material>();
  const sackFace = (base: THREE.Material) => {
    if (typeof document === 'undefined') return base;
    let m = sackMats.get(base);
    if (m) return m;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#' + (base as THREE.MeshStandardMaterial).color.getHexString();
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#7a2a22';
    ctx.fillRect(0, 18, 128, 14);
    ctx.fillStyle = '#2a2a2a';
    ctx.font = 'bold 76px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('$', 64, 108);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
    sackMats.set(base, m);
    return m;
  };
  /** A cash sack: a soft block with a printed $ band, a gathered neck and a tie */
  const sack = (mat: THREE.Material, x: number, y: number, z: number, s = 1) => {
    box(sackFace(mat), 0.44 * s, 0.34 * s, 0.34 * s, x, y + 0.17 * s, z);
    box(mat, 0.3 * s, 0.08 * s, 0.24 * s, x, y + 0.37 * s, z);
    box(mat, 0.1 * s, 0.1 * s, 0.1 * s, x, y + 0.45 * s, z);
    box(std(0x7a2a22, 0.8), 0.13 * s, 0.03, 0.13 * s, x, y + 0.42 * s, z);
  };
  /** A brick of banded notes */
  const brick = (x: number, y: number, z: number, along = true) => {
    box(cash, along ? 0.32 : 0.16, 0.1, along ? 0.16 : 0.32, x, y + 0.05, z);
    box(white, along ? 0.05 : 0.17, 0.105, along ? 0.17 : 0.05, x, y + 0.05, z);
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
  /** A painted plate on a wall; yaw is the direction it faces (0 = +z) */
  const placard = (title: string, subtitle: string, width: number, x: number, y: number, z: number, yaw = 0, bg = '#1e2c44', fg = '#ffd27a') => {
    const backing = box(darkSteel, width, 0.62, 0.1, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, ctx.canvas.height);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 5;
      ctx.strokeRect(8, 8, 496, ctx.canvas.height - 16);
      ctx.textAlign = 'center';
      ctx.fillStyle = fg;
      ctx.font = 'bold 40px Arial';
      ctx.fillText(title, 256, ctx.canvas.height * 0.46, 478);
      ctx.fillStyle = '#f1efe8';
      ctx.font = 'bold 22px Arial';
      ctx.fillText(subtitle, 256, ctx.canvas.height * 0.78, 478);
    }, width, 0.62, x + Math.sin(yaw) * 0.055, y, z + Math.cos(yaw) * 0.055, yaw);
  };
  /** The company board: the name in amber over a white line, on navy between amber rules */
  const sign = (title: string, subtitle: string, width: number, height: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(navy, width, height, 0.16, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#1e2c44';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#d99a2b';
      ctx.fillRect(0, h * 0.06, 512, h * 0.05);
      ctx.fillRect(0, h * 0.89, 512, h * 0.05);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffc46a';
      ctx.font = `bold ${Math.round(h * 0.42)}px Arial Black, Arial`;
      ctx.fillText(title, 256, h * 0.56, 480);
      ctx.fillStyle = '#f1efe8';
      ctx.font = `bold ${Math.round(h * 0.16)}px Arial`;
      ctx.fillText(subtitle, 256, h * 0.8, 490);
    }, width, height, x + Math.sin(yaw) * 0.09, y, z + Math.cos(yaw) * 0.09, yaw);
  };
  /** A keycard reader on a wall; nx/nz is the wall's outward normal on the reader's side */
  const reader = (x: number, y: number, z: number, nx: number, nz: number) => {
    const across = nx !== 0;
    box(std(0x1d2224, 0.5, 0.4), across ? 0.1 : 0.42, 0.62, across ? 0.42 : 0.1, x, y, z);
    box(amber, across ? 0.11 : 0.46, 0.05, across ? 0.46 : 0.11, x, y + 0.34, z);
    box(readerGlow, across ? 0.02 : 0.28, 0.07, across ? 0.28 : 0.02, x + nx * 0.06, y + 0.17, z + nz * 0.06);
    box(led, 0.05, 0.05, 0.05, x + nx * 0.05, y - 0.12, z + nz * 0.05);
  };
  /** A doorway's frame: two jambs and a header across a gap from a to b along a wall at `at` */
  const frame = (mat: THREE.Material, alongX: boolean, a: number, b: number, at: number, base = 0, depth = 0.5) => {
    for (const s of [a, b]) box(mat, alongX ? 0.14 : depth, 3.06, alongX ? depth : 0.14, alongX ? s : at, base + 1.53, alongX ? at : s);
    box(mat, alongX ? b - a + 0.14 : depth, 0.14, alongX ? depth : b - a + 0.14, alongX ? (a + b) / 2 : at, base + 3, alongX ? at : (a + b) / 2);
  };
  /** Hazard stripes: up a jamb (n blocks of w x len/n x d), or along the floor in x (n blocks of len/n x d) */
  const jambStripes = (n: number, len: number, x: number, y: number, z: number, w: number, d: number) => {
    for (let i = 0; i < n; i++) box(hazard[i % 2], w, len / n, d, x, y - len / 2 + len / (2 * n) + (i * len) / n, z);
  };
  const floorStripes = (n: number, len: number, x: number, z: number, d: number) => {
    for (let i = 0; i < n; i++) {
      const s = box(hazard[i % 2], len / n, 0.012, d, x - len / 2 + len / (2 * n) + (i * len) / n, 0.08, z);
      s.rotation.y = 0;
    }
  };
  /** Paint on the ground: text lying flat, reading from the side yaw points away from */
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

  /**
   * An armoured truck over its two solid boxes (data/armoredDepot.ts), nose towards +z: a 2.5 x 2 x 2.4 m cab in
   * front of the 2.6 x 4.4 x 2.9 m cash box, so the roof steps down at the cab. A windscreen and side windows,
   * gun-port slits, wheels, bumpers, lamps, a light bar on the cab, the company stripe and name, rear doors.
   */
  const truck = (cx: number, cz: number) => {
    const nose = cz + 3.25;
    const boxZ = cz - 1.05;
    box(glassDark, 2.1, 0.5, 0.04, cx, 1.78, nose + 0.02);
    box(darkSteel, 2.3, 0.08, 0.06, cx, 2.06, nose + 0.03);
    box(darkSteel, 2.3, 0.08, 0.06, cx, 1.5, nose + 0.03);
    box(darkSteel, 0.06, 0.6, 0.06, cx, 1.78, nose + 0.03);
    box(darkSteel, 2.46, 0.06, 0.35, cx, 2.17, nose - 0.02);
    box(truckGreen, 2.7, 0.5, 0.25, cx, 0.75, nose + 0.12);
    box(darkSteel, 2.75, 0.3, 0.2, cx, 0.45, nose + 0.22);
    for (let i = 0; i < 6; i++) box(darkSteel, 0.06, 0.3, 0.02, cx - 0.5 + i * 0.2, 1.15, nose + 0.02);
    // the cash box: cream upper armour over the green, so it reads as its own body behind the cab; a dark seam
    // where the two meet and a marker-lamp row on the box's front face above the cab roof
    box(boxCream, 2.64, 1.25, 4.42, cx, 2.58, boxZ);
    box(black, 2.66, 0.06, 4.44, cx, 1.96, boxZ);
    box(black, 2.62, 2.4, 0.1, cx, 1.2, cz + 1.2);
    for (const dx of [-0.8, 0, 0.8]) box(amberLamp, 0.18, 0.08, 0.04, cx + dx, 2.95, cz + 1.17);
    for (const s of [-1, 1]) {
      box(glassDark, 0.04, 0.42, 0.95, cx + s * 1.22, 1.78, nose - 0.75);
      box(headlamp, 0.32, 0.22, 0.04, cx + s * 0.95, 1.2, nose + 0.03);
      box(amberLamp, 0.14, 0.1, 0.04, cx + s * 1.18, 1.45, nose + 0.03);
      box(led, 0.2, 0.3, 0.04, cx + s * 1.05, 1.0, cz - 3.27);
      for (const [az, side] of [[cz + 2.1, 1.21], [cz - 2.0, 1.31]] as const) {
        cyl(rubber, 0.52, 0.34, cx + s * 1.22, 0.52, az, 'x', 18);
        cyl(steel, 0.24, 0.36, cx + s * 1.24, 0.52, az, 'x', 10);
        box(black, 0.05, 0.25, 1.3, cx + s * side, 1.12, az);
      }
      box(amber, 0.03, 0.22, 4.3, cx + s * 1.315, 1.55, boxZ);
      box(amber, 0.03, 0.22, 1.9, cx + s * 1.215, 1.35, cz + 2.25);
      // the cab: its door seams, a door handle, a mirror on an arm; rivets along the box's lower armour
      box(black, 0.03, 1.4, 0.04, cx + s * 1.215, 1.5, nose - 1.7);
      box(black, 0.03, 1.4, 0.04, cx + s * 1.215, 1.5, nose - 0.2);
      box(steel, 0.04, 0.05, 0.2, cx + s * 1.23, 1.4, nose - 1.4);
      box(darkSteel, 0.35, 0.05, 0.05, cx + s * 1.37, 1.85, nose - 0.3);
      box(black, 0.06, 0.35, 0.22, cx + s * 1.55, 1.75, nose - 0.3);
      for (let r = 0; r < 8; r++) box(steel, 0.03, 0.05, 0.05, cx + s * 1.315, 0.9, cz - 3 + r * 0.55);
      for (const dz of [-1.6, 0.2]) {
        box(darkSteel, 0.03, 0.22, 0.42, cx + s * 1.325, 2.2, cz + dz);
        box(black, 0.035, 0.08, 0.26, cx + s * 1.33, 2.2, cz + dz);
      }
      for (const dz of [-2.9, -1.0, 0.9]) box(amberLamp, 0.04, 0.1, 0.16, cx + s * 1.32, 0.95, cz + dz);
      for (const dz of [-2.2, -0.4]) box(darkSteel, 0.03, 1.8, 0.03, cx + s * 1.34, 1.85, cz + dz);
      canvasFace((ctx) => {
        const h = ctx.canvas.height;
        ctx.clearRect(0, 0, 512, h);
        ctx.fillStyle = '#1e2c44';
        ctx.font = `bold ${Math.round(h * 0.62)}px Arial Black, Arial`;
        ctx.textAlign = 'center';
        ctx.fillText('HARBORLINE', 256, h * 0.72, 490);
      }, 2.6, 0.45, cx + s * 1.335, 2.6, cz - 0.6, s * Math.PI / 2, true);
    }
    box(black, 0.04, 2.3, 0.02, cx, 1.55, cz - 3.26);
    for (const s of [-1, 1]) for (const y of [0.9, 2.2]) box(darkSteel, 0.12, 0.2, 0.05, cx + s * 1.2, y, cz - 3.27);
    box(darkSteel, 1.8, 0.1, 0.35, cx, 0.45, cz - 3.4);
    for (const s of [-1, 1]) {
      box(steel, 0.08, 1.9, 0.06, cx + s * 1.1, 1.6, cz - 3.28);
      box(steel, 0.25, 0.06, 0.06, cx + s * 0.25, 1.6, cz - 3.29);
    }
    for (const x of [-0.9, 0.9]) box(darkSteel, 0.1, 0.8, 0.1, cx + x, 0.7, nose + 0.4);
    box(darkSteel, 2.0, 0.1, 0.1, cx, 1.05, nose + 0.4);
    box(darkSteel, 2.0, 0.1, 0.1, cx, 0.6, nose + 0.4);
    box(black, 1.8, 0.12, 0.25, cx, 2.26, nose - 0.4);
    for (const s of [-1, 1]) box(amberLamp, 0.3, 0.1, 0.2, cx + s * 0.6, 2.34, nose - 0.4);
    box(steel, 0.03, 1.1, 0.03, cx + 1, 3.45, cz - 2.5);
  };

  /* ---------------- outside: the shell ---------------- */
  // a concrete plinth (broken at the doorways) and a capping all round, the company's amber band at the floor line
  const PLINTH: [number, number, number, number][] = [
    [36.4, 0.3, 0, -12.12],
    [14.8, 0.3, -10.8, 12.12], [14.8, 0.3, 10.8, 12.12],
    [0.3, 10.3, 18.12, -7.05], [0.3, 10.3, 18.12, 7.05],
    [0.3, 10.3, -18.12, -7.05], [0.3, 10.3, -18.12, 7.05],
  ];
  for (const [w, d, x, z] of PLINTH) box(concrete, w, 0.7, d, x, 0.35, z);
  for (const [w, d, x, z] of [[36.4, 0.3, 0, -12.12], [36.4, 0.3, 0, 12.12], [0.3, 24.4, -18.12, 0], [0.3, 24.4, 18.12, 0]] as const) {
    box(concrete, w + 0.3, 0.4, d + 0.3, x, 8.85, z);
    box(amber, w + 0.04, 0.35, d + 0.04, x, 4.4, z);
    box(navy, w + 0.04, 0.12, d + 0.04, x, 4.16, z);
  }
  // pilasters every 6 m, so the long faces read as a framed shed rather than a box
  for (const z of [-12.2, 12.2]) for (const x of [-15, -9, -3, 3, 9, 15]) {
    if (z > 0 && Math.abs(x) < 4) continue;
    box(concrete, 0.5, 8.6, 0.2, x, 4.3, z);
  }
  for (const x of [-18.2, 18.2]) for (const z of [-9, 9]) box(concrete, 0.2, 8.6, 0.5, x, 4.3, z);
  // high clerestory windows along the long faces, the truck bay's tube lights showing through at night
  for (const z of [-12.06, 12.06]) for (const x of [-12, -6, 0, 6, 12]) {
    box(warmGlow, 4.4, 0.9, 0.06, x, 6.9, z);
    box(darkSteel, 4.6, 0.1, 0.12, x, 6.4, z);
    for (const dx of [-1.1, 0, 1.1]) box(darkSteel, 0.06, 0.9, 0.1, x + dx, 6.9, z);
  }

  /* ---------------- the front (east): the dispatch lobby ---------------- */
  // the company board across the top, lit from below; a canopy over the door; the door's steel frame
  sign('HARBORLINE', 'ARMORED TRANSPORT  ·  CASH IN TRANSIT', 14, 2.4, 18.22, 6.6, 0, Math.PI / 2);
  // the board's own light: a lit amber tube frame round it, and gooseneck floods over it washing the face
  for (const y of [5.32, 7.88]) box(signTube, 0.08, 0.08, 14.3, 18.33, y, 0);
  for (const z of [-7.12, 7.12]) box(signTube, 0.08, 2.64, 0.08, 18.33, 6.6, z);
  for (const z of [-5.5, -1.8, 1.8, 5.5]) {
    box(darkSteel, 0.9, 0.06, 0.06, 18.7, 8.15, z);
    box(darkSteel, 0.06, 0.3, 0.06, 19.12, 8.0, z);
    box(headlamp, 0.3, 0.1, 0.4, 19.12, 7.84, z);
  }
  light(0xfff0d8, 5, 7, 20.2, 6.6, -3.5);
  light(0xfff0d8, 5, 7, 20.2, 6.6, 3.5);
  for (const z of [-5, 0, 5]) {
    box(darkSteel, 0.6, 0.08, 0.08, 18.5, 5.25, z);
    box(amberLamp, 0.2, 0.1, 0.3, 18.75, 5.2, z);
  }
  box(navy, 2.2, 0.25, 6, 19.1, 3.45, 0);
  box(amber, 0.06, 0.25, 6, 20.22, 3.45, 0);
  for (const z of [-2.9, 2.9]) box(darkSteel, 2.2, 0.1, 0.1, 19.1, 3.62, z);
  frame(darkSteel, false, -1.86, 1.86, 17.86);
  box(opal, 1.6, 0.03, 0.3, 19.1, 3.31, 0);
  light(0xfff0d0, 6, 9, 19.6, 3.0, 0);
  // the lobby's windows either side: thick glass behind steel bars
  for (const z of [-6.5, 6.5]) {
    box(lobbyGlass, 0.06, 2.0, 4, 18.04, 1.8, z);
    box(darkSteel, 0.2, 0.14, 4.3, 18.1, 2.85, z);
    box(darkSteel, 0.2, 0.14, 4.3, 18.1, 0.75, z);
    for (let i = 0; i < 9; i++) box(steel, 0.05, 2.0, 0.05, 18.22, 1.8, z - 2 + i * 0.5);
  }
  for (const [z, t] of [[-6.5, 'DISPATCH'], [6.5, 'HARBORLINE']] as const) {
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.clearRect(0, 0, 512, h);
      ctx.fillStyle = '#ffc46a';
      ctx.font = `bold ${Math.round(h * 0.6)}px Arial Black, Arial`;
      ctx.textAlign = 'center';
      ctx.fillText(t, 256, h * 0.74, 480);
    }, 3.9, 0.75, 18.26, 2.3, z, Math.PI / 2, true);
  }
  // anti-ram bollards along the forecourt, the walk to the door left clear
  for (const z of [-9, -7, -5, -3, 3, 5, 7, 9]) {
    cyl(amber, 0.16, 1.0, 21.5, 0.5, z, 'y', 10);
    box(black, 0.34, 0.06, 0.34, 21.5, 0.85, z);
  }
  decal('NO PARKING', '#e0b429', 4, 1, 24.5, -6, Math.PI / 2, 'bold 120px Arial');

  /* ---------------- the loading dock (south, onto the yard) ---------------- */
  // a truck-sized opening (6 x 4 m, data/armoredDepot.ts doorSizes): the roll-up door rolled up into its hood,
  // hazard-striped jambs, a dock shelter's rubber curtains, truck-height bumpers, a dock lamp and the DOCK board
  const DW = 3;
  const DH = 4;
  box(darkSteel, 6.7, 0.5, 0.6, 0, 4.3, 12.5);
  box(amber, 6.7, 0.08, 0.02, 0, 4.12, 12.81);
  for (const x of [-DW - 0.15, DW + 0.15]) {
    box(darkSteel, 0.3, DH + 0.1, 0.4, x, (DH + 0.1) / 2, 12.25);
    jambStripes(10, 3.7, x, 1.95, 12.47, 0.3, 0.04);
    box(darkSteel, 0.12, DH - 0.2, 0.12, x - Math.sign(x) * 0.2, DH / 2, 12.08);
  }
  for (let i = 0; i < 5; i++) box(i % 2 ? steel : std(0x8d969a, 0.5, 0.5), 5.9, 0.1, 0.05, 0, DH - 0.06 - i * 0.1, 12.12);
  box(darkSteel, 5.9, 0.08, 0.08, 0, DH - 0.54, 12.14);
  for (const x of [-DW - 0.55, DW + 0.55]) box(rubber, 0.45, 4.05, 0.35, x, 2.03, 12.3);
  box(navy, 7.6, 0.18, 2.4, 0, 4.85, 13.25);
  box(amber, 7.6, 0.18, 0.05, 0, 4.85, 14.46);
  for (const x of [-3.7, 3.7]) box(darkSteel, 0.08, 0.08, 2.4, x, 5.0, 13.25);
  box(amberLamp, 0.5, 0.18, 0.25, 0, 4.68, 13.8);
  light(0xffe0b0, 7, 11, 0, 4.3, 13.8);
  sign('DOCK 1', 'ARMORED VEHICLES ONLY  ·  ENGINE OFF', 4.6, 1.1, 0, 5.8, 12.22, 0);
  floorStripes(12, 6.4, 0, 12.6, 0.5);
  // the company's name painted big across the yard face, either side of the dock
  for (const x of [-10.5, 10.5]) {
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.clearRect(0, 0, 512, h);
      ctx.fillStyle = '#1e2c44';
      ctx.font = `bold ${Math.round(h * 0.7)}px Arial Black, Arial`;
      ctx.textAlign = 'center';
      ctx.fillText(x < 0 ? 'HARBORLINE' : 'ARMORED TRANSPORT', 256, h * 0.78, 500);
    }, 10, 1.4, x, 2.4, 12.34, 0, true);
  }
  // the van spot in front of the dock: a painted box and stencil
  for (const x of [-1.9, 1.9]) box(hazard[0], 0.16, 0.012, 7, x, 0.08, 21.5);
  for (const z of [18, 25]) box(hazard[0], 3.96, 0.012, 0.16, 0, 0.08, z);
  for (let i = 0; i < 5; i++) {
    const h = box(hazard[0], 0.14, 0.012, 1.6, -1.3 + i * 0.65, 0.08, 24);
    h.rotation.y = 0.7;
  }
  decal('VAN LOADING', '#e0b429', 3.4, 0.7, 0, 19.2, Math.PI, 'bold 80px Arial');
  decal('KEEP CLEAR', '#e0b429', 3.4, 0.6, 0, 21.2, Math.PI, 'bold 80px Arial');
  // the dock leveller: a raised steel lip on a concrete edge, its hazard-painted nose and hinge, chequer plate
  // across the threshold, and big rubber bumpers at truck-bumper height either side
  box(concrete, 6.6, 0.14, 0.6, 0, 0.07, 12.3);
  for (let i = 0; i < 14; i++) box(hazard[i % 2], 0.47, 0.16, 0.03, -3.06 + i * 0.47, 0.08, 13.67);
  box(steel, 5.8, 0.1, 1.5, 0, 0.12, 12.9);
  for (let i = 0; i < 12; i++) box(hazard[i % 2], 0.48, 0.16, 0.16, -2.64 + i * 0.48, 0.16, 13.66);
  cyl(darkSteel, 0.06, 5.8, 0, 0.14, 12.15, 'x', 8);
  for (let i = 0; i < 8; i++) box(darkSteel, 5.7, 0.012, 0.04, 0, 0.175, 12.3 + i * 0.18);
  for (const x of [-DW - 0.1, DW + 0.1]) {
    box(rubber, 0.5, 0.55, 0.35, x, 0.95, 12.45);
    box(darkSteel, 0.6, 0.65, 0.06, x, 0.95, 12.26);
  }

  /* ---------------- the yard: fence, gate, guard tower, trucks ---------------- */
  // chain-link panels on the fence lines, posts every ~2.3 m, two strands of barbed wire along the top
  for (const [x0, z0, x1, z1] of [[-22, 37.5, -3.5, 37.5], [3.5, 37.5, 22, 37.5], [-22, 12, -22, 37.5], [22, 12, 22, 37.5],
    [-22, 12, -18.2, 12], [18.2, 12, 22, 12]] as const) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const alongX = z0 === z1;
    box(mesh, alongX ? len : 0.03, 2.0, alongX ? 0.03 : len, (x0 + x1) / 2, 1.1, (z0 + z1) / 2);
    const n = Math.max(1, Math.round(len / 2.3));
    for (let i = 0; i <= n; i++) box(steel, 0.08, 2.75, 0.08, x0 + ((x1 - x0) * i) / n, 1.375, z0 + ((z1 - z0) * i) / n);
    for (const dy of [2.35, 2.55, 2.72]) box(darkSteel, alongX ? len : 0.02, 0.02, alongX ? 0.02 : len, (x0 + x1) / 2, dy, (z0 + z1) / 2);
    box(steel, alongX ? len : 0.05, 0.05, alongX ? 0.05 : len, (x0 + x1) / 2, 2.12, (z0 + z1) / 2);
  }
  // the gate: heavy posts with beacons, a lit board across the top, the sliding gate run back along the fence
  for (const x of [-3.6, 3.6]) {
    box(darkSteel, 0.35, 4.8, 0.35, x, 2.4, 37.5);
    box(beacon, 0.22, 0.22, 0.22, x, 4.95, 37.5);
  }
  box(darkSteel, 7.5, 0.3, 0.3, 0, 4.6, 37.5);
  sign('HARBORLINE', 'DEPOT GATE  ·  STOP  ·  SHOW PASS', 5.6, 1.0, 0, 3.9, 37.62, 0);
  sign('HARBORLINE', 'DEPOT GATE  ·  DRIVE SLOW', 5.6, 1.0, 0, 3.9, 37.38, Math.PI);
  box(steel, 7, 0.1, 0.1, 7.3, 2.1, 37.85);
  box(steel, 7, 0.1, 0.1, 7.3, 0.25, 37.85);
  box(mesh, 7, 1.85, 0.03, 7.3, 1.17, 37.85);
  for (let i = 0; i <= 5; i++) {
    box(steel, 0.08, 1.95, 0.08, 3.8 + i * 1.4, 1.17, 37.85);
    cyl(rubber, 0.12, 0.08, 3.8 + i * 1.4, 0.12, 37.85, 'z', 10);
  }
  box(hazard[0], 7, 0.14, 0.04, 7.3, 1.17, 37.88);
  box(navy, 0.6, 1.1, 0.6, -4.3, 0.55, 37.0);
  const boom = new THREE.Group();
  boom.position.set(-4.3, 1.15, 37.0);
  boom.rotation.z = 1.25;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.1), i % 2 ? white : std(0xc8281e, 0.6));
    seg.position.x = 0.55 + i * 1.1;
    boom.add(seg);
  }
  group.add(boom);
  floorStripes(12, 7, 0, 36.8, 0.4);
  decal('STOP', '#f1efe8', 2.4, 0.8, 0, 35.6, Math.PI, 'bold 110px Arial');
  // the guard tower: a cabin with windows on its deck, a roof, a searchlight, braces and a ladder
  const TX = 18.5;
  const TZ = 31.5;
  for (const [x, z] of [[16.8, 29.8], [20.2, 29.8], [16.8, 33.2], [20.2, 33.2]] as const) {
    const brace = box(steel, 0.06, 4.2, 0.06, x + (x < TX ? 0.8 : -0.8), 1.9, z);
    brace.rotation.z = x < TX ? 0.4 : -0.4;
  }
  for (const [w, d, x, z] of [[4, 0.1, TX, 29.55], [4, 0.1, TX, 33.45], [0.1, 3.9, 16.55, TZ], [0.1, 3.9, 20.45, TZ]] as const) {
    box(navy, w, 0.9, d, x, 4.45, z);
    box(glassDark, w > d ? w - 0.3 : d + 0.02, 0.85, w > d ? d + 0.02 : d - 0.3, x, 5.33, z);
  }
  for (const [x, z] of [[16.6, 29.6], [20.4, 29.6], [16.6, 33.4], [20.4, 33.4]] as const) box(darkSteel, 0.12, 2.1, 0.12, x, 5.05, z);
  box(navy, 4.6, 0.2, 4.6, TX, 6.2, TZ);
  const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(3.3, 1.2, 4), navy);
  towerRoof.position.set(TX, 6.9, TZ);
  towerRoof.rotation.y = Math.PI / 4;
  group.add(towerRoof);
  box(beacon, 0.25, 0.25, 0.25, TX, 7.6, TZ);
  box(amber, 4.62, 0.12, 4.62, TX, 6.06, TZ);
  const searchlight = new THREE.Group();
  searchlight.position.set(TX - 1.4, 6.6, TZ + 1.6);
  searchlight.rotation.y = Math.PI * 0.85;
  searchlight.rotation.x = 0.25;
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.6, 14), darkSteel);
  can.rotation.x = Math.PI / 2;
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.26, 14), headlamp);
  lens.position.z = 0.31;
  searchlight.add(can, lens);
  group.add(searchlight);
  box(darkSteel, 0.1, 0.35, 0.1, TX - 1.4, 6.4, TZ + 1.6);
  for (const dz of [-0.25, 0.25]) box(steel, 0.05, 4.1, 0.05, 20.6, 2.05, TZ + dz);
  for (let i = 0; i < 12; i++) box(steel, 0.05, 0.04, 0.55, 20.6, 0.3 + i * 0.33, TZ);
  light(0xfff0d0, 4, 8, TX, 5.6, TZ);
  // the yard trucks, painted bays round them, wheel chocks
  truck(-13, 23);
  truck(-8, 23);
  for (const x of [-15.5, -10.5, -5.5]) box(white, 0.12, 0.012, 8, x, 0.08, 23);
  decal('BAY 2', '#f1efe8', 2, 0.6, -13, 28.2, Math.PI);
  decal('BAY 3', '#f1efe8', 2, 0.6, -8, 28.2, Math.PI);
  for (const x of [-13, -8]) for (const s of [-1, 1]) box(hazard[0], 0.25, 0.18, 0.3, x + s * 1.22, 0.09, 25.75);
  // the dumpster by the dock: a lid, ribs and wheels
  box(std(0x2d5a76, 0.6, 0.2), 3.3, 0.1, 1.7, 8, 1.56, 13.2);
  for (const x of [6.8, 8, 9.2]) box(std(0x2d5a76, 0.6, 0.2), 0.1, 1.3, 1.65, x, 0.8, 13.2);
  for (const x of [6.7, 9.3]) for (const z of [12.6, 13.8]) box(black, 0.2, 0.16, 0.16, x, 0.08, z);
  // wall packs along the yard face, and the tower's floodlight on the trucks
  for (const x of [-12, 9]) {
    box(darkSteel, 0.7, 0.4, 0.35, x, 5.6, 12.3);
    box(tubeGlow, 0.5, 0.06, 0.2, x, 5.38, 12.38);
    light(0xf4f8ff, 9, 15, x, 5.2, 13.2);
  }
  light(0xfff0d0, 8, 16, -10.5, 6, 27);
  for (const z of [-9.5, 9.5]) {
    box(darkSteel, 0.35, 0.4, 0.7, 18.3, 3.6, z);
    box(tubeGlow, 0.06, 0.2, 0.5, 18.48, 3.42, z);
    light(0xf4f8ff, 6, 12, 19.3, 3.2, z);
  }
  // a pole lamp over the yard
  box(darkSteel, 0.2, 7, 0.2, -20.8, 3.5, 30);
  box(darkSteel, 1.6, 0.12, 0.12, -20.1, 6.95, 30);
  box(tubeGlow, 0.9, 0.12, 0.4, -19.6, 6.85, 30);
  light(0xf4f8ff, 8, 16, -19.6, 6.4, 30);

  /* ---------------- the side door (west): the staff entrance off the alley ---------------- */
  frame(darkSteel, false, -1.86, 1.86, -17.86);
  for (const z of [-1.86, 1.86]) jambStripes(8, 2.8, -18.12, 1.5, z, 0.04, 0.14);
  reader(-18.25, 1.4, -2.4, -1, 0);
  // the steel door, held open inward against the corridor wall
  const leaf = box(std(0x56606a, 0.5, 0.5), 0.07, 2.9, 1.7, -17.2, 1.45, 1.0);
  leaf.rotation.y = -1.1;
  box(steel, 0.12, 0.05, 0.3, -17.0, 1.2, 0.6);
  placard('STAFF ENTRANCE', 'KEYCARD ONLY  ·  NO TAILGATING', 3, -18.24, 3.7, 0, -Math.PI / 2);
  box(darkSteel, 0.5, 0.1, 1.2, -18.45, 3.25, 0);
  box(amberLamp, 0.3, 0.08, 0.5, -18.6, 3.17, 0);
  light(0xffe0b0, 3, 7, -19, 3, 0);

  /* ---------------- the fire stair (north) and the roof ---------------- */
  for (const [x, top] of [[4.2, 4.25], [-14.3, 8.65]] as const) box(steel, 0.18, top, 0.18, x, top / 2, -12.4);
  for (const [y, x] of [[1.6, -3], [3.9, 2], [6.2, -6], [8.3, -10]] as const) box(steel, 8, 0.14, 0.14, x, y, -16.75);
  placard('FIRE STAIR', 'ROOF ACCESS  ·  KEEP CLEAR', 2.6, -16, 2.4, -12.24, Math.PI, '#20282a');
  light(0xffe0b0, 3, 7, 2.5, 6.4, -17);
  // the hatch over the security room: a hazard kerb, a raised lid, a beacon and a sign
  const HX = 14;
  const HZ = -8;
  for (const [w, d, x, z] of [[2.7, 0.2, HX, HZ - 1.35], [2.7, 0.2, HX, HZ + 1.35], [0.2, 2.7, HX - 1.35, HZ], [0.2, 2.7, HX + 1.35, HZ]] as const) {
    for (let i = 0; i < 6; i++) box(hazard[i % 2], w > d ? w / 6 : d, 0.6, w > d ? d : d / 6, w > d ? x - w / 2 + w / 12 + (i * w) / 6 : x, 9.3, w > d ? z : z - d / 2 + d / 12 + (i * d) / 6);
  }
  const lid = box(std(0xaab3b6, 0.45, 0.4), 2.4, 2.3, 0.1, HX, 10.75, HZ - 1.5);
  for (let i = 0; i < 6; i++) box(hazard[i % 2], 0.4, 0.12, 0.12, HX - 1 + i * 0.4, 9.66, HZ - 1.4);
  lid.rotation.x = 0.25;
  box(black, 2.3, 0.02, 2.3, HX, 8.66, HZ);
  cyl(darkSteel, 0.07, 2.4, HX, 9.62, HZ - 1.4, 'x', 10);
  // roof plant around the hatch: a duct run and a vent stack
  box(std(0xb8bcbc, 0.5, 0.4), 6, 0.5, 0.6, 7, 9.25, -10.5);
  cyl(std(0xb8bcbc, 0.5, 0.4), 0.3, 1.4, 9.5, 9.7, -5.5, 'y', 12);
  box(darkSteel, 0.8, 0.12, 0.8, 9.5, 10.45, -5.5);
  box(beacon, 0.3, 0.3, 0.3, HX + 1.6, 9.6, HZ - 2);
  for (const dx of [-1, 1]) box(steel, 0.1, 1.6, 0.1, HX + dx, 9.8, HZ + 1.6);
  sign('ROOF HATCH', 'SECURITY BELOW  ·  ALARMED', 2.6, 1.0, HX, 10.9, HZ + 1.62, 0);
  // the dispatch radio mast: a lattice tower with a red beacon on top
  const MX = -14;
  const MZ = 8;
  for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) box(steel, 0.06, 7, 0.06, MX + dx, 12.5, MZ + dz);
  for (let i = 0; i < 10; i++) {
    const y = 9.3 + i * 0.7;
    for (const s of [-0.3, 0.3]) {
      box(steel, 0.6, 0.04, 0.04, MX, y, MZ + s);
      box(steel, 0.04, 0.04, 0.6, MX + s, y, MZ);
    }
  }
  box(steel, 0.05, 2, 0.05, MX, 17, MZ);
  box(beacon, 0.25, 0.25, 0.25, MX, 18.1, MZ);
  box(darkSteel, 1.2, 0.6, 0.12, MX, 15.2, MZ - 0.35);
  for (const [w, d, x, z] of [[36, 0.5, 0, 11.85], [0.5, 24, 17.85, 0], [0.5, 24, -17.85, 0], [30, 0.5, 3, -11.85], [3.4, 0.5, -16.3, -11.85]] as const) box(concrete, w, 0.08, d, x, 9.74, z);
  for (const [x, z] of [[4, 6], [-3, 8], [10, 2]] as const) {
    box(std(0xb8bcbc, 0.5, 0.4), 1.2, 0.7, 1.2, x, 9.35, z);
    box(darkSteel, 1.3, 0.08, 1.3, x, 9.74, z);
  }
  for (let i = 0; i < 4; i++) box(std(0x5a5f62, 0.6), 0.25, 0.25, 0.25, -6 + i * 3, 9.12, -9);
  box(std(0x5a5f62, 0.6), 9.5, 0.1, 0.1, -1.5, 9.25, -9);
  // skylights over the truck bay: wired glass on a kerb, the bay's tubes glowing through at night
  const skyGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0x5d7480), emissive: 0xe8f0ff, roughness: 0.15, metalness: 0.3 }), 'emissiveIntensity', 0.02, 0.8);
  for (const x of [-4, 2, 8]) {
    box(skyGlass, 2.7, 0.06, 1.3, x, 9.63, 2.5);
    for (let i = 0; i < 4; i++) box(darkSteel, 0.05, 0.08, 1.4, x - 1.05 + i * 0.7, 9.66, 2.5);
    box(darkSteel, 3.04, 0.06, 0.08, x, 9.62, 1.72);
    box(darkSteel, 3.04, 0.06, 0.08, x, 9.62, 3.28);
  }
  // the water tank: hoops round it, a gauge and a ladder
  for (const y of [9.4, 10.3, 11.0]) box(darkSteel, 2.46, 0.08, 2.46, -14.5, y, -3);
  for (let i = 0; i < 6; i++) box(steel, 0.5, 0.04, 0.04, -14.5, 9.3 + i * 0.35, -1.74);
  for (const dx of [-0.25, 0.25]) box(steel, 0.04, 2.3, 0.04, -14.5 + dx, 10.15, -1.74);
  // a paver walk across the roof from the fire stair to the hatch, so the route reads
  const paver = std(0xa7a59c, 0.9);
  for (let z = -11.3; z <= -10.4; z += 0.9) for (let x = -12.9; x <= -0.5; x += 1) box(paver, 0.9, 0.03, 0.8, x, 9.015, z);
  for (let z = -10.5; z <= -5.6; z += 1) box(paver, 0.9, 0.03, 0.9, 11, 9.015, z);
  // where the fire stair's walk meets the roof: a hazard-nosed threshold plate, gate posts with lamps either
  // side of the parapet gap, and the walk's grating
  box(steel, 2.6, 0.04, 0.7, -13.3, 9.02, -12);
  for (let i = 0; i < 8; i++) box(hazard[i % 2], 0.325, 0.045, 0.12, -14.44 + i * 0.325, 9.045, -12.3);
  for (const x of [-14.75, -11.85]) {
    box(amber, 0.22, 1.3, 0.22, x, 9.65, -12);
    box(amberLamp, 0.26, 0.12, 0.26, x, 10.36, -12);
  }
  for (let i = 0; i < 12; i++) box(darkSteel, 2.5, 0.01, 0.05, -13.3, 9.005, -19.6 + i * 0.6);
  placard('ROOF', 'FIRE STAIR  ·  KEEP CLEAR', 1.6, -16.3, 9.35, -12.06, Math.PI, '#20282a');
  for (const x of [4, 8]) {
    cyl(black, 0.5, 0.06, x, 10.13, -7, 'y', 16);
    for (let i = 0; i < 5; i++) box(steel, 1.5, 0.04, 0.04, x, 9.25 + i * 0.16, -6.28);
  }
  box(std(0x5a5f62, 0.6), 2.4, 0.2, 0.2, 6, 9.3, -7);
  // the plant units: fan tops and grilles
  for (const [x, z] of [[0, -2], [-8, 6]] as const) {
    cyl(black, 0.7, 0.08, x, 10.45, z, 'y', 20);
    for (let i = 0; i < 6; i++) box(steel, 2.4, 0.05, 0.05, x, 9.6 + i * 0.13, z + 1.02);
  }

  /* ---------------- inside: the dispatch lobby ---------------- */
  box(std(0xb8b2a2, 0.85), 5.6, 0.02, 23.2, 15, 0.06, 0);
  for (let i = 0; i < 8; i++) box(std(0x9a9484, 0.85), 5.6, 0.025, 0.04, 15, 0.065, -10.5 + i * 3);
  // the dispatch window: bullet-resistant glass over the counter, a steel deal tray, a speaker grille
  box(bulkGlass, 0.06, 1.8, 6, 12.05, 2.1, 0);
  box(darkSteel, 0.3, 0.16, 6.2, 12, 3.06, 0);
  for (const z of [-3, -1, 1, 3]) box(darkSteel, 0.12, 1.9, 0.1, 12.05, 2.1, z);
  box(darkSteel, 0.9, 0.3, 0.8, 12.3, 1.0, 0);
  box(steel, 0.7, 0.06, 0.6, 12.6, 1.18, 0);
  box(black, 0.06, 0.12, 0.7, 12.75, 1.0, 0);
  cyl(steel, 0.16, 0.04, 12.1, 1.65, 0.9, 'x', 14);
  for (let i = 0; i < 4; i++) box(black, 0.05, 0.02, 0.22, 12.13, 1.59 + i * 0.04, 0.9);
  box(black, 0.04, 0.2, 0.3, 12.22, 1.6, -0.9);
  sign('DISPATCH', 'PICKUPS  ·  DROPS  ·  ROUTE SHEETS', 5, 1.0, 12.2, 3.65, 0, Math.PI / 2);
  // behind the window: the dispatcher's radio set and a route board
  box(black, 0.6, 0.35, 0.5, 10, 0.98, 3);
  box(std(0x2a3a2a, 0.5), 0.5, 0.25, 0.02, 10.3, 1.0, 2.73);
  box(white, 0.04, 1.6, 2.6, 11.83, 2.0, 7);
  for (let i = 0; i < 6; i++) box(std([0xd9475f, 0x2f6fb4, 0xe3a72d][i % 3], 0.8), 0.02, 0.14, 0.4 + (i % 3) * 0.3, 11.8, 2.5 - i * 0.2, 6.6 + (i % 2) * 0.4);
  // the waiting side: chairs along the wall, a route map, the planter's shrub
  for (let i = 0; i < 3; i++) {
    box(std(0x6b5a48, 0.7), 0.6, 0.08, 0.55, 16.9, 0.48, -6.5 + i * 0.8);
    box(std(0x6b5a48, 0.7), 0.08, 0.6, 0.55, 17.25, 0.8, -6.5 + i * 0.8);
  }
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#e8e2cc';
    ctx.fillRect(0, 0, 512, h);
    ctx.strokeStyle = '#2f6fb4';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(30, h * 0.8);
    ctx.lineTo(160, h * 0.45);
    ctx.lineTo(300, h * 0.55);
    ctx.lineTo(470, h * 0.2);
    ctx.stroke();
    ctx.fillStyle = '#d99a2b';
    for (const [x, y] of [[30, 0.8], [160, 0.45], [300, 0.55], [470, 0.2]] as const) ctx.fillRect(x - 12, h * y - 12, 24, 24);
    ctx.fillStyle = '#1e2c44';
    ctx.font = 'bold 34px Arial';
    ctx.fillText('HARBORLINE ROUTES', 24, 40);
  }, 3, 1.6, 17.6, 2.2, 3.5, -Math.PI / 2);
  for (const z of [-4, 4]) box(opal, 1.6, 0.03, 0.2, 15, 4.2, z);
  cyl(new THREE.MeshStandardMaterial({ color: 0x8cc4e8, roughness: 0.1, transparent: true, opacity: 0.6 }), 0.17, 0.45, 16.9, 1.3, -10.8, 'y', 12);
  light(0xfff6e0, 6, 9, 15, 3.6, 0);
  // the keycard door from the lobby into the truck bay
  frame(darkSteel, false, -10.3, -7.9, 12, 0, 0.4);
  reader(12.22, 1.4, -7.45, 1, 0);
  placard('STAFF ONLY', 'KEYCARD  ·  TRUCK BAY', 2.2, 12.22, 3.45, -5.2, Math.PI / 2);

  /* ---------------- the truck bay ---------------- */
  // sealed concrete floor with painted lanes, a hazard edge round the stair foot, the company's amber dado
  box(std(0x6c6e68, 0.8), 18.6, 0.02, 23.2, 2.5, 0.06, 0);
  for (const x of [-1.9, 1.9]) box(hazard[0], 0.14, 0.012, 11, x, 0.08, 6);
  for (const x of [1.4, 4.6]) box(white, 0.12, 0.012, 8, x, 0.08, -2);
  decal('BAY 1', '#e0b429', 2.2, 0.7, 3, 2.5, Math.PI);
  decal('BAY 4', '#e0b429', 2.2, 0.7, 8.5, 3.0, Math.PI);
  floorStripes(8, 3, -4.5, -10.2, 2.6);
  box(amber, 18.6, 0.3, 0.03, 2.5, 1.0, -11.62);
  for (const [x0, x1] of [[-6.8, -3.15], [3.15, 11.8]] as const) box(amber, x1 - x0, 0.3, 0.03, (x0 + x1) / 2, 1.0, 11.62);
  truck(3, -2);
  truck(8.5, -1.3);
  for (const x of [7, 10]) box(white, 0.12, 0.012, 8, x, 0.08, -1.3);
  // the bay stair: steel stringers
  const stairLen = Math.hypot(12, UPPER_Y);
  for (const dz of [-1.28, 1.28]) {
    const stringer = box(darkSteel, stairLen, 0.4, 0.12, 3, UPPER_Y / 2, -10.2 + dz);
    stringer.rotation.z = Math.atan2(UPPER_Y, 12);
  }
  // cash cages: mesh walls round the cage boxes, bagged cash and coin showing through
  const cage = (cx: number, cz: number, w: number, d: number) => {
    for (const s of [-1, 1]) {
      box(mesh, w + 0.06, 2.2, 0.03, cx, 1.1, cz + s * (d / 2 + 0.03));
      box(mesh, 0.03, 2.2, d + 0.06, cx + s * (w / 2 + 0.03), 1.1, cz);
    }
    for (const [x, z] of [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2]]) box(steel, 0.08, 2.3, 0.08, x, 1.15, z);
    box(steel, w + 0.1, 0.06, d + 0.1, cx, 2.22, cz);
    const along = w > d;
    const n = Math.max(2, Math.floor((along ? w : d) / 0.55));
    for (let i = 0; i < n; i++) {
      const t = -(along ? w : d) / 2 + 0.3 + (i * ((along ? w : d) - 0.6)) / Math.max(1, n - 1);
      for (let row = 0; row < 2; row++) {
        sack(row ? canvasBag : coinBag, cx + (along ? t : (row - 0.5) * 0.45), 0.02 + row * 0.02, cz + (along ? (row - 0.5) * 0.45 : t), 0.95);
      }
      sack(canvasBag, cx + (along ? t : 0), 0.62, cz + (along ? 0 : t), 0.85);
    }
  };
  cage(8.5, 5, 1.2, 3);
  cage(-4.5, 7.5, 3, 1.2);
  cage(7, 9.8, 3, 1.2);
  placard('CAGE A', 'SEALED BAGS ONLY', 1.8, 9.14, 2.6, 5, Math.PI / 2);
  for (const [x, z] of [[0.5, -7.8], [6, -7.8]] as const) {
    box(std(0x9a7a52, 0.9), 1.3, 0.14, 1.1, x, 0.07, z);
    for (let i = 0; i < 4; i++) sack(canvasBag, x - 0.3 + (i % 2) * 0.6, 1.1, z - 0.22 + Math.floor(i / 2) * 0.44, 0.85);
  }
  box(std(0x9a7a52, 0.9), 1.3, 0.14, 1.3, 10.6, 0.07, 8.6);
  // the jersey barriers between the trucks and the stair: hazard bands, a stencil, a lifting eye; and two
  // pallet stacks mid-floor, strapped strongboxes on one, sealed cash boxes on the other
  for (const x of [2.1, 3.3, 4.5]) {
    for (const zf of [-8.31, -7.69]) {
      box(hazard[0], 1.08, 0.12, 0.02, x, 0.75, zf);
      box(hazard[1], 1.08, 0.06, 0.02, x, 0.64, zf);
    }
    box(darkSteel, 0.3, 0.06, 0.1, x, 0.93, -8);
  }
  for (const [x, z, h] of [[-1.8, -3.6, 1.0], [-1.8, -2.1, 1.3], [5.75, -1.5, 1.2], [5.6, 4.0, 1.0]] as const) {
    box(std(0x7a5f3e, 0.9), 1.34, 0.14, 1.14, x, 0.07, z);
    for (const dx of [-0.35, 0.35]) box(hazard[0], 0.08, h + 0.02, 1.14, x + dx, h / 2, z);
    box(darkSteel, 0.02, 0.36, 0.9, x + 0.66, h * 0.6, z);
  }
  for (let i = 0; i < 2; i++) sack(canvasBag, -2.05 + i * 0.5, 1.0, -3.6, 0.85);
  // a pallet of strongboxes, the bench's bag scale
  box(std(0x9a7a52, 0.9), 1.6, 0.14, 1.2, 5, 1.17, 8.5);
  for (let i = 0; i < 4; i++) box(darkSteel, 0.6, 0.4, 0.45, 4.6 + (i % 2) * 0.75, 1.44, 8.25 + Math.floor(i / 2) * 0.55);
  box(steel, 0.5, 0.1, 0.5, -1.4, 0.96, 1.5);
  box(canvasBag, 0.45, 0.35, 0.35, -0.4, 1.08, 1.5);
  // the bay's lights: tube fittings in rows, a red beacon by the dock
  for (const x of [-3, 3, 9]) for (const z of [-6, 1, 7]) {
    box(darkSteel, 0.24, 0.08, 2.4, x, 8.4, z);
    box(tubeGlow, 0.14, 0.04, 2.2, x, 8.34, z);
  }
  for (const [x, z] of [[-1, -3], [6, 4]] as const) light(0xf4f8ff, 20, 18, x, 7.6, z);
  box(beacon, 0.3, 0.3, 0.3, 3.9, 3.4, 11.4);
  box(darkSteel, 0.36, 0.1, 0.36, 3.9, 3.2, 11.45);
  box(darkSteel, 0.1, 0.1, 0.25, 3.9, 3.2, 11.6);
  // the LOAD BAY board hangs from the catwalk's edge over the dock, on two straps
  placard('LOAD BAY', 'NO UNAUTHORIZED PERSONNEL', 3, 0, 3.85, 8.95, Math.PI, '#20282a');
  for (const x of [-1.2, 1.2]) box(darkSteel, 0.05, 0.2, 0.05, x, 4.18, 8.98);
  // the staff keycard door from the bay into the corridor
  frame(darkSteel, false, -1.2, 1.2, -7, 0, 0.45);
  reader(-6.73, 1.4, 1.6, 1, 0);
  placard('VAULT CORRIDOR', 'KEYCARD  ·  TWO-PERSON RULE', 2.8, -6.8, 3.45, -3.2, Math.PI / 2);

  /* ---------------- the staff corridor, the counting room and the vault ---------------- */
  box(std(0x8a8c88, 0.8), 10.7, 0.02, 3.7, -12.3, 0.06, 0);
  box(opal, 3, 0.03, 0.2, -12, 4.2, 0);
  light(0xf4f8ff, 4, 7, -12, 3.6, 0);
  // the counting room: money counters and banded cash on the bench, bags by the cart, a plate over the door
  box(navy, 10.7, 0.02, 9.6, -12.3, 0.06, -6.8);
  for (const dx of [-1.6, 0, 1.6]) {
    box(black, 0.55, 0.3, 0.45, -12.5 + dx, 1.15, -10.8);
    box(readerGlow, 0.25, 0.06, 0.02, -12.5 + dx, 1.22, -10.57);
  }
  for (let i = 0; i < 6; i++) for (let k = 0; k < 1 + (i % 3); k++) brick(-15.5, 0.9 + k * 0.1, -7.6 + i * 0.4, false);
  box(std(0xcfc8b0, 0.7), 0.6, 0.02, 0.8, -15.5, 0.91, -5.6);
  for (let i = 0; i < 4; i++) sack(canvasBag, -9.72 + (i % 2) * 0.44, 1.1, -7.25 + Math.floor(i / 2) * 0.5, 0.9);
  for (let i = 0; i < 4; i++) brick(-13.7 + i * 0.4, 1.0, -10.8);
  for (const [x, z] of [[-9.9, -7.55], [-9.1, -7.55], [-9.9, -6.45], [-9.1, -6.45]] as const) cyl(rubber, 0.1, 0.06, x, 0.1, z, 'x', 10);
  box(steel, 0.05, 0.6, 1.2, -10.0, 1.4, -7);
  cyl(white, 0.3, 0.05, -12.5, 3.2, -11.58, 'z', 20);
  box(black, 0.03, 0.22, 0.02, -12.5, 3.28, -11.55);
  const hand = box(black, 0.025, 0.16, 0.02, -12.44, 3.17, -11.55);
  hand.rotation.z = -2.1;
  placard('COUNT RULES', 'TWO STAFF  ·  NO BAGS  ·  NO PHONES', 2.8, -17.58, 2.4, -7, Math.PI / 2, '#20282a');
  box(std(0x5a6a7a, 0.5, 0.3), 0.6, 0.5, 0.6, -15.5, 1.15, -5.45);
  // the banding table: a strapping machine, stacks of strapped bricks and a cash tray; the shelving of cassette
  // bins on the east wall; a pallet of coin bags by the door
  box(std(0xd8d2c0, 0.6), 0.6, 0.35, 0.5, -13.3, 1.08, -6.6);
  box(black, 0.4, 0.05, 0.3, -13.3, 1.27, -6.6);
  box(amberLamp, 0.08, 0.06, 0.02, -13.1, 1.15, -6.34);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2 + (i % 2); k++) brick(-12.4 + i * 0.4, 0.9 + k * 0.1, -6.8, false);
  box(std(0x3b4246, 0.5), 0.6, 0.06, 0.4, -11.6, 0.93, -6.4);
  for (let i = 0; i < 4; i++) brick(-11.75 + (i % 2) * 0.3, 0.96, -6.5 + Math.floor(i / 2) * 0.2);
  for (let row = 0; row < 4; row++) {
    box(steel, 0.62, 0.04, 3.6, -7.55, 0.3 + row * 0.6, -8.8);
    for (let i = 0; i < 5; i++) {
      box(std(row % 2 ? 0x2f6fb4 : 0x8a9396, 0.6, 0.3), 0.04, 0.32, 0.55, -7.88, 0.5 + row * 0.6, -10.2 + i * 0.7);
      if (row % 2 === 0) brick(-7.6, 0.33 + row * 0.6, -10.2 + i * 0.7, true);
    }
  }
  for (let i = 0; i < 6; i++) sack(coinBag, -17 + (i % 3) * 0.4, 0.6, -3.5 + Math.floor(i / 3) * 0.5, 0.85);
  frame(darkSteel, true, -12.2, -9.8, -2, 0, 0.4);
  placard('COUNT ROOM', 'CAMERAS RECORDING', 2.2, -11, 3.45, -1.78, 0, '#20282a');
  box(opal, 2.4, 0.03, 0.2, -12.5, 4.2, -7);
  light(0xf4f8ff, 9, 9, -12.5, 3.6, -7);
  // the vault: a square blast door a foot thick, swung open into the vault on its hinge, its wheel and bolts on
  // show; a heavy frame round the opening, hazard paint, the VAULT plate
  const VA = -14;
  const VB = -11.6;
  for (const x of [VA - 0.16, VB + 0.16]) box(darkSteel, 0.34, 3.3, 0.62, x, 1.65, 2);
  box(darkSteel, VB - VA + 0.6, 0.35, 0.6, (VA + VB) / 2, 3.3, 2);
  for (let i = 0; i < 8; i++) box(hazard[i % 2], 0.04, 0.4, 0.3, VA - 0.32, 0.2 + i * 0.4, 1.75);
  // the door: a 0.8 m slab, a stepped plug on its inner face, a lighter machined edge band so its thickness shows
  // edge-on, two columns of locking bolts out of the free edge and a row out of the top, a hinge barrel
  const hinge = new THREE.Group();
  hinge.position.set(VB - 0.05, 0, 2.3);
  hinge.rotation.y = 1.35;
  const doorPart = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    hinge.add(m);
    return m;
  };
  const machined = std(0x9aa2a6, 0.35, 0.7);
  doorPart(steel, 2.4, 2.9, 0.8, -1.2, 1.5, 0.4);
  doorPart(darkSteel, 0.03, 2.9, 0.8, -2.415, 1.5, 0.4);
  doorPart(darkSteel, 2.42, 0.03, 0.82, -1.2, 2.95, 0.4);
  doorPart(darkSteel, 2.2, 0.03, 0.02, -1.2, 2.7, 0.81);
  for (let i = 0; i < 5; i++) for (const z of [0.2, 0.6]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 10), machined);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(-2.4, 0.55 + i * 0.45, z);
    hinge.add(bolt);
  }
  for (const x of [-1.9, -1.2, -0.5]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.4, 10), machined);
    bolt.position.set(x, 2.95, 0.6);
    hinge.add(bolt);
  }
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.6, 14), darkSteel);
  barrel.position.set(0.02, 1.5, 0.45);
  hinge.add(barrel);
  const wheelV = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 20), amber);
  wheelV.position.set(-1.2, 1.5, -0.04);
  hinge.add(wheelV);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.05), amber);
    spoke.position.set(-1.2, 1.5, -0.04);
    spoke.rotation.z = (i * Math.PI) / 3;
    hinge.add(spoke);
  }
  group.add(hinge);
  placard('VAULT', 'TIME LOCK  ·  AUTHORIZED ONLY', 2.6, -9.3, 3.2, 1.72, Math.PI, '#20282a');
  // inside: steel shelving of sealed cash bags and coin sacks facing the aisle, a cart of cash cassettes
  box(std(0x585c5e, 0.7), 10.7, 0.02, 9.4, -12.3, 0.06, 7);
  for (const [lx, face] of [[-16, 1], [-9.6, -1]] as const) {
    for (let row = 0; row < 4; row++) {
      box(steel, 0.95, 0.05, 5, lx, 0.33 + row * 0.6, 7);
      for (const dz of [-2.45, 2.45]) box(steel, 0.06, 2.4, 0.06, lx + face * 0.45, 1.2, 7 + dz);
      if (row % 2 === 0) {
        for (let i = 0; i < 8; i++) for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) brick(lx + face * (0.2 + j * 0.2), 0.36 + row * 0.6 + k * 0.1, 4.8 + i * 0.6, false);
      } else {
        for (let i = 0; i < 6; i++) sack(i % 3 ? canvasBag : coinBag, lx + face * 0.22, 0.36 + row * 0.6, 4.9 + i * 0.85, 0.9);
      }
    }
  }
  for (const [w, d, x, z] of [[0.05, 9.2, -17.6, 7], [0.05, 9.2, -7.24, 7]] as const) box(steel, w, 3.9, d, x, 1.95, z);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) {
    box(std(0x9aa3a6, 0.4, 0.6), 0.9, 0.5, 0.04, -16.95 + i * 0.95, 0.5 + j * 0.55, 11.6);
    box(amber, 0.08, 0.06, 0.02, -16.95 + i * 0.95, 0.5 + j * 0.55, 11.57);
  }
  // a shrink-wrapped pallet of cash by the door, ready to go out
  box(std(0x9a7a52, 0.9), 1.2, 0.14, 1.0, -12.8, 0.07, 9.6);
  for (let k = 0; k < 5; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) brick(-13.15 + i * 0.35, 0.14 + k * 0.1, 9.3 + j * 0.3, true);
  box(new THREE.MeshStandardMaterial({ color: 0xdde8ee, roughness: 0.2, transparent: true, opacity: 0.25, depthWrite: false }), 1.12, 0.52, 0.94, -12.8, 0.4, 9.6);
  box(opal, 2.4, 0.03, 0.2, -12.8, 4.2, 7);
  light(0xf4f8ff, 10, 10, -12.8, 3.6, 7);

  /* ---------------- upstairs: the security room, the supervisor, the crew floor ---------------- */
  // the monitor wall over the console: nine feeds in three rows
  const feeds = ['LOBBY', 'BAY DOOR', 'CORRIDOR', 'VAULT DOOR', 'VAULT', 'DOCK', 'GATE', 'SIDE DOOR', 'FRONT'];
  for (let n = 0; n < 9; n++) {
    const z = -9.6 + (n % 3) * 1.1;
    const y = 5.8 + Math.floor(n / 3) * 0.72;
    box(black, 0.2, 0.64, 1.0, 17.4, y, z);
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#0d1a14';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#2d4a3a';
      ctx.fillRect(40, h * 0.55, 432, h * 0.45);
      ctx.fillStyle = '#4b7a60';
      if (n === 4) for (let k = 0; k < 4; k++) ctx.fillRect(60, h * 0.25 + k * h * 0.17, 160, h * 0.1);
      else if (n === 5 || n === 6) { ctx.fillRect(120, h * 0.35, 120, h * 0.5); ctx.fillRect(280, h * 0.45, 140, h * 0.4); }
      else { ctx.fillRect(190, h * 0.2, 130, h * 0.7); ctx.fillStyle = '#9cffc2'; ctx.fillRect(330, h * 0.5, 14, 22); }
      ctx.fillStyle = '#9cffc2';
      ctx.font = 'bold 40px monospace';
      ctx.fillText(`CAM ${n + 1} ${feeds[n]}`, 16, 52);
    }, 0.9, 0.55, 17.29, y, z, -Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) box(std(0x2a2a2a, 0.5), 0.4, 0.04, 0.6, 16.1, 5.42, -9.2 + i * 1.2);
  box(std(0x3a3a3a, 0.5), 0.3, 0.12, 0.2, 15.3, 5.36, -2.2);
  box(white, 0.08, 0.12, 0.08, 14.5, 5.36, -2.1);
  box(black, 0.7, 0.3, 0.4, 14.5, 5.45, -2.3);
  for (let i = 0; i < 3; i++) box(amberLamp, 0.06, 0.06, 0.02, 14.25 + i * 0.12, 5.5, -2.09);
  box(darkSteel, 0.8, 1.0, 0.12, 13.2, 6.3, 0.78);
  for (let i = 0; i < 12; i++) box(std(0xd6a24a, 0.4, 0.6), 0.04, 0.12, 0.03, 12.95 + (i % 4) * 0.17, 6.55 - Math.floor(i / 4) * 0.25, 0.7);
  box(std(0x2f6fb4, 0.8), 0.35, 0.03, 0.25, 15.9, 5.31, -2.0);
  // the operator's chair
  box(black, 0.6, 0.12, 0.6, 15.3, 5.05, -7.4);
  box(black, 0.12, 0.7, 0.6, 14.95, 5.45, -7.4);
  box(steel, 0.08, 0.5, 0.08, 15.3, 4.75, -7.4);
  // the hatch ladder down from the roof, a tube light, the SECURITY plate on the keycard door
  for (const dx of [-0.4, 0.4]) box(steel, 0.06, 4.4, 0.06, HX + dx, 6.7, HZ - 1.2);
  for (let i = 0; i < 8; i++) box(steel, 0.8, 0.05, 0.05, HX, 4.9 + i * 0.5, HZ - 1.2);
  box(opal, 0.2, 0.03, 1.5, 15.5, 8.2, -4);
  light(0xf4f8ff, 10, 9, 15.5, 7.6, -4);
  light(0x9cffc2, 3, 4, 16.4, 6.4, -8.5);
  frame(darkSteel, false, -6.4, -4, 12.5, UPPER_Y, 0.4);
  reader(12.32, 5.9, -3.5, -1, 0);
  placard('SECURITY', 'AUTHORIZED STAFF ONLY', 2.2, 12.3, 7.75, -5.2, -Math.PI / 2, '#20282a');
  // the supervisor's office: a desk lamp, filing cabinets, a wall clock
  box(amberLamp, 0.25, 0.3, 0.25, 15.8, 5.5, 6);
  for (let i = 0; i < 2; i++) box(std(0x7d8a8c, 0.6, 0.3), 0.6, 1.3, 0.7, 17.2, 5.15, 9 + i * 0.75);
  cyl(white, 0.3, 0.05, 17.6, 7, 4, 'x', 20);
  light(0xffe8c0, 4, 8, 15, 7.4, 6);
  // the crew floor: locker doors and a bench, the break table's mugs, a notice board
  for (let i = 0; i < 8; i++) {
    box(std(0x5d6a5a, 0.6, 0.2), 0.04, 1.9, 0.7, -16.68, 5.5, -7.65 + i * 0.75);
    box(steel, 0.02, 0.12, 0.04, -16.66, 5.6, -7.45 + i * 0.75);
  }
  box(std(0x6b5a48, 0.7), 0.5, 0.45, 3, -15.6, 4.73, -5);
  for (const dx of [-0.6, 0, 0.6]) box(white, 0.1, 0.12, 0.1, -12 + dx, 5.36, 5);
  box(std(0xb08a5a, 0.9), 2.2, 1.2, 0.04, -12, 6.3, 11.6);
  for (let i = 0; i < 5; i++) box(white, 0.35, 0.45, 0.01, -12.8 + i * 0.4, 6.35, 11.57);
  box(opal, 1.6, 0.03, 0.2, -12, 8.2, -2);
  light(0xfff0d0, 6, 9, -12, 7.6, 0);
  // the second locker bank on the north wall, facing the floor, with a bench in front
  for (let i = 0; i < 6; i++) {
    box(std(0x5d6a5a, 0.6, 0.2), 0.66, 1.9, 0.04, -14.75 + i * 0.7, 5.5, -10.93);
    for (let k = 0; k < 3; k++) box(black, 0.4, 0.03, 0.02, -14.75 + i * 0.7, 6.2 + k * 0.08, -10.9);
    box(steel, 0.04, 0.12, 0.02, -14.5 + i * 0.7, 5.6, -10.9);
  }
  box(std(0x6b5a48, 0.7), 3.6, 0.08, 0.4, -12, 4.95, -10.3);
  for (const dx of [-1.5, 1.5]) box(darkSteel, 0.08, 0.45, 0.35, -12 + dx, 4.72, -10.3);
  // the break area: a lit drinks machine, a sofa under a notice board, a TV on the south wall, a coffee table
  box(warmGlow, 0.04, 1.0, 0.7, -16.63, 5.8, 1.05);
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#b03a2e';
    ctx.fillRect(0, 0, 512, h);
    ctx.fillStyle = '#f1efe8';
    ctx.font = `bold ${Math.round(h * 0.55)}px Arial Black, Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('COLD DRINKS', 256, h * 0.75, 480);
  }, 0.85, 0.22, -16.62, 6.2, 1.2, Math.PI / 2);
  box(black, 0.04, 0.3, 0.2, -16.63, 5.0, 1.5);
  box(std(0x7a4a32, 0.8), 3, 0.6, 0.25, -15.6, 5.6, 11.35);
  for (const dx of [-1.45, 1.45]) box(std(0x6a3e2a, 0.8), 0.2, 0.55, 0.9, -15.6 + dx, 5.35, 10.9);
  for (const dx of [-0.75, 0.75]) box(std(0x8a5a3e, 0.85), 1.4, 0.12, 0.7, -15.6 + dx, 5.36, 10.8);
  box(std(0x6b5a48, 0.7), 1.2, 0.06, 0.6, -15.6, 4.9, 9.6);
  for (const [dx, dz] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]] as const) box(darkSteel, 0.05, 0.4, 0.05, -15.6 + dx, 4.7, 9.6 + dz);
  box(white, 0.1, 0.12, 0.1, -15.4, 4.99, 9.6);
  box(black, 1.1, 0.75, 0.5, -10.3, 6.4, 11.3);
  box(std(0x2a5a4a, 0.3), 0.95, 0.6, 0.02, -10.3, 6.4, 11.04);
  box(darkSteel, 0.3, 0.06, 0.6, -10.3, 6.0, 11.35);
  box(darkSteel, 0.06, 0.4, 0.06, -10.3, 5.8, 11.55);
  // stacked stores by the bay rail: a crate with a stencil, a strapped steel case, a hand truck
  box(darkSteel, 1.22, 0.06, 1.22, -8.2, 5.6, -8.8);
  for (const dz of [-0.35, 0.35]) box(hazard[0], 1.24, 0.06, 0.08, -8.2, 5.0, -8.8 + dz);
  for (const dz of [-0.3, 0.3]) box(amber, 1.24, 0.82, 0.08, -8.2, 4.9, -7.4 + dz);
  for (const dx of [-0.2, 0.2]) box(steel, 0.04, 1.3, 0.04, -9.1 + dx, 5.15, -6.4);
  box(steel, 0.5, 0.04, 0.3, -9.1, 4.52, -6.3);
  // on the catwalk: equipment cases against the south wall, hazard straps and handles
  for (const [lx, h] of [[-2.5, 1.0], [2.5, 0.8], [6.2, 1.0]] as const) {
    for (const dx of [-0.4, 0.4]) box(hazard[0], 0.08, h + 0.02, 0.77, lx + dx, UPPER_Y + h / 2, 11.2);
    box(steel, 0.4, 0.05, 0.08, lx, UPPER_Y + h * 0.6, 10.8);
  }

  /* ---------------- cameras (data/armoredDepot.ts camera_* nodes) ---------------- */
  const camWhite = std(0xece8df, 0.45);
  // the ceiling each one hangs from (the upper floors' underside, the dock canopy), or 0 for a wall bracket only
  const UNDER = UPPER_Y - 0.25;
  for (const [x, y, z, yaw, ceiling] of [[17.3, 3.4, -11.3, -0.75, UNDER], [11.6, 3.2, -11.3, -0.25, UNDER], [-17.3, 3.2, -1.6, 0.5, UNDER],
    [-12.8, 3.4, 1.6, 1, UNDER], [-17.3, 3.6, 11.3, 0.75, UNDER], [4.3, 3.6, 12.4, 0, 4.76], [-3.9, 2.6, 37.3, 1, 0], [-18.4, 3.4, -2.6, -0.5, 0],
    [18.4, 3.9, -4.2, 0.5, 0]] as const) {
    if (ceiling) {
      box(darkSteel, 0.2, ceiling - y - 0.05, 0.2, x, (ceiling + y + 0.05) / 2, z);
      box(darkSteel, 0.55, 0.08, 0.55, x, ceiling - 0.04, z);
      for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] as const) box(steel, 0.06, 0.03, 0.06, x + dx, ceiling - 0.09, z + dz);
      box(darkSteel, 0.3, 0.12, 0.3, x, y + 0.12, z);
    }
    const back = new THREE.Group();
    back.position.set(x, y + 0.5, z);
    back.rotation.y = yaw * Math.PI;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.35), steel);
    arm.position.z = -0.18;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), steel);
    plate.position.z = -0.36;
    back.add(arm, plate);
    group.add(back);
    const cam = new THREE.Group();
    cam.position.set(x, y, z);
    cam.rotation.y = yaw * Math.PI;
    cam.rotation.x = -0.35;
    cam.scale.setScalar(1.35);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.8), camWhite);
    const camLens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.06), std(0x111111, 0.2));
    camLens.position.z = 0.42;
    const tally = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), led);
    tally.position.set(0.12, 0.12, 0.3);
    cam.add(body, camLens, tally);
    group.add(cam);
  }
}

const UPPER_Y = 4.5;
