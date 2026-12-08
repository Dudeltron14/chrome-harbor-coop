import * as THREE from 'three';
import { CORP_COLORS, DISK_COLOR_HEX } from '../data/itemConfig';
import type { AgentState, ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { PeerStatePacket } from '../net/roomSync';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Mesh[];
  boostFlames: THREE.Mesh[];
  smokeMesh: THREE.Mesh;
  trunkPivot: THREE.Group;
  ramBumperMesh: THREE.Mesh;
  sirenBarL?: THREE.MeshStandardMaterial;
  sirenBarR?: THREE.MeshStandardMaterial;
  chassisMat: THREE.MeshStandardMaterial;
}

export interface AgentRig {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  rightArm: THREE.Group;
  maskMesh: THREE.Mesh;
}

export interface ItemRig {
  root: THREE.Group;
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

  const chassisMat = flatMat(v.color, 0.45, 0.22);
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
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, l), chassisMat);
  lowerBody.position.set(0, lowerY, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  bodyGroup.add(lowerBody);

  // Rocker sill skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, l - 0.4), trimMat);
  skirt.position.set(0, wheelR, 0);
  bodyGroup.add(skirt);

  // Corporate accent beltline
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, l - 0.12), accentMat);
  stripe.position.set(0, lowerY + lowerH * 0.28, 0);
  bodyGroup.add(stripe);

  let sirenBarL: THREE.MeshStandardMaterial | undefined;
  let sirenBarR: THREE.MeshStandardMaterial | undefined;

  if (v.archetype === 'van') {
    // Tall boxy utility cargo van cabin
    const upperH = 0.88;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, upperH, l - 0.55), chassisMat);
    upper.position.set(0, lowerY + lowerH * 0.5 + upperH * 0.5, -0.2);
    upper.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.58, 0.12), glassMat);
    windshield.position.set(0, lowerY + lowerH * 0.5 + 0.36, l * 0.5 - 0.42);
    bodyGroup.add(upper, windshield);
  } else if (v.archetype === 'truck') {
    // Cab-over freight box truck
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 1.15, 1.55), chassisMat);
    cab.position.set(0, lowerY + lowerH * 0.5 + 0.55, l * 0.5 - 0.9);
    cab.castShadow = true;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.6, 0.12), glassMat);
    windshield.position.set(0, lowerY + lowerH * 0.5 + 0.72, l * 0.5 - 0.12);
    const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 1.75, l - 1.9), flatMat(0xe5e7eb, 0.78, 0.08));
    cargoBox.position.set(0, lowerY + lowerH * 0.5 + 0.85, -0.82);
    cargoBox.castShadow = true;
    const cargoStripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.26, l - 2.0), accentMat);
    cargoStripe.position.set(0, lowerY + lowerH * 0.5 + 0.9, -0.82);
    bodyGroup.add(cab, windshield, cargoBox, cargoStripe);
  } else {
    // Coupe / Sedan / Police greenhouse
    const cabL = v.archetype === 'coupe' ? 1.65 : 2.05;
    const cabH = v.archetype === 'coupe' ? 0.46 : 0.54;
    const cabY = lowerY + lowerH * 0.5 + cabH * 0.5;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.22, cabH, cabL), glassMat);
    cabin.position.set(0, cabY, -0.18);
    cabin.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.09, cabL - 0.16), chassisMat);
    roof.position.set(0, cabY + cabH * 0.5 + 0.03, -0.18);
    bodyGroup.add(cabin, roof);

    for (const sx of [-(w * 0.5 - 0.15), w * 0.5 - 0.15]) {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, cabH, 0.14), chassisMat);
      aPillar.position.set(sx, cabY, cabL * 0.42 - 0.18);
      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, cabH, 0.22), chassisMat);
      cPillar.position.set(sx, cabY, -cabL * 0.42 - 0.18);
      bodyGroup.add(aPillar, cPillar);
    }

    if (v.archetype === 'coupe') {
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.08, 0.28), trimMat);
      spoiler.position.set(0, lowerY + lowerH * 0.5 + 0.16, -l * 0.5 + 0.2);
      bodyGroup.add(spoiler);
    }

    if (v.archetype === 'police') {
      sirenBarL = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 });
      sirenBarR = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.9 });
      const barL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.24), sirenBarL);
      barL.position.set(-0.32, cabY + cabH * 0.5 + 0.16, -0.1);
      const barR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.24), sirenBarR);
      barR.position.set(0.32, cabY + cabH * 0.5 + 0.16, -0.1);
      bodyGroup.add(barL, barR);
    }
  }

  // Animated Hinged Trunk Lid (at rear -Z)
  const trunkPivot = new THREE.Group();
  trunkPivot.position.set(0, lowerY + lowerH * 0.5, -l * 0.5 + 0.85);
  const trunkLid = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.07, 0.82), chassisMat);
  trunkLid.position.set(0, 0.03, -0.4);
  trunkPivot.add(trunkLid);
  bodyGroup.add(trunkPivot);

  // Front & Rear Bumpers + Grille + Lights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.22, 0.22), chromeMat);
  frontBumper.position.set(0, wheelR + 0.05, l * 0.5 + 0.05);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.22, 0.22), chromeMat);
  rearBumper.position.set(0, wheelR + 0.05, -l * 0.5 - 0.05);
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.06), flatMat(0xf3f4f6, 0.5, 0.1));
  rearPlate.position.set(0, lowerY - 0.03, -l * 0.5 - 0.02);
  bodyGroup.add(frontBumper, rearBumper, rearPlate);

  // Heavy Armored Steel Ram Bumper (visible when equipped on Vans/Trucks/Police!)
  const ramBumperMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.58, 0.42), flatMat(0x1f2937, 0.5, 0.7));
  ramBumperMesh.position.set(0, wheelR + 0.22, l * 0.5 + 0.22);
  ramBumperMesh.visible = v.hasRamBumper;
  bodyGroup.add(ramBumperMesh);

  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffe8a3, emissiveIntensity: 0.9 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.85 });
  for (const sx of [-(w * 0.35), w * 0.35]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.08), headMat);
    hl.position.set(sx, lowerY + 0.06, l * 0.5 + 0.02);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), tailMat);
    tl.position.set(sx, lowerY + 0.06, -l * 0.5 - 0.02);
    bodyGroup.add(hl, tl);
  }

  // Boost flames & damage smoke
  const boostFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
  for (const sx of [-0.48, 0.48]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.85, 6), flameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(sx, wheelR, -l * 0.5 - 0.45);
    flame.visible = false;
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
  const axleZ = l * 0.31;
  const trackX = w * 0.5 - 0.02;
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
    wheelMeshes.push(wheel);
    if (wp.front) frontWheelPivots.push(pivot);
  }

  return {
    root,
    bodyGroup,
    frontWheelPivots,
    wheelMeshes,
    boostFlames,
    smokeMesh,
    trunkPivot,
    ramBumperMesh,
    sirenBarL,
    sirenBarR,
    chassisMat,
  };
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

  for (const p of rig.frontWheelPivots) p.rotation.y = -v.steerAngle * 0.45;
  for (const w of rig.wheelMeshes) w.rotation.x = v.wheelSpin;
  for (const f of rig.boostFlames) {
    f.visible = v.boosting;
    if (v.boosting) f.scale.set(1, 0.8 + Math.sin(elapsed * 45) * 0.25, 1);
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

export function createAgentRig(suitColor: number, tieColor: number): AgentRig {
  const root = new THREE.Group();
  const suitMat = flatMat(suitColor, 0.8, 0.08);
  const shirtMat = flatMat(0xf3f4f6, 0.85, 0.02);
  const tieMat = flatMat(tieColor, 0.55, 0.1);
  const skinMat = flatMat(0xe5b898, 0.75, 0.02);
  const shadeMat = flatMat(0x111827, 0.25, 0.6);

  const legGeo = new THREE.BoxGeometry(0.18, 0.78, 0.2);
  const leftLeg = new THREE.Mesh(legGeo, suitMat);
  leftLeg.position.set(-0.12, 0.39, 0);
  const rightLeg = new THREE.Mesh(legGeo, suitMat);
  rightLeg.position.set(0.12, 0.39, 0);
  root.add(leftLeg, rightLeg);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.64, 0.28), suitMat);
  torso.position.set(0, 1.1, 0);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.04), shirtMat);
  shirt.position.set(0, 1.18, 0.135);
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.38, 0.05), tieMat);
  tie.position.set(0, 1.15, 0.145);
  root.add(torso, shirt, tie);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.28), skinMat);
  head.position.set(0, 1.59, 0);
  const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.07, 0.1), shadeMat);
  glasses.position.set(0, 1.62, 0.12);
  // Ski Mask overlay (toggled when agent.masked = true)
  const maskMesh = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.32, 0.31), flatMat(0x111827, 0.9, 0.05));
  maskMesh.position.set(0, 1.59, 0);
  maskMesh.visible = false;
  root.add(head, glasses, maskMesh);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.16), suitMat);
  leftArm.position.set(-0.33, 1.12, 0);
  root.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.33, 1.34, 0);
  const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.16), suitMat);
  rArmMesh.position.set(0, -0.22, 0);
  rightArm.add(rArmMesh);
  root.add(rightArm);

  return { root, leftLeg, rightLeg, rightArm, maskMesh };
}

export function syncAgentRig(rig: AgentRig, a: AgentState, hideLocalInFPS = false): void {
  rig.root.visible = a.alive && a.vehicleId === null && !(a.isLocal && hideLocalInFPS);
  if (!rig.root.visible) return;
  rig.root.position.set(a.pos.x, a.pos.y, a.pos.z);
  rig.root.rotation.y = a.yaw;
  rig.maskMesh.visible = a.masked;

  const swing = Math.sin(a.walkPhase) * 0.45 * (Math.hypot(a.vel.x, a.vel.z) > 0.3 ? 1 : 0);
  rig.leftLeg.rotation.x = swing;
  rig.rightLeg.rotation.x = -swing;
  const holding = a.slots[a.activeSlot] !== null;
  rig.rightArm.rotation.x = holding ? -0.82 : -swing * 0.6;
}

export function createItemRig(item: ItemEntity): ItemRig {
  const root = new THREE.Group();

  if (item.kind === 'briefcase') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.38), flatMat(0x2c221b, 0.65, 0.15));
    base.castShadow = true;
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.07, -0.19);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.38), flatMat(0x3a2d24, 0.65, 0.15));
    lid.position.set(0, 0.04, 0.19);
    const claspL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.06), flatMat(0xe6b43c, 0.3, 0.8));
    claspL.position.set(-0.16, 0.02, 0.38);
    const claspR = claspL.clone();
    claspR.position.x = 0.16;
    lidPivot.add(lid, claspL, claspR);

    const innerContentsGroup = new THREE.Group();
    innerContentsGroup.position.set(0, 0.09, 0);
    root.add(base, lidPivot, innerContentsGroup);
    return { root, lidPivot, innerContentsGroup };
  }

  if (item.kind === 'cash_dirty' || item.kind === 'cash_clean' || item.kind === 'fake_cash') {
    const col = item.kind === 'fake_cash' ? 0x9ca3af : item.kind === 'cash_clean' ? 0x10b981 : 0x2f855a;
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.18), flatMat(col, 0.85, 0.02));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.19), flatMat(0xfef08a, 0.6));
    root.add(stack, band);
  } else if (item.kind === 'disk' || item.kind === 'decoy_disk') {
    const hex = item.diskColor ? DISK_COLOR_HEX[item.diskColor] : 0xf5b700;
    const disk = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.06, 0.32),
      new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: item.kind === 'decoy_disk' ? 0.15 : 0.5, flatShading: true })
    );
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.12), flatMat(item.kind === 'decoy_disk' ? 0xef4444 : 0xd1d5db, 0.3, 0.7));
    shutter.position.set(0, 0, -0.09);
    root.add(disk, shutter);
  } else if (item.kind === 'vault_duffel') {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.42), flatMat(0x1f2937, 0.85));
    const goldTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.28), flatMat(0xf5b700, 0.35, 0.7));
    goldTop.position.y = 0.18;
    root.add(bag, goldTop);
  } else if (item.kind === 'freight_pallet') {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.85), flatMat(0x9a7b4f, 0.88));
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 0.88), flatMat(0xf97316, 0.5));
    root.add(crate, strap);
  } else if (item.kind === 'garbage_bag') {
    const bag = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), flatMat(0x1e293b, 0.75, 0.15));
    root.add(bag);
  } else if (item.kind === 'sidearm') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.28), flatMat(0x1f2937, 0.35, 0.7));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.08), flatMat(0x3f3f46, 0.8));
    grip.position.set(0, -0.1, -0.08);
    root.add(slide, grip);
  }

  return { root };
}

export function syncItemRig(rig: ItemRig, item: ItemEntity, allItems: ItemEntity[]): void {
  const hidden = item.securedByCorp !== null || item.insideBriefcaseId !== null || item.inVehicleTrunkId !== null;
  rig.root.visible = !hidden;
  if (hidden) return;

  rig.root.position.set(item.pos.x, item.pos.y, item.pos.z);
  rig.root.rotation.y = item.yaw;

  if (rig.lidPivot && rig.innerContentsGroup) {
    const targetRot = item.isOpen ? -1.45 : 0;
    rig.lidPivot.rotation.x += (targetRot - rig.lidPivot.rotation.x) * 0.25;
    rig.innerContentsGroup.visible = item.isOpen;

    const sig = item.contents.join(',');
    if (sig !== rig.lastContentsSig) {
      rig.lastContentsSig = sig;
      while (rig.innerContentsGroup.children.length > 0) {
        rig.innerContentsGroup.remove(rig.innerContentsGroup.children[0]);
      }
      item.contents.forEach((cid, idx) => {
        const child = allItems.find((i) => i.id === cid);
        if (!child) return;
        const col =
          child.kind === 'fake_cash'
            ? 0x9ca3af
            : child.kind === 'decoy_disk'
              ? 0xf43f5e
              : child.kind === 'disk' && child.diskColor
                ? DISK_COLOR_HEX[child.diskColor]
                : 0x22c55e;
        const mini = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.22), flatMat(col, 0.5));
        mini.position.set(-0.16 + idx * 0.16, 0, 0);
        rig.innerContentsGroup!.add(mini);
      });
    }
  }
}

export function createRemotePeerRig(peer: PeerStatePacket): THREE.Group {
  const cInfo = CORP_COLORS[peer.corp] ?? CORP_COLORS.syndicate;
  const rig = createVehicleRig({ archetype: peer.archetype ?? 'sedan', color: 0x3b4452, accentColor: cInfo.primary, hasRamBumper: false });
  return rig.root;
}
