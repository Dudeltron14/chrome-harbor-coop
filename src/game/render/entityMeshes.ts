import * as THREE from 'three';
import { PLAYER_CREW_COLORS } from '../data/itemConfig';
import type { AgentState, ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { PeerStatePacket } from '../net/roomSync';
import { glowsAtNight } from './atmosphere';
import { buildCarBody, type CarBody } from './vehicleBodies';

/** Lamp materials shared by every car (one glow-registry entry each, however many cars spawn). */
let sharedLamps: { head: THREE.MeshStandardMaterial; tail: THREE.MeshStandardMaterial; white: THREE.MeshStandardMaterial; grille: THREE.MeshStandardMaterial } | null = null;
function lampMats() {
  if (!sharedLamps) {
    const head = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffe8a3, emissiveIntensity: 0.9 });
    const tail = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.85 });
    glowsAtNight(head, 'emissiveIntensity', 0.35, 2.2);
    glowsAtNight(tail, 'emissiveIntensity', 0.45, 1.6);
    sharedLamps = {
      head,
      tail,
      white: new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.5, metalness: 0.1 }),
      grille: new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.7, metalness: 0.4 }),
    };
  }
  return sharedLamps;
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Mesh[];
  boostFlames: THREE.Mesh[];
  smokeMesh: THREE.Mesh;
  trunkPivot: THREE.Group;
  /** Van / box-truck barn doors (hinged at the rear corners); `userData.openYaw` is their fully open swing. */
  rearDoors: THREE.Group[];
  ramBumperMesh: THREE.Mesh;
  sirenBarL?: THREE.MeshStandardMaterial;
  sirenBarR?: THREE.MeshStandardMaterial;
  chassisMat: THREE.MeshStandardMaterial;
  /**
   * Rear-bottom-centre of the cargo space (child of bodyGroup, +Z = forward into the hold). Trunk cargo is
   * drawn from here: in a van/truck doorway behind the barn doors, or just under a car's trunk lid.
   */
  cargoAnchor: THREE.Group;
  cargoStyle: 'doors' | 'lid';
  /** Tailpipe tip and rear tyre contact points in vehicle-local space (for exhaust / dust particles). */
  exhaustLocal: THREE.Vector3;
  rearWheelLocal: THREE.Vector3[];
  /** Painted, self-lit cargo-hold interior behind the barn doors (null for lid cars); feedbackFx pulses it. */
  holdMat: THREE.MeshBasicMaterial | null;
}

export interface AgentRig {
  root: THREE.Group;
  /** Hip-pivoted legs and shoulder-pivoted arms so the walk cycle swings from the joints */
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  body: THREE.Group;
  maskMesh: THREE.Mesh;
}

export interface ItemRig {
  root: THREE.Group;
  /** Local-space bounds of the model at rest (for seating it in a trunk or on a floor). */
  bounds: THREE.Box3;
  lidPivot?: THREE.Group;
  innerContentsGroup?: THREE.Group;
  lastContentsSig?: string;
}

function flatMat(color: number, roughness = 0.6, metalness = 0.2): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  });
}

/**
 * Distinct low-poly 1980s vehicle rigs by archetype (coupe, sedan, van, truck, police)
 * with grounded tires (y = 0.00), animated hinged rear trunks, optional Armored Ram Bumper, and Police lightbars.
 */
export function createVehicleRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper'>): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // the cruiser wears a black-and-white scheme whatever colour it was spawned with (doors and roof go white)
  const chassisMat = flatMat(v.archetype === 'police' ? 0x16181d : v.color, 0.45, 0.22);
  const accentMat = flatMat(v.accentColor, 0.4, 0.22);
  const trimMat = flatMat(0x2d323b, 0.68, 0.22);
  const chromeMat = flatMat(0xdbe2ea, 0.24, 0.72);
  const glassMat = flatMat(0x3a566e, 0.16, 0.5);

  const w = spec.width;
  const l = spec.length;
  const wheelR = v.archetype === 'truck' ? 0.44 : v.archetype === 'van' ? 0.41 : 0.38;

  // Lower chassis body
  const lowerH = v.archetype === 'van' ? 0.85 : v.archetype === 'truck' ? 0.75 : 0.54;
  const lowerY = wheelR - 0.04 + lowerH * 0.5;
  // A van's rear is an open cargo hold (built below), so its solid lower body stops at the hold's bulkhead.
  const vanHoldD = v.archetype === 'van' ? 3.05 : 0; // deep enough for three rows of two pallets
  const isCar = v.archetype === 'coupe' || v.archetype === 'sedan' || v.archetype === 'police';
  const lamps = lampMats();
  // Cars get a profiled body (vehicleBodies.ts); vans and trucks keep their box bodies.
  let car: CarBody | null = null;
  if (isCar) {
    car = buildCarBody(v.archetype as 'coupe' | 'sedan' | 'police', l, w, wheelR, {
      body: chassisMat,
      accent: accentMat,
      trim: trimMat,
      chrome: brightChrome(),
      glass: glassMat,
      head: lamps.head,
      tail: lamps.tail,
      white: lamps.white,
      grille: lamps.grille,
    });
    bodyGroup.add(car.group);
  } else {
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, l - vanHoldD), chassisMat);
  lowerBody.position.set(0, lowerY, vanHoldD * 0.5);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyGroup.add(lowerBody);

  // Rocker sill skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, l - 0.4), trimMat);
  skirt.position.set(0, wheelR, 0);
  bodyGroup.add(skirt);
  }

  // Neon accent beltline
  if (isCar) {
    // (cars carry their own moulding and livery)
  } else if (vanHoldD > 0) {
    // the van's hold is open inside, so its beltline is two side strips rather than one slab through the hold
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, l - 0.12), accentMat);
      side.position.set(s * (w * 0.5 + 0.0), lowerY + lowerH * 0.28, 0);
      bodyGroup.add(side);
    }
  } else {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, l - 0.12), accentMat);
    stripe.position.set(0, lowerY + lowerH * 0.28, 0);
    bodyGroup.add(stripe);
  }

  let sirenBarL: THREE.MeshStandardMaterial | undefined;
  let sirenBarR: THREE.MeshStandardMaterial | undefined;

  if (v.archetype === 'van') {
    // Tall boxy utility cargo van cabin
    const upperH = 0.88;
    const upperFront = -0.2 + (l - 0.55) * 0.5;
    const holdFront = -l * 0.5 + vanHoldD;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, upperH, upperFront - holdFront), chassisMat);
    upper.position.set(0, lowerY + lowerH * 0.5 + upperH * 0.5, (upperFront + holdFront) * 0.5);
    // the hold: a real open shell (floor, walls, roof, bulkhead) the load sits inside
    const floorTop = wheelR + 0.06;
    const top = lowerY + lowerH * 0.5 + upperH;
    bodyGroup.add(...cargoHoldShell(w, w - 0.08, wheelR - 0.04, floorTop, lowerY + lowerH * 0.5, top, -l * 0.5, holdFront, chassisMat));
    // painted slot outlines on the hold floor: six pallet bays (two abreast, three deep), so "HOLD 1/6" reads
    const slotMat = (holdSlotMat ??= new THREE.MeshBasicMaterial({ color: 0x9a7f22 }));
    const s = 0.88;
    for (let row = 0; row < 3; row++)
      for (const cx of [-0.47, 0.47]) {
        const cz = -l * 0.5 + 0.12 + 0.45 + row * 0.95;
        for (const [bw, bd, ox, oz] of [
          [s, 0.025, 0, -s / 2],
          [s, 0.025, 0, s / 2],
          [0.025, s, -s / 2, 0],
          [0.025, s, s / 2, 0],
        ] as const) {
          const line = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.004, bd), slotMat);
          line.position.set(cx + ox, floorTop + 0.004, cz + oz);
          bodyGroup.add(line);
        }
      }
    upper.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.58, 0.12), glassMat);
    windshield.position.set(0, lowerY + lowerH * 0.5 + 0.36, l * 0.5 - 0.42);
    bodyGroup.add(upper, windshield);
    // cab side windows, and the freight company's livery panel on each side of the hold
    for (const s of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.95), glassMat);
      win.position.set(s * ((w - 0.08) * 0.5 + 0.005), lowerY + lowerH * 0.5 + 0.4, upperFront - 0.62);
      bodyGroup.add(win);
    }
    bodyGroup.add(...liveryPanels(w * 0.5 + 0.012, lowerY + lowerH * 0.5 + 0.12, -l * 0.5 + vanHoldD * 0.5, vanHoldD - 0.4, 0.62));
  } else if (v.archetype === 'truck') {
    // Cab-over freight box truck
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 1.15, 1.55), chassisMat);
    cab.position.set(0, lowerY + lowerH * 0.5 + 0.55, l * 0.5 - 0.9);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.6, 0.12), glassMat);
    windshield.position.set(0, lowerY + lowerH * 0.5 + 0.72, l * 0.5 - 0.12);
    for (const s of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.7), glassMat);
      win.position.set(s * ((w - 0.1) * 0.5 + 0.005), lowerY + lowerH * 0.5 + 0.75, l * 0.5 - 0.55);
      bodyGroup.add(win);
    }
    const boxBottom = lowerY + lowerH * 0.5 - 0.025;
    const boxRear = -0.82 - (l - 1.9) * 0.5;
    const boxMat = flatMat(0xe5e7eb, 0.78, 0.08);
    const cargoBox = new THREE.Group();
    cargoBox.add(...cargoHoldShell(w + 0.06, w + 0.06, boxBottom, boxBottom + 0.045, boxBottom + 0.045, boxBottom + 1.75, boxRear, boxRear + (l - 1.9), boxMat));
    // (the flanks carry the freight livery panels, added below)
    cargoBox.add(...liveryPanels((w + 0.06) * 0.5 + 0.022, boxBottom + 0.95, boxRear + (l - 1.9) * 0.5, l - 2.4, 0.95));
    bodyGroup.add(cab, windshield, cargoBox);
  } else if (car) {
    sirenBarL = car.sirenL;
    sirenBarR = car.sirenR;
  }

  // Van and box truck load through swinging rear barn doors: a dark cargo hold shows behind them when open.
  const rearDoors: THREE.Group[] = [];
  let holdMat: THREE.MeshBasicMaterial | null = null;
  if (v.archetype === 'van' || v.archetype === 'truck') {
    const isVan = v.archetype === 'van';
    const doorW = isVan ? w - 0.08 : w + 0.06;
    const bottom = isVan ? wheelR + 0.02 : lowerY + lowerH * 0.5 - 0.02;
    const top = isVan ? lowerY + lowerH * 0.5 + 0.86 : lowerY + lowerH * 0.5 + 1.72;
    const rearZ = isVan ? -l * 0.5 : -0.82 - (l - 1.9) * 0.5;
    const doorH = top - bottom;
    // A painted one-point-perspective interior (ribbed walls, plank floor, dome lamp) so the open doors show
    // a lit hold for the load to stand against instead of a black slab.
    // (the hold is the open shell built with the body; nothing painted on the rear face)
    const doorMat = isVan ? chassisMat : flatMat(0xe5e7eb, 0.78, 0.08);
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set(side * doorW * 0.5, bottom, rearZ - 0.035);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.5 - 0.02, doorH, 0.05), doorMat);
      panel.position.set(-side * (doorW * 0.25), doorH * 0.5, 0);
      panel.castShadow = true;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.05), chromeMat);
      handle.position.set(-side * (doorW * 0.5 - 0.12), doorH * 0.5, -0.04);
      hinge.add(panel, handle);
      if (isVan) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.5 - 0.22, 0.34, 0.02), glassMat);
        win.position.set(-side * (doorW * 0.25), doorH - 0.3, -0.03);
        hinge.add(win);
      }
      // Swing out and back along the flank (left door turns +Y, right door -Y)
      hinge.userData.openYaw = side < 0 ? 1.95 : -1.95;
      bodyGroup.add(hinge);
      rearDoors.push(hinge);
    }
  }

  // Animated Hinged Trunk Lid (at rear -Z)
  const trunkPivot = new THREE.Group();
  // a profiled car's lid is its trunk deck, hinged at the rear-window base
  const deckLen = car ? car.profile.zC + l * 0.5 - 0.1 : 0.82;
  if (car) trunkPivot.position.set(0, car.profile.yDeck + 0.005, car.profile.zC);
  else trunkPivot.position.set(0, lowerY + lowerH * 0.5, -l * 0.5 + 0.85);
  // (the cruiser's lid is white, so it reads as black-and-white from the chase camera too)
  const trunkLid = new THREE.Mesh(new THREE.BoxGeometry(w - (car ? 0.14 : 0.26), car ? 0.03 : 0.07, deckLen), v.archetype === 'police' ? lamps.white : chassisMat);
  trunkLid.position.set(0, car ? 0.015 : 0.03, -deckLen * 0.5 - (car ? 0.02 : -0.01));
  trunkPivot.add(trunkLid);
  trunkLid.visible = v.archetype !== 'van' && v.archetype !== 'truck'; // barn-door vehicles load through the doors
  bodyGroup.add(trunkPivot);

  // Front & Rear Bumpers + Grille + Lights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.22, 0.22), chromeMat);
  frontBumper.position.set(0, wheelR + 0.05, l * 0.5 + 0.05);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.22, 0.22), chromeMat);
  // a van's bumper sits under the hold sill so the load rests on the floor, not on the bumper
  rearBumper.position.set(0, v.archetype === 'van' ? wheelR - 0.08 : wheelR + 0.05, -l * 0.5 - 0.05);
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.06), flatMat(0xf3f4f6, 0.5, 0.1));
  if (v.archetype === 'van') rearPlate.position.set(0, wheelR - 0.08, -l * 0.5 - 0.17);
  else rearPlate.position.set(0, lowerY - 0.03, -l * 0.5 - 0.02);
  if (!car) bodyGroup.add(frontBumper, rearBumper, rearPlate); // cars bring their own bumpers and plate

  // Heavy Armored Steel Ram Bumper (visible when equipped on Vans/Trucks/Police!)
  // (on a car it is a low steel push bar across the grille; vans and trucks get the full armoured slab)
  const ramBumperMesh = new THREE.Mesh(
    car ? new THREE.BoxGeometry(w * 0.82, 0.16, 0.12) : new THREE.BoxGeometry(w + 0.24, 0.58, 0.42),
    flatMat(0x1f2937, 0.5, 0.7)
  );
  if (car) ramBumperMesh.position.set(0, car.profile.yBottom + 0.12, l * 0.5 + 0.24); // below the lamps
  else ramBumperMesh.position.set(0, wheelR + 0.22, l * 0.5 + 0.22);
  ramBumperMesh.visible = v.hasRamBumper;
  bodyGroup.add(ramBumperMesh);

  if (!car) {
    // cab mirrors on arms and a door seam on each side
    const cabZ = v.archetype === 'truck' ? l * 0.5 - 0.35 : l * 0.5 - 0.65;
    const mirY = v.archetype === 'truck' ? lowerY + lowerH * 0.5 + 0.7 : lowerY + lowerH * 0.5 + 0.35;
    for (const s of [-1, 1]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.14), trimMat);
      mir.position.set(s * (w * 0.5 + 0.16), mirY, cabZ);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.03), trimMat);
      arm.position.set(s * (w * 0.5 + 0.05), mirY - 0.08, cabZ);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.0, 0.02), trimMat);
      seam.position.set(s * (w * 0.5 + 0.002 - (v.archetype === 'truck' ? 0.05 : 0.04)), lowerY + 0.35, cabZ - 0.75);
      bodyGroup.add(mir, arm, seam);
    }
    // a dark grille behind the lamps, and fender flares over the wheels so the box body reads as a vehicle
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.3, 0.04), lamps.grille);
    grille.position.set(0, lowerY + 0.06, l * 0.5 + 0.01);
    bodyGroup.add(grille);
    const axle = l * 0.31;
    for (const s of [-1, 1])
      for (const az of [axle, -axle]) {
        // dark wheel well on the body side, so the tucked-in tyre sits in an arch
        const well = new THREE.Mesh(new THREE.BoxGeometry(0.02, wheelR * 0.9, wheelR * 2.4), lamps.grille);
        well.position.set(s * (w * 0.5 + 0.006), wheelR * 1.35, az);
        const lip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, wheelR * 2.6), trimMat);
        lip.position.set(s * (w * 0.5 + 0.02), wheelR * 1.8 + 0.035, az);
        bodyGroup.add(well, lip);
      }
  }
  const headMat = lamps.head;
  const tailMat = lamps.tail;
  for (const sx of car ? [] : [-(w * 0.35), w * 0.35]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.08), headMat);
    hl.position.set(sx, lowerY + 0.06, l * 0.5 + 0.02);
    const doors = v.archetype === 'van' || v.archetype === 'truck';
    const tl = new THREE.Mesh(doors ? new THREE.BoxGeometry(0.07, 0.4, 0.12) : new THREE.BoxGeometry(0.38, 0.16, 0.08), tailMat);
    // barn-door vehicles carry their tail lights on the corner posts, clear of the open doorway
    if (doors) tl.position.set(Math.sign(sx) * (w * 0.5 - 0.005), lowerY + 0.06, (v.archetype === 'truck' ? -0.82 - (l - 1.9) * 0.5 : -l * 0.5) + 0.07);
    else tl.position.set(sx, lowerY + 0.06, -l * 0.5 - 0.02);
    bodyGroup.add(hl, tl);
    if (doors) {
      // brake/tail cluster and amber turn lamp on the rear bumper face, visible from the chase camera
      const by = v.archetype === 'van' ? wheelR - 0.08 : wheelR + 0.05;
      const bz = -l * 0.5 - 0.165;
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.04), tailMat);
      brake.position.set(Math.sign(sx) * (w * 0.5 - 0.24), by, bz);
      const amber = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.04), amberLamp());
      amber.position.set(Math.sign(sx) * (w * 0.5 - 0.5), by, bz);
      bodyGroup.add(brake, amber);
    }
  }
  if (v.archetype === 'truck') {
    // red clearance markers across the top of the box's rear edge
    const boxTop = lowerY + lowerH * 0.5 - 0.025 + 1.75;
    const boxRear = -0.82 - (l - 1.9) * 0.5;
    for (const mx of [-0.9, -0.15, 0, 0.15, 0.9]) {
      const mk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.04), tailMat);
      mk.position.set(mx, boxTop + 0.04, boxRear - 0.02);
      bodyGroup.add(mk);
    }
  }

  // Boost flame: a soft additive torch out of the tailpipe (hot white core inside an orange plume), so it reads
  // as fire, not as solid yellow spikes. Built pointing down -Z from the pipe tip; syncVehicleRig flickers it.
  const boostFlames: THREE.Mesh[] = [];
  const flameTipZ = -l * 0.5 - 0.2;
  for (const layer of [
    { r: 0.17, len: 1.05, color: 0xff6a1f, opacity: 0.55 },
    { r: 0.085, len: 0.62, color: 0xfff1c4, opacity: 0.9 },
  ]) {
    const geo = new THREE.ConeGeometry(layer.r, layer.len, 8, 1, true);
    geo.translate(0, layer.len * 0.5, 0); // wide base at the pipe, tip trailing behind
    geo.rotateX(Math.PI / 2);
    geo.rotateZ(Math.PI); // keep the seam underneath
    const flame = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: layer.color, transparent: true, opacity: layer.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    );
    flame.position.set(-w * 0.3, wheelR - 0.1, flameTipZ);
    flame.rotation.y = Math.PI;
    flame.visible = false;
    flame.renderOrder = 6;
    bodyGroup.add(flame);
    boostFlames.push(flame);
  }
  const smokeMesh = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.48, 0),
    new THREE.MeshBasicMaterial({ color: 0x4b5563, transparent: true, opacity: 0.65 })
  );
  smokeMesh.position.set(0, lowerY + 0.6, l * 0.35);
  smokeMesh.visible = false;
  bodyGroup.add(smokeMesh);

  // 4 Grounded Wheels (center at y = wheelR -> tire bottoms flush at y = 0.00!)
  const tireMat = flatMat(0x1b1e23, 0.92, 0.05);
  const rimMat = flatMat(0xd1d5db, 0.3, 0.7);
  const axleZ = car ? car.profile.axleZ : l * 0.31;
  const trackX = w * 0.5 - 0.16; // tyres tuck inside the body sides (cars into their arches, vans/trucks under the flares)
  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Mesh[] = [];

  for (const wp of [
    { x: -trackX, z: axleZ, front: true },
    { x: trackX, z: axleZ, front: true },
    { x: -trackX, z: -axleZ, front: false },
    { x: trackX, z: -axleZ, front: false },
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, wheelR, wp.z);
    root.add(pivot);
    const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.28, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.castShadow = true;
    const hubGeo = new THREE.CylinderGeometry(wheelR * 0.55, wheelR * 0.55, 0.3, 8);
    hubGeo.rotateZ(Math.PI / 2);
    wheel.add(new THREE.Mesh(hubGeo, rimMat));
    pivot.add(wheel);
    if (v.archetype === 'truck' && !wp.front) {
      // dual rear wheels on the box truck
      const dual = new THREE.Mesh(wheelGeo, tireMat);
      dual.position.x = -Math.sign(wp.x) * 0.3;
      wheel.add(dual);
    }
    wheelMeshes.push(wheel);
    if (wp.front) frontWheelPivots.push(pivot);
  }

  // Cargo anchor: barn-door vehicles show their load in the doorway, lid cars just under the trunk deck.
  const cargoAnchor = new THREE.Group();
  const cargoStyle: 'doors' | 'lid' = v.archetype === 'van' || v.archetype === 'truck' ? 'doors' : 'lid';
  // (doorway cargo sits just proud of the dark hold panel (0.022 m behind the body), resting on the sill)
  if (v.archetype === 'van') cargoAnchor.position.set(0, wheelR + 0.06, -l * 0.5 + 0.12);
  else if (v.archetype === 'truck') cargoAnchor.position.set(0, lowerY + lowerH * 0.5 + 0.02, -0.82 - (l - 1.9) * 0.5 + 0.12);
  else if (car) cargoAnchor.position.set(0, car.profile.yDeck - 0.02, -l * 0.5 + 0.22);
  else cargoAnchor.position.set(0, lowerY + lowerH * 0.5, -l * 0.5 + 0.22);
  bodyGroup.add(cargoAnchor);

  // Chrome tailpipe poking out under the rear bumper (exhaust puffs come from its tip)
  const exhaustLocal = new THREE.Vector3(-w * 0.3, wheelR - 0.1, -l * 0.5 - 0.2);
  const pipeGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.3, 6);
  pipeGeo.rotateX(Math.PI / 2);
  const pipe = new THREE.Mesh(pipeGeo, chromeMat);
  pipe.position.set(exhaustLocal.x, exhaustLocal.y, exhaustLocal.z + 0.13);
  bodyGroup.add(pipe);
  const rearWheelLocal = [new THREE.Vector3(-trackX, 0.08, -axleZ - wheelR * 0.4), new THREE.Vector3(trackX, 0.08, -axleZ - wheelR * 0.4)];

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelMeshes,
    boostFlames,
    smokeMesh,
    trunkPivot,
    rearDoors,
    ramBumperMesh,
    sirenBarL,
    sirenBarR,
    chassisMat,
    cargoAnchor,
    cargoStyle,
    exhaustLocal,
    rearWheelLocal,
    holdMat,
  };
}

/**
 * An open cargo hold: floor, side walls, roof and front bulkhead, open at the rear (zRear) for the barn doors.
 * Outside faces use the body material; the inside is a dark neutral liner with a lit roof lamp strip, so kraft
 * cartons and pallets read against it.
 */
function cargoHoldShell(
  wLow: number, wHigh: number, yBase: number, floorTop: number, ySplit: number, yTop: number,
  zRear: number, zFront: number, bodyMat: THREE.Material,
): THREE.Mesh[] {
  const t = 0.06;
  const d = zFront - zRear;
  const zc = (zFront + zRear) * 0.5;
  const linerMat = holdLinerMat ??= new THREE.MeshStandardMaterial({ color: 0x4a4f5c, roughness: 0.85, metalness: 0.1 });
  const floorMat = holdFloorMat ??= new THREE.MeshStandardMaterial({ color: 0x2c2a2e, roughness: 0.9, metalness: 0.05 });
  const lampMat = holdLampMat ??= new THREE.MeshBasicMaterial({ color: 0xfff1d0 });
  const out: THREE.Mesh[] = [];
  const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number, m: THREE.Material, shadow = false) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m);
    b.position.set(x, y, z);
    b.castShadow = shadow;
    b.receiveShadow = true;
    out.push(b);
  };
  box(wLow, floorTop - yBase, d, 0, (floorTop + yBase) * 0.5, zc, bodyMat, true); // floor slab
  box(wLow - 2 * t - 0.02, 0.01, d - 0.04, 0, floorTop - 0.004, zc, floorMat); // floor deck
  for (const s of [-1, 1]) {
    if (ySplit > floorTop + 0.01) box(t, ySplit - floorTop, d, s * (wLow * 0.5 - t * 0.5), (ySplit + floorTop) * 0.5, zc, bodyMat, true);
    box(t, yTop - ySplit, d, s * (wHigh * 0.5 - t * 0.5), (yTop + ySplit) * 0.5, zc, bodyMat, true);
    // liner on the inside of each wall (follows the narrower upper wall line all the way down)
    box(0.012, yTop - floorTop - t, d - 0.02, s * (wHigh * 0.5 - t - 0.007), (yTop - t + floorTop) * 0.5, zc, linerMat);
  }
  box(wHigh, t, d, 0, yTop - t * 0.5, zc, bodyMat, true); // roof
  box(wHigh - 2 * t, yTop - floorTop - t, 0.012, 0, (yTop - t + floorTop) * 0.5, zFront - 0.007, linerMat); // bulkhead liner
  box(0.12, 0.02, Math.min(1.2, d * 0.5), 0, yTop - t - 0.012, zc, lampMat); // roof lamp strip
  return out;
}
let holdLinerMat: THREE.MeshStandardMaterial | undefined;
let holdFloorMat: THREE.MeshStandardMaterial | undefined;
let holdLampMat: THREE.MeshBasicMaterial | undefined;
let holdSlotMat: THREE.MeshBasicMaterial | undefined;

let amberMat: THREE.MeshStandardMaterial | undefined;
function amberLamp(): THREE.MeshStandardMaterial {
  if (!amberMat) {
    amberMat = new THREE.MeshStandardMaterial({ color: 0xffa630, emissive: 0xff8a00, emissiveIntensity: 0.5 });
    glowsAtNight(amberMat, 'emissiveIntensity', 0.3, 1.2);
  }
  return amberMat;
}

/** Bright, low-metal chrome so bumpers and grille bars read as chrome without an environment map. */
let brightChromeMat: THREE.MeshStandardMaterial | undefined;
function brightChrome(): THREE.MeshStandardMaterial {
  return (brightChromeMat ??= new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.22, metalness: 0.25 }));
}

/** Shared side livery for the crew's freight vans and trucks: "HARBOR FREIGHT CO." over pastel 1980s stripes. */
let liveryMat: THREE.MeshStandardMaterial | null | undefined;
function liveryMaterial(): THREE.MeshStandardMaterial | null {
  if (liveryMat !== undefined) return liveryMat;
  liveryMat = null;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f1ece2';
  ctx.fillRect(0, 0, 512, 128);
  const stripes = ['#ff5fa2', '#ffb347', '#4ff0b0', '#5ec8ff'];
  stripes.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, 86 + i * 9, 512, 7);
  });
  ctx.fillStyle = '#1d1b2e';
  const label = 'HARBOR FREIGHT CO.';
  let px = 46;
  ctx.font = `italic 900 ${px}px "Arial Black", Impact, sans-serif`;
  const fit = (512 - 44) / ctx.measureText(label).width;
  if (fit < 1) px = Math.floor(px * fit);
  ctx.font = `italic 900 ${px}px "Arial Black", Impact, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 22, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  liveryMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.05 });
  return liveryMat;
}

/** A livery panel on each flank, centred at (±x, y, z), `len` long and `h` tall, reading correctly from outside. */
function liveryPanels(x: number, y: number, z: number, len: number, h: number): THREE.Mesh[] {
  const mat = liveryMaterial();
  if (!mat) return [];
  return [-1, 1].map((s) => {
    const geo = new THREE.PlaneGeometry(len, h);
    geo.rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s * x, y, z);
    return m;
  });
}

let holdTex: THREE.Texture | null | undefined;
/** Cargo-hold interior seen through open barn doors, painted once and shared by every van/truck. */
function holdInteriorTexture(): THREE.Texture | null {
  if (holdTex !== undefined) return holdTex;
  holdTex = null;
  if (typeof document === 'undefined') return null;
  const W = 128;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  // back wall rectangle (vanishing box)
  const bx0 = W * 0.3, bx1 = W * 0.7, by0 = H * 0.26, by1 = H * 0.62;
  const quad = (pts: number[][], fill: string | CanvasGradient) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  // ceiling, walls, floor
  quad([[0, 0], [W, 0], [bx1, by0], [bx0, by0]], '#2a2230');
  let grd = g.createLinearGradient(0, 0, bx0, 0);
  grd.addColorStop(0, '#2c2530');
  grd.addColorStop(1, '#5a4a48');
  quad([[0, 0], [bx0, by0], [bx0, by1], [0, H]], grd);
  grd = g.createLinearGradient(W, 0, bx1, 0);
  grd.addColorStop(0, '#2c2530');
  grd.addColorStop(1, '#5a4a48');
  quad([[W, 0], [bx1, by0], [bx1, by1], [W, H]], grd);
  grd = g.createLinearGradient(0, H, 0, by1);
  grd.addColorStop(0, '#6e5236');
  grd.addColorStop(1, '#4a3a2c');
  quad([[0, H], [bx0, by1], [bx1, by1], [W, H]], grd);
  quad([[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]], '#6a5a52');
  // wall ribs and floor planks converging on the back wall
  g.strokeStyle = 'rgba(20, 14, 22, 0.55)';
  g.lineWidth = 1.5;
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    g.beginPath();
    g.moveTo(t * bx0, t * by0);
    g.lineTo(t * bx0, H - t * (H - by1));
    g.moveTo(W - t * (W - bx1), t * by0);
    g.lineTo(W - t * (W - bx1), H - t * (H - by1));
    g.stroke();
  }
  g.strokeStyle = 'rgba(30, 18, 10, 0.5)';
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    g.beginPath();
    g.moveTo(t * W, H);
    g.lineTo(bx0 + t * (bx1 - bx0), by1);
    g.stroke();
  }
  // tie-down rail along both walls
  g.strokeStyle = 'rgba(200, 190, 170, 0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, H * 0.72);
  g.lineTo(bx0, by1 - (by1 - by0) * 0.25);
  g.moveTo(W, H * 0.72);
  g.lineTo(bx1, by1 - (by1 - by0) * 0.25);
  g.stroke();
  // dome lamp and its warm pool of light
  const glow = g.createRadialGradient(W * 0.5, H * 0.14, 2, W * 0.5, H * 0.3, W * 0.62);
  glow.addColorStop(0, 'rgba(255, 220, 160, 0.55)');
  glow.addColorStop(0.5, 'rgba(255, 190, 120, 0.18)');
  glow.addColorStop(1, 'rgba(255, 190, 120, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff4d8';
  g.fillRect(W * 0.4, H * 0.1, W * 0.2, H * 0.035);
  holdTex = new THREE.CanvasTexture(c);
  holdTex.colorSpace = THREE.SRGBColorSpace;
  return holdTex;
}

export function syncVehicleRig(rig: VehicleRig, v: VehicleState, elapsed: number): void {
  rig.root.position.set(v.pos.x, v.pos.y, v.pos.z);
  rig.root.rotation.y = v.yaw;
  rig.bodyGroup.rotation.x = v.pitch;
  rig.bodyGroup.rotation.z = v.roll;
  rig.ramBumperMesh.visible = v.hasRamBumper;

  // Smooth hinged trunk animation
  const targetTrunkRot = v.trunkOpen ? -1.05 : 0;
  rig.trunkPivot.rotation.x += (targetTrunkRot - rig.trunkPivot.rotation.x) * 0.2;
  for (const d of rig.rearDoors) {
    const target = v.trunkOpen ? (d.userData.openYaw as number) : 0;
    d.rotation.y += (target - d.rotation.y) * 0.16;
  }

  for (const p of rig.frontWheelPivots) p.rotation.y = -v.steerAngle * 0.45;
  for (const w of rig.wheelMeshes) w.rotation.x = v.wheelSpin;
  for (let i = 0; i < rig.boostFlames.length; i++) {
    const f = rig.boostFlames[i];
    f.visible = v.boosting;
    if (v.boosting) {
      const flick = 0.75 + Math.sin(elapsed * 47 + i * 1.7) * 0.18 + Math.sin(elapsed * 83 + i) * 0.1;
      f.scale.set(0.9 + flick * 0.15, 0.9 + flick * 0.15, flick);
    }
  }
  rig.smokeMesh.visible = v.health < v.maxHealth * 0.45 || v.disabled;
  if (rig.smokeMesh.visible) {
    rig.smokeMesh.position.y = 1.2 + ((elapsed * 1.4) % 0.8);
    const s = 0.7 + ((elapsed * 1.4) % 0.8);
    rig.smokeMesh.scale.set(s, s, s);
  }
  if (rig.sirenBarL && rig.sirenBarR) {
    const flash = Math.sin(elapsed * 14) > 0;
    rig.sirenBarL.emissiveIntensity = v.sirenActive ? (flash ? 1.8 : 0.2) : 0.25;
    rig.sirenBarR.emissiveIntensity = v.sirenActive ? (!flash ? 1.8 : 0.2) : 0.25;
  }
  rig.chassisMat.emissive.setHex(v.impactFlash > 0.1 ? 0x552211 : 0x000000);
  rig.chassisMat.emissiveIntensity = v.impactFlash;
}

function hashColor(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Box with bevelled-looking proportions: a slightly tapered low-poly prism (wider at the top when taper > 1). */
function taperedBox(w: number, h: number, d: number, taper: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < 0) {
      pos.setX(i, pos.getX(i) / taper);
      pos.setZ(i, pos.getZ(i) / Math.sqrt(taper));
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Low-poly 1980s character: open sport jacket (suitColor) over a tee (tieColor), high-waisted
 * jeans, sneakers, feathered hair and aviators. Joints pivot at hips/shoulders for the walk cycle.
 * Hair, skin and jeans vary per character from the colour seed so crowds don't look cloned.
 */
export function createAgentRig(suitColor: number, tieColor: number): AgentRig {
  const seed = (suitColor * 31 + tieColor) % 9973;
  const r = (k: number) => hashColor(seed + k);
  const skins = [0xf1c7a5, 0xe0a983, 0xc68863, 0x9a6444, 0x6e452e];
  const hairs = [0x2b1d14, 0x5a3a22, 0x8a5a2b, 0xd9b26a, 0x1a1a1a, 0x7a2e1e];
  const jeansCols = [0x3a5f8f, 0x2c4a73, 0x5a7fa8, 0x3d3d46];
  const skinMat = flatMat(skins[Math.floor(r(1) * skins.length)], 0.75, 0.02);
  const hairMat = flatMat(hairs[Math.floor(r(2) * hairs.length)], 0.7, 0.05);
  const jacketMat = flatMat(suitColor, 0.7, 0.06);
  const lapelMat = flatMat(new THREE.Color(suitColor).multiplyScalar(0.75).getHex(), 0.7, 0.06);
  const teeMat = flatMat(tieColor, 0.85, 0.02);
  const jeansMat = flatMat(jeansCols[Math.floor(r(3) * jeansCols.length)], 0.85, 0.02);
  const shoeMat = flatMat(0xf2f2ee, 0.6, 0.02);
  const soleMat = flatMat(0xd9483b, 0.6, 0.02);
  const beltMat = flatMat(0x3b2415, 0.5, 0.3);
  const shadeMat = flatMat(0x1b1b22, 0.15, 0.85);
  const frameMat = flatMat(0xd4af37, 0.3, 0.9);

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(0.9); // ~1.85 m tall
  root.add(body);

  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, 0.86, 0);
    const thigh = new THREE.Mesh(taperedBox(0.17, 0.44, 0.19, 1.15), jeansMat);
    thigh.position.y = -0.22;
    // knee joint: shin, shoe and sole hang from it so a heavy carry can bend the knees
    const knee = new THREE.Group();
    knee.position.y = -0.42;
    const shin = new THREE.Mesh(taperedBox(0.15, 0.4, 0.17, 1.1), jeansMat);
    shin.position.y = -0.2;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.3), shoeMat);
    shoe.position.set(0, -0.4, 0.05);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.035, 0.31), soleMat);
    sole.position.set(0, -0.445, 0.05);
    knee.add(shin, shoe, sole);
    hip.add(thigh, knee);
    hip.userData.knee = knee;
    return hip;
  };
  // Right-hand side is local -X (the body faces +Z).
  const rightLeg = makeLeg(-1);
  const leftLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // pelvis + belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.22), jeansMat);
  pelvis.position.y = 0.9;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.05, 0.23), beltMat);
  belt.position.y = 0.97;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.02), frameMat);
  buckle.position.set(0, 0.97, 0.12);
  body.add(pelvis, belt, buckle);

  // torso: tee underneath, open jacket with shoulder pads (very 1980s) and lapels
  const tee = new THREE.Mesh(taperedBox(0.4, 0.56, 0.22, 1.12), teeMat);
  tee.position.y = 1.27;
  const jacketL = new THREE.Mesh(taperedBox(0.17, 0.6, 0.26, 1.15), jacketMat);
  jacketL.position.set(-0.155, 1.27, 0);
  const jacketR = jacketL.clone();
  jacketR.position.x = 0.155;
  const back = new THREE.Mesh(taperedBox(0.48, 0.6, 0.06, 1.15), jacketMat);
  back.position.set(0, 1.27, -0.11);
  const pads = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.27), jacketMat);
  pads.position.y = 1.55;
  const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.02), lapelMat);
  lapelL.position.set(-0.08, 1.4, 0.135);
  lapelL.rotation.z = -0.25;
  const lapelR = lapelL.clone();
  lapelR.position.x = 0.08;
  lapelR.rotation.z = 0.25;
  body.add(tee, jacketL, jacketR, back, pads, lapelL, lapelR);

  // head: neck, face, nose, feathered hair, aviators
  const head = new THREE.Group();
  head.position.y = 1.62;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.11), skinMat);
  neck.position.y = 0.0;
  const face = new THREE.Mesh(taperedBox(0.25, 0.3, 0.26, 0.88), skinMat);
  face.position.y = 0.19;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.07, 0.05), skinMat);
  nose.position.set(0, 0.17, 0.14);
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.11, 0.3), hairMat);
  hairTop.position.set(0, 0.36, -0.01);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.08), hairMat);
  hairBack.position.set(0, 0.22, -0.13);
  const hairFlick = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.1), hairMat);
  hairFlick.position.set(-0.03, 0.33, 0.11);
  hairFlick.rotation.z = 0.12;
  const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.02), shadeMat);
  lensL.position.set(-0.06, 0.22, 0.135);
  const lensR = lensL.clone();
  lensR.position.x = 0.06;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.015), frameMat);
  bridge.position.set(0, 0.25, 0.14);
  head.add(neck, face, nose, hairTop, hairBack, hairFlick, lensL, lensR, bridge);
  body.add(head);

  // ski mask overlay (agent.masked)
  const maskMesh = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.34, 0.3), flatMat(0x111827, 0.95, 0.02));
  maskMesh.position.set(0, 0.2, 0);
  maskMesh.visible = false;
  head.add(maskMesh);

  const makeArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.29, 1.5, 0);
    const upper = new THREE.Mesh(taperedBox(0.14, 0.34, 0.15, 1.1), jacketMat);
    upper.position.y = -0.17;
    const fore = new THREE.Mesh(taperedBox(0.12, 0.28, 0.13, 1.1), jacketMat);
    fore.position.y = -0.47;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.04, 0.135), teeMat); // pushed-up sleeves show the tee
    cuff.position.y = -0.585;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.1), skinMat);
    hand.position.y = -0.66;
    shoulder.add(upper, fore, cuff, hand);
    // Yaw after pitch, so a raised arm can angle in toward the body's centre line (gun grip).
    shoulder.rotation.order = 'YXZ';
    return shoulder;
  };
  // The body faces local +Z, so its right-hand side is local -X.
  const rightArm = makeArm(-1);
  const leftArm = makeArm(1);
  body.add(leftArm, rightArm);

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { root, leftLeg, rightLeg, leftArm, rightArm, body, maskMesh };
}

/**
 * See-through silhouette for the local player: wherever a car, wall or prop stands between the lens and the
 * body, the hidden part of the character is drawn as a dithered warm-yellow cut-out instead of vanishing
 * (the occluder itself stays solid, no whole-vehicle fade). Each silhouette fragment is nudged 1.8 m toward
 * the lens along its own view ray (same screen position), so the character's own limbs and whatever it carries
 * never trigger it and only real occluders in front do.
 */
const OCCLUDED_SILHOUETTE_MAT = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(0xffd23f) } },
  vertexShader: `
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.xyz += normalize(-mv.xyz) * 1.8;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 color;
    void main() {
      vec2 cell = floor(gl_FragCoord.xy * 0.5);
      if (mod(cell.x + cell.y, 2.0) > 0.5) discard;
      gl_FragColor = vec4(color, 1.0);
    }`,
  depthFunc: THREE.GreaterDepth,
  depthWrite: false,
  fog: false,
});

export function addOccludedSilhouette(rig: AgentRig): void {
  if (rig.root.userData.hasSilhouette) return;
  rig.root.userData.hasSilhouette = true;
  const meshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const m of meshes) {
    const sil = new THREE.Mesh(m.geometry, OCCLUDED_SILHOUETTE_MAT);
    sil.castShadow = false;
    sil.receiveShadow = false;
    sil.renderOrder = 50; // after every opaque occluder has written depth
    sil.raycast = () => {};
    m.add(sil);
  }
}

/**
 * Hands on the two sides of a bulk load held in front of the body, fingers in the pallet's fork pockets
 * (see BULK_CARRY_* in feedbackFx: shoulder -> hand is (0.23 out, -0.43 down, 0.36 forward)).
 */
const BULK_ARM_PITCH = -0.55; // both forearms reach forward under the deck
const BULK_ARM_SPREAD = 0.26;

/**
 * `bulkCarry`: the active hand slot holds bulk cargo (a freight pallet, a duffel): the arms reach forward and
 * out to grip its sides, the stride shortens and the torso leans back against the weight.
 */
export function syncAgentRig(rig: AgentRig, a: AgentState, hideLocalInFPS = false, bulkCarry = false, gun: 'none' | 'low' | 'aim' = 'none'): void {
  rig.root.visible = a.alive && a.vehicleId === null && !(a.isLocal && hideLocalInFPS);
  if (!rig.root.visible) return;
  rig.root.position.set(a.pos.x, a.pos.y, a.pos.z);
  rig.root.rotation.y = a.yaw;
  rig.maskMesh.visible = a.masked;

  const speed = Math.hypot(a.vel.x, a.vel.z);
  const moving = Math.min(1, Math.max(0, (speed - 0.2) / 2));
  const stride = bulkCarry ? 0.38 : 0.55 + 0.2 * Math.min(1, speed / 7); // longer stride when sprinting, short under a load
  const swing = Math.sin(a.walkPhase) * stride * moving;
  // Under a bulk load the torso leans back over a wide stance with the knees bent: thighs forward, shins back.
  const brace = bulkCarry ? 0.34 - 0.45 : 0;
  rig.rightLeg.rotation.x = swing + brace;
  rig.leftLeg.rotation.x = -swing + brace;
  (rig.rightLeg.userData.knee as THREE.Group | undefined)?.rotation.set(bulkCarry ? 0.85 : Math.max(0, swing) * 0.6, 0, 0);
  (rig.leftLeg.userData.knee as THREE.Group | undefined)?.rotation.set(bulkCarry ? 0.85 : Math.max(0, -swing) * 0.6, 0, 0);
  rig.leftLeg.rotation.z = bulkCarry ? -0.16 : 0;
  rig.rightLeg.rotation.z = bulkCarry ? 0.16 : 0;
  // bob twice per stride, lean slightly into the run
  rig.body.position.y = Math.abs(Math.cos(a.walkPhase)) * 0.045 * moving - (bulkCarry ? 0.085 : 0); // sinks onto the bent knees
  rig.body.rotation.x = bulkCarry ? -0.34 : 0.08 * moving * Math.min(1, speed / 6);
  // Under a heavy load the walk turns into a side-to-side waddle, so the weight reads at a glance.
  rig.body.rotation.z = bulkCarry ? Math.sin(a.walkPhase) * 0.07 * moving : 0;
  const holding = a.slots[a.activeSlot] !== null;
  // Arms hang along local -Y. rotation.x < 0 swings a hand forward; rotation.z spreads it outward, which is
  // +z for the left arm (local +X) and -z for the right arm (local -X).
  rig.rightArm.rotation.y = 0;
  rig.leftArm.rotation.y = 0;
  if (gun === 'aim') {
    // Two-handed aim along the view pitch: gun arm straight out, support hand reaching across to the grip.
    const raise = -Math.PI / 2 - a.pitch;
    rig.rightArm.rotation.x = raise;
    rig.rightArm.rotation.y = 0.2;
    rig.rightArm.rotation.z = 0;
    rig.leftArm.rotation.x = raise + 0.08;
    rig.leftArm.rotation.y = -0.62;
    rig.leftArm.rotation.z = 0;
  } else if (gun === 'low') {
    // Low ready: gun hand forward and down, the free arm swings with the stride.
    rig.rightArm.rotation.x = -0.75;
    rig.rightArm.rotation.y = 0.12;
    rig.rightArm.rotation.z = -0.04;
    rig.leftArm.rotation.x = swing * 0.8;
    rig.leftArm.rotation.z = 0.06;
  } else if (holding && bulkCarry) {
    rig.rightArm.rotation.x = BULK_ARM_PITCH;
    rig.leftArm.rotation.x = BULK_ARM_PITCH;
    rig.rightArm.rotation.z = -BULK_ARM_SPREAD;
    rig.leftArm.rotation.z = BULK_ARM_SPREAD;
  } else if (holding) {
    // carry pose: both forearms forward as if holding the item
    rig.rightArm.rotation.x = -1.0;
    rig.leftArm.rotation.x = -1.0;
    rig.rightArm.rotation.z = -0.12;
    rig.leftArm.rotation.z = 0.12;
  } else {
    rig.rightArm.rotation.x = -swing * 0.8;
    rig.leftArm.rotation.x = swing * 0.8;
    rig.rightArm.rotation.z = -0.06;
    rig.leftArm.rotation.z = 0.06;
  }
}

export function createItemRig(item: ItemEntity): ItemRig {
  const root = new THREE.Group();

  if (item.kind === 'cash_dirty') {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.18), flatMat(0x2f855a, 0.85, 0.02));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.19), flatMat(0xfef08a, 0.6));
    root.add(stack, band);
  } else if (item.kind === 'cyber_stash') {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.24, 0.32),
      flatMat(0x1e293b, 0.55, 0.35)
    );
    const neonTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.05, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.75, flatShading: true })
    );
    neonTrim.position.y = 0.08;
    root.add(crate, neonTrim);
  } else if (item.kind === 'vault_duffel') {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.42), flatMat(0x1f2937, 0.85));
    const goldTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.28), flatMat(0xf5b700, 0.35, 0.7));
    goldTop.position.y = 0.18;
    root.add(bag, goldTop);
  } else if (item.kind === 'freight_pallet') {
    // Block pallet (pale deck slats with gaps, nine blocks, open fork pockets) carrying a stepped stack of kraft
    // cartons under orange straps, so it reads as "a pallet of goods" from any side. Pivot sits 0.14 m above
    // the pallet's feet (the sim's rest height), so a pallet on the ground stands on it instead of sinking in.
    const deckMat = flatMat(0xdcbc85, 0.9, 0.02);
    const blockMat = flatMat(0x8f6a3e, 0.95, 0.02);
    for (const z of [-0.38, 0, 0.38]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.13), deckMat);
      board.position.set(0, -0.125, z);
      root.add(board);
      for (const x of [-0.39, 0, 0.39]) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.13), blockMat);
        block.position.set(x, -0.07, z);
        root.add(block);
      }
    }
    for (const x of [-0.385, -0.19, 0, 0.19, 0.385]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.9), deckMat);
      slat.position.set(x, -0.0125, 0);
      slat.castShadow = true;
      root.add(slat);
    }
    const kraft = [flatMat(0xb07c4c, 0.9, 0.02), flatMat(0xc28d5a, 0.9, 0.02)];
    const tapeMat = flatMat(0xead6ac, 0.7, 0.02);
    const carton = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: number) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), kraft[m % 2]);
      box.position.set(x, y, z);
      box.castShadow = true;
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.008, sz + 0.004), tapeMat);
      tape.position.set(x, y + sy * 0.5 + 0.003, z);
      root.add(box, tape);
    };
    // lower layer 2x2, upper layer a wide carton across the back and a small one front-left (stepped top)
    let m = 0;
    for (const x of [-0.215, 0.215]) for (const z of [-0.215, 0.215]) carton(0.41, 0.3, 0.41, x, 0.155, z, m++);
    carton(0.84, 0.26, 0.41, 0, 0.435, -0.215, 1);
    carton(0.4, 0.2, 0.38, -0.2, 0.405, 0.2, 0);
    const strapMat = flatMat(0xff7a3d, 0.5, 0.05);
    for (const x of [-0.27, 0.27]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.312, 0.836), strapMat);
      band.position.set(x, 0.157, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.268, 0.424), strapMat);
      top.position.set(x, 0.437, -0.215);
      root.add(band, top);
    }
    // Shipping labels on both ends: white card with a hot-pink freight stripe
    const labelMat = flatMat(0xf6f1e7, 0.7, 0);
    const stripeMat = flatMat(0xff4f9a, 0.6, 0);
    for (const side of [-1, 1]) {
      const label = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.012), labelMat);
      label.position.set(0, 0.16, side * 0.427);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.014), stripeMat);
      stripe.position.set(0, 0.2, side * 0.428);
      root.add(label, stripe);
    }
  } else if (item.kind === 'garbage_bag') {
    // a squat, lumpy black bin bag resting on the ground, with its tied neck on top
    const bagMat = flatMat(0x1c2420, 0.45, 0.1);
    const bag = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), bagMat);
    bag.scale.set(1, 0.78, 0.92);
    bag.position.y = 0.02; // (bags spawn with their origin 0.2 m above the ground)
    bag.rotation.y = 0.4;
    const neck = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 5), bagMat);
    neck.position.y = 0.3;
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), flatMat(0xe6c34a, 0.6, 0));
    tie.position.y = 0.27;
    root.add(bag, neck, tie);
  } else if (item.kind === 'sidearm') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.28), flatMat(0x1f2937, 0.35, 0.7));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.08), flatMat(0x3f3f46, 0.8));
    grip.position.set(0, -0.1, -0.08);
    root.add(slide, grip);
  }

  return { root, bounds: new THREE.Box3().setFromObject(root) };
}

export function syncItemRig(rig: ItemRig, item: ItemEntity, _allItems?: ItemEntity[]): void {
  const hidden = item.consumed || item.inVehicleTrunkId !== null;
  rig.root.visible = !hidden;
  if (hidden) return;

  rig.root.position.set(item.pos.x, item.pos.y, item.pos.z);
  rig.root.rotation.y = item.yaw;
}

export function createRemotePeerRig(peer: PeerStatePacket): THREE.Group {
  const rig = createVehicleRig({ archetype: peer.archetype ?? 'sedan', color: 0x3b4452, accentColor: PLAYER_CREW_COLORS.primary, hasRamBumper: false });
  return rig.root;
}
