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
  const gems = [0xff3b6b, 0x4fd8ff, 0x7dff9b, 0xffe27a, 0xffffff].map((c) => new THREE.MeshBasicMaterial({ color: c }));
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

  // Showroom: polished marble with a carpet runner from the front door, gem vitrines on the display cases.
  box(marble, 18.6, 0.02, 17.2, -4.5, 0.07, 2.25);
  box(carpet, 14, 0.02, 2.4, -7, 0.09, 0);
  for (const lx of [-8.5, -3.5, 1]) {
    for (const lz of [1.8, 5.2]) {
      box(velvet, 2.8, 0.04, 1, lx, 1.13, lz);
      box(glass, 2.9, 0.5, 1.1, lx, 1.36, lz);
      box(brass, 3.02, 0.04, 1.22, lx, 1.62, lz);
      for (let i = 0; i < 5; i++) box(gems[(i + Math.round(lx + lz)) % gems.length], 0.12, 0.08, 0.12, lx - 1.1 + i * 0.55, 1.19, lz + (i % 2 ? 0.2 : -0.2));
    }
  }
  for (const [x, z, w, d] of [[-13.6, -4.1, 0.05, 4.4], [-13.6, 6.4, 0.05, 9], [-4.5, 10.6, 18, 0.05], [4.55, 2.5, 0.05, 16]] as const) {
    box(walnut, w, 1.15, d, x, 0.6, z);
    box(brass, w === 0.05 ? 0.06 : w, 0.05, w === 0.05 ? d : 0.06, x, 1.2, z);
  }
  placard('DIAMONDS', 'CERTIFIED  ·  APPRAISED', 3.2, -9, 2.6, 10.58, Math.PI);
  placard('FINE GOLD', '14K  ·  18K  ·  24K', 3.2, 0, 2.6, 10.58, Math.PI);
  box(glass, 5.8, 0.45, 0.9, -5, 1.4, -4.2);
  box(brass, 6.05, 0.05, 1.15, -5, 1.65, -4.2);
  box(steel, 0.6, 0.35, 0.45, -2.6, 1.35, -4.5);
  placard('HARBOR GEM EXCHANGE', 'FINE JEWELRY  /  APPRAISALS', 6.4, -4.5, 3.2, -6.3);
  // Facade (west, the street side): bay display windows on granite sills, pilasters, a shop band, upper
  // windows, a lit name sign and an awning; a cornice and base course run round the whole building.
  const granite = std(0x2e2b2a, 0.45, 0.1);
  const stone = std(0xe6dfcf, 0.8);
  const shopGlass = new THREE.MeshStandardMaterial({ color: 0xa8d2dc, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false });
  const darkGlass = std(0x22313a, 0.12, 0.5);
  const displayGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xf1e0bd), emissive: 0xffd49a, roughness: 0.9 }), 'emissiveIntensity', 0.3, 1.2);
  const neonGold = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffc457, roughness: 0.4 }), 'emissiveIntensity', 0.6, 2.6);
  for (const side of [-1, 1]) {
    const z = side * 5.2;
    box(displayGlow, 0.06, 2.4, 5.8, -14.04, 2.0, z);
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
    box(darkGlass, 0.06, 1.9, 2.2, -14.04, 6.0, z);
    box(stone, 0.3, 0.12, 2.5, -14.12, 4.98, z);
  }
  box(granite, 0.25, 0.7, 9.2, -14.12, 0.35, -6.4);
  box(granite, 0.25, 0.7, 9.2, -14.12, 0.35, 6.4);
  box(granite, 0.25, 0.7, 22.5, 14.12, 0.35, 0);
  box(granite, 28.5, 0.7, 0.25, 0, 0.35, 11.12);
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
  for (const [x, y, z] of [[-9.9, 1.4, -6.3], [-3.3, 5.4, -6.7]] as const) {
    box(steel, 0.18, 0.28, 0.08, x, y, z);
    box(led, 0.06, 0.06, 0.02, x, y + 0.06, z + (z > -6.5 ? 0.05 : -0.05));
  }

  // The carry-out route: yellow floor lines from the alley door to the strongroom, tube lights, a conduit.
  const stripe = std(0xe0b429, 0.7);
  for (const dz of [-9.9, -7.3]) box(stripe, 9.6, 0.012, 0.12, 4.6, 0.075, dz);
  box(stripe, 0.12, 0.012, 2.6, -0.3, 0.075, -8.6);
  for (const x of [-9, -2, 5, 11]) {
    box(steel, 1.5, 0.06, 0.22, x, 3.68, -8.75);
    box(opal, 1.4, 0.03, 0.16, x, 3.64, -8.75);
  }
  box(steel, 27, 0.14, 0.14, 0, 3.35, -10.75);
  placard('STRONGROOM  >', 'AUTHORIZED STAFF', 3, 2.2, 2.7, -10.78, 0, '#20282a');
  // Strongroom: the round door stands open against the wall; deposit-box faces, gold on the island.
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.4, 32), steel);
  disk.rotation.z = Math.PI / 2;
  disk.position.set(11.6, 1.6, -5.4);
  disk.rotation.y = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.07, 8, 32), brass);
  rim.position.set(11.6, 1.6, -5.15);
  group.add(disk, rim);
  box(steel, 2.8, 0.35, 0.6, 9.2, 3.2, -6.5); // door frame header
  placard('STRONGROOM', 'TIME LOCK 0800-1800', 3, 9.2, 3.2, -6.85, Math.PI, '#20282a');
  for (const [x, z0, len, face] of [[13.0, -4, 14, -1], [6.8, 0, 9, 1]] as const) {
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < Math.floor(len / 0.6); col++) box(brass, 0.02, 0.4, 0.45, x + face * 0.01, 0.4 + row * 0.5, z0 + 0.3 + col * 0.6);
    }
  }
  for (let i = 0; i < 6; i++) box(std(0xe7b93e, 0.3, 0.9), 0.5, 0.18, 0.26, 11.5, 1.7 + Math.floor(i / 3) * 0.18, 0.2 + (i % 3) * 0.6);

  // Upstairs: the security room's monitor bank and the manager's desk and safe.
  box(steel, 0.5, 1.5, 3.4, 13.4, 4.75 + 0.5, -9);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) box(screen, 0.02, 0.42, 0.95, 13.14, 5 + r * 0.55, -10.1 + c * 1.1);
  box(walnut, 1.2, 0.8, 3, 12.2, 4.4, -9);
  box(walnut, 2.6, 0.8, 1.3, 10.5, 4.4, 3);
  box(steel, 0.9, 1.1, 0.9, 13.2, 4.55, 9.5);
  box(carpet, 7.6, 0.02, 9, 9.5, 4.03, 4);
  placard('SECURITY', 'MONITORING', 2.4, 9, 6.6, -6.33);

  // Cameras watching the staff and strongroom doors.
  for (const [x, y, z, yaw] of [[-13.2, 3.2, 10.2, -0.75], [13.2, 3.2, -10.2, -0.5], [13.2, 3.2, 10.2, 0.75]] as const) {
    const cam = box(std(0xe6e2da, 0.5), 0.5, 0.25, 0.25, x, y, z);
    cam.rotation.y = yaw * Math.PI;
    box(led, 0.05, 0.05, 0.05, x, y + 0.15, z);
  }

  // Roof: hatch frame, air handlers (cover), and the fire-escape sign.
  for (const x of [8.9, 11.1]) box(brass, 0.12, 0.25, 2.2, x, 8.62, -8.5);
  for (const z of [-9.6, -7.4]) box(brass, 2.3, 0.25, 0.12, 10, 8.62, z);
  for (const [x, z] of [[-8, -6], [-2, 6], [4, -6]]) box(std(0x9aa2a2, 0.6, 0.3), 2.4, 1.5, 1.8, x, 9.25, z);

  // Lighting: warm showroom chandeliers, cool corridor and strongroom tubes, green monitor glow.
  for (const [x, z] of [[-8, 3], [-1, 3]]) {
    box(brass, 1.6, 0.1, 1.6, x, 7.6, z);
    box(opal, 1.2, 0.35, 1.2, x, 7.35, z);
    light(0xffe2b0, 26, 14, x, 7, z);
  }
  light(0xffe2b0, 10, 9, -12.5, 2.6, 0);
  light(0xd8ecff, 9, 12, 0, 3.2, -8.8);
  light(0xd8ecff, 12, 12, 9.5, 3.2, 2.5);
  light(0x9cffc2, 6, 7, 12, 6.5, -9);
  light(0xfff0d0, 8, 10, 9.5, 7, 4);
  light(0xfff0d0, 8, 12, -5, 7, -8.8);
}
