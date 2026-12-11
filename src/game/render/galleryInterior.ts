import * as THREE from 'three';
import { eraGrade, glowsAtNight } from './atmosphere';

/** Tideline Art Gallery (#102) dressing, in the building's local metres (see data/artGallery.ts). */
export function dressArtGallery(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const oak = std(0xc29a6b, 0.7);
  const walnut = std(0x4e3426, 0.7);
  const stone = std(0xe6dfcf, 0.8);
  const granite = std(0x2e2b2a, 0.45, 0.1);
  const steel = std(0x6a767c, 0.4, 0.55);
  const brass = std(0xc9a55a, 0.38, 0.6);
  const teal = std(0x2f8f8a, 0.6);
  const white = std(0xf4f1ea, 0.85);
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.08, transparent: true, opacity: 0.25, depthWrite: false });
  const darkGlass = std(0x34505e, 0.1, 0.55);
  const opal = new THREE.MeshBasicMaterial({ color: 0xfff0cf });
  const led = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const screen = new THREE.MeshBasicMaterial({ color: 0x7fd9a0 });
  const sky = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xcfe8f2, emissive: 0x9fd2f0, roughness: 0.3 }), 'emissiveIntensity', 0.32, 0.08);
  const warmGlow = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xf1e0bd), emissive: 0xffd49a, roughness: 0.9 }), 'emissiveIntensity', 0.55, 1.2);
  const tealNeon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0x5fa8a2, emissive: 0x3ee0d0, roughness: 0.4 }), 'emissiveIntensity', 0.12, 2.6);
  const channel = std(0x1a2224, 0.6, 0.3);
  const beacon = glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, roughness: 0.4 }), 'emissiveIntensity', 0.8, 3);
  const paint = [0xd9475f, 0x2f6fb4, 0xe3a72d, 0x3f9a6e, 0x8c4fc0, 0xe8e2cf, 0x1f2a4a, 0xc85f2e];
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
  const canvasFace = (draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number, x: number, y: number, z: number, yaw: number): THREE.Mesh | null => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round(512 * (h / w));
    draw(canvas.getContext('2d')!);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
    face.position.set(x, y, z);
    face.rotation.y = yaw;
    group.add(face);
    return face;
  };
  const placard = (title: string, subtitle: string, width: number, x: number, y: number, z: number, yaw = 0, bg = '#20282a') => {
    const backing = box(walnut, width, 0.62, 0.12, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 132);
      ctx.strokeStyle = '#d6b264';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 496, 116);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff1d2';
      ctx.font = 'bold 40px Arial';
      ctx.fillText(title, 256, 60, 478);
      ctx.font = 'bold 22px Arial';
      ctx.fillText(subtitle, 256, 100, 478);
    }, width, 0.62, x + Math.sin(yaw) * 0.065, y, z + Math.cos(yaw) * 0.065, yaw);
  };
  // A framed abstract canvas on a wall. `face` is the direction the picture looks.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const painting = (x: number, y: number, z: number, w: number, h: number, face: 'n' | 's' | 'e' | 'w') => {
    const yaw = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[face];
    const nx = Math.sin(yaw);
    const nz = Math.cos(yaw);
    box(brass, face === 'e' || face === 'w' ? 0.06 : w + 0.16, h + 0.16, face === 'e' || face === 'w' ? w + 0.16 : 0.06, x, y, z);
    const base = paint[Math.floor(rand() * paint.length)];
    const accents = [paint[Math.floor(rand() * paint.length)], paint[Math.floor(rand() * paint.length)]];
    const style = Math.floor(rand() * 3);
    canvasFace((ctx) => {
      const cw = 512;
      const ch = ctx.canvas.height;
      ctx.fillStyle = `#${base.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = `#${accents[0].toString(16).padStart(6, '0')}`;
      if (style === 0) ctx.fillRect(cw * 0.12, ch * 0.18, cw * 0.46, ch * 0.5);
      else if (style === 1) { ctx.beginPath(); ctx.arc(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.3, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(0, ch * 0.62, cw, ch * 0.16);
      ctx.fillStyle = `#${accents[1].toString(16).padStart(6, '0')}`;
      ctx.fillRect(cw * 0.6, ch * 0.08, cw * 0.28, ch * 0.3);
    }, w, h, x + nx * 0.04, y, z + nz * 0.04, yaw);
    box(warmGlow, face === 'e' || face === 'w' ? 0.08 : 0.4, 0.06, face === 'e' || face === 'w' ? 0.4 : 0.08, x + nx * 0.35, y + h / 2 + 0.3, z + nz * 0.35); // picture light
  };
  const sign = (title: string, subtitle: string, width: number, height: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(std(0x10181a, 0.6), width, height, 0.14, x, y, z);
    backing.rotation.y = yaw;
    canvasFace((ctx) => {
      ctx.fillStyle = '#10181a';
      ctx.fillRect(0, 0, 512, ctx.canvas.height);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9ff7ee';
      ctx.font = `bold ${Math.round(ctx.canvas.height * 0.32)}px Arial`;
      ctx.fillText(title, 256, ctx.canvas.height * 0.55, 420);
      ctx.fillStyle = '#e8e2cf';
      ctx.font = `bold ${Math.round(ctx.canvas.height * 0.18)}px Arial`;
      ctx.fillText(subtitle, 256, ctx.canvas.height * 0.86, 490);
    }, width, height, x + Math.sin(yaw) * 0.08, y, z + Math.cos(yaw) * 0.08, yaw);
  };

  /* ---------------- outside: the parkway front ---------------- */
  // a glass entrance under a steel canopy, the lit name, banners on the pilasters, a stone base and cornice
  for (const dx of [-1.95, 1.95]) box(steel, 0.25, 3.1, 0.3, dx, 1.55, -8.15);
  box(steel, 6.4, 0.2, 2.2, 0, 3.5, -9.05);
  box(channel, 6.4, 0.16, 0.06, 0, 3.5, -10.18);
  box(tealNeon, 6.2, 0.07, 0.07, 0, 3.5, -10.24);
  sign('TIDELINE ART GALLERY', 'MODERN ART  ·  HARBOR COLLECTION', 11, 1.5, 0, 5.4, -8.25, Math.PI);
  // the sign's neon border, its tubes seated in a dark channel frame bolted to the sign's edge
  for (const dx of [-5.62, 5.62]) {
    box(channel, 0.2, 1.78, 0.14, dx, 5.4, -8.3);
    box(tealNeon, 0.07, 1.6, 0.07, dx, 5.4, -8.4);
  }
  for (const dy of [-0.84, 0.84]) {
    box(channel, 11.44, 0.14, 0.14, 0, 5.4 + dy, -8.3);
    box(tealNeon, 11.1, 0.07, 0.07, 0, 5.4 + dy, -8.4);
  }
  // blade signs at both front corners, so the name reads from along the parkway, day and night
  for (const x of [-15.9, 15.9]) {
    box(channel, 0.24, 3.8, 1.3, x, 5.4, -9.05);
    for (const y of [3.9, 6.9]) box(steel, 0.12, 0.12, 0.9, x, y, -8.55);
    for (const side of [-1, 1]) {
      canvasFace((ctx) => {
        const w = 512; const h = ctx.canvas.height;
        ctx.fillStyle = '#10181a'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#3ee0d0'; ctx.lineWidth = 14; ctx.strokeRect(14, 14, w - 28, h - 28);
        ctx.fillStyle = '#9ff7ee'; ctx.textAlign = 'center'; ctx.font = 'bold 190px Arial';
        [...'GALLERY'].forEach((ch, i) => ctx.fillText(ch, w / 2, 230 + i * 205));
      }, 1.16, 3.7, x + side * 0.125, 5.4, -9.05, side * Math.PI / 2);
    }
  }
  for (const x of [-14, -9, 9, 14]) {
    box(stone, 0.7, 7.7, 0.4, x, 3.85, -8.2);
    box(warmGlow, 0.5, 0.12, 0.3, x, 0.08, -8.55);
    light(0xffe6c0, 3, 6, x, 0.6, -9.2);
    box(glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(paint[Math.abs(x) % paint.length]), emissive: paint[Math.abs(x) % paint.length], roughness: 0.8 }), 'emissiveIntensity', 0.25, 0.7), 1.1, 3.2, 0.06, x, 4.6, -8.45);
  }
  for (const x of [-11.5, -6, 6, 11.5]) {
    box(warmGlow, 3.6, 2.2, 0.04, x, 1.7, -8.02);
    painting(x - 0.7, 1.75, -8.09, 1.2, 0.9, 'n');
    const bust = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), std(paint[Math.abs(Math.round(x)) % paint.length], 0.4, 0.3));
    bust.position.set(x + 0.9, 1.2, -8.3);
    group.add(bust);
    box(white, 0.5, 0.7, 0.5, x + 0.9, 0.7, -8.3);
    box(glass, 3.6, 2.2, 0.05, x, 1.7, -8.6);
    for (const dx of [-1.85, 1.85]) box(steel, 0.12, 2.4, 0.5, x + dx, 1.7, -8.35);
    box(steel, 3.8, 0.12, 0.5, x, 2.86, -8.35);
    box(stone, 3.9, 0.12, 0.3, x, 0.55, -8.12);
    box(warmGlow, 3.6, 1.2, 0.06, x, 6.6, -8.04);
    for (const dx of [-1.85, 0, 1.85]) box(stone, 0.1, 1.3, 0.12, x + dx, 6.6, -8.1);
    box(stone, 3.9, 0.12, 0.3, x, 5.95, -8.12);
  }
  box(granite, 34.4, 0.6, 0.3, 0, 0.3, -8.12);
  box(warmGlow, 33, 0.14, 0.08, 0, 7.75, -8.1);
  box(glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xf3efe6), emissive: 0xfff6e8, roughness: 0.85 }), 'emissiveIntensity', 0.28, 0.04), 34, 4.0, 0.01, 0, 5.8, -8.012);
  // the west cornice breaks where the fire escape's walk comes onto the roof, so the walk runs straight on
  for (const [w, d, x, z] of [[34.6, 0.6, 0, -8.2], [34.6, 0.6, 0, 8.2], [0.6, 0.6, -17.2, -8.0], [0.6, 12.97, -17.2, 1.815], [0.6, 16.6, 17.2, 0]] as const) box(stone, w, 0.45, d, x, 8.3, z);
  // a frieze under the cornice, proud of the wall, so the roof slab's edge doesn't fight the facade (#161)
  for (const [w, d, x, z] of [[34.12, 0.06, 0, -8.03], [34.12, 0.06, 0, 8.03], [0.06, 16.12, -17.03, 0], [0.06, 16.12, 17.03, 0]] as const) box(stone, w, 0.42, d, x, 7.82, z);

  /* ---------------- outside: the harbor side, the west fire escape ---------------- */
  for (const x of [-12, -4, 4, 12]) {
    box(darkGlass, 4.4, 2.4, 0.06, x, 5.6, 8.04);
    box(stone, 4.7, 0.12, 0.3, x, 4.3, 8.12);
  }
  // the name sits over the harbor door (#150), which opens off the harbor walk: a brass frame, a keycard reader,
  // a plaque and a lamp, mooring cleats along the walk's edge
  sign('GALLERY', 'TIDELINE', 4.4, 1.0, 0, 3.74, 8.25, 0);
  for (const x of [-1.86, 1.86]) box(brass, 0.14, 3.06, 0.5, x, 1.53, 7.86);
  box(brass, 3.86, 0.14, 0.5, 0, 3.0, 7.86);
  const doorReaderGlow = new THREE.MeshBasicMaterial({ color: 0x46ff8c });
  box(std(0x1d2224, 0.5, 0.4), 0.3, 0.46, 0.08, 2.4, 1.4, 8.07);
  box(doorReaderGlow, 0.2, 0.05, 0.02, 2.4, 1.54, 8.12);
  box(led, 0.05, 0.05, 0.02, 2.48, 1.28, 8.12);
  placard('HARBOR DOOR', 'BOAT DELIVERIES  ·  KEYCARD', 2.8, -3.6, 1.9, 8.12);
  box(brass, 0.5, 0.12, 0.35, 3.3, 3.2, 8.2);
  box(opal, 0.36, 0.05, 0.22, 3.3, 3.13, 8.22);
  light(0xffe0b0, 3, 7, 3.3, 2.9, 8.9);
  for (const x of [-20, -9, 3]) {
    box(steel, 0.5, 0.12, 0.18, x, 0.32, 12.15);
    box(steel, 0.14, 0.2, 0.14, x, 0.2, 12.15);
  }
  for (const z of [-4.5, 1.5, 5.5]) {
    box(z > 0 ? warmGlow : darkGlass, 0.06, 2.2, 2.6, -17.04, 5.6, z);
    box(stone, 0.3, 0.12, 2.9, -17.12, 4.4, z);
    box(stone, 0.14, 2.3, 0.12, -17.1, 5.6, z - 1.3);
    box(stone, 0.14, 2.3, 0.12, -17.1, 5.6, z + 1.3);
    box(stone, 0.14, 0.1, 2.6, -17.1, 5.6, z);
    box(stone, 0.14, 2.2, 0.1, -17.1, 5.6, z);
  }
  box(granite, 0.3, 0.6, 16.4, -17.12, 0.3, 0);
  // escape: posts and beams tying both flights to the wall, a lamp on the landing and the roof walk
  for (const [x, z, top] of [[-18.3, 9.7, 3.75], [-24.7, 6.2, 3.75], [-18.3, -8.3, 7.65], [-24.7, -6.2, 7.65]] as const) box(steel, 0.18, top, 0.18, x, top / 2, z);
  for (const [y, z] of [[1.6, -3], [3.6, 3], [5.6, -1], [7.4, -5]] as const) box(steel, 8, 0.14, 0.14, -21, y, z);
  box(steel, 0.4, 0.2, 0.3, -24.6, 6.2, 9.6);
  light(0xffe6b0, 5, 9, -21.7, 6.0, 8);
  box(steel, 0.4, 0.2, 0.3, -24.6, 10.2, -8.4);
  light(0xffe6b0, 5, 9, -21, 10, -7.3);
  // the roof walk hangs off the west wall: a ledger bolted to the wall, knee braces under it, a south railing,
  // and a steel door frame through the parapet gap where it meets the roof
  box(steel, 0.26, 0.4, 2.8, -17.13, 7.45, -7.3);
  for (const z of [-8.3, -7.3, -6.3]) {
    box(steel, 0.1, 0.6, 0.36, -17.07, 6.0, z);
    const brace = box(steel, 2.7, 0.22, 0.2, -18.15, 6.85, z);
    brace.rotation.z = -0.65;
  }
  for (let x = -21.6; x <= -17.4; x += 1.4) box(steel, 0.08, 1.1, 0.08, x, 8.55, -6.08);
  box(steel, 4.6, 0.08, 0.08, -19.6, 9.08, -6.08);
  box(steel, 4.6, 0.06, 0.06, -19.6, 8.6, -6.08);
  // both railings stand on a curb with the roof parapet's coping, so the walk reads as the roof carried out
  box(stone, 4.9, 0.2, 0.3, -19.45, 8.1, -6.15);
  box(stone, 8, 0.2, 0.3, -21, 8.1, -8.45);
  box(stone, 0.08, 0.37, 2.72, -25.04, 7.83, -7.3);
  for (const z of [-7.82, -4.98]) box(steel, 0.22, 2.6, 0.22, -16.85, 9.3, z);
  box(steel, 0.26, 0.3, 3.06, -16.85, 10.75, -6.4);
  placard('ROOF', 'FIRE ESCAPE', 2.2, -17.05, 10.75, -6.4, -Math.PI / 2);
  box(steel, 2.6, 1.0, 0.06, -15.5, 8.55, -4.9); // the parapet gate, swung open against the roof
  // the walk's edges are steel channels; its deck is roofing, so it reads as the roof carried out to the stair
  for (const z of [-8.65, -5.95]) box(steel, 8.1, 0.24, 0.1, -21, 7.89, z);
  box(steel, 0.08, 0.08, 1.3, -16.85, 9.08, -8.1);
  placard('FIRE ESCAPE', 'ROOF ACCESS', 2.8, -17.14, 2.4, -3.5, -Math.PI / 2);

  /* ---------------- outside: the east yard (service door, van bay) ---------------- */
  for (const dz of [-1.95, 1.95]) box(steel, 0.3, 3.1, 0.25, 17.2, 1.55, dz);
  box(steel, 0.3, 0.3, 4.2, 17.2, 3.05, 0);
  box(std(0x8f9396, 0.5, 0.4), 0.12, 0.55, 3.6, 17.12, 2.7, 0);
  placard('ART HANDLING', 'DELIVERIES  ·  STAFF ONLY', 3.6, 17.14, 3.7, 0, Math.PI / 2);
  box(steel, 0.4, 0.25, 0.5, 17.35, 4.6, -3);
  light(0xfff2d6, 7, 14, 19, 4.3, -1);
  // the painted van bay: a yellow box with hatching, LOADING stencilled inside its north line
  // reflective road paint: it picks up a faint glow at night so the bay still reads under the yard light
  const paintMat = glowsAtNight(new THREE.MeshStandardMaterial({ color: eraGrade(0xe0b429), emissive: 0xe0b429, roughness: 0.7 }), 'emissiveIntensity', 0, 0.35);
  for (const [w, d, x, z] of [[6.4, 0.18, 25, -3.1], [6.4, 0.18, 25, 3.1], [0.18, 6.4, 21.9, 0], [0.18, 6.4, 28.1, 0]] as const) box(paintMat, w, 0.012, d, x, 0.065, z);
  for (let i = -2; i <= 2; i++) {
    const hatch = box(paintMat, 0.14, 0.012, 2.4, 25 + i * 1.1, 0.064, 0);
    hatch.rotation.y = 0.6;
  }
  const stencil = canvasFace((ctx) => {
    ctx.fillStyle = '#e0b429';
    ctx.textAlign = 'center';
    ctx.font = 'bold 118px Arial';
    ctx.fillText('LOADING', 256, ctx.canvas.height * 0.8, 496);
  }, 3.8, 1.0, 25, 0.075, -1.65, 0);
  if (stencil) {
    stencil.rotation.set(-Math.PI / 2, 0, Math.PI); // reads for a van pulling in from the parkway
    // lit like the rest of the paint, with no plate: only the letters show on the asphalt
    const { map } = stencil.material as THREE.MeshBasicMaterial;
    stencil.material = glowsAtNight(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, transparent: true, roughness: 0.7, depthWrite: false }), 'emissiveIntensity', 0, 0.35);
  }
  for (const z of [-3.6, 3.6]) box(std(0xe2b51a, 0.6, 0.2), 0.22, 0.9, 0.22, 28.6, 0.45, z);
  const asphalt = std(0x3c3c40, 0.92);
  box(asphalt, 22, 0.03, 18, 28, 0.03, -1);

  /* ---------------- the exhibition hall ---------------- */
  box(oak, 21.6, 0.02, 15.2, -6, 0.07, 0);
  // paintings on the north, south and west walls, and both faces of the two display walls
  for (const x of [-13.2, -8.7, -4.4]) painting(x, 2.1, -7.6, 2.6, 1.8, 's');
  for (const x of [-12.5, 3.6]) painting(x, 2.4, 7.6, 2.2, 1.6, 'n'); // 3.6: clear of the harbor door (lx -1.8..1.8)
  for (const z of [-4, 0.5, 5]) painting(-16.6, 2.1, z, 2.4, 1.7, 'e');
  for (const [x, z0] of [[-9, 1], [-4, 2]] as const) {
    painting(x - 0.2, 1.7, z0, 2.4, 1.6, 'w');
    painting(x + 0.2, 1.7, z0, 2.4, 1.6, 'e');
  }
  // upper-floor paintings above the balconies (seen across the hall)
  for (const x of [-9, -3]) painting(x, 5.8, 7.6, 2.8, 1.6, 'n');
  for (const z of [-2, 3]) painting(4.8, 5.8, z, 2.6, 1.6, 'w');
  // sculptures on the plinths, the centre case's prize, the reception desk
  const sculpt = [std(0xc9a55a, 0.3, 0.7), std(0x2f6fb4, 0.4), std(0xd9475f, 0.5)];
  [[-12, -2], [-6, -3], [-1, 2]].forEach(([x, z], i) => {
    const shape = new THREE.Mesh(i === 0 ? new THREE.TorusKnotGeometry(0.32, 0.1, 48, 8) : i === 1 ? new THREE.IcosahedronGeometry(0.42, 0) : new THREE.ConeGeometry(0.35, 1.1, 5), sculpt[i]);
    shape.position.set(x, 1.1 + 0.55, z);
    group.add(shape);
  });
  box(glass, 1.9, 0.7, 1.1, -6.5, 1.46, 2.6);
  const prize = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: 0x9ff7ee }));
  prize.position.set(-6.5, 1.42, 2.6);
  group.add(prize);
  box(brass, 2.02, 0.05, 1.22, -6.5, 1.82, 2.6);
  box(teal, 3.05, 0.06, 1.05, -13.5, 1.13, -6.2);
  placard('INFORMATION', 'TICKETS  ·  TOURS', 3, -13.5, 2.8, -7.55, 0);
  placard('STAFF ONLY', 'KEYCARD REQUIRED', 2.6, 4.82, 3.1, -4.8, -Math.PI / 2);
  placard('STAFF ONLY', 'KEYCARD REQUIRED', 2.6, 4.82, 6.9, -6.5, -Math.PI / 2);
  for (const [x, y, z] of [[4.8, 1.4, -6.3], [4.8, 5.4, -7.6]] as const) {
    box(steel, 0.08, 0.28, 0.18, x, y, z);
    box(led, 0.02, 0.06, 0.06, x - 0.05, y + 0.06, z);
  }
  // ceiling: skylight panels glowing by day, spotlight tracks, a hanging banner
  for (const x of [-12, -6, 0]) box(sky, 3.4, 0.04, 3.4, x, 7.62, 1.5);
  for (const z of [-3, 3]) box(steel, 20, 0.08, 0.12, -6, 7.5, z);
  for (const x of [-14, -10, -6, -2, 2]) for (const z of [-3, 3]) box(steel, 0.18, 0.25, 0.18, x, 7.34, z);
  sign('NEW HARBOR', 'THROUGH JUNE', 2.8, 1.2, -9.5, 6.95, -5.3, 0);
  sign('NEW HARBOR', 'THROUGH JUNE', 2.8, 1.2, -9.5, 6.95, -5.42, Math.PI);
  for (const dx of [-1.2, 1.2]) box(steel, 0.03, 0.2, 0.03, -9.5 + dx, 7.62, -5.36);

  /* ---------------- the staff wing ---------------- */
  // the framing workshop: a bench with frame pieces and tools, canvases stacked against the wall
  for (let i = 0; i < 4; i++) box(oak, 1 - i * 0.12, 0.05, 0.1, 10.7 + i * 0.25, 0.98 + i * 0.02, -5.6 - (i % 2) * 0.3);
  box(steel, 0.5, 0.2, 0.3, 11.6, 1.05, -6.4);
  // the framing jig: a steel bed with a half-built frame held square by four corner clamps
  box(steel, 1.9, 0.04, 1.3, 9, 0.97, -6);
  for (const dz of [-0.5, 0.5]) box(oak, 1.6, 0.07, 0.12, 9, 1.03, -6 + dz);
  for (const dx of [-0.74, 0.74]) box(oak, 0.12, 0.07, 1.12, 9 + dx, 1.03, -6);
  for (const [dx, dz] of [[-0.74, -0.5], [0.74, -0.5], [-0.74, 0.5], [0.74, 0.5]]) {
    box(std(0xc8281e, 0.5), 0.22, 0.1, 0.22, 9 + dx, 1.1, -6 + dz);
    box(steel, 0.05, 0.16, 0.05, 9 + dx, 1.2, -6 + dz);
  }
  box(std(0xe8e2cf, 0.9), 1.3, 0.01, 0.84, 9, 1.0, -6); // the backing board inside the frame
  // sawhorses with a length of moulding, a bin of offcuts, a stack of empty frames, glass sheets, sawdust
  for (const z of [-5.6, -4.6]) {
    box(oak, 1.2, 0.08, 0.1, 13.9, 0.75, z);
    for (const dx of [-0.45, 0.45]) {
      const leg = box(oak, 0.06, 0.78, 0.06, 13.9 + dx, 0.38, z);
      leg.rotation.z = dx > 0 ? -0.18 : 0.18;
    }
  }
  box(brass, 0.12, 0.08, 2.4, 13.6, 0.83, -5.1);
  box(oak, 0.1, 0.08, 2.2, 14.2, 0.83, -5.1);
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.7, 10), std(0x3a5a4a, 0.7));
  bin.position.set(16.5, 0.35, -2.9);
  group.add(bin);
  for (let i = 0; i < 4; i++) {
    const offcut = box(oak, 0.06, 0.5 + i * 0.1, 0.06, 16.4 + (i % 2) * 0.15, 0.75 + i * 0.04, -2.95 + (i > 1 ? 0.12 : -0.05));
    offcut.rotation.z = (i - 1.5) * 0.15;
  }
  for (let i = 0; i < 4; i++) {
    const frame = box(i % 2 ? brass : walnut, 1.2 - i * 0.12, 0.9 - i * 0.1, 0.06, 10, 0.48, -2.22 - i * 0.07);
    frame.rotation.x = 0.1;
  }
  for (let i = 0; i < 3; i++) {
    const pane = box(glass, 0.03, 1.4, 1.1, 5.3 + i * 0.06, 0.72, -7.1);
    pane.rotation.z = -0.08;
  }
  for (const [x, z, w] of [[9.6, -4.9, 1.2], [7.1, -4.3, 0.8], [13.9, -4.1, 0.7]] as const) box(std(0xd8c39a, 1), w, 0.005, w * 0.6, x, 0.085, z);
  box(std(0x8a7a5c, 0.9), 0.5, 0.5, 0.5, 6.0, 0.25, -7.4);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 12), std(0xb08a58, 0.9));
  roll.position.set(6.6, 0.75, -7.5);
  group.add(roll);
  // the keycard door and the corridor door get proper frames and transoms, not bare wall ends
  for (const z of [-6.05, -3.55]) box(walnut, 0.42, 2.7, 0.1, 5, 1.35, z);
  box(walnut, 0.42, 0.14, 2.6, 5, 2.73, -4.8);
  box(std(0xe2dccf, 0.85), 0.3, 0.96, 2.4, 5, 3.28, -4.8);
  for (const x of [13.05, 15.35]) box(walnut, 0.1, 2.7, 0.42, x, 1.35, -2);
  box(walnut, 2.4, 0.14, 0.42, 14.2, 2.73, -2);
  box(std(0xe2dccf, 0.85), 2.2, 0.96, 0.3, 14.2, 3.28, -2);
  for (let i = 0; i < 4; i++) {
    const lean = box(brass, 0.08, 1.5 - i * 0.12, 1.9 - i * 0.15, 16.3 - i * 0.2, 0.75, -4.6);
    lean.rotation.z = 0.12;
    const canvas = box(std(paint[(i * 3) % paint.length], 0.9), 0.04, 1.36 - i * 0.12, 1.76 - i * 0.15, 16.24 - i * 0.2, 0.75, -4.6);
    canvas.rotation.z = 0.12;
  }
  box(steel, 0.8, 0.3, 0.6, 7.2, 1.1, -3.4);
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 16), std(0xd0d4d6, 0.3, 0.8));
  blade.rotation.x = Math.PI / 2;
  blade.position.set(7.2, 1.45, -3.4);
  group.add(blade);
  box(walnut, 2.4, 0.06, 0.4, 12.8, 2.2, -7.5);
  for (let i = 0; i < 5; i++) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10), std(paint[i], 0.6));
    can.position.set(11.9 + i * 0.45, 2.34, -7.5);
    group.add(can);
  }
  box(steel, 0.04, 0.9, 0.04, 10, 3.3, -6);
  box(std(0x2f8f8a, 0.5), 0.6, 0.25, 0.6, 10, 2.8, -6);
  placard('FRAMING', 'WORKSHOP', 2.4, 11, 2.9, -7.55, 0);
  box(std(0x8a6a48, 0.9), 3.2, 1.5, 0.1, 8, 1.9, -7.56);
  for (let i = 0; i < 5; i++) box(oak, 0.12, 2.4, 0.08, 12.6 + i * 0.25, 1.2, -7.5);
  for (let i = 0; i < 6; i++) box(i % 2 ? steel : std(0xc8281e, 0.5), 0.08, 0.3 + (i % 3) * 0.15, 0.06, 6.9 + i * 0.42, 1.9, -7.48);
  for (const [x, z] of [[15.5, 6], [15.9, -1.5]] as const) {
    for (const dy of [0.3, 0.9]) box(std(0x7a5a3c, 0.9), x === 15.5 ? 2.02 : 0.92, 0.08, x === 15.5 ? 1.62 : 0.72, x, dy, z);
  }
  // the corridor: yellow lines straight from the service door to the vault door, tube lights, signs
  const stripe = std(0xe0b429, 0.7);
  for (const dz of [-1.3, 1.3]) box(stripe, 6.2, 0.012, 0.12, 14, 0.075, dz);
  for (const x of [13, 16]) {
    box(steel, 1.5, 0.06, 0.22, x, 3.68, 0);
    box(opal, 1.4, 0.03, 0.16, x, 3.64, 0);
  }
  placard('VAULT', 'CLIMATE STORE  ·  65°F', 2.4, 11.22, 3.15, 0, Math.PI / 2);
  const hazard = [std(0xe0b429, 0.6), std(0x1d1d1d, 0.6)];
  for (const z of [-1.32, 1.32]) for (let i = 0; i < 8; i++) box(hazard[i % 2], 0.16, 0.42, 0.22, 11.3, 0.21 + i * 0.42, z);
  // the vault: a heavy door standing open, racks of wrapped paintings, the climate unit
  box(steel, 2.3, 2.9, 0.35, 9.85, 1.45, -1.62);
  for (const dx of [-0.6, 0.6]) box(brass, 0.08, 1.8, 0.1, 9.85 + dx, 1.45, -1.42);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 6, 16), brass);
  wheel.position.set(9.85, 1.45, -1.4);
  group.add(wheel);
  for (const dy of [-0.8, 0.8]) box(brass, 0.22, 0.22, 0.3, 10.95, 1.45 + dy, -1.5);
  const clad = std(0x4f5a60, 0.45, 0.5);
  box(clad, 5.6, 3.7, 0.05, 8, 1.85, 7.58);
  box(clad, 0.05, 3.7, 9.4, 5.22, 1.85, 3.1);
  for (const i of [0, 2]) {
    box(steel, 1.6, 0.9, 1, 6.2 + i * 1.7, 0.45, 7);
    for (let d = 0; d < 3; d++) box(brass, 0.4, 0.05, 0.03, 6.2 + i * 1.7, 0.2 + d * 0.28, 6.48);
  }
  painting(6.3, 1.25, 0.6, 1.2, 0.8, 'n');
  box(std(0x9a7448, 0.9), 0.4, 1.6, 1.4, 5.45, 0.8, -1.1);
  canvasFace((ctx) => { ctx.fillStyle = '#9a7448'; ctx.fillRect(0, 0, 512, ctx.canvas.height); ctx.fillStyle = '#1d1d1d'; ctx.font = 'bold 70px Arial'; ctx.textAlign = 'center'; ctx.fillText('FRAGILE', 256, ctx.canvas.height * 0.45); ctx.font = 'bold 36px Arial'; ctx.fillText('FINE ART · THIS WAY UP', 256, ctx.canvas.height * 0.8); }, 1.3, 1, 5.66, 0.9, -1.1, Math.PI / 2);
  // a figure sculpture under a dust sheet: a flared hem, the shoulders and a raised arm showing through
  const sheet = new THREE.MeshStandardMaterial({ color: eraGrade(0xece6d8), roughness: 0.95, flatShading: true });
  for (const [geo, x, y, z, sx, sy, sz] of [
    [new THREE.CylinderGeometry(0.34, 0.62, 1.1, 7), 0, 0.55, 0, 1, 1, 1],
    [new THREE.IcosahedronGeometry(0.42, 0), 0, 1.25, 0, 1.1, 1.15, 0.8],
    [new THREE.IcosahedronGeometry(0.22, 0), 0.06, 1.8, 0.04, 1, 1.15, 1],
    [new THREE.IcosahedronGeometry(0.18, 0), -0.36, 1.6, 0.1, 0.8, 1.6, 0.8],
  ] as const) {
    const fold = new THREE.Mesh(geo, sheet);
    fold.position.set(5.8 + x * 0.85, y * 0.85, 1.6 + z * 0.85);
    fold.scale.set(sx * 0.85, sy * 0.85, sz * 0.85);
    fold.rotation.y = 0.4;
    group.add(fold);
  }
  for (const z of [-0.5, 2.3]) painting(5.3, 2.35, z, 1.3, 0.9, 'e');
  // the prize: a small old master in a lit glass case at the end of the racks
  box(brass, 1.04, 0.05, 0.84, 8, 0.97, 7.0);
  painting(8, 1.45, 7.0, 0.62, 0.5, 'n');
  box(glass, 0.94, 0.9, 0.74, 8, 1.45, 7.0);
  box(brass, 0.98, 0.04, 0.78, 8, 1.92, 7.0);
  box(warmGlow, 0.5, 0.06, 0.3, 8, 3.66, 6.6);
  light(0xfff0c8, 10, 4.5, 8, 3.0, 6.3);
  for (const dx of [-0.7, 0.7]) {
    box(brass, 0.08, 0.95, 0.08, 8 + dx, 0.48, 6.1);
    box(brass, 0.2, 0.04, 0.2, 8 + dx, 0.02, 6.1);
  }
  box(std(0x8a1f2b, 0.8), 1.4, 0.06, 0.06, 8, 0.86, 6.1); // a velvet rope in front of the case
  placard('HARBOR NOCTURNE', 'J. VELDE · 1886', 1.5, 8, 2.75, 7.6, Math.PI);
  // steel cladding ribs on the vault walls
  for (const y of [0.5, 1.5, 2.5, 3.4]) {
    box(steel, 5.9, 0.08, 0.05, 8, y, 7.6);
    box(steel, 0.05, 0.08, 9.6, 5.25, y, 3);
  }
  for (const [x, z] of [[6.4, 5.5], [9.6, 5.5]] as const) {
    for (let i = 0; i < 5; i++) box(std(i % 2 ? 0xd8cdb8 : paint[(i + Math.round(x)) % paint.length], 0.9), 0.7, 1.5, 0.06, x, 1.45, z - 1.6 + i * 0.8);
    for (const dz of [-1.3, 0, 1.3]) painting(x < 8 ? 6.83 : 9.17, dz ? 1.45 : 2.05, z + dz, 1.1, dz ? 0.9 : 0.75, x < 8 ? 'e' : 'w');
    for (const dz of [-1.2, 0.7]) {
      const lean = box(walnut, 0.06, 0.8, 1.1, x < 8 ? 6.9 : 9.1, 0.4, z + dz);
      lean.rotation.z = x < 8 ? -0.1 : 0.1;
      const face = box(std(paint[(Math.round(dz * 10) + Math.round(x)) & 7], 0.9), 0.02, 0.7, 1.0, x < 8 ? 6.94 : 9.06, 0.4, z + dz);
      face.rotation.z = x < 8 ? -0.1 : 0.1;
    }
    for (const dz of [-1, 1]) box(std(0x9a7448, 0.9), 0.7, 0.5, 1.4, x, 2.85, z + dz);
  }
  box(white, 1.2, 1.8, 0.6, 7, 0.9, -1.4);
  for (let i = 0; i < 3; i++) box(screen, 0.2, 0.08, 0.02, 6.8 + i * 0.25, 1.5, -1.09);
  placard('CLIMATE CONTROL', '65°F  ·  45% RH', 2.6, 8, 3.4, 7.6, Math.PI);
  for (const z of [-0.5, 4]) {
    box(steel, 1.5, 0.06, 0.22, 8, 3.68, z);
    box(opal, 1.4, 0.03, 0.16, 8, 3.64, z);
  }
  // the loading room: a pallet of crated art and a hand truck
  box(steel, 0.08, 1.3, 0.5, 13, 0.65, 6.5);
  box(steel, 0.6, 0.06, 0.5, 13.3, 0.05, 6.5);
  placard('LOADING', 'CRATES  ·  PALLETS', 2.4, 14, 2.8, 7.6, Math.PI);

  /* ---------------- upstairs ---------------- */
  // the security office: the console with camera feeds, a chair, the ladder up to the hatch, a white tube light
  box(steel, 0.4, 1.3, 3.2, 16.4, 5.55, -4.5);
  const feeds = ['HALL', 'VAULT DOOR', 'CORRIDOR', 'LOADING', 'BALCONY', 'ENTRANCE'];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const n = r * 3 + c;
    box(screen, 0.02, 0.48, 0.95, 16.18, 5.25 + r * 0.6, -5.6 + c * 1.1);
    canvasFace((ctx) => {
      const w = 512;
      const h = ctx.canvas.height;
      ctx.fillStyle = '#123018';
      ctx.fillRect(0, 0, w, h);
      // a room seen from a ceiling camera: floor, back wall, a doorway, a plinth or crate, different per camera
      ctx.fillStyle = '#1f4a2a';
      ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(w, h); ctx.lineTo(w * 0.78, h * 0.55); ctx.lineTo(w * 0.22, h * 0.55); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2c6a3c';
      ctx.fillRect(w * 0.22, h * 0.2, w * 0.56, h * 0.35);
      ctx.fillStyle = '#0d2412';
      ctx.fillRect(w * (0.3 + 0.12 * (n % 3)), h * 0.28, w * 0.12, h * 0.27);
      ctx.fillStyle = '#5fbf7a';
      ctx.fillRect(w * (0.62 - 0.1 * (n % 2)), h * 0.66, w * 0.1, h * 0.16);
      ctx.fillStyle = '#c8ffd2';
      ctx.font = 'bold 44px monospace';
      ctx.fillText(`CAM ${n + 1} ${feeds[n]}`, 16, 52);
      ctx.fillText('REC', w - 120, h - 20);
    }, 0.9, 0.44, 16.16, 5.25 + r * 0.6, -5.6 + c * 1.1, -Math.PI / 2);
  }
  const seat = std(0x2a2a2a, 0.7);
  box(seat, 0.6, 0.1, 0.6, 14.9, 4.5, -4.5);
  box(seat, 0.1, 0.75, 0.6, 14.6, 4.9, -4.5);
  box(steel, 0.08, 0.45, 0.08, 14.9, 4.25, -4.5);
  for (const [dx, dz] of [[-0.28, 0], [0.28, 0], [0, -0.28], [0, 0.28]]) box(steel, dx ? 0.56 : 0.06, 0.05, dz ? 0.56 : 0.06, 14.9 + dx / 2, 4.04, -4.5 + dz / 2);
  for (const x of [13.06, 15.44]) box(steel, 0.06, 0.4, 2.5, x, 7.85, -5.25);
  for (const z of [-6.44, -4.06]) box(steel, 2.5, 0.4, 0.06, 14.25, 7.85, z);
  for (const x of [13.6, 14.9]) box(steel, 0.06, 4.0, 0.06, x, 6.0, -6.6);
  for (let y = 4.3; y < 8; y += 0.35) box(steel, 1.3, 0.04, 0.05, 14.25, y, -6.6);
  placard('SECURITY', 'ROOF HATCH ABOVE', 2.4, 11.5, 6.6, -7.55, 0);
  canvasFace((ctx) => {
    const w = 512; const h = ctx.canvas.height;
    ctx.fillStyle = '#e8e2cf'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2e4a6e'; ctx.lineWidth = 6;
    ctx.strokeRect(20, 20, w - 40, h - 40);
    ctx.strokeRect(20, 20, (w - 40) * 0.65, h - 40);
    ctx.strokeRect(20 + (w - 40) * 0.65, 20 + (h - 40) * 0.5, (w - 40) * 0.35, (h - 40) * 0.5);
    ctx.fillStyle = '#c8281e'; ctx.font = 'bold 28px Arial';
    ctx.fillText('VAULT', 20 + (w - 40) * 0.7, 20 + (h - 40) * 0.8);
    ctx.fillStyle = '#2e4a6e'; ctx.fillText('HALL', 60, h / 2);
  }, 2, 1.1, 5.22, 6.0, -4.5, Math.PI / 2);
  box(steel, 0.9, 1.9, 0.5, 6, 4.95, -7.6);
  for (let i = 0; i < 4; i++) for (const dx of [-0.9, 0, 0.9]) {
    box(brass, 0.3, 0.05, 0.04, 9.5 + dx, 4.25 + i * 0.32, -7.18);
    box(white, 0.2, 0.08, 0.02, 9.5 + dx, 4.35 + i * 0.32, -7.18);
  }
  box(led, 0.05, 0.05, 0.02, 6.3, 5.4, -7.34);
  box(std(0x2a2a2a, 0.6), 0.4, 0.5, 0.35, 11.3, 5.05, -2.1);
  box(std(0x3b3b3b, 0.6), 0.6, 0.2, 0.45, 9.6, 4.9, -2.1);
  box(steel, 1.6, 0.06, 0.24, 9, 7.6, -4.5);
  box(opal, 1.5, 0.03, 0.18, 9, 7.56, -4.5);
  light(0xf4f8ff, 9, 9, 10, 7.0, -4.5);
  light(0x9cffc2, 3, 3, 15.6, 5.6, -4.5);
  // the curator's office: a bookcase, a painting on an easel, a rug
  box(walnut, 0.4, 2.2, 3, 16.4, 5.1, 4.5);
  for (let i = 0; i < 3; i++) box(std([0x8a3a2e, 0x2e4a6e, 0xc9a55a][i], 0.8), 0.32, 0.3, 2.8, 16.2, 4.5 + i * 0.6, 4.5);
  for (const dx of [-0.4, 0.4]) {
    const leg = box(walnut, 0.06, 2, 0.06, 8 + dx, 5, 6);
    leg.rotation.x = 0.12;
  }
  painting(8, 5.6, 6.1, 1.4, 1, 'n');
  box(std(0x5c1f2b, 0.95), 6, 0.02, 4, 11, 4.03, 4);
  light(0xfff0d0, 8, 9, 11, 7, 3.5);

  /* ---------------- cameras ---------------- */
  const camWhite = std(0xece8df, 0.45);
  for (const [x, y, z, yaw] of [[-16.4, 3.4, 7.4, -0.75], [4.4, 3.2, -7.4, -0.25], [16.4, 3.2, -1.4, -0.5], [5.6, 3.2, 7.4, 0.75], [11.8, 3.2, 1.6, 0.5], [-3.4, 3.2, 7.4, 0.4]] as const) {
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

  /* ---------------- the roof ---------------- */
  // skylights over the hall, a big yellow-curbed hatch with its lid laid open and a beacon, air handlers
  for (const x of [-12, -6, 0]) {
    box(steel, 3.8, 0.4, 3.8, x, 8.2, 1.5);
    box(glass, 3.4, 0.05, 3.4, x, 8.42, 1.5);
    for (const d of [-0.85, 0.85]) box(steel, 0.06, 0.08, 3.4, x + d, 8.44, 1.5);
  }
  const curb = std(0xe0b429, 0.6);
  // a raised hatch box: a yellow curb with black chevrons, two yellow leaves folded open either side, ladder rails
  // rising out of the dark shaft, and a beacon on a short mast
  for (const x of [12.9, 15.6]) box(curb, 0.18, 0.6, 2.7, x, 8.3, -5.25);
  for (const z of [-6.6, -3.9]) box(curb, 2.9, 0.6, 0.18, 14.25, 8.3, z);
  for (let i = 0; i < 6; i++) for (const z of [-6.7, -3.8]) {
    const band = box(hazard[1], 0.16, 0.62, 0.03, 13.1 + i * 0.46, 8.3, z);
    band.rotation.z = 0.6;
  }
  box(std(0x111314, 0.9), 2.5, 0.02, 2.5, 14.25, 8.05, -5.25);
  for (const side of [-1, 1]) {
    // each leaf rests on its stay, folded back past upright to lie low, so it stays below the street's view
    const leaf = box(curb, 1.3, 0.08, 2.6, 14.25 + side * 1.91, 8.93, -5.25);
    leaf.rotation.z = side * 0.52;
    const edge = box(steel, 1.3, 0.1, 0.12, 14.25 + side * 1.91, 8.93, -6.5);
    edge.rotation.z = side * 0.52;
    box(steel, 0.05, 0.45, 0.05, 14.25 + side * 2.3, 8.82, -4.2);
  }
  for (const x of [13.6, 14.9]) box(curb, 0.06, 1.1, 0.06, x, 8.85, -6.45);
  box(curb, 1.36, 0.06, 0.06, 14.25, 9.4, -6.45);
  box(steel, 0.08, 2.2, 0.08, 15.75, 9.1, -6.75);
  box(beacon, 0.34, 0.34, 0.34, 15.75, 10.3, -6.75);
  light(0xff4030, 3, 6, 15.75, 10.3, -6.4);
  placard('ROOF HATCH', 'SECURITY BELOW', 2.4, 14.25, 8.3, -3.73, 0);
  const unit = std(0xc4c9c6, 0.55, 0.25);
  const grille = std(0x3a3f42, 0.7);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 16), std(0x8fa3a3, 0.7, 0.3));
  tank.position.set(11.5, 9.4, 4.5);
  group.add(tank);
  for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) box(steel, 0.1, 0.4, 0.1, 11.5 + dx, 8.2, 4.5 + dz);
  for (const [x, z] of [[2, 6], [-9, 6], [16, 3]]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1, 10), steel);
    vent.position.set(x, 8.5, z);
    group.add(vent);
  }
  void unit;
  for (const [x, z] of [[6, -5], [9, 5], [4, 5.5]]) {
    box(grille, 1.6, 0.04, 1.2, x, 9.32, z);
    box(grille, 0.04, 0.8, 1.3, x - 1.22, 8.65, z);
  }

  /* ---------------- lighting ---------------- */
  for (const [x, z] of [[-12, -1], [-5, -1], [1, 3]]) light(0xfff2dc, 26, 15, x, 6.8, z);
  for (const x of [-14, -8, -2]) light(0xffe6c0, 6, 7, x, 3.5, -6.8);
  light(0xd8ecff, 10, 10, 14, 3.2, 0);
  light(0xd8ecff, 10, 10, 8, 3.2, 2.5);
  light(0xfff0d0, 8, 10, 11, 3.2, -5);
  light(0xfff0d0, 6, 9, 14, 3, 5);
}
