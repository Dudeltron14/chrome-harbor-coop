import * as THREE from 'three';

/**
 * Low-poly 1980s car bodies (coupe, sedan, police cruiser) built from side profiles: a lower body with wheel
 * arches, hood and trunk deck, extruded across the car's width, and a greenhouse (windshield, roof, rear window)
 * on top. Each archetype gets its own silhouette (a raked wedge coupe, a three-box sedan, a black-and-white
 * cruiser) plus period detail: grille, square headlamps, tail-lamp bars, chrome or rubber bumpers, side
 * moulding and door seams.
 *
 * Coordinates: +Z forward, +Y up, origin on the ground at the car's centre (matches createVehicleRig).
 */

export type CarStyle = 'coupe' | 'sedan' | 'police';

export interface CarProfile {
  /** Body bottom, beltline (top of doors), hood front edge and trunk deck heights. */
  yBottom: number;
  yBelt: number;
  yNose: number;
  yDeck: number;
  yRoof: number;
  /** Windshield base / roof front / roof rear / rear-window base, along Z. */
  zA: number;
  zRoofF: number;
  zRoofR: number;
  zC: number;
  /** Axle positions (±) and wheel-arch radius. */
  axleZ: number;
  archR: number;
}

export const CAR_PROFILES: Record<CarStyle, (l: number, wheelR: number) => CarProfile> = {
  // Raked wedge: low nose, long windshield, short roof and a fastback down to a kammback tail.
  coupe: (l, r) => ({
    yBottom: r - 0.12, yBelt: 0.78, yNose: 0.6, yDeck: 0.84, yRoof: 1.14,
    zA: 0.42, zRoofF: -0.32, zRoofR: -0.82, zC: -1.6,
    axleZ: l * 0.32, archR: r + 0.07,
  }),
  // Three-box sedan: square nose, upright windshield, long roof, separate trunk deck.
  sedan: (l, r) => ({
    yBottom: r - 0.1, yBelt: 0.9, yNose: 0.84, yDeck: 0.94, yRoof: 1.42,
    zA: 0.62, zRoofF: 0.12, zRoofR: -0.98, zC: -1.32,
    axleZ: l * 0.31, archR: r + 0.07,
  }),
  police: (l, r) => ({
    yBottom: r - 0.1, yBelt: 0.92, yNose: 0.86, yDeck: 0.96, yRoof: 1.44,
    zA: 0.64, zRoofF: 0.12, zRoofR: -1.0, zC: -1.34,
    axleZ: l * 0.31, archR: r + 0.07,
  }),
};

/** Extrudes a side profile (points as [z, y]) across X, centred on `xCenter`, `width` wide. */
function extrudeSide(points: [number, number][], width: number, xCenter = 0, bevel = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 6,
  });
  // shape X -> car Z, extrusion (+Z) -> car -X; centre it on xCenter
  geo.rotateY(-Math.PI / 2);
  geo.translate(xCenter + width * 0.5 - bevel, 0, 0);
  return geo;
}

/** Lower body outline with arches cut over both axles, as a THREE.Shape-ready point list ([z, y]). */
function lowerProfile(p: CarProfile, l: number, wheelR: number): [number, number][] {
  const pts: [number, number][] = [];
  const half = l * 0.5;
  // rear face, trunk deck, rear-window base ... (the greenhouse sits on yBelt between zC and zA)
  pts.push([-half, p.yBottom + 0.04]);
  // top line, rear to front: trunk deck, beltline, hood sloping down to the nose
  let top: [number, number][] = [
    [-half, p.yDeck - 0.1],
    [-half + 0.08, p.yDeck],
    [p.zC, p.yDeck],
    [p.zC + 0.05, p.yBelt],
    [p.zA, p.yBelt],
    [half - 0.12, p.yNose],
    [half, p.yNose - 0.1],
  ];
  // the body line rises into a fender bulge over each arch, so a low hood or deck never cuts into the arch
  const archTop = wheelR + p.archR + 0.07;
  const yAt = (z: number) => {
    for (let i = 1; i < top.length; i++) {
      const [z0, y0] = top[i - 1];
      const [z1, y1] = top[i];
      if (z >= z0 && z <= z1) return z1 === z0 ? Math.max(y0, y1) : y0 + ((z - z0) / (z1 - z0)) * (y1 - y0);
    }
    return top[top.length - 1][1];
  };
  for (const az of [-p.axleZ, p.axleZ]) {
    const z0 = az - p.archR - 0.1;
    const z1 = az + p.archR + 0.1;
    const inside = top.filter(([z]) => z > z0 && z < z1).map(([z, y]) => [z, Math.max(y, archTop)] as [number, number]);
    top = [
      ...top.filter(([z]) => z <= z0),
      [z0, yAt(z0)],
      [z0 + 0.08, Math.max(yAt(z0 + 0.08), archTop)],
      ...inside.filter(([z]) => z > z0 + 0.08 && z < z1 - 0.08),
      [z1 - 0.08, Math.max(yAt(z1 - 0.08), archTop)],
      [z1, yAt(z1)],
      ...top.filter(([z]) => z >= z1),
    ];
  }
  pts.push(...top);
  pts.push([half, p.yBottom + 0.04]);
  // underside, front to rear, with an arch over each axle
  for (const az of [p.axleZ, -p.axleZ]) {
    pts.push([az + p.archR, p.yBottom]);
    pts.push([az + p.archR, wheelR]);
    const seg = 6;
    for (let i = 1; i < seg; i++) {
      const a = (i / seg) * Math.PI;
      pts.push([az + Math.cos(a) * p.archR, wheelR + Math.sin(a) * p.archR]);
    }
    pts.push([az - p.archR, wheelR]);
    pts.push([az - p.archR, p.yBottom]);
  }
  return pts;
}

export interface CarBodyMats {
  body: THREE.Material;
  accent: THREE.Material;
  trim: THREE.Material;
  chrome: THREE.Material;
  glass: THREE.Material;
  head: THREE.Material;
  tail: THREE.Material;
  white: THREE.Material;
  grille: THREE.Material;
}

export interface CarBody {
  group: THREE.Group;
  profile: CarProfile;
  /** Police only: the two lightbar materials (red / blue) the rig flashes. */
  sirenL?: THREE.MeshStandardMaterial;
  sirenR?: THREE.MeshStandardMaterial;
}

export function buildCarBody(style: CarStyle, l: number, w: number, wheelR: number, m: CarBodyMats): CarBody {
  const p = CAR_PROFILES[style](l, wheelR);
  const g = new THREE.Group();
  const half = l * 0.5;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = false) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const mesh = add(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    return mesh;
  };

  // lower body (paint)
  add(extrudeSide(lowerProfile(p, l, wheelR), w, 0, 0.03), m.body, true);

  // greenhouse: tinted glass, with the roof skin and pillars in body colour over it (the coupe's is narrower)
  const gw = style === 'coupe' ? w - 0.34 : w - 0.16;
  add(
    extrudeSide(
      [
        [p.zC + 0.05, p.yBelt - 0.01],
        [p.zRoofR, p.yRoof - 0.04],
        [p.zRoofF, p.yRoof - 0.04],
        [p.zA, p.yBelt - 0.01],
      ],
      gw
    ),
    m.glass,
    true
  );
  add(
    extrudeSide(
      [
        [p.zRoofR - 0.04, p.yRoof - 0.05],
        [p.zRoofR - 0.02, p.yRoof],
        [p.zRoofF + 0.02, p.yRoof],
        [p.zRoofF + 0.04, p.yRoof - 0.05],
      ],
      gw + 0.03
    ),
    m.body
  );
  for (const s of [-1, 1]) {
    const x = s * (gw * 0.5 + 0.005);
    // A- and C-pillars follow the glass slopes; a B-pillar splits the side glass
    const pillar = (z0: number, y0: number, z1: number, y1: number, t: number) =>
      add(extrudeSide([[z0 - t, y0], [z1 - t, y1], [z1 + t, y1], [z0 + t, y0]], 0.04, x), m.body);
    pillar(p.zA - 0.02, p.yBelt, p.zRoofF, p.yRoof - 0.04, 0.05);
    pillar(p.zC + 0.07, p.yBelt, p.zRoofR, p.yRoof - 0.04, style === 'coupe' ? 0.12 : 0.07);
    if (style !== 'coupe') {
      const zB = (p.zRoofF + p.zRoofR) * 0.5 + 0.05;
      box(0.04, p.yRoof - p.yBelt - 0.04, 0.12, x, (p.yRoof + p.yBelt) * 0.5 - 0.02, zB, m.body);
    }
    // side mirror at the A-pillar foot
    box(0.12, 0.08, 0.1, s * (w * 0.5 + 0.04), p.yBelt + 0.06, p.zA - 0.12, m.trim);
    // body-side moulding and door seams
    const moulding = box(0.03, 0.07, l - 0.5, s * (w * 0.5 + 0.005), p.yBelt - 0.22, 0, style === 'sedan' ? m.chrome : m.trim);
    moulding.castShadow = false;
    for (const zs of style === 'coupe' ? [p.zA - 0.08, p.zC + 0.35] : [p.zA - 0.08, (p.zRoofF + p.zRoofR) * 0.5 + 0.05, p.zC + 0.1]) {
      box(0.012, p.yBelt - p.yBottom - 0.12, 0.018, s * (w * 0.5 + 0.004), (p.yBelt + p.yBottom) * 0.5 + 0.02, zs, m.trim);
    }
  }

  // front: grille band and square sealed-beam headlamps (quad lamps on the sedan and cruiser)
  const noseY = style === 'coupe' ? p.yNose - 0.13 : p.yNose - 0.2;
  const skin = half + 0.035; // the bevelled body skin stands 0.03 m proud of ±half
  box(w * 0.86, style === 'coupe' ? 0.12 : 0.2, 0.04, 0, noseY, skin, m.grille);
  for (let i = -3; i <= 3; i++) box(0.025, 0.16, 0.02, i * w * 0.06, noseY, skin + 0.025, m.chrome);
  if (style === 'coupe') {
    // pop-up headlamp covers on the hood and a low lamp strip in the bumper line
    for (const s of [-1, 1]) {
      box(0.42, 0.03, 0.34, s * w * 0.3, p.yNose + 0.02, half - 0.3, m.trim);
      box(0.4, 0.09, 0.04, s * w * 0.3, noseY, skin + 0.02, m.head);
      // seam outlining the pop-up lamp lid on the hood
      box(0.46, 0.012, 0.012, s * w * 0.3, p.yNose + 0.04, half - 0.13, m.grille);
    }
  } else {
    for (const s of [-1, 1])
      for (const k of [0.2, 0.36]) box(0.2, 0.13, 0.04, s * w * k, noseY, skin + 0.02, m.head);
  }
  // rear: tail lamps (a full-width bar on the coupe, wide wrap lamps on the others) and a plate recess
  const tailY = p.yDeck - 0.2;
  if (style === 'coupe') box(w * 0.92, 0.12, 0.04, 0, tailY, -skin - 0.01, m.tail);
  else for (const s of [-1, 1]) box(0.5, 0.18, 0.04, s * (w * 0.5 - 0.3), tailY, -skin - 0.01, m.tail);
  box(0.42, 0.12, 0.03, 0, tailY - (style === 'coupe' ? 0.14 : 0.02), -skin - 0.02, m.white);

  // bumpers: chrome on the sedan, black urethane on the coupe and the cruiser (which also gets a push bar)
  const bumperMat = style === 'sedan' ? m.chrome : m.trim;
  box(w + 0.04, 0.16, 0.16, 0, p.yBottom + 0.1, skin + 0.04, bumperMat);
  box(w + 0.04, 0.16, 0.16, 0, p.yBottom + 0.1, -skin - 0.04, bumperMat);

  const body: CarBody = { group: g, profile: p };
  if (style === 'coupe') {
    // rear deck spoiler and a two-tone accent stripe along the flanks
    box(w - 0.1, 0.05, 0.26, 0, p.yDeck + 0.12, -half + 0.2, m.trim);
    for (const s of [-1, 1]) box(0.08, 0.12, 0.06, s * (w * 0.5 - 0.2), p.yDeck + 0.06, -half + 0.2, m.trim);
    // teal pinstripe along the sill, broken at each arch
    const segs: [number, number][] = [
      [-half + 0.15, -p.axleZ - p.archR - 0.05],
      [-p.axleZ + p.archR + 0.05, p.axleZ - p.archR - 0.05],
      [p.axleZ + p.archR + 0.05, half - 0.15],
    ];
    for (const s of [-1, 1])
      for (const [z0, z1] of segs) if (z1 > z0) box(0.02, 0.08, z1 - z0, s * (w * 0.5 + 0.035), p.yBottom + 0.16, (z0 + z1) * 0.5, m.accent);
  } else if (style === 'police') {
    // black-and-white: white front doors and roof, a gold shield, push bar and a lightbar
    for (const s of [-1, 1]) {
      box(0.02, p.yBelt - p.yBottom - 0.16, p.zA - p.zC - 0.4, s * (w * 0.5 + 0.008), (p.yBelt + p.yBottom) * 0.5 + 0.02, (p.zA + p.zC) * 0.5 + 0.1, m.white);
      box(0.025, 0.16, 0.13, s * (w * 0.5 + 0.02), p.yBelt - 0.12, p.zA - 0.5, m.accent);
    }
    box(gw + 0.035, 0.012, p.zRoofF - p.zRoofR - 0.06, 0, p.yRoof + 0.006, (p.zRoofF + p.zRoofR) * 0.5, m.white);
    // push bar: two uprights and a low cross bar, clear of the headlamps
    box(w * 0.5, 0.08, 0.06, 0, p.yBottom + 0.14, skin + 0.18, m.trim);
    for (const s of [-1, 1]) box(0.06, 0.4, 0.06, s * w * 0.1, p.yBottom + 0.3, skin + 0.18, m.trim);
    body.sirenL = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 });
    body.sirenR = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.9 });
    const barY = p.yRoof + 0.1;
    const barZ = (p.zRoofF + p.zRoofR) * 0.5 + 0.1;
    box(w * 0.78, 0.05, 0.3, 0, p.yRoof + 0.03, barZ, m.trim);
    const bl = box(w * 0.36, 0.13, 0.26, -w * 0.2, barY, barZ, body.sirenL);
    const br = box(w * 0.36, 0.13, 0.26, w * 0.2, barY, barZ, body.sirenR);
    bl.castShadow = br.castShadow = false;
  } else {
    // sedan: chrome window surround along the beltline and a hood ornament
    for (const s of [-1, 1]) box(0.02, 0.03, p.zA - p.zC, s * (gw * 0.5 + 0.02), p.yBelt + 0.01, (p.zA + p.zC) * 0.5, m.chrome);
    box(0.05, 0.06, 0.05, 0, p.yNose + 0.03, half - 0.18, m.chrome);
  }
  return body;
}
