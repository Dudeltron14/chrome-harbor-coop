import * as THREE from 'three';
import { eraGrade } from './atmosphere';

export function dressHarborBank(group: THREE.Group): void {
  const stone = new THREE.MeshStandardMaterial({ color: eraGrade(0xe8decd), roughness: 0.77 });
  const jade = new THREE.MeshStandardMaterial({ color: eraGrade(0x3f5850), roughness: 0.62 });
  const brass = new THREE.MeshStandardMaterial({ color: eraGrade(0xb49a5d), roughness: 0.46, metalness: 0.5 });
  const walnut = new THREE.MeshStandardMaterial({ color: eraGrade(0x58402f), roughness: 0.75 });
  const steel = new THREE.MeshStandardMaterial({ color: eraGrade(0x68767c), roughness: 0.42, metalness: 0.53 });
  const carpet = new THREE.MeshStandardMaterial({ color: eraGrade(0x714639), roughness: 0.96 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x7eaaa0, roughness: 0.28, transparent: true, opacity: 0.23, depthWrite: false,
  });
  const opal = new THREE.MeshBasicMaterial({ color: 0xffe6b7 });
  const screen = new THREE.MeshBasicMaterial({ color: 0x769c70 });
  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // Terrazzo in the public lobby and a contrasting runner along its central aisle.
  box(stone, 22.15, 0.016, 8.7, 0, 0.069, 3.7);
  for (const x of [-10.4, -5.2, 5.2, 10.4]) {
    box(jade, 0.075, 0.015, 8.68, x, 0.08, 3.7);
  }
  for (const z of [0.2, 2.2, 4.2, 6.2, 7.65]) {
    box(jade, 21, 0.015, 0.055, 0, 0.081, z);
  }
  box(carpet, 3.45, 0.016, 8.4, 0, 0.093, 3.7);
  for (const x of [-1.64, 1.64]) box(brass, 0.035, 0.01, 8.1, x, 0.106, 3.7);

  // A low ceiling and wall finish give the lobby a different scale from the vault hall and hatch shaft.
  box(stone, 22.1, 0.18, 8.5, 0, 5.55, 3.75);
  for (const side of [-1, 1]) {
    box(jade, 0.12, 1.34, 8.25, side * 10.99, 0.67, 4.0);
    box(brass, 0.12, 0.055, 8.25, side * 10.9, 1.37, 4.0);
    for (const z of [1.25, 5.8]) {
      box(stone, 0.31, 5.15, 0.72, side * 10.86, 2.6, z);
      for (let groove = -1; groove <= 1; groove++) {
        box(jade, 0.016, 3.9, 0.035, side * 10.69, 2.56, z + groove * 0.16);
      }
    }
  }

  const placard = (title: string, subtitle: string, width: number, x: number, y: number, z: number, yaw = 0) => {
    const backing = box(jade, width, 0.62, 0.14, x, y, z);
    backing.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#243b36';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#c8af6f';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d6';
    ctx.font = 'bold 39px Arial';
    ctx.fillText(title, 256, 57, 478);
    ctx.font = 'bold 23px Arial';
    ctx.fillText(subtitle, 256, 97, 478);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.62), new THREE.MeshBasicMaterial({ map }));
    face.position.copy(backing.position);
    face.rotation.y = yaw;
    face.position.x += Math.sin(yaw) * 0.076;
    face.position.z += Math.cos(yaw) * 0.076;
    group.add(face);
  };

  // Teller glazing, brass rails, ledger trays and desk terminals.
  for (const [x, width, label] of [[-6, 5.6, 'TELLER'], [6, 4.6, 'ACCOUNT SERVICES']] as const) {
    box(walnut, width + 0.15, 0.12, 1.43, x, 1.22, 3.1);
    box(brass, width + 0.13, 0.05, 0.06, x, 1.15, 3.81);
    box(glass, width - 0.24, 1.1, 0.085, x, 1.9, 3.2);
    for (const divider of [-1, 0, 1]) box(brass, 0.045, 1.2, 0.06, x + divider * (width / 2 - 0.15), 1.92, 3.27);
    box(brass, width - 0.2, 0.05, 0.09, x, 2.48, 3.27);
    box(steel, 0.68, 0.43, 0.4, x + 0.7, 1.51, 2.78);
    box(screen, 0.47, 0.29, 0.025, x + 0.7, 1.53, 3);
    box(stone, 0.44, 0.055, 0.29, x - 0.65, 1.32, 3.54);
    placard(label, x < 0 ? 'DEPOSITS / WITHDRAWALS' : 'CHANGES / ENQUIRIES', 4.2, x, 3.06, 3.24);
  }

  placard('HARBOR CREDIT BANK', 'LOBBY  /  TELLER SERVICES', 5.8, 0, 5.08, 3.7);
  placard('SECURITY', 'STAFF ACCESS', 3.8, -6.2, 2.85, -1.17);
  placard('VAULT AND SERVICE EXIT', 'AUTHORIZED PERSONNEL', 5.3, 0, 3.95, -1.22);
  box(steel, 1.1, 0.88, 0.22, -9.4, 1.65, -7.25);
  box(screen, 0.83, 0.58, 0.03, -9.4, 1.69, -7.12);
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.68, 0.35, 32), steel);
  disk.rotation.x = Math.PI / 2;
  disk.position.set(6, 2, -6.24);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.065, 8, 36), brass);
  rim.position.set(6, 2, -6.02);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.045, 8, 20), brass);
  wheel.position.set(6, 2, -5.95);
  group.add(disk, rim, wheel);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    box(brass, 0.085, 0.085, 0.06, 6 + Math.cos(a) * 1.37, 2 + Math.sin(a) * 1.37, -6.04);
  }
  for (const angle of [0, Math.PI / 2]) {
    const spoke = box(brass, 0.81, 0.05, 0.05, 6, 2, -5.95);
    spoke.rotation.z = angle;
  }

  for (const [x, y, z, intensity] of [[-6, 4.8, 4.8, 22], [6, 4.8, 4.8, 22], [0, 4.25, -0.65, 11],
    [-6, 4.15, -5.3, 15], [4.5, 4.1, -4.4, 18], [8, 11, -4, 12]]) {
    box(brass, 1.35, 0.14, 0.58, x, y, z);
    box(opal, 1.15, 0.045, 0.43, x, y - 0.09, z);
    const light = new THREE.PointLight(0xffe4ba, intensity, 11, 1.6);
    light.position.set(x, y - 0.24, z);
    group.add(light);
  }
  // Brackets anchor the staggered maintenance landings; brass marks the stepping edge at each level.
  for (const x of [6.12, 9.88]) {
    for (const z of [-5.95, -2.55]) box(steel, 0.15, 13.2, 0.15, x, 6.6, z);
  }
  for (const [height, edge] of [[10.5, -4.12], [7, -4.28], [3.5, -4.12]]) {
    box(brass, 3.7, 0.045, 0.13, 8, height + 0.023, edge);
  }
  for (const x of [5.85, 10.15]) box(brass, 0.13, 0.03, 4.4, x, 14.025, -4.2);
  for (const z of [-6.56, -1.84]) box(brass, 4.45, 0.03, 0.13, 8, 14.025, z);
  placard('MAINTENANCE HATCH', 'STEP DOWN TO SECURITY', 3.9, 10.06, 14.88, -4.2, -Math.PI / 2);
}
