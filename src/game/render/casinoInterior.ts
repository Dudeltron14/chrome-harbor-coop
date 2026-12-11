import * as THREE from 'three';
import { eraGrade, glowsAtNight } from './atmosphere';

/** Pierlight Casino & Hotel (#103) dressing, in the building's local metres (see data/casino.ts). */
export function dressCasino(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const walnut = std(0x4e3426, 0.7);
  const stone = std(0xece0cc, 0.8);
  const granite = std(0x2e2b2a, 0.45, 0.1);
  const steel = std(0x6a767c, 0.4, 0.55);
  const brass = std(0xd6a24a, 0.35, 0.65);
  const felt = std(0x1d6a45, 0.95);
  const carpet = std(0x6a1630, 0.95);
  const black = std(0x16121a, 0.5);
  const white = std(0xf4f1ea, 0.85);
  const opal = new THREE.MeshBasicMaterial({ color: 0xfff0cf });
  const led = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const readerGlow = new THREE.MeshBasicMaterial({ color: 0x46ff8c });
  const cash = std(0x6d9a5a, 0.8);
  const hazard = [std(0xe0b429, 0.6), std(0x1d1d1d, 0.6)];
  const warmGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xf1e0bd), emissive: 0xffd49a, roughness: 0.9 }), 'emissiveIntensity', 0.55, 1.2);
  const pinkNeon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff8cc4, emissive: 0xff2f8f, roughness: 0.4 }), 'emissiveIntensity', 0.7, 2.8);
  const goldNeon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffc457, roughness: 0.4 }), 'emissiveIntensity', 0.6, 2.6);
  const bulbs = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff2c4, emissive: 0xffe08a, roughness: 0.3 }), 'emissiveIntensity', 0.9, 2.4);
  const beacon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, roughness: 0.4 }), 'emissiveIntensity', 0.8, 3);
  const slotScreens = [0xff4f9a, 0x45d6ff, 0xffd23f, 0x7dff9b].map((c) =>
    glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(c), emissive: c, roughness: 0.3 }), 'emissiveIntensity', 0.9, 1.6));

  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number) => {
    const l = new THREE.PointLight(color, intensity, distance, 1.6);
    l.position.set(x, y, z);
    group.add(l);
  };
  const canvasFace = (draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(32, Math.round(512 * (h / w)));
    draw(canvas.getContext('2d')!);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
    face.position.set(x, y, z);
    face.rotation.y = yaw;
    group.add(face);
  };
  /** A plaque on a wall; yaw is the direction it faces (0 = +z) */
  const placard = (title: string, subtitle: string, width: number, x: number, y: number, z: number, yaw = 0, bg = '#2a1420') => {
    const backing = box(walnut, width, 0.62, 0.12, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, ctx.canvas.height);
      ctx.strokeStyle = '#e0b35a';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 496, ctx.canvas.height - 16);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff1d2';
      ctx.font = 'bold 40px Arial';
      ctx.fillText(title, 256, ctx.canvas.height * 0.46, 478);
      ctx.font = 'bold 22px Arial';
      ctx.fillText(subtitle, 256, ctx.canvas.height * 0.78, 478);
    }, width, 0.62, x + Math.sin(yaw) * 0.065, y, z + Math.cos(yaw) * 0.065, yaw);
  };
  /** A big lit name board: pink title over a gold line */
  const sign = (title: string, subtitle: string, width: number, height: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(std(0x140a12, 0.6), width, height, 0.16, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#140a12';
      ctx.fillRect(0, 0, 512, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff7ab8';
      ctx.font = `italic bold ${Math.round(h * 0.42)}px Georgia`;
      ctx.fillText(title, 256, h * 0.55, 480);
      ctx.fillStyle = '#ffd27a';
      ctx.font = `bold ${Math.round(h * 0.17)}px Arial`;
      ctx.fillText(subtitle, 256, h * 0.86, 490);
    }, width, height, x + Math.sin(yaw) * 0.09, y, z + Math.cos(yaw) * 0.09, yaw);
  };
  /** A keycard reader on a wall; nx/nz is the wall's outward normal on the reader's side */
  const reader = (x: number, y: number, z: number, nx: number, nz: number) => {
    const across = nx !== 0;
    box(std(0x1d2224, 0.5, 0.4), across ? 0.08 : 0.3, 0.46, across ? 0.3 : 0.08, x, y, z);
    box(readerGlow, across ? 0.02 : 0.2, 0.05, across ? 0.2 : 0.02, x + nx * 0.05, y + 0.14, z + nz * 0.05);
    box(led, 0.05, 0.05, 0.05, x + nx * 0.05, y - 0.12, z + nz * 0.05);
  };
  /** A doorway's frame: two jambs and a header across a gap from a to b along a wall at `at` */
  const frame = (mat: THREE.Material, alongX: boolean, a: number, b: number, at: number, base = 0, depth = 0.5) => {
    for (const s of [a, b]) box(mat, alongX ? 0.14 : depth, 3.06, alongX ? depth : 0.14, alongX ? s : at, base + 1.53, alongX ? at : s);
    box(mat, alongX ? b - a + 0.14 : depth, 0.14, alongX ? depth : b - a + 0.14, alongX ? (a + b) / 2 : at, base + 3, alongX ? at : (a + b) / 2);
  };

  const doorGlass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.08, transparent: true, opacity: 0.35, depthWrite: false });
  /** A pair of glass doors standing open outward, hinged at the gap's ends; along x for north/south walls */
  const openDoors = (alongX: boolean, a: number, b: number, at: number, out: number) => {
    for (const [hingeAt, dir] of [[a, 1], [b, -1]] as const) {
      const leaf = new THREE.Group();
      leaf.position.set(alongX ? hingeAt : at + out * 0.2, 0, alongX ? at + out * 0.2 : hingeAt);
      // open about 70 degrees outward: the leaf's local +x runs from the hinge out past the wall
      const closed = alongX ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? -Math.PI / 2 : Math.PI / 2);
      const swing = alongX ? -dir * out * 1.22 : dir * out * 1.22;
      leaf.rotation.y = closed + swing;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 0.06), doorGlass);
      pane.position.set(0.85, 1.4, 0);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.08), brass);
      rim.position.set(0.85, 2.76, 0);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.1), brass);
      bar.position.set(0.85, 1.1, 0.05);
      leaf.add(pane, rim, bar);
      group.add(leaf);
    }
  };

  /* ---------------- outside ---------------- */
  // stone base and cornice all round, upper-floor windows (the hotel), lit at night
  for (const [w, d, x, z] of [[34.4, 0.3, 0, -11.12], [34.4, 0.3, 0, 11.12], [0.3, 22.4, -17.12, 0], [0.3, 22.4, 17.12, 0]] as const) {
    box(granite, w, 0.6, d, x, 0.3, z);
    box(stone, w + 0.3, 0.45, d + 0.3, x, 8.85, z);
  }
  const blindGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xd9c8a6), emissive: 0xffc98a, roughness: 0.9 }), 'emissiveIntensity', 0.2, 0.45);
  for (const z of [-11.05, 11.05]) {
    for (const x of [-14, -9.5, -1, 4, 9, 14]) {
      box(z < 0 ? blindGlow : warmGlow, 2.4, 1.6, 0.06, x, 6.6, z);
      if (z < 0) for (let i = 0; i < 4; i++) box(stone, 2.4, 0.05, 0.03, x, 6.0 + i * 0.4, z - 0.04);
      box(stone, 2.7, 0.12, 0.3, x, 5.75, z);
    }
  }
  // the front (east, Marina Way): a marquee canopy with chaser bulbs over the doors, the lit name above
  box(black, 2.4, 0.3, 8, 18.2, 3.5, 0);
  box(pinkNeon, 0.08, 0.1, 8, 19.42, 3.5, 0);
  for (let i = 0; i < 16; i++) box(bulbs, 0.14, 0.14, 0.14, 19.42, 3.3, -3.75 + i * 0.5);
  for (const z of [-3.8, 3.8]) box(brass, 0.16, 3.4, 0.16, 19.2, 1.7, z);
  frame(brass, false, -1.86, 1.86, 16.86);
  openDoors(false, -1.86, 1.86, 17, 1);
  sign('Pierlight', 'CASINO  ·  HOTEL  ·  SINCE 1958', 12, 2.2, 17.2, 5.8, 0, Math.PI / 2);
  for (const dy of [-1.2, 1.2]) box(goldNeon, 0.08, 0.08, 12.4, 17.36, 5.8 + dy, 0);
  light(0xffd9a0, 6, 10, 19.5, 2.6, 0);
  // the front's windows: the casino floor glowing behind glass either side of the doors, hotel rooms above
  const slotGlass = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0x3a2236), emissive: 0xff5fa8, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false }), 'emissiveIntensity', 0.05, 0.5);
  for (const z of [-7.4, 7.4]) {
    box(slotGlass, 0.06, 2.2, 4.2, 17.04, 1.75, z);
    for (const dz of [-2.15, 0, 2.15]) box(brass, 0.14, 2.4, 0.12, 17.1, 1.75, z + dz);
    box(brass, 0.3, 0.12, 4.5, 17.15, 2.9, z);
    for (let i = 0; i < 3; i++) box(slotScreens[i], 0.04, 0.5, 0.6, 16.95, 1.5, z - 1.2 + i * 1.2);
  }
  for (const z of [-8.6, 8.6]) {
    box(warmGlow, 0.06, 1.6, 2.4, 17.05, 6.6, z);
    box(stone, 0.3, 0.12, 2.7, 17.12, 5.75, z);
  }
  // a red carpet out to the kerb between velvet ropes
  box(carpet, 3.6, 0.03, 2.4, 19.2, 0.02, 0);
  for (const z of [-1.4, 1.4]) {
    for (const x of [18, 20.4]) box(brass, 0.1, 0.9, 0.1, x, 0.45, z);
    box(std(0x8a1a3a, 0.8), 2.4, 0.06, 0.06, 19.2, 0.8, z);
  }
  // a vertical HOTEL blade sign at the north-east corner
  box(black, 1.0, 5, 0.3, 17.6, 5.6, -10.4);
  canvasFace((ctx) => {
    ctx.fillStyle = '#140a12';
    ctx.fillRect(0, 0, 512, ctx.canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9ff7ee';
    ctx.font = 'bold 300px Arial';
    'HOTEL'.split('').forEach((ch, i) => ctx.fillText(ch, 256, 380 + i * 470, 480));
  }, 0.9, 4.8, 17.6, 5.6, -10.24, 0);

  // the side door (south): the hotel guests' entrance, a keycard after hours
  frame(brass, true, SIDE_A, SIDE_B, 10.86);
  reader(12.1, 1.4, 11.07, 0, 1);
  sign('Hotel', 'GUEST ENTRANCE  ·  LOBBY', 3.6, 0.85, 14.6, 4.0, 11.1, 0);
  box(carpet, 3.2, 0.03, 2.2, 14.6, 0.02, 12.2);
  for (const x of [12.2, 17.0]) {
    box(std(0x5a3f2e, 0.7), 0.7, 0.8, 0.7, x, 0.4, 11.8);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), std(0x3f7a4a, 0.9));
    bush.position.set(x, 1.15, 11.8);
    group.add(bush);
  }
  // a large backlit plaque beside the door, readable from the street, under its own brass lamp (#182)
  box(brass, 2.3, 1.15, 0.1, 11.1, 2.5, 11.12);
  box(warmGlow, 2.18, 1.03, 0.02, 11.1, 2.5, 11.18);
  canvasFace((ctx) => {
    const h = ctx.canvas.height;
    ctx.fillStyle = '#2a1420';
    ctx.fillRect(0, 0, 512, h);
    ctx.strokeStyle = '#e0b35a';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, 488, h - 24);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff1d2';
    ctx.font = `bold ${Math.round(h * 0.3)}px Arial`;
    ctx.fillText('HOTEL', 256, h * 0.4, 470);
    ctx.fillText('ENTRANCE', 256, h * 0.68, 470);
    ctx.fillStyle = '#ffd27a';
    ctx.font = `bold ${Math.round(h * 0.13)}px Arial`;
    ctx.fillText('KEYCARD AFTER 2AM', 256, h * 0.88, 470);
  }, 2.0, 0.92, 11.1, 2.5, 11.2, 0);
  box(brass, 0.08, 0.08, 0.45, 11.1, 3.3, 11.35);
  box(goldNeon, 0.9, 0.06, 0.14, 11.1, 3.25, 11.55);
  light(0xffe0b0, 2, 4, 11.1, 3.0, 11.9);
  box(brass, 3.9, 0.12, 0.9, 14.6, 3.25, 11.45);
  box(pinkNeon, 3.9, 0.06, 0.06, 14.6, 3.18, 11.9);
  light(0xffe0b0, 3, 7, 14.6, 2.9, 12);

  // the service door (north): the yard, a painted van bay by the dumpster, a bell and a reader
  frame(steel, true, SERVICE_A, SERVICE_B, -10.86);
  reader(-12.1, 1.4, -11.07, 0, -1);
  placard('DELIVERIES', 'STAFF ONLY  ·  RING BELL', 2.6, -14.5, 3.6, -11.1, Math.PI, '#20282a');
  box(std(0xf5e08a, 0.4), 0.1, 0.1, 0.06, -12.1, 1.9, -11.08);
  light(0xffe0b0, 3, 7, -14.5, 3.2, -12);
  const mesh = new THREE.MeshStandardMaterial({ color: eraGrade(0x9aa3a6), roughness: 0.6, metalness: 0.4, transparent: true, opacity: 0.5, depthWrite: false });
  box(mesh, 19, 2.0, 0.03, -12.5, 1.1, -25);
  // one chain-link fence all round: the side runs back to the building, and east of the gate on to the corner
  for (const x of [-22, 17]) {
    box(mesh, 0.03, 2.0, 13.6, x, 1.1, -18.1);
    for (const y of [0.12, 2.15]) box(steel, 0.08, 0.08, 13.7, x, y, -18.1);
    for (let z = -25; z <= -11.3; z += 2.28) box(steel, 0.1, 2.25, 0.1, x, 1.12, z);
    box(steel, 0.14, 2.3, 0.14, x, 1.15, -11.35);
    box(steel, 0.3, 0.5, 0.06, x, 1.4, -11.2);
  }
  box(mesh, 14, 2.0, 0.03, 10, 1.1, -25);
  // barbed wire along the top of every run, so it reads as a secure yard rather than a railing
  // the runs that end at the building stop 1.4 m short of the wall, so the north-east corner stays clean (#182)
  for (const [x0, x1, z0, z1] of [[-22, -3, -25, -25], [3, 17, -25, -25], [-22, -22, -25, -12.8], [17, 17, -25, -12.8]] as const) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const alongX = x1 !== x0;
    for (let i = 0; i < 3; i++) box(steel, alongX ? len : 0.03, 0.03, alongX ? 0.03 : len, (x0 + x1) / 2, 2.3 + i * 0.13, (z0 + z1) / 2);
    for (let t = 0; t <= len; t += 2.3) box(steel, 0.05, 0.5, 0.05, alongX ? x0 + t : x0, 2.4, alongX ? z0 : z0 + t);
  }
  for (const y of [0.12, 2.15]) box(steel, 14.1, 0.08, 0.08, 10, y, -25);
  for (let x = 3; x <= 17; x += 2.33) box(steel, 0.1, 2.25, 0.1, x, 1.12, -25);
  for (let x = -22; x <= -3; x += 2.375) box(steel, 0.08, 2.2, 0.08, x, 1.1, -25);
  // top and bottom rails tie the chain-link run together, so it reads as one continuous line from the street
  for (const y of [0.12, 2.15]) box(steel, 19.1, 0.08, 0.08, -12.5, y, -25);
  const gatePaint = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xd8a62a), emissive: 0x6a4a10, roughness: 0.55, metalness: 0.2 }), 'emissiveIntensity', 0, 0.9);
  // the gate's two framed leaves, swung inward against the posts: a steel frame, a diagonal brace, a chain-link infill
  for (const side of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.position.set(side * 2.7, 0, -24.85);
    leaf.rotation.y = side * Math.PI / 2;
    const part = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, 0);
      m.rotation.z = rz;
      leaf.add(m);
    };
    for (const x of [-0.05, -2.75]) part(steel, 0.15, 2.35, 0.15, x * side, 1.2);
    for (const y of [0.1, 2.3]) part(steel, 2.8, 0.15, 0.15, -1.4 * side, y);
    part(steel, 3.3, 0.08, 0.08, -1.4 * side, 1.2, side * 0.68);
    // a solid painted sheet on the lower two-thirds and chain-link above, so the open leaves stand out (#182)
    part(gatePaint, 2.6, 1.45, 0.06, -1.4 * side, 0.85);
    part(mesh, 2.7, 0.75, 0.03, -1.4 * side, 1.95);
    for (let i = 0; i < 5; i++) part(hazard[1], 0.26, 0.22, 0.08, -1.4 * side - 1.04 + i * 0.52, 1.45);
    for (const x of [-0.05, -2.75]) part(steel, 0.2, 2.4, 0.2, x * side, 1.2);
    group.add(leaf);
  }
  // yard floodlights: a wall pack over the van bay and lamps on the gate posts, so the yard reads at night
  for (const x of [-9, -3]) {
    box(steel, 0.5, 0.3, 0.4, x, 4.3, -11.35);
    box(warmGlow, 0.42, 0.06, 0.32, x, 4.13, -11.38);
  }
  light(0xffe2b8, 7, 16, -6, 3.6, -15.5);
  for (const x of [-3, 3]) box(bulbs, 0.3, 0.3, 0.3, x, 4.85, -25);
  for (const x of [-2.8, 2.8]) light(0xffd9a0, 4, 6, x, 2.6, -23.5);
  light(0xffe2b8, 7, 12, 0, 4.6, -23.5);
  // the dumpster: a hinged lid, side ribs, wheels and a stencilled name
  box(std(0x2d5a76, 0.6, 0.2), 3.3, 0.1, 1.7, -2, 1.56, -12.7);
  for (const x of [-3.2, -2, -0.8]) box(std(0x2d5a76, 0.6, 0.2), 0.1, 1.3, 1.65, x, 0.8, -12.7);
  for (const x of [-3.3, -0.7]) for (const z of [-13.3, -12.1]) box(black, 0.2, 0.16, 0.16, x, 0.08, z);
  box(white, 1.6, 0.3, 0.02, -2, 1.0, -13.52);
  const stripe = std(0xe0b429, 0.7);
  for (const x of [-8.6, -3.4]) box(stripe, 0.14, 0.012, 7, x, 0.02, -18.5);
  box(stripe, 5.34, 0.012, 0.14, -6, 0.02, -15);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e0b429';
    ctx.font = 'bold 92px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('VANS ONLY', 256, 100, 490);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const stencil = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.95), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    stencil.rotation.set(-Math.PI / 2, 0, Math.PI);
    stencil.position.set(-6, 0.03, -17);
    group.add(stencil);
  }
  // the yard gate: steel posts either side of the drive-in, a lit PIERLIGHT DELIVERIES board across the top
  for (const x of [-3, 3]) box(steel, 0.25, 4.6, 0.25, x, 2.3, -25);
  box(steel, 6.3, 0.25, 0.25, 0, 4.5, -25);
  sign('Deliveries', 'PIERLIGHT  ·  VANS ONLY', 4.6, 0.9, 0, 3.85, -25.05, Math.PI);
  sign('Deliveries', 'PIERLIGHT  ·  VANS ONLY', 4.6, 0.9, 0, 3.85, -24.95, 0);
  placard('PIERLIGHT', 'DELIVERIES  ·  VANS ONLY', 2.8, -12, 1.6, -25.08, Math.PI, '#20282a');
  for (let i = 0; i < 4; i++) {
    const hatch = box(stripe, 0.12, 0.012, 2.2, -7.6 + i * 1.1, 0.02, -21.2);
    hatch.rotation.y = 0.6;
  }

  // the west fire stair: posts and beams tying both flights to the wall, a lamp on the landing
  for (const [x, z, top] of [[-18.3, 9.7, 4.25], [-24.7, 6.2, 4.25], [-18.3, -8.3, 8.65], [-24.7, -6.2, 8.65]] as const) box(steel, 0.18, top, 0.18, x, top / 2, z);
  for (const [y, z] of [[1.6, -3], [3.9, 3], [6.2, -1], [8.3, -5]] as const) box(steel, 8, 0.14, 0.14, -21, y, z);
  box(steel, 0.4, 0.2, 0.3, -18, 6.6, 8);
  placard('FIRE STAIR', 'ROOF ACCESS  ·  KEEP CLEAR', 2.6, -17.13, 2.4, -9.2, -Math.PI / 2, '#20282a');
  light(0xffe0b0, 3, 7, -19, 6.4, 8);

  /* ---------------- the roof ---------------- */
  // the hatch over the security hub: a hazard-striped kerb, a raised lid, a beacon and a sign
  for (const [w, d, x, z] of [[2.7, 0.2, -9.75, -9.6], [2.7, 0.2, -9.75, -6.9], [0.2, 2.7, -11.1, -8.25], [0.2, 2.7, -8.4, -8.25]] as const) {
    for (let i = 0; i < 6; i++) box(hazard[i % 2], w > d ? w / 6 : d, 0.6, w > d ? d : d / 6, w > d ? x - w / 2 + w / 12 + (i * w) / 6 : x, 9.3, w > d ? z : z - d / 2 + d / 12 + (i * d) / 6);
  }
  // the lid: hinged on the north kerb and propped open, a steel plate in a raised frame with cross stiffeners,
  // three hinge knuckles along its foot, a grab handle on each face and a yellow hold-open strut
  const lid = new THREE.Group();
  lid.position.set(-9.75, 9.78, -9.62);
  lid.rotation.x = -0.22;
  const lidPart = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    lid.add(m);
    return m;
  };
  const lidSteel = std(0x58636a, 0.45, 0.5);
  lidPart(lidSteel, 2.4, 2.4, 0.26, 0, 1.25, 0);
  for (const x of [-1.2, 1.2]) lidPart(hazard[0], 0.14, 2.54, 0.34, x, 1.27, 0);
  for (const y of [0.07, 2.47]) lidPart(hazard[0], 2.54, 0.14, 0.34, 0, y, 0);
  for (const face of [-1, 1]) {
    for (const x of [-0.45, 0.45]) lidPart(steel, 0.1, 2.2, 0.08, x, 1.25, face * 0.15);
    lidPart(steel, 2.2, 0.1, 0.08, 0, 1.25, face * 0.15);
  }
  // the hinge pin: one rod right across the foot of the lid, through the three knuckles (#182)
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 10), steel);
  pin.rotation.z = Math.PI / 2;
  lid.add(pin);
  for (const x of [-0.9, 0, 0.9]) {
    const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.6, 12), brass);
    knuckle.rotation.z = Math.PI / 2;
    knuckle.position.set(x, 0, 0);
    lid.add(knuckle);
    // strap hinges: a dark leaf from each knuckle up both faces of the lid, bolted on
    for (const face of [-1, 1]) {
      lidPart(black, 0.26, 1.0, 0.05, x, 0.55, face * 0.17);
      for (const by of [0.35, 0.75]) lidPart(brass, 0.09, 0.09, 0.04, x, by, face * 0.21);
    }
  }
  const handleRed = std(0xc8281e, 0.5);
  for (const face of [-1, 1]) {
    for (const x of [-0.5, 0.5]) lidPart(handleRed, 0.12, 0.12, 0.34, x, 2.05, face * 0.27);
    lidPart(handleRed, 1.12, 0.12, 0.12, 0, 2.05, face * 0.42);
  }
  group.add(lid);
  // the gas struts holding it open, one each side: a black cylinder from the kerb, a chrome rod up to the lid
  const chrome = std(0xdfe4e6, 0.2, 0.9);
  for (const sx of [-1.12, 1.12]) {
    const foot = new THREE.Vector3(-9.75 + sx, 9.62, -8.0);
    const top = new THREE.Vector3(-9.75 + sx, 9.78 + Math.cos(-0.22) * 1.6, -9.62 + Math.sin(-0.22) * 1.6 + 0.15);
    const dir = top.clone().sub(foot);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    for (const [r, from, to, mat] of [[0.075, 0, 0.55, black], [0.035, 0.5, 1, chrome]] as const) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len * (to - from), 10), mat);
      c.quaternion.copy(q);
      c.position.copy(foot.clone().addScaledVector(dir, (from + to) / 2));
      group.add(c);
    }
    box(steel, 0.12, 0.1, 0.12, foot.x, foot.y, foot.z);
    box(steel, 0.1, 0.1, 0.1, top.x, top.y, top.z);
  }
  box(black, 2.3, 0.02, 2.3, -9.75, 8.66, -8.25); // the shaft below reads dark from the roof
  for (const dx of [-0.4, 0.4]) {
    box(hazard[0], 0.08, 1.5, 0.08, -9.75 + dx, 9.75, -9.4);
    const bend = box(hazard[0], 0.08, 0.08, 0.5, -9.75 + dx, 10.5, -9.18);
    void bend;
  }
  box(beacon, 0.3, 0.3, 0.3, -8.2, 9.6, -10.3);
  placard('ROOF ACCESS', 'HATCH  ·  SECURITY BELOW', 2.6, -9.75, 9.7, -6.6, 0, '#20282a');
  for (const dx of [-1, 1]) box(steel, 0.08, 0.9, 0.08, -9.75 + dx, 9.25, -6.68);
  for (const [x, z] of [[-11.2, -9.7], [-8.3, -9.7], [-11.2, -6.8], [-8.3, -6.8]] as const) box(hazard[0], 0.1, 1.1, 0.1, x, 9.55, z);
  for (const [w, d, x, z] of [[2.9, 0.08, -9.75, -9.7], [0.08, 2.9, -8.3, -8.25]] as const) box(hazard[0], w, 0.08, d, x, 10.1, z);
  // the sign's stand: two steel legs on base plates, braced back to the roof, a cap rail and a lamp over the face
  for (const dz of [-1.2, 1.2]) {
    box(steel, 0.16, 2.45, 0.16, -6.2, 10.2, -8.25 + dz);
    box(steel, 0.55, 0.06, 0.55, -6.2, 9.03, -8.25 + dz);
    for (const dx of [-1, 1]) {
      const brace = box(steel, 0.08, 1.5, 0.08, -6.2 + dx * 0.5, 9.6, -8.25 + dz);
      brace.rotation.z = dx * 0.6;
    }
  }
  box(steel, 0.2, 0.1, 2.6, -6.2, 10.36, -8.25);
  box(steel, 0.24, 0.1, 2.75, -6.2, 11.45, -8.25);
  sign('ROOF ACCESS', 'HATCH  ·  SECURITY BELOW', 2.6, 1.0, -6.28, 10.9, -8.25, -Math.PI / 2);
  sign('ROOF ACCESS', 'HATCH  ·  SECURITY BELOW', 2.6, 1.0, -6.12, 10.9, -8.25, Math.PI / 2);
  for (const [x, z] of [[4, -4], [10, 5]] as const) {
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 20), black);
    fan.position.set(x, 10.45, z);
    group.add(fan);
    for (let i = 0; i < 6; i++) box(steel, 2.4, 0.05, 0.05, x, 9.6 + i * 0.13, z + 1.02);
  }

  /* ---------------- the casino floor ---------------- */
  // patterned carpet, crystal chandeliers, gold trim on the staff wall
  box(carpet, 23, 0.02, 22, 5.5, 0.07, 0);
  for (const z of [-10.5, 10.5]) box(brass, 22.6, 0.025, 0.12, 5.5, 0.085, z);
  for (const [x, z] of [[4, 0], [12, 0], [8, 6.5]] as const) {
    box(brass, 0.08, 1.6, 0.08, x, 8.0, z);
    box(bulbs, 1.6, 0.5, 1.6, x, 7.0, z);
    box(bulbs, 1.0, 0.4, 1.0, x, 6.6, z);
    light(0xffe8c0, 14, 14, x, 6.4, z);
  }
  // table games: felt tops, chip stacks, dealers' racks; roulette wheel; craps rail
  for (const [x, z, w, d] of [[1, -3.5, 2.6, 1.3], [1, 3.5, 2.6, 1.3], [6, -3.5, 2.6, 1.3], [6, 3.5, 3.4, 1.6]] as const) {
    box(felt, w - 0.2, 0.04, d - 0.2, x, 0.93, z);
    for (let k = 0; k < 4; k++) {
      const sx = x - w / 2 + 0.4 + k * ((w - 0.8) / 3);
      const sz = z + d / 2 + 0.45;
      box(brass, 0.06, 0.7, 0.06, sx, 0.35, sz);
      box(std(0x8a1a3a, 0.8), 0.42, 0.1, 0.42, sx, 0.72, sz);
    }
    box(brass, w, 0.06, 0.08, x, 0.94, z + d / 2);
    box(black, 0.8, 0.08, 0.3, x, 0.98, z - d / 2 + 0.2);
    for (let i = 0; i < 4; i++) box(std([0xd9475f, 0x2f6fb4, 0xe3a72d, 0xf4f1ea][i], 0.5), 0.12, 0.04 + 0.03 * i, 0.12, x - 0.6 + i * 0.4, 0.97 + 0.015 * i, z + 0.2);
  }
  for (const z of [-1.8, 1.8]) {
    box(felt, 2.4, 0.04, 1.1, 11.5, 0.93, z);
    box(brass, 2.6, 0.06, 0.08, 11.5, 0.94, z + (z > 0 ? 0.65 : -0.65));
    for (let i = 0; i < 5; i++) box(std(0xf4f1ea, 0.5), 0.32, 0.01, 0.22, 10.6 + i * 0.45, 0.96, z);
  }
  for (const [x, z] of [[-3, -5.5]] as const) {
    const w2 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.18, 24), std(0x4e2a1a, 0.5));
    w2.position.set(x, 1.04, z);
    group.add(w2);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24), brass);
    r2.position.set(x, 1.14, z);
    r2.rotation.x = Math.PI / 2;
    group.add(r2);
  }
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      box(slotScreens[(i + (side > 0 ? 2 : 1)) % slotScreens.length], 0.7, 0.55, 0.04, -0.5 + i * 1, 1.35, 6.5 + side * 0.47);
      box(brass, 0.12, 0.3, 0.2, -0.2 + i * 1, 0.85, 6.5 + side * 0.55);
    }
  }
  box(pinkNeon, 3.8, 0.4, 0.2, 1, 2.15, 6.5);
  for (const [cx, cz, n] of [[5.5, -7.2, 4], [6.2, 6.5, 3], [1.2, -1.65, 3], [8.75, 1.65, 2], [4.6, 1.65, 2], [5, -1.65, 2]] as const) {
    for (let i = 0; i < n; i++) {
      for (const side of [-1, 1]) {
        box(slotScreens[(i + (side > 0 ? 3 : 0)) % slotScreens.length], 0.7, 0.55, 0.04, cx - (n - 1) / 2 + i, 1.35, cz + side * 0.47);
        box(brass, 0.12, 0.3, 0.2, cx - (n - 1) / 2 + 0.3 + i, 0.85, cz + side * 0.55);
      }
    }
    box(pinkNeon, n - 0.2, 0.4, 0.2, cx, 2.15, cz);
  }
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.18, 24), std(0x4e2a1a, 0.5));
  wheel.position.set(-2.5, 1.04, 0.2);
  group.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 24), brass);
  rim.position.set(-2.5, 1.14, 0.2);
  rim.rotation.x = Math.PI / 2;
  group.add(rim);
  // slot banks: four machines a side, lit screens and a jackpot sign on top
  for (const lz of [-5.5, 5.5]) {
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        box(slotScreens[(i + (side > 0 ? 1 : 0)) % slotScreens.length], 0.7, 0.55, 0.04, 10 + i * 1, 1.35, lz + side * 0.47);
        box(brass, 0.12, 0.3, 0.2, 10.3 + i * 1, 0.85, lz + side * 0.55);
      }
    }
    box(pinkNeon, 3.8, 0.4, 0.2, 11.5, 2.15, lz);
  }
  canvasFace((ctx) => {
    ctx.fillStyle = '#140a12';
    ctx.fillRect(0, 0, 512, ctx.canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd27a';
    ctx.font = 'bold 90px Arial';
    ctx.fillText('JACKPOT $250,000', 256, 110, 490);
  }, 3.6, 0.9, 11.5, 2.9, -5.95, Math.PI);
  // the change booths either side of the aisle (data/casino.ts): brass-capped kiosks with a lit CHANGE sign
  for (const [x, z, w] of [[7, -1.75, 1.2], [6.7, 1.75, 1]] as const) {
    box(brass, w + 0.06, 0.08, 1.06, x, 1.62, z);
    box(warmGlow, w - 0.2, 0.5, 1.02, x, 1.2, z);
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#140a12';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#ffd27a';
      ctx.font = `bold ${Math.round(h * 0.7)}px Arial`;
      ctx.textAlign = 'center';
      ctx.fillText('CHANGE', 256, h * 0.78, 480);
    }, w, 0.3, x, 1.83, z + (z > 0 ? -0.52 : 0.52), z > 0 ? Math.PI : 0);
    box(black, w, 0.34, 0.06, x, 1.83, z);
  }
  // people for scale: dealers behind the tables, players on the stools, a cashier at a change booth (#182)
  const skin = std(0xc89a78, 0.8);
  const hair = std(0x2a1d14, 0.9);
  const person = (x: number, z: number, yaw: number, shirt: THREE.Material, seated = false) => {
    const p = new THREE.Group();
    p.position.set(x, 0, z);
    p.rotation.y = yaw;
    const add = (mat: THREE.Material, w: number, h: number, d: number, px: number, py: number, pz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(px, py, pz);
      p.add(m);
    };
    const hip = seated ? 0.75 : 0.9;
    for (const sx of [-0.1, 0.1]) {
      if (seated) {
        add(black, 0.15, 0.15, 0.45, sx, hip, 0.2);
        add(black, 0.15, 0.6, 0.15, sx, 0.4, 0.4);
      } else add(black, 0.16, 0.9, 0.18, sx, 0.45, 0);
    }
    add(shirt, 0.38, 0.3, 0.24, 0, hip + 0.17, 0);
    add(shirt, 0.48, 0.34, 0.26, 0, hip + 0.48, 0);
    for (const sx of [-0.29, 0.29]) {
      add(shirt, 0.1, 0.5, 0.12, sx, hip + 0.38, 0.06);
      add(skin, 0.09, 0.1, 0.1, sx, hip + 0.09, 0.1);
    }
    add(skin, 0.1, 0.08, 0.1, 0, hip + 0.69, 0);
    add(skin, 0.22, 0.24, 0.22, 0, hip + 0.84, 0);
    add(hair, 0.24, 0.08, 0.24, 0, hip + 0.98, -0.01);
    add(hair, 0.24, 0.14, 0.05, 0, hip + 0.9, -0.11);
    group.add(p);
  };
  const dealerShirt = std(0xf1ede2, 0.8);
  const vest = std(0x6a1630, 0.7);
  const dealer = (x: number, z: number) => {
    person(x, z, 0, dealerShirt);
    box(vest, 0.48, 0.4, 0.2, x, 1.3, z + 0.05);
    box(std(0x8a1a3a, 0.6), 0.14, 0.05, 0.04, x, 1.62, z + 0.15);
  };
  dealer(1, -4.55);
  dealer(1, 2.45);
  dealer(6, -4.55);
  dealer(6.3, 2.3);
  person(11.5, 2.85, Math.PI, dealerShirt);
  box(vest, 0.48, 0.4, 0.2, 11.5, 1.3, 2.8);
  person(11.5, -2.85, 0, dealerShirt);
  box(vest, 0.48, 0.4, 0.2, 11.5, 1.3, -2.8);
  person(0.7, 4.6, Math.PI, std(0x2f6fb4, 0.8), true);
  person(1.9, 4.6, Math.PI, std(0xb8452e, 0.8), true);
  person(6.4, -2.6, Math.PI, std(0x6b8a3a, 0.8), true);
  // the hotel desk: a bell, a key rack and the HOTEL sign on the wall behind it
  box(brass, 0.18, 0.1, 0.18, 14, 1.18, -9.6);
  box(walnut, 3, 1.4, 0.1, 14.5, 2.2, -10.58);
  for (let i = 0; i < 12; i++) box(brass, 0.05, 0.14, 0.04, 13.2 + (i % 6) * 0.5, 2.5 - Math.floor(i / 6) * 0.5, -10.5);
  placard('HOTEL', 'RECEPTION  ·  ROOMS UPSTAIRS', 2.6, 14.5, 3.4, -10.55);

  // the cashier cage: bars over the counter window, a CASHIER sign, a light inside
  for (let i = 0; i < 13; i++) box(steel, 0.05, 1.9, 0.05, -5.95, 2.1, -4.9 + i * 0.4);
  box(steel, 0.12, 0.08, 5.1, -5.95, 3.06, -2.5);
  sign('CASHIER', 'CHIPS  ·  CASH  ·  MARKERS', 4.6, 0.9, -5.8, 3.7, -2.5, Math.PI / 2);
  light(0xfff0d0, 6, 8, -9, 3.2, -4);
  // the staff door into the cage (keycard), and its twin upstairs off the mezzanine
  frame(brass, false, -10, -7.6, -6);
  reader(-5.8, 1.4, -7.1, 1, 0);
  placard('STAFF ONLY', 'KEYCARD REQUIRED', 2.2, -5.78, 3.45, -8.8, Math.PI / 2);
  frame(brass, false, -10.6, -8.4, -6, 4.5);
  reader(-5.8, 5.9, -8.0, 1, 0);
  placard('PRIVATE', 'SECURITY  ·  HOTEL STAFF', 2.2, -5.78, 7.95, -9.5, Math.PI / 2);
  // the cage inside: drawers, a safe, a money counter
  box(steel, 0.8, 0.9, 0.8, -11, 0.45, -10.2);
  box(black, 0.5, 0.3, 0.4, -9.5, 1.25, -6.6);

  // the count room: money counters and bagged cash on the table, a sign over the door
  for (const dz of [-1, 0, 1]) box(black, 0.5, 0.25, 0.4, -16, 1.03, -6.5 + dz);
  for (let i = 0; i < 6; i++) box(cash, 0.32, 0.2, 0.18, -16.2 + (i % 2) * 0.4, 1.0 + Math.floor(i / 2) * 0.2, -4.6);
  placard('COUNT ROOM', 'TWO-PERSON RULE', 2.2, -12.17, 3.2, -2.8, -Math.PI / 2);
  light(0xf4f8ff, 6, 7, -14.5, 3.6, -5);

  // the vault: a round blast door standing open off the count room, cash on the racks, a VAULT sign
  // the blast door: a round steel door a foot thick, swung open on its hinge into the vault, its locking wheel
  // and bolts on show; a heavy square frame round the opening
  const hinge = new THREE.Group();
  hinge.position.set(-13.15, 1.6, 0.6);
  hinge.rotation.y = 1.45;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.45, 32), steel);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(1.45, 0, 0.25);
  const wheelV = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.06, 8, 20), brass);
  wheelV.position.set(1.45, 0, 0.5);
  hinge.add(disc, wheelV);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.06), brass);
    spoke.position.set(1.45, 0, 0.5);
    spoke.rotation.z = (i * Math.PI) / 4;
    hinge.add(spoke);
  }
  for (let i = 0; i < 8; i++) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8), brass);
    const a = (i * Math.PI) / 4;
    bolt.position.set(1.45 + Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0.25);
    bolt.rotation.z = a + Math.PI / 2;
    hinge.add(bolt);
  }
  // the door's back (the side seen when it stands open): a centre boss and the bars that throw the bolts
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 16), brass);
  boss.rotation.x = Math.PI / 2;
  boss.position.set(1.45, 0, -0.02);
  hinge.add(boss);
  for (let i = 0; i < 4; i++) {
    const throwBar = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 0.08), steel);
    throwBar.position.set(1.45, 0, -0.03);
    throwBar.rotation.z = (i * Math.PI) / 4;
    hinge.add(throwBar);
  }
  const backRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.05, 6, 28), brass);
  backRing.position.set(1.45, 0, -0.01);
  hinge.add(backRing);
  group.add(hinge);
  // the hinge: a thick barrel outside the frame's corner, two heavy knuckle plates bolted to the jamb and two
  // arms out to the door, so it reads as swung open on its hinge clear of the frame
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.7, 14), brass);
  barrel.position.set(-13.08, 1.6, 0.55);
  group.add(barrel);
  for (const dy of [-0.85, 0.85]) {
    box(steel, 0.42, 0.34, 0.12, -13.3, 1.6 + dy, 0.62);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.26, 0.14), steel);
    arm.position.set(0.28, dy, 0.1);
    hinge.add(arm);
  }
  for (const x of [-15.65, -13.35]) box(steel, 0.3, 3.2, 0.6, x, 1.6, 1);
  box(steel, 2.6, 0.35, 0.6, -14.5, 3.2, 1);
  for (let i = 0; i < 8; i++) box(hazard[i % 2], 0.22, 0.42, 0.16, -15.65, 0.21 + i * 0.42, 0.7);
  placard('VAULT', 'AUTHORIZED PERSONNEL ONLY', 2.6, -10.5, 3.2, 0.74, Math.PI, '#20282a');
  // from inside: the opening's thick steel reveal and sill, and the barred day gate swung back against the wall,
  // so the doorway never reads as empty (#182)
  for (const x of [-15.45, -13.55]) box(std(0x4a5256, 0.4, 0.6), 0.1, 3.0, 0.9, x, 1.5, 1.35);
  box(std(0x4a5256, 0.4, 0.6), 2.0, 0.1, 0.9, -14.5, 3.0, 1.35);
  box(std(0x4a5256, 0.4, 0.6), 2.0, 0.05, 0.9, -14.5, 0.1, 1.35);
  for (let i = 0; i < 6; i++) box(hazard[i % 2], 0.33, 0.06, 0.12, -15.33 + i * 0.33, 0.13, 1.84);
  const dayGate = new THREE.Group();
  dayGate.position.set(-15.4, 0, 1.85);
  dayGate.rotation.y = -1.45;
  for (let i = 0; i < 8; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.7, 0.05), steel);
    bar.position.set(0.1 + i * 0.25, 1.45, 0);
    dayGate.add(bar);
  }
  for (const y of [0.15, 1.45, 2.75]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.08), steel);
    rail.position.set(0.95, y, 0);
    dayGate.add(rail);
  }
  const gateLock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.14), brass);
  gateLock.position.set(1.8, 1.3, 0);
  dayGate.add(gateLock);
  group.add(dayGate);
  placard('DAY GATE', 'CLOSE AND LOCK AT ALL TIMES', 2.2, -12, 2.9, 1.24, 0, '#20282a');
  // the racks' shelves face the aisle: bundled cash on each, gold bars on the cart, bagged cash on a pallet
  const gold = std(0xe3b341, 0.3, 0.8);
  for (const [lx, face] of [[-15.5, 1], [-8.5, -1]] as const) {
    for (let row = 0; row < 4; row++) {
      box(steel, 0.1, 0.05, 5, lx + face * 0.52, 0.35 + row * 0.6, 7);
      for (let i = 0; i < 6; i++) {
        box(cash, 0.28, 0.22, 0.6, lx + face * 0.62, 0.49 + row * 0.6, 4.95 + i * 0.82);
        box(white, 0.3, 0.23, 0.1, lx + face * 0.62, 0.49 + row * 0.6, 4.95 + i * 0.82);
      }
    }
  }
  for (let i = 0; i < 8; i++) box(gold, 0.36, 0.12, 0.18, -12.4 + (i % 4) * 0.28, 1.06 + Math.floor(i / 4) * 0.12, 9.5);
  box(walnut, 1.3, 0.14, 1.1, -9.8, 0.07, 3.4);
  for (let i = 0; i < 4; i++) box(std(0xcfc4a6, 0.9), 0.5, 0.5, 0.45, -10.1 + (i % 2) * 0.6, 0.4 + Math.floor(i / 2) * 0.5, 3.4);
  light(0xf4f8ff, 7, 9, -12, 3.6, 6);

  // the grand stair: dark stringers and a stepped base, brass newel posts
  const stairLen = Math.hypot(12, UPPER_Y);
  for (const dz of [-1.28, 1.28]) {
    const stringer = box(walnut, stairLen, 0.45, 0.14, 3.5, UPPER_Y / 2, 9.2 + dz);
    stringer.rotation.z = -Math.atan2(UPPER_Y, 12);
  }
  for (const dz of [-1.28, 1.28]) box(brass, 0.2, 1.3, 0.2, 9.4, 0.65, 9.2 + dz);
  // the mezzanine: HIGH LIMIT over the lounge, gold-shaded lamps
  sign('High Limit', 'SALON PRIVÉ', 4.4, 1, 5, 7.6, -10.55, 0);
  for (const x of [3, 11]) {
    box(brass, 0.1, 0.6, 0.1, x, 5.65, -10.05);
    box(goldNeon, 0.6, 0.25, 0.6, x, 6.05, -10.05);
  }
  light(0xffd9a0, 6, 9, 7, 7.4, -9.3);
  for (const x of [0, 4, 8, 12, 15.5]) box(opal, 0.9, 0.03, 0.3, x, 4.235, -9.1);
  for (const z of [-4, 0, 4, 8]) box(opal, 0.3, 0.03, 0.9, -4.25, 4.235, z);
  for (const [x, z] of [[3, -9], [11, -9], [-4.3, -2], [-4.3, 5], [15.5, -9], [-1, -9], [-4.3, -7.5]] as const) light(0xffe0b8, 4, 6, x, 3.9, z);
  for (const z of [-7.5, -5.5]) box(opal, 0.3, 0.03, 0.9, -4.25, 4.235, z);
  // the mezzanine's far ends: brass wall sconces along the back wall and a lamp at each end (#182)
  for (const x of [-4, 1, 7, 13, 16]) {
    box(brass, 0.3, 0.06, 0.2, x, 6.2, -10.55);
    box(goldNeon, 0.22, 0.3, 0.14, x, 6.4, -10.5);
  }
  light(0xffd9a0, 6, 9, 15, 6.6, -9.2);
  light(0xffd9a0, 6, 9, -4, 6.6, -9.2);
  light(0xffd9a0, 5, 9, -4.3, 6.6, 2);
  // the grand stair's landing on the west gallery: brass newels with globe lamps at the top, a carpet runner
  // across the landing and a sign on the wall, so it is clear where the stair arrives
  for (const dz of [-1.28, 1.28]) {
    box(brass, 0.22, 1.3, 0.22, -2.6, 5.15, 9.2 + dz);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), bulbs);
    globe.position.set(-2.6, 6.0, 9.2 + dz);
    group.add(globe);
  }
  box(carpet, 3.4, 0.02, 2.2, -4.25, 4.52, 9.2);
  for (const dz of [-1.12, 1.12]) box(brass, 3.4, 0.025, 0.08, -4.25, 4.535, 9.2 + dz);
  placard('MEZZANINE', 'HIGH LIMIT  ·  SUITES', 2.2, -4.25, 6.4, 10.57, Math.PI);
  light(0xffe0b8, 6, 8, -3.5, 6.4, 9.2);

  /* ---------------- upstairs: the security hub and the hotel suite ---------------- */
  const feeds = ['FLOOR', 'CAGE DOOR', 'COUNT', 'VAULT DOOR', 'VAULT', 'SIDE DOOR'];
  for (let n = 0; n < 6; n++) {
    const z = -7.6 + (n % 3) * 1.1;
    const y = 6.05 + Math.floor(n / 3) * 0.75;
    box(black, 0.2, 0.65, 1.0, -16.6, y, z);
    canvasFace((ctx) => {
      const h = ctx.canvas.height;
      ctx.fillStyle = '#0d1a14';
      ctx.fillRect(0, 0, 512, h);
      ctx.fillStyle = '#2d4a3a';
      ctx.fillRect(40, h * 0.55, 432, h * 0.45);
      ctx.fillStyle = '#4b7a60';
      if (n === 0) for (let k = 0; k < 4; k++) ctx.fillRect(40 + k * 115, h * 0.5, 80, h * 0.18);
      else if (n === 1 || n === 3) { ctx.fillRect(190, h * 0.2, 130, h * 0.7); ctx.fillStyle = '#9cffc2'; ctx.fillRect(330, h * 0.5, 14, 22); }
      else if (n === 2) { ctx.fillRect(110, h * 0.5, 290, h * 0.16); ctx.fillRect(160, h * 0.38, 40, h * 0.12); ctx.fillRect(300, h * 0.38, 40, h * 0.12); }
      else if (n === 4) for (let k = 0; k < 4; k++) ctx.fillRect(60, h * 0.25 + k * h * 0.17, 160, h * 0.1);
      else { ctx.fillRect(200, h * 0.22, 110, h * 0.68); ctx.fillStyle = '#ff5fa8'; ctx.fillRect(190, h * 0.18, 130, 10); }
      ctx.fillStyle = '#9cffc2';
      ctx.font = 'bold 40px monospace';
      ctx.fillText(`CAM ${n + 1} ${feeds[n]}`, 16, 52);
    }, 0.9, 0.55, -16.48, y, z, Math.PI / 2);
  }
  // the hub's furniture: filing cabinets, a tape-deck rack, a phone, coffee, a floor plan pinned on the wall
  for (let i = 0; i < 3; i++) box(std(0x7d8a8c, 0.6, 0.3), 0.6, 1.3, 0.7, -16.2, 5.15, -1 - i * 0.75);
  for (let i = 0; i < 4; i++) box(black, 0.5, 0.14, 0.4, -12.5 + i * 0.01, 4.82 + i * 0.16, -10.3);
  box(std(0x3a3a3a, 0.5), 0.3, 0.12, 0.2, -12, 5.36, -2.2);
  box(white, 0.08, 0.12, 0.08, -12.9, 5.36, -2.1);
  box(white, 2.4, 1.4, 0.02, -11, 6.4, -10.6);
  for (const [x, y, w, h] of [[-11.6, 6.6, 0.8, 0.5], [-10.6, 6.2, 1, 0.7], [-11.5, 6.0, 0.5, 0.3]] as const) box(std(0x2f6fb4, 0.8), w, h, 0.01, x, y, -10.58);
  box(std(0x5a4a3a, 0.7), 2.2, 0.08, 0.9, -12.5, 5.3, -9.9);
  for (const dx of [-1.05, 1.05]) box(walnut, 0.08, 0.78, 0.86, -12.5 + dx, 4.89, -9.9);
  box(walnut, 2.1, 0.5, 0.04, -12.5, 5.0, -10.3);
  // a banker's desk lamp: a brass foot and stem, a green shade lit underneath
  box(brass, 0.24, 0.04, 0.18, -11.7, 5.36, -9.95);
  box(brass, 0.03, 0.3, 0.03, -11.7, 5.52, -10.0);
  box(std(0x1f5a3c, 0.4, 0.2), 0.42, 0.1, 0.16, -11.7, 5.7, -9.92);
  box(goldNeon, 0.36, 0.02, 0.1, -11.7, 5.645, -9.92);
  // the console desk (data/casino.ts hub_console): a sloped control panel of switches and lamps, a keyboard, a
  // kick panel and a phone, so it reads as a security desk rather than a block (#182)
  const panelTop = box(std(0x2f3438, 0.5, 0.3), 0.9, 0.08, 3.8, -16.25, 5.44, -6);
  panelTop.rotation.z = 0.35;
  for (let i = 0; i < 14; i++) box(i % 4 ? std([0xd9475f, 0x46c46a, 0xe3a72d][i % 3], 0.4) : readerGlow, 0.08, 0.05, 0.08, -16.3 + (i % 2) * 0.25, 5.52 - (i % 2) * 0.09, -7.6 + Math.floor(i / 2) * 0.45);
  box(std(0x2a2a2a, 0.5), 0.3, 0.04, 1.2, -15.6, 5.42, -5.6);
  box(walnut, 0.04, 0.7, 3.9, -15.38, 4.85, -6);
  box(std(0x3a3a3a, 0.5), 0.25, 0.1, 0.2, -15.7, 5.45, -7.4);
  placard('SECURITY', 'AUTHORIZED STAFF ONLY', 2.2, -6.17, 7.6, -5, -Math.PI / 2, '#20282a');
  // the operator's chair
  box(black, 0.6, 0.12, 0.6, -14.6, 5.05, -6.6);
  box(black, 0.12, 0.7, 0.6, -14.25, 5.45, -6.6);
  box(steel, 0.08, 0.5, 0.08, -14.6, 4.75, -6.6);
  for (let i = 0; i < 5; i++) {
    const leg = box(steel, 0.5, 0.05, 0.06, -14.6, 4.55, -6.6);
    leg.rotation.y = (i * Math.PI * 2) / 5;
  }
  // the hatch ladder down from the roof, a white tube light
  for (const dx of [-0.4, 0.4]) box(steel, 0.06, 5.6, 0.06, -9.75 + dx, 7.3, -9.4);
  box(steel, 0.86, 0.06, 0.06, -9.75, 10.1, -9.4);
  for (let i = 0; i < 9; i++) box(steel, 0.8, 0.05, 0.05, -9.75, 4.9 + i * 0.5, -9.4);
  box(opal, 1.5, 0.03, 0.18, -13, 8.2, -4);
  light(0xf4f8ff, 8, 9, -13, 7.6, -4);
  // the suite: a rug, a bedside lamp, a painting
  box(std(0x3a5a7a, 0.95), 5, 0.02, 4, -12, 4.53, 7);
  box(goldNeon, 0.4, 0.4, 0.4, -16, 5.4, 9.5);
  box(brass, 2.2, 1.4, 0.06, -12, 6.4, 10.58);
  box(std(0x2f6fb4, 0.8), 2.0, 1.2, 0.02, -12, 6.4, 10.54);
  light(0xffe0b0, 5, 8, -12, 7.4, 6);

  /* ---------------- cameras ---------------- */
  const camWhite = std(0xece8df, 0.45);
  for (const [x, y, z, yaw] of [[16.4, 3.6, -10.4, -0.75], [-5.6, 3.2, -10.4, -0.25], [-16.4, 3.2, -10.4, 0.25],
    [-12.6, 3.4, 0.5, -0.5], [-16.4, 3.2, 10.4, 0.75], [12.3, 3.6, 11.35, 0.25], [17.3, 3.7, -5.7, 0.25], [-11.6, 3.4, -11.3, -0.75]] as const) {
    const big = x > 17 ? 1.3 : Math.abs(z) > 11 ? 1.3 : 1;
    if (x > 17) {
      // the front camera (#182): a wall plate and an L bracket down to a swivel, so it reads as a CCTV camera
      box(black, 0.1, 0.6, 0.4, 17.05, y + 0.55, z);
      box(black, x - 17.0 + 0.1, 0.12, 0.12, (x + 17.0) / 2, y + 0.65, z);
      box(black, 0.12, 0.42, 0.12, x, y + 0.42, z);
    }
    if (x <= 17) {
      box(black, 0.16 * big, 0.6 * big, 0.16 * big, x, y + 0.38 * big, z);
      box(black, 0.4 * big, 0.08, 0.4 * big, x, y + 0.7 * big, z);
    }
    const cam = new THREE.Group();
    cam.position.set(x, y, z);
    cam.rotation.y = yaw * Math.PI;
    cam.rotation.x = -0.35;
    cam.scale.setScalar(big);
    const part = (mat: THREE.Material, w: number, h: number, d: number, px: number, py: number, pz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(px, py, pz);
      cam.add(m);
    };
    const long = x > 17 ? 1.5 : 1;
    part(camWhite, x > 17 ? 0.34 : 0.44, x > 17 ? 0.32 : 0.4, 0.75 * long, 0, 0, 0);
    part(camWhite, 0.54, 0.05, 0.95 * long, 0, 0.24, 0.08 * long);
    for (const sx of [-0.25, 0.25]) part(camWhite, 0.04, 0.16, 0.9 * long, sx, 0.15, 0.08 * long);
    part(black, 0.2, 0.2, 0.18, 0, 0, -0.42);
    const barrelLens = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.16, 14), black);
    barrelLens.rotation.x = Math.PI / 2;
    barrelLens.position.z = 0.45 * long;
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), std(0x2a3a52, 0.1, 0.6));
    glass.position.z = 0.45 * long + 0.085;
    const tally = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), led);
    tally.position.set(0.16, 0.12, 0.36);
    cam.add(barrelLens, glass, tally);
    if (x > 17) {
      part(black, 0.36, 0.06, 0.4, 0, 0, -0.45 * long);
      part(black, 0.1, 0.06, 0.6, 0, -0.17, -0.7);
    }
    group.add(cam);
  }
  void white;
}

const UPPER_Y = 4.5;
/** Door gaps along their walls (data/casino.ts: service door at lx -14.5, side door at lx 14.6, 3.6 m wide) */
const SERVICE_A = -14.5 - 1.86;
const SERVICE_B = -14.5 + 1.86;
const SIDE_A = 14.6 - 1.86;
const SIDE_B = 14.6 + 1.86;
