import * as THREE from 'three';
import { eraGrade, glowsAtNight } from './atmosphere';

/** Harbor Gem Exchange (#101) dressing, in the building's local metres (see data/jewelryExchange.ts). */
const H_FACADE = 8.1;

export function dressJewelryExchange(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const marble = std(0xe9e2d6, 0.32);
  const carpet = std(0x5c1f2b, 0.95);
  const brass = std(0xc9a55a, 0.38, 0.6);
  const walnut = std(0x4e3426, 0.7);
  const steel = std(0x6a767c, 0.4, 0.55);
  const locker = std(0x56656b, 0.6, 0.3);
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.08, transparent: true, opacity: 0.28, depthWrite: false });
  const velvet = std(0x1f2a4a, 0.9);
  const gems = [0xff3b6b, 0x4fd8ff, 0x7dff9b, 0xffe27a, 0xc9f1ff].map((c) => new THREE.MeshBasicMaterial({ color: c }));
  const screen = new THREE.MeshBasicMaterial({ color: 0x7fd9a0 });
  const led = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const opal = new THREE.MeshBasicMaterial({ color: 0xfff0cf });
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
  const placard = (title: string, subtitle: string, width: number, x: number, y: number, z: number, yaw = 0, bg = '#2b1d16') => {
    const backing = box(walnut, width, 0.62, 0.12, x, y, z);
    backing.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#d6b264';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff1d2';
    ctx.font = 'bold 40px Georgia';
    ctx.fillText(title, 256, 58, 478);
    ctx.font = 'bold 22px Arial';
    ctx.fillText(subtitle, 256, 98, 478);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.62), new THREE.MeshBasicMaterial({ map }));
    face.position.set(x + Math.sin(yaw) * 0.065, y, z + Math.cos(yaw) * 0.065);
    face.rotation.y = yaw;
    group.add(face);
  };

  const sign = (title: string, subtitle: string, width: number, height: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(std(0x16110d, 0.6), width, height, 0.14, x, y, z);
    backing.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#16110d';
    ctx.fillRect(0, 0, 1024, 160);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd27a';
    ctx.font = 'bold 76px Georgia';
    ctx.fillText(title, 512, 88, 980);
    ctx.fillStyle = '#e9d7b0';
    ctx.font = 'bold 28px Arial';
    ctx.fillText(subtitle, 512, 136, 980);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }));
    face.position.set(x + Math.sin(yaw) * 0.075, y, z + Math.cos(yaw) * 0.075);
    face.rotation.y = yaw;
    group.add(face);
  };

  /** A flat lit label: plain text lines on a coloured plate (no lighting, so it reads by day and night) */
  const label = (lines: string[], bg: string, fg: string, width: number, height: number, x: number, y: number, z: number,
    yaw: number, frame = false) => {
    const plate = box(std(0x16110d, 0.6), width, height, 0.1, x, y, z);
    plate.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = Math.round((1024 * height) / width);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (frame) {
      ctx.strokeStyle = fg;
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    const rows = lines.length;
    const size = Math.floor((canvas.height * (frame ? 0.62 : 0.72)) / rows);
    ctx.font = `bold ${size}px Arial`;
    lines.forEach((line, i) => ctx.fillText(line, 512, (canvas.height * (i + 0.5)) / rows + size * 0.04, 960));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }));
    face.position.set(x + Math.sin(yaw) * 0.055, y, z + Math.cos(yaw) * 0.055);
    face.rotation.y = yaw;
    group.add(face);
  };

  // Grand stair (data: x -11..1 at STAIR_Z 9.2, rising west): walnut stringers and a solid stepped base.
  const stairLen = Math.hypot(12, 4);
  for (const dz of [-1.38, 1.38]) {
    const stringer = box(walnut, stairLen, 0.45, 0.14, -5, 2, 9.2 + dz);
    stringer.rotation.z = -Math.atan2(4, 12);
  }
  for (let i = 0; i < 4; i++) box(walnut, 3, 3.7 - i, 2.6, -9.5 + i * 3, (3.7 - i) / 2, 9.2);
  for (const x of [-6, -1]) {
    box(brass, 0.8, 0.25, 0.8, x, 8.0, 7);
    box(brass, 0.8, 0.2, 0.8, x, 0.1, 7);
  }

  // Showroom: polished marble with a carpet runner from the front door, gem vitrines on the display cases.
  box(marble, 18.6, 0.02, 17.2, -4.5, 0.07, 2.25);
  box(carpet, 14, 0.02, 2.4, -7, 0.09, 0);
  for (const lx of [-8.5, -3.5, 1]) {
    for (const lz of [1.8, 5.2]) {
      box(velvet, 2.8, 0.04, 1, lx, 1.13, lz);
      box(glass, 2.9, 0.5, 1.1, lx, 1.36, lz);
      box(brass, 3.02, 0.04, 1.22, lx, 1.62, lz);
      for (let i = 0; i < 10; i++) {
        box(gems[(i + Math.round(lx + lz)) % gems.length], 0.09, 0.07, 0.09, lx - 1.2 + (i % 5) * 0.6, 1.18, lz + (i < 5 ? -0.25 : 0.25));
        box(brass, 0.36, 0.015, 0.03, lx - 1.2 + (i % 5) * 0.6, 1.155, lz + (i < 5 ? -0.12 : 0.38));
      }
      for (const dx of [-0.9, 0.9]) box(brass, 0.5, 0.25, 0.04, lx + dx, 1.27, lz + 0.42);
    }
  }
  for (const [x, z, w, d] of [[-13.6, -4.1, 0.05, 4.4], [-13.6, 6.4, 0.05, 9], [-6.3, 10.6, 14.6, 0.05], [4.55, 2.5625, 0.05, 16.125]] as const) {
    box(walnut, w, 1.15, d, x, 0.6, z);
    box(brass, w === 0.05 ? 0.06 : w, 0.05, w === 0.05 ? d : 0.06, x, 1.2, z);
  }
  for (const z of [-0.5, 3.5]) {
    box(walnut, 0.5, 1.6, 2.8, 4.45, 1.7, z);
    box(glass, 0.06, 1.3, 2.6, 4.18, 1.75, z);
    for (let i = 0; i < 6; i++) box(gems[i % gems.length], 0.05, 0.1, 0.1, 4.2, 1.3 + Math.floor(i / 3) * 0.45, z - 0.8 + (i % 3) * 0.8);
    box(opal, 0.04, 0.06, 2.6, 4.2, 2.45, z);
  }
  box(std(0xc7d7da, 0.05, 0.7), 0.05, 2.4, 3.2, 4.52, 5.2, 1.5);
  box(brass, 0.08, 2.6, 3.4, 4.56, 5.2, 1.5);
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24), std(0xf4ead2, 0.5));
  clock.rotation.z = Math.PI / 2;
  clock.position.set(4.5, 3.2, 6.8);
  group.add(clock);
  box(walnut, 0.03, 0.32, 0.04, 4.46, 3.32, 6.8);
  const hand = box(walnut, 0.03, 0.04, 0.26, 4.46, 3.2, 6.9);
  hand.rotation.x = 0.4;
  for (const [x, z] of [[-12.5, -4], [-12.5, 3], [-12.5, 8], [-8, -3.8], [-2, -3.8]]) {
    box(opal, 0.5, 0.04, 0.5, x, 3.73, z);
    light(0xffe6c0, 4, 6, x, 3.4, z);
  }
  placard('DIAMONDS', 'CERTIFIED  ·  APPRAISED', 3.2, -9, 2.6, 10.58, Math.PI);
  placard('FINE GOLD', '14K  ·  18K  ·  24K', 3.2, -1, 2.6, 10.58, Math.PI); // clear of the side door (lx 1.1)
  for (const [x, y, z, yaw] of [[-13.6, 5.6, 4, Math.PI / 2], [-13.6, 5.6, 8.5, Math.PI / 2], [-4.5, 5.8, 10.6, Math.PI], [-10, 5.8, 10.6, Math.PI]] as const) {
    const frame = box(brass, yaw === Math.PI ? 2.2 : 0.06, 1.6, yaw === Math.PI ? 0.06 : 2.2, x, y, z);
    frame.rotation.y = 0;
    box(std([0x2e4a6e, 0x8a3a2e, 0x355e45, 0x6e4a8a][Math.abs(Math.round(x + z)) % 4], 0.9), yaw === Math.PI ? 1.9 : 0.02, 1.3, yaw === Math.PI ? 0.02 : 1.9, x + (yaw === Math.PI ? 0 : 0.04), y, z - (yaw === Math.PI ? 0.04 : 0));
  }
  box(std(0x6a4a32, 0.8), 0.6, 0.6, 0.6, 3.9, 0.3, 7.0);
  const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), std(0x3f6b34, 0.9));
  plant.position.set(3.9, 1.0, 7.0);
  group.add(plant);
  light(0xffe6c0, 6, 7, -4, 1.6, 7.4);
  box(glass, 5.8, 0.45, 0.9, -5, 1.4, -4.2);
  box(brass, 6.05, 0.05, 1.15, -5, 1.65, -4.2);
  box(steel, 0.6, 0.35, 0.45, -2.6, 1.35, -4.5);
  placard('HARBOR GEM EXCHANGE', 'FINE JEWELRY  /  APPRAISALS', 6.4, -4.5, 3.2, -6.3);
  // Facade (west, the street side): bay display windows on granite sills, pilasters, a shop band, upper
  // windows, a lit name sign and an awning; a cornice and base course run round the whole building.
  const granite = std(0x2e2b2a, 0.45, 0.1);
  const stone = std(0xe6dfcf, 0.8);
  const shopGlass = new THREE.MeshStandardMaterial({ color: 0xa8d2dc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false });
  const darkGlass = std(0x34505e, 0.1, 0.55);
  const litWindow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0x34505e), emissive: 0xffd9a0, roughness: 0.2 }), 'emissiveIntensity', 0, 0.9);
  const displayGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xf1e0bd), emissive: 0xffd49a, roughness: 0.9 }), 'emissiveIntensity', 0.3, 1.2);
  const neonGold = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffc457, roughness: 0.4 }), 'emissiveIntensity', 0.6, 2.6);
  for (const side of [-1, 1]) {
    const z = side * 5.2;
    box(velvet, 0.05, 2.4, 5.8, -14.05, 2.0, z);
    box(displayGlow, 0.04, 0.12, 5.8, -14.5, 3.1, z);
    for (const dz of [-1.9, 0, 1.9]) {
      box(std(0x2a2320, 0.7), 0.3, 0.55, 0.32, -14.5, 1.62, z + dz);
      box(std(0xf2c24a, 0.3, 0.4), 0.05, 0.3, 0.26, -14.67, 1.62, z + dz);
    }
    for (let i = 0; i < 3; i++) {
      const h = 0.35 + (i % 2) * 0.3;
      box(velvet, 0.5, h, 0.55, -14.45, 0.8 + h / 2, z - 1.9 + i * 1.9);
      box(gems[(i + side + 2) % gems.length], 0.16, 0.12, 0.16, -14.45, 0.86 + h, z - 1.9 + i * 1.9);
    }
    box(shopGlass, 0.05, 2.4, 6.1, -14.92, 2.0, z);
    for (const dz of [-3.05, 0, 3.05]) box(brass, 0.1, 2.5, 0.1, -14.92, 2.0, z + dz);
    box(brass, 1.0, 0.1, 6.3, -14.47, 3.24, z);
    box(stone, 1.0, 0.1, 6.3, -14.47, 0.84, z);
  }
  // corner pilasters run full height; the door pilasters stop at the shop band, under the name sign
  for (const z of [-11.05, 11.05]) box(stone, 0.4, H_FACADE, 0.7, -14.2, H_FACADE / 2, z);
  for (const z of [-2.1, 2.1]) box(stone, 0.4, 3.55, 0.7, -14.2, 3.55 / 2, z);
  box(brass, 0.12, 0.18, 22.2, -14.1, 3.62, 0);
  for (const z of [-8.6, -4.2, 4.2, 8.6]) {
    box(z > 0 ? litWindow : darkGlass, 0.06, 1.9, 2.2, -14.04, 6.0, z);
    box(stone, 0.14, 0.1, 2.3, -14.1, 6.0, z);
    box(stone, 0.14, 1.9, 0.1, -14.1, 6.0, z);
    box(stone, 0.14, 2.0, 0.12, -14.1, 6.0, z - 1.12);
    box(stone, 0.14, 2.0, 0.12, -14.1, 6.0, z + 1.12);
    box(stone, 0.3, 0.12, 2.5, -14.12, 4.98, z);
  }
  box(granite, 0.25, 0.7, 9.2, -14.12, 0.35, -6.4);
  box(granite, 0.25, 0.7, 9.2, -14.12, 0.35, 6.4);
  box(granite, 0.25, 0.7, 22.5, 14.12, 0.35, 0);
  // the harbor face's granite base stops either side of the private side door (lx 1.1 to 4.7, #150)
  box(granite, 15.35, 0.7, 0.25, -6.575, 0.35, 11.12);
  box(granite, 9.55, 0.7, 0.25, 9.475, 0.35, 11.12);
  for (const x of [-8.2, 8.2]) box(granite, 12.2, 0.7, 0.25, x, 0.35, -11.12);
  box(stone, 0.6, 0.45, 22.8, -14.2, 8.3, 0);
  box(stone, 0.6, 0.45, 22.8, 14.2, 8.3, 0);
  box(stone, 29, 0.45, 0.6, 0, 8.3, 11.2);
  box(stone, 29, 0.45, 0.6, 0, 8.3, -11.2);
  // the name, lit gold after dark, over a burgundy awning
  sign('HARBOR GEM EXCHANGE', 'FINE JEWELRY  ·  EST. 1961', 10, 1.5, -14.3, 4.55, 0, -Math.PI / 2);
  for (const [dy, dz, w, d] of [[0.82, 0, 0.08, 10.3], [-0.82, 0, 0.08, 10.3], [0, -5.15, 1.7, 0.08], [0, 5.15, 1.7, 0.08]] as const) {
    box(neonGold, 0.08, w === 0.08 ? 0.08 : w, d, -14.36, 4.55 + dy, dz);
  }
  const awning = box(carpet, 1.8, 0.1, 5.2, -14.95, 3.35, 0);
  awning.rotation.z = -0.28;
  for (const dz of [-2.5, 2.5]) box(brass, 1.7, 0.05, 0.05, -14.9, 3.1, dz);

  // The alley side: the staff door's sign and a security light over the van spot; paving round the lot.
  placard('DELIVERIES', 'STAFF ENTRANCE  ·  RING BELL', 3.4, 0, 3.55, -11.08, Math.PI, '#20282a');
  for (const x of [-1.95, 1.95]) box(steel, 0.25, 3.1, 0.3, x, 1.55, -11.2);
  box(steel, 4.2, 0.3, 0.3, 0, 3.05, -11.2);
  box(std(0x8f9396, 0.5, 0.4), 3.6, 0.55, 0.12, 0, 2.7, -11.12);
  // beside the delivery door (#126): the electric meter cabinet, with its conduit up the wall, and the bell intercom
  const cabinet = std(0x6f7d70, 0.55, 0.3);
  box(cabinet, 1.3, 1.7, 0.36, -3.3, 1.05, -11.2);
  box(cabinet, 1.4, 0.08, 0.44, -3.3, 1.94, -11.2);
  box(steel, 0.12, 2.2, 0.12, -3.0, 3.0, -11.1);
  box(steel, 0.12, 2.2, 0.12, -3.6, 3.0, -11.1);
  for (const x of [-3.6, -3.0]) {
    box(std(0xf0ece0, 0.4), 0.34, 0.34, 0.02, x, 1.55, -11.39);
    box(std(0x111111, 0.4), 0.03, 0.16, 0.01, x + 0.03, 1.58, -11.4);
  }
  for (const y of [0.4, 0.55, 0.7]) box(std(0x2a2f2c, 0.7), 0.9, 0.05, 0.02, -3.3, y, -11.39);
  box(steel, 0.06, 0.22, 0.06, -2.75, 1.05, -11.41);
  label(['DANGER', 'HIGH VOLTAGE'], '#f2c418', '#111111', 0.62, 0.4, -3.3, 1.05, -11.39, Math.PI);
  box(std(0x2a2a2a, 0.5, 0.3), 0.24, 0.36, 0.08, -2.42, 1.45, -11.06);
  box(new THREE.MeshBasicMaterial({ color: 0xffc457 }), 0.09, 0.09, 0.02, -2.42, 1.38, -11.11);
  for (const y of [1.52, 1.57, 1.62]) box(std(0x111111, 0.6), 0.14, 0.02, 0.01, -2.42, y, -11.11);
  for (const x of [-9, -4.5, 4.5, 9]) {
    box(x < 0 ? litWindow : darkGlass, 2.2, 1.9, 0.06, x, 6.0, -11.04);
    box(stone, 0.1, 1.9, 0.14, x, 6.0, -11.1);
    box(stone, 2.3, 0.1, 0.14, x, 6.0, -11.1);
    box(stone, 2.5, 0.12, 0.3, x, 4.98, -11.12);
  }
  box(steel, 0.16, 8.2, 0.16, -12.6, 4.1, -11.15);
  const dumpster = std(0x2f7a55, 0.6, 0.2);
  box(dumpster, 3.25, 0.12, 1.65, 8, 1.56, -15);
  box(std(0x1f5a3d, 0.6), 3.3, 0.08, 1.7, 8, 1.66, -15.05);
  for (const dx of [-1.3, 1.3]) box(std(0x1a1a1a, 0.8), 0.25, 0.25, 0.25, 8 + dx, 0.12, -14.3);
  // The fire escape hangs off the east wall (#126), with no posts to the ground: each flight has steel stringers
  // tied back to the wall underneath, and the landing and the roof walk sit on beams with diagonal knee braces,
  // bolted to wall plates. Data: decks escape_landing / escape_roof_walk, ramps gem_escape_lower / _upper.
  const iron = std(0x41494c, 0.55, 0.45);
  const wallPlate = (y: number, z: number, h = 0.5) => {
    box(iron, 0.08, h, 0.46, 14.04, y, z);
    for (const dy of [-h / 2 + 0.1, h / 2 - 0.1]) for (const dz of [-0.14, 0.14]) box(steel, 0.05, 0.07, 0.07, 14.1, y + dy, z + dz);
  };
  const strut = (x0: number, y0: number, x1: number, y1: number, z: number, thick = 0.16) => {
    const bar = box(iron, Math.hypot(x1 - x0, y1 - y0), thick, 0.14, (x0 + x1) / 2, (y0 + y1) / 2, z);
    bar.rotation.z = Math.atan2(y1 - y0, x1 - x0);
  };
  for (const [deckY, z0, z1, beams, braceY] of [[4.0, -8, -4, [-7.8, -4.2], 1.5], [8.15, 8.4, 11.4, [8.6, 11.2], 5.7]] as const) {
    box(iron, 0.32, 0.26, z1 - z0, 14.16, deckY - 0.13, (z0 + z1) / 2);
    for (const z of beams) {
      box(iron, 5.35, 0.24, 0.16, 16.73, deckY - 0.12, z);
      strut(14.08, braceY, 19.25, deckY - 0.2, z);
      wallPlate(braceY, z);
      wallPlate(deckY - 0.15, z);
    }
  }
  const flightRise = Math.atan2(4.25, 13);
  for (const [cx, baseY, dir] of [[16, 0, -1], [17.9, 4.25, 1]] as const) {
    for (const side of [-0.86, 0.86]) {
      const stringer = box(iron, 0.1, 0.32, Math.hypot(13, 4.25), cx + side, baseY + 4.25 / 2 - 0.17, 2.5);
      stringer.rotation.x = -dir * flightRise;
    }
  }
  const flightUnder = (baseY: number, dir: number, z: number) => baseY + 4.25 * (dir < 0 ? 9 - z : z + 4) / 13 - 0.4;
  for (const [cx, baseY, dir, zs] of [[16, 0, -1, [3.5, -1]], [17.9, 4.25, 1, [1, 4.5, 7.5]]] as const) {
    for (const z of zs) {
      const y = flightUnder(baseY, dir, z);
      box(iron, cx + 0.95 - 14.08, 0.14, 0.14, (14.08 + cx + 0.95) / 2, y, z);
      wallPlate(y, z, 0.4);
    }
  }
  placard('FIRE ESCAPE', 'ROOF ACCESS', 2.8, 14.12, 2.9, 7.6, Math.PI / 2, '#20282a');
  for (const z of [-8, 4]) {
    box(z < 0 ? litWindow : darkGlass, 0.06, 1.9, 2.2, 14.04, 6.0, z);
    box(stone, 0.14, 0.1, 2.3, 14.1, 6.0, z);
    box(stone, 0.14, 1.9, 0.1, 14.1, 6.0, z);
    box(stone, 0.3, 0.12, 2.5, 14.12, 4.98, z);
  }
  for (const z of [-8, 4]) {
    box(darkGlass, 0.06, 1.2, 1.6, 14.04, 2.0, z);
    for (const dz of [-0.5, 0, 0.5]) box(steel, 0.08, 1.2, 0.05, 14.1, 2.0, z + dz);
  }
  sign('HARBOR GEM EXCHANGE', 'FINE JEWELRY  ·  EST. 1961', 9, 1.35, 0, 6.6, 11.36, 0);
  for (const dy of [-0.78, 0.78]) box(neonGold, 9.3, 0.08, 0.08, 0, 6.6 + dy, 11.46);
  // wall lamps over the landing and the roof walk, so the climb reads after dark
  box(steel, 0.3, 0.22, 0.4, 14.15, 6.5, -5.4);
  box(opal, 0.22, 0.04, 0.3, 14.2, 6.38, -5.4);
  light(0xffe6b0, 5, 9, 16.8, 6.3, -6);
  box(steel, 0.08, 0.7, 0.08, 13.85, 9.55, 8.05);
  box(steel, 0.5, 0.18, 0.3, 14.05, 9.95, 8.05);
  box(opal, 0.4, 0.04, 0.22, 14.05, 9.85, 8.05);
  light(0xffe6b0, 5, 9, 16.5, 10.3, 9.5);
  const bayPaint = std(0xe0b429, 0.7);
  for (const z of [-17.7, -14.3]) box(bayPaint, 6.6, 0.012, 0.14, 0, 0.06, z);
  for (const x of [-3.3, 3.3]) box(bayPaint, 0.14, 0.012, 3.54, x, 0.06, -16);
  for (let i = 0; i < 4; i++) {
    const hatch = box(bayPaint, 0.12, 0.012, 1.6, -2.6 + i * 0.45, 0.06, -16.9);
    hatch.rotation.y = 0.6;
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e0b429';
    ctx.font = 'bold 96px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('LOADING', 256, 100, 500);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const stencil = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    stencil.rotation.set(-Math.PI / 2, 0, Math.PI);
    stencil.position.set(0.8, 0.068, -15.4);
    group.add(stencil);
  }
  for (const x of [-2.45, 2.45]) box(std(0x151515, 0.9), 0.4, 0.55, 0.22, x, 0.6, -11.36);
  box(steel, 0.1, 2.6, 0.1, 3.8, 1.3, -12.6);
  placard('DELIVERY VANS ONLY', 'LOADING  ·  NO PARKING', 2.2, 3.8, 2.35, -12.66, Math.PI, '#7a1d1d');
  box(steel, 0.5, 0.25, 0.4, 3, 4.6, -11.3);
  light(0xfff2d6, 6, 12, 3, 4.3, -12.5);
  const paving = std(0xb8b1a6, 0.95);
  const asphalt = std(0x3c3c40, 0.92);
  box(paving, 12.4, 0.03, 24, -20.6, 0.03, 0);
  box(asphalt, 30, 0.03, 10.4, 0, 0.03, -16.4);
  box(paving, 12, 0.03, 26, 20.4, 0.03, 0);

  // Staff corridor: lockers, a time clock, keycard readers beside both staff doors.
  for (let i = 0; i < 5; i++) box(locker, 0.9, 2.1, 0.5, -12.5 + i * 0.95, 1.05, -10.5);
  box(steel, 0.5, 0.6, 0.2, -6.5, 1.6, -10.7);
  placard('STAFF ONLY', 'KEYCARD REQUIRED', 2.6, -11.4, 3.1, -6.33);
  placard('STAFF ONLY', 'KEYCARD REQUIRED', 2.6, -4.8, 6.9, -6.67, Math.PI);
  const readerGlow = new THREE.MeshBasicMaterial({ color: 0x46ff8c });
  for (const [x, y] of [[-9.85, 1.4], [-3.25, 5.4]] as const) {
    box(std(0x1d2224, 0.5, 0.4), 0.3, 0.46, 0.08, x, y, -6.31);
    box(readerGlow, 0.2, 0.05, 0.02, x, y + 0.14, -6.26);
    box(led, 0.05, 0.05, 0.02, x + 0.08, y - 0.12, -6.26);
    box(std(0x0e0e0e, 0.4), 0.18, 0.16, 0.02, x, y - 0.02, -6.26);
  }
  for (const [x0, x1, base, top] of [[-12.6, -10.2, 0, 3.76], [-6, -3.6, 4, 8.16]] as const) {
    for (const x of [x0, x1]) box(brass, 0.12, 2.75, 0.42, x, base + 1.375, -6.5);
    box(brass, x1 - x0 + 0.12, 0.12, 0.42, (x0 + x1) / 2, base + 2.8, -6.5);
    box(std(0xb9b0a0, 0.84), x1 - x0, top - base - 2.86, 0.3, (x0 + x1) / 2, (base + 2.86 + top) / 2, -6.5);
  }

  // The carry-out route: yellow floor lines from the alley door to the strongroom, tube lights, a conduit.
  const stripe = std(0xe0b429, 0.7);
  for (const dz of [-9.9, -7.3]) box(stripe, 9.6, 0.012, 0.12, 4.6, 0.075, dz);
  box(stripe, 0.12, 0.012, 2.6, -0.3, 0.075, -8.6);
  for (const x of [1.6, 3.4, 5.2, 7.0]) {
    for (const sgn of [1, -1]) {
      const arm = box(stripe, 0.7, 0.012, 0.14, x + 0.22, 0.075, -8.6 + sgn * 0.24);
      arm.rotation.y = -sgn * 0.6;
    }
  }
  for (const x of [-9, -4.5, 4.5, 11]) {
    box(steel, 1.5, 0.06, 0.22, x, 3.68, -8.75);
    box(opal, 1.4, 0.03, 0.16, x, 3.64, -8.75);
  }
  box(steel, 27, 0.14, 0.14, 0, 3.35, -10.75);
  placard('STRONGROOM  >', 'AUTHORIZED STAFF', 3, 5, 2.7, -10.78, 0, '#20282a');
  placard('STRONGROOM', 'TIME LOCK', 1.5, 7.9, 3.05, -7.55, -Math.PI / 2, '#20282a');
  placard('STRONGROOM', 'TIME LOCK', 1.5, 7.9, 3.05, -7.55, Math.PI / 2, '#20282a');
  box(steel, 0.06, 0.06, 0.3, 7.9, 3.4, -6.85);
  placard('< ALLEY EXIT', 'DELIVERIES', 2.6, 9.2, 2.3, -10.78, 0, '#20282a');
  for (let i = 0; i < 4; i++) box(locker, 0.9, 2.1, 0.5, -8.2 + i * 0.95, 1.05, -6.95);
  box(std(0xc8281e, 0.5), 0.25, 0.6, 0.25, 3.2, 0.9, -10.6);
  box(std(0x8c6b45, 0.9), 1.0, 0.8, 0.8, 12.6, 0.4, -10.2);
  box(std(0x8c6b45, 0.9), 0.8, 0.6, 0.7, 12.7, 1.1, -10.2);
  box(steel, 0.08, 1.3, 0.5, 6.3, 0.65, -10.4);
  box(steel, 0.6, 0.06, 0.5, 6.6, 0.05, -10.4);
  // Strongroom: the round door stands open against the wall; deposit-box faces, gold on the island.
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.75, 32), steel);
  disk.rotation.x = Math.PI / 2;
  disk.position.set(11.95, 1.6, -5.75);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.07, 8, 32), brass);
  rim.position.set(11.95, 1.6, -5.36);
  group.add(disk, rim);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    box(brass, 0.16, 0.16, 0.5, 11.95 + Math.cos(a) * 1.45, 1.6 + Math.sin(a) * 1.45, -5.75);
  }
  for (const spoke of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const bar = box(brass, 1.3, 0.08, 0.08, 11.95, 1.6, -5.33);
    bar.rotation.z = spoke;
  }
  for (const dy of [-0.8, 0.8]) box(steel, 1.3, 0.22, 0.22, 10.9, 1.6 + dy, -5.75);
  box(steel, 0.35, 2.4, 0.35, 10.45, 1.6, -6.15);
  box(steel, 2.8, 0.35, 0.6, 9.2, 3.2, -6.5); // door frame header
  placard('STRONGROOM', 'TIME LOCK 0800-1800', 3, 9.2, 3.2, -6.85, Math.PI, '#20282a');
  for (const [x, z0, len, face] of [[13.0, -4, 14, -1], [6.8, 0, 9, 1]] as const) {
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < Math.floor(len / 0.6); col++) box(brass, 0.02, 0.4, 0.45, x + face * 0.01, 0.4 + row * 0.5, z0 + 0.3 + col * 0.6);
    }
  }
  const gold = std(0xf2c24a, 0.35, 0.35);
  const cash = std(0x5f8a55, 0.85);
  for (let i = 0; i < 9; i++) box(gold, 0.5, 0.18, 0.26, 11.5, 1.7 + Math.floor(i / 3) * 0.18, -0.4 + (i % 3) * 0.6);
  for (let i = 0; i < 6; i++) box(cash, 0.42, 0.22, 0.3, 11.5, 1.71 + Math.floor(i / 3) * 0.22, 1.9 + (i % 3) * 0.55);
  for (const [x, z] of [[7.8, 9.6], [12.2, 9.6]]) {
    box(steel, 1.3, 0.08, 0.9, x, 0.75, z);
    for (let i = 0; i < 6; i++) box(i % 2 ? gold : cash, 0.4, 0.2, 0.3, x - 0.4 + (i % 3) * 0.4, 0.9 + Math.floor(i / 3) * 0.2, z);
    for (const dx of [-0.55, 0.55]) box(steel, 0.05, 0.75, 0.05, x + dx, 0.38, z - 0.4);
  }
  for (const z of [-3, 2, 7]) {
    box(steel, 1.6, 0.06, 0.24, 9.5, 3.68, z);
    box(opal, 1.5, 0.03, 0.18, 9.5, 3.64, z);
  }
  for (const y of [0.1, 2.9]) {
    box(steel, 0.04, 0.12, 17, 13.62, y, 2.25);
    box(steel, 8.6, 0.12, 0.04, 9.6, y, 10.62);
  }
  const hazard = [std(0xe0b429, 0.6), std(0x1d1d1d, 0.6)];
  for (const x of [7.85, 10.55]) {
    for (let i = 0; i < 8; i++) box(hazard[i % 2], 0.22, 0.42, 0.16, x, 0.21 + i * 0.42, -6.82);
  }
  for (const x of [7.85, 10.55]) for (let i = 0; i < 8; i++) box(hazard[i % 2], 0.22, 0.42, 0.16, x, 0.21 + i * 0.42, -6.18);
  box(stripe, 0.12, 0.012, 1.4, 8.2, 0.075, -6.6);
  box(stripe, 0.12, 0.012, 1.4, 10.2, 0.075, -6.6);

  // Upstairs: the security room's monitor bank and the manager's desk and safe.
  box(walnut, 1.3, 0.85, 3.4, 13.1, 4.43, -9);
  box(steel, 0.5, 1.35, 3.4, 13.5, 5.53, -9);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) box(screen, 0.02, 0.48, 1.0, 13.24, 5.2 + r * 0.6, -10.1 + c * 1.1);
  const chairMat = std(0x2a2a2a, 0.7);
  box(chairMat, 0.56, 0.1, 0.56, 11.8, 4.55, -9);
  box(chairMat, 0.08, 0.62, 0.5, 11.5, 4.95, -9);
  for (const dz of [-0.3, 0.3]) box(chairMat, 0.4, 0.06, 0.06, 11.85, 4.78, -9 + dz);
  box(steel, 0.08, 0.45, 0.08, 11.8, 4.28, -9);
  for (const r of [0, Math.PI / 2]) {
    const leg = box(steel, 0.6, 0.05, 0.06, 11.8, 4.06, -9);
    leg.rotation.y = r;
  }
  box(locker, 0.6, 1.4, 1.2, 6.2, 4.7, -10.3);
  box(steel, 0.6, 1.6, 0.6, 13.3, 4.8, -6.95);
  for (let i = 0; i < 4; i++) box(led, 0.05, 0.05, 0.02, 13.0, 4.4 + i * 0.35, -6.95);
  box(std(0xe8e2cf, 0.8), 0.03, 1.2, 1.8, 5.2, 6.1, -8.8);
  for (const [dy, dz] of [[0.3, -0.4], [-0.1, 0.3], [-0.3, -0.5]]) box(std(0x3a5a8a, 0.8), 0.02, 0.08, 0.7, 5.22, 6.1 + dy, -8.8 + dz);
  box(std(0x6e5b3a, 0.6), 0.3, 0.6, 0.4, 13.1, 5.15, -7.3);
  box(brass, 0.08, 0.4, 0.08, 12.9, 5.05, -10.4);
  for (const x of [6.6, 7.8]) box(steel, 0.06, 4.5, 0.06, x, 6.25, -10.5);
  for (let y = 4.3; y < 8.5; y += 0.35) box(steel, 1.2, 0.04, 0.05, 7.2, y, -10.5);

  placard('ROOF HATCH', 'MAINTENANCE ACCESS', 2.2, 9.9, 6.6, -10.62, 0, '#20282a');
  // a white tube light and camera feeds on the monitors, so the room reads as security, not a green box
  box(steel, 1.6, 0.06, 0.24, 10.5, 7.95, -8.75);
  box(opal, 1.5, 0.03, 0.18, 10.5, 7.91, -8.75);
  light(0xf4f8ff, 9, 8, 10.5, 7.4, -8.75);
  const feed = std(0x2e3d33, 0.9);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    box(feed, 0.01, 0.16, 0.5, 13.22, 5.12 + r * 0.6, -10.2 + c * 1.1);
    box(feed, 0.01, 0.08, 0.2, 13.22, 5.32 + r * 0.6, -9.85 + c * 1.1);
  }
  box(walnut, 2.6, 0.8, 1.3, 10.5, 4.4, 3);
  box(steel, 0.9, 1.1, 0.9, 13.2, 4.55, 9.5);
  box(carpet, 7.6, 0.02, 9, 9.5, 4.03, 4);
  placard('SECURITY', 'MONITORING', 2.4, 9, 6.6, -6.33);
  for (const x of [-12, -8, 0.5]) {
    box(std(0x3b3b3b, 0.6), 0.6, 0.22, 0.45, x - 0.4, 4.89, -10.3);
    box(brass, 0.08, 0.4, 0.08, x + 0.8, 4.98, -10.45);
    box(std(0x2a2a2a, 0.7), 0.5, 0.5, 0.5, x, 4.25, -9.5);
  }
  box(std(0xe8e6e0, 0.6), 0.45, 0.9, 0.45, -5.8, 4.45, -10.6);
  box(std(0x7fb6d8, 0.15), 0.36, 0.45, 0.36, -5.8, 5.13, -10.6);
  box(walnut, 2.4, 2.2, 0.4, -10, 5.1, -10.8);
  for (let i = 0; i < 3; i++) box(std([0x8a3a2e, 0x2e4a6e, 0xc9a55a][i], 0.8), 2.2, 0.32, 0.3, -10, 4.5 + i * 0.6, -10.72);
  box(std(0xe8e2cf, 0.8), 2.2, 1.2, 0.03, 2, 6.1, -10.82);
  for (const [dx, dy] of [[-0.6, 0.2], [0.3, -0.2], [0.6, 0.3]]) box(led, 0.08, 0.08, 0.02, 2 + dx, 6.1 + dy, -10.8);
  for (const x of [-10, -3, 3]) {
    box(steel, 1.6, 0.06, 0.24, x, 7.95, -8.75);
    box(opal, 1.5, 0.03, 0.18, x, 7.91, -8.75);
  }
  light(0xfff4e0, 8, 10, -4, 7.3, -8.75);
  placard('ACCOUNTS', 'STAFF OFFICES', 2.6, -9, 6.6, -6.67, Math.PI);

  // The private side door on the harbor face (#150): a brass frame, a keycard reader, a lamp and a plaque
  // outside, so it reads as a locked way in; a camera inside on the strongroom wall watches it.
  for (const x of [1.04, 4.76]) box(brass, 0.14, 3.06, 0.5, x, 1.53, 10.86);
  box(brass, 3.86, 0.14, 0.5, 2.9, 3.0, 10.86);
  box(std(0x1d2224, 0.5, 0.4), 0.3, 0.46, 0.08, 5.3, 1.4, 11.07);
  box(readerGlow, 0.2, 0.05, 0.02, 5.3, 1.54, 11.12);
  box(led, 0.05, 0.05, 0.02, 5.38, 1.28, 11.12);
  box(std(0x0e0e0e, 0.4), 0.18, 0.16, 0.02, 5.3, 1.38, 11.12);
  placard('PRIVATE ENTRANCE', 'BY APPOINTMENT  ·  KEYCARD', 2.8, 2.9, 3.75, 11.1);
  box(brass, 0.5, 0.12, 0.35, 2.9, 4.3, 11.2);
  box(opal, 0.36, 0.05, 0.22, 2.9, 4.23, 11.22);
  light(0xffe0b0, 3, 7, 2.9, 4.0, 11.8);

  // Cameras watching the staff and strongroom doors.
  const camWhite = std(0xece8df, 0.45);
  for (const [x, y, z, yaw] of [[-13.2, 3.2, 10.2, -0.75], [-7.6, 3.2, -6.1, 0.85], [2.2, 3.2, -10.6, 0.5],
    [13.2, 3.2, -10.2, -0.5], [5.6, 3.2, -5.9, 0.25], [13.2, 3.2, 10.2, 0.75], [4.6, 3.2, 7, -0.2]] as const) {
    box(steel, 0.12, 0.45, 0.12, x, y + 0.3, z);
    const cam = new THREE.Group();
    cam.position.set(x, y, z);
    cam.rotation.y = yaw * Math.PI;
    cam.rotation.x = -0.35;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.8), camWhite);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.06), std(0x111111, 0.2));
    lens.position.z = 0.42;
    const tally = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), led);
    tally.position.set(0.1, 0.18, 0.3);
    cam.add(body, lens, tally);
    group.add(cam);
  }

  // Roof: hatch frame, air handlers (cover), and the fire-escape sign.
  const curb = std(0xe0b429, 0.6);
  const neonGoldBeacon = () => glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, roughness: 0.4 }), 'emissiveIntensity', 0.8, 3);
  for (const x of [6.1, 8.3]) box(curb, 0.16, 0.35, 2.3, x, 8.68, -9.5);
  for (const z of [-10.6, -8.4]) box(curb, 2.36, 0.35, 0.16, 7.2, 8.68, z);
  for (const x of [6.4, 8.0]) box(curb, 0.1, 0.12, 0.2, x, 8.62, -8.35);
  const houseMat = std(0xd8d0bf, 0.8);
  box(houseMat, 2.9, 0.2, 2.6, 7.2, 10.95, -9.55);
  box(steel, 3.0, 0.08, 2.7, 7.2, 11.08, -9.55);
  box(houseMat, 2.3, 2.4, 0.2, 7.2, 9.7, -10.7);
  box(steel, 0.08, 0.5, 0.08, 7.2, 11.35, -9.55);
  box(neonGoldBeacon(), 0.3, 0.3, 0.3, 7.2, 11.72, -9.55);
  // a big lit ROOF ACCESS fascia over the opening, readable from across the roof (#126)
  label(['ROOF ACCESS'], '#141a1c', '#ffe27a', 3.4, 0.9, 7.2, 10.95, -8.25, 0, true);
  for (const x of [6.12, 8.28]) for (let i = 0; i < 5; i++) box(hazard[i % 2], 0.06, 0.4, 0.06, x, 8.7 + i * 0.4, -8.38);
  box(std(0xfff1cf, 0.5), 0.5, 0.12, 0.3, 7.2, 10.75, -9.2);
  light(0xffe6b0, 8, 9, 7.2, 10.4, -8.6);
  for (const x of [-8, -1]) {
    box(steel, 3.2, 0.5, 3.2, x, 8.75, 4);
    box(shopGlass, 3.0, 0.06, 3.0, x, 9.02, 4);
    for (const dx of [-0.75, 0.75]) box(steel, 0.06, 0.08, 3.0, x + dx, 9.04, 4);
  }
  for (const [x, z] of [[-11, -8.5], [2, -9], [11, 6]]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1, 10), steel);
    vent.position.set(x, 9, z);
    group.add(vent);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 16), std(0x6d5a48, 0.8));
  tank.position.set(11.5, 9.6, 0);
  group.add(tank);
  for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) box(steel, 0.1, 0.5, 0.1, 11.5 + dx, 8.75, dz);
  const unit = std(0xc4c9c6, 0.55, 0.25);
  const grille = std(0x3a3f42, 0.7);
  for (const [x, z] of [[-6, 7.5], [-11, 8.5]]) {
    box(steel, 0.6, 0.5, 4, x, 8.85, z - 3.5);
  }
  box(steel, 0.9, 0.12, 0.9, -11.5, 8.6, -1);
  box(steel, 0.12, 1.2, 0.12, -11.5, 9.2, -1);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.2, 0.3, 16), std(0xe8e6e0, 0.5));
  dish.position.set(-11.5, 10.0, -1);
  dish.rotation.z = 0.7;
  group.add(dish);
  for (const [x, z] of [[-8, -6], [-2, 6], [1.5, -4.5]]) {
    box(unit, 2.4, 1.3, 1.8, x, 9.15, z);
    box(grille, 1.6, 0.04, 1.2, x, 9.82, z);
    box(grille, 0.04, 0.8, 1.3, x - 1.22, 9.15, z);
  }

  // Lighting: warm showroom chandeliers, cool corridor and strongroom tubes, green monitor glow.
  for (const [x, z] of [[-8, 3], [-1, 3]]) {
    box(brass, 1.6, 0.1, 1.6, x, 7.6, z);
    box(opal, 1.2, 0.35, 1.2, x, 7.35, z);
    light(0xffe2b0, 34, 16, x, 7, z);
  }
  light(0xffe2b0, 12, 10, -12.5, 2.6, 0);
  light(0xffe8c4, 14, 10, 2.5, 3, 1.5);
  light(0xffe8c4, 10, 9, -6, 3, 8);
  light(0xd8ecff, 9, 12, 0, 3.2, -8.8);
  light(0xd8ecff, 12, 12, 9.5, 3.2, 2.5);
  light(0x9cffc2, 3, 3, 12.6, 5.6, -9);
  light(0xfff0d0, 8, 10, 9.5, 7, 4);
  light(0xfff0d0, 8, 12, -5, 7, -8.8);
}
