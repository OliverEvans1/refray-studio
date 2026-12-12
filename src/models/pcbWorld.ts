import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

export interface PcbWorldRig {
  root: THREE.Group;
  update: (time: number) => void;
}

/**
 * Scene 3 — "SILICON CANYON" (Dark Noir Macro Cutscene I)
 * A vast internal circuit-board landscape with rows of pulsing SMD micro-LEDs,
 * instanced capacitors & IC towers, and a monumental recessed Full-Frame CMOS
 * silicon wafer catching dramatic rim lighting.
 */
export function createPcbWorld(materials: MaterialLibrary): PcbWorldRig {
  const root = new THREE.Group();

  // Main obsidian-gold PCB floor plane
  const boardGeo = new THREE.PlaneGeometry(34, 34);
  const board = new THREE.Mesh(boardGeo, materials.pcbSurface);
  board.rotation.x = -Math.PI / 2;
  board.position.y = -0.02;
  root.add(board);

  // Monumental Central Full-Frame CMOS Silicon Wafer Cavity
  const waferGroup = new THREE.Group();
  waferGroup.position.set(0, 0.02, -2.5);

  const ceramicSocket = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 0.24, 4.1),
    materials.anodizedBlack
  );
  ceramicSocket.position.y = 0.08;
  waferGroup.add(ceramicSocket);

  const goldFrame = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.28, 3.55),
    materials.goldContact
  );
  goldFrame.position.y = 0.1;
  waferGroup.add(goldFrame);

  const siliconDie = new THREE.Mesh(
    new THREE.BoxGeometry(4.75, 0.3, 3.12),
    materials.siliconSensor
  );
  siliconDie.position.y = 0.12;
  waferGroup.add(siliconDie);

  // Precision edge laser-etched light rails flanking the CMOS sensor
  const railGeo = new THREE.BoxGeometry(5.6, 0.04, 0.05);
  const railFront = new THREE.Mesh(railGeo, materials.ledOrange);
  railFront.position.set(0, 0.24, 1.96);
  const railBack = new THREE.Mesh(railGeo, materials.ledCyan);
  railBack.position.set(0, 0.24, -1.96);
  waferGroup.add(railFront, railBack);

  root.add(waferGroup);

  // Instanced SMD IC Chips / Socket Modules arranged in architectural rows
  const cols = 14;
  const rows = 14;
  const smdCount = cols * rows;
  const smdGeo = new THREE.BoxGeometry(0.62, 0.16, 0.42);
  const smdInst = new THREE.InstancedMesh(smdGeo, materials.anodizedBlack, smdCount);

  const capGeo = new THREE.BoxGeometry(0.24, 0.22, 0.16);
  const capInst = new THREE.InstancedMesh(capGeo, materials.goldContact, smdCount);

  const ledGeo = new THREE.BoxGeometry(0.14, 0.06, 0.08);
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xcff2ff),
    emissiveIntensity: 2.2,
    roughness: 0.18,
  });
  const ledInst = new THREE.InstancedMesh(ledGeo, ledMat, smdCount);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const ledMeta: Array<{ x: number; z: number; idx: number; isOrange: boolean }> = [];

  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) * 0.5) * 1.65;
      const z = (r - (rows - 1) * 0.5) * 1.65 - 1.5;

      // Clear central CMOS wafer cavity
      const insideWafer = Math.abs(x) < 3.4 && z > -5.1 && z < 0.2;
      if (insideWafer) {
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        smdInst.setMatrixAt(i, dummy.matrix);
        capInst.setMatrixAt(i, dummy.matrix);
        ledInst.setMatrixAt(i, dummy.matrix);
        i++;
        continue;
      }

      // Main SMD package
      dummy.position.set(x, 0.08, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 0.8 + ((r + c) % 3) * 0.35, 1);
      dummy.updateMatrix();
      smdInst.setMatrixAt(i, dummy.matrix);

      // Gold micro-capacitor beside each SMD
      dummy.position.set(x + 0.46, 0.1, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);

      // Glowing micro-LED diode at the front of each cell (evoking reference 00:03!)
      dummy.position.set(x - 0.18, 0.19, z + 0.16);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ledInst.setMatrixAt(i, dummy.matrix);

      const isOrange = (r + c) % 7 === 0;
      color.setHex(isOrange ? 0xff4b1f : 0xd8f3ff);
      ledInst.setColorAt(i, color);
      ledMeta.push({ x, z, idx: i, isOrange });

      i++;
    }
  }

  smdInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  ledInst.instanceMatrix.needsUpdate = true;
  if (ledInst.instanceColor) ledInst.instanceColor.needsUpdate = true;

  root.add(smdInst, capInst, ledInst);

  // Subtle architectural dark heat-sink monolith towers on far flanks for silhouette depth
  const finGeo = new THREE.BoxGeometry(0.45, 2.2, 18);
  const leftFin = new THREE.Mesh(finGeo, materials.anodizedBlack);
  leftFin.position.set(-10.5, 1.0, -2);
  const rightFin = leftFin.clone();
  rightFin.position.x = 10.5;
  root.add(leftFin, rightFin);

  const pulseColor = new THREE.Color();

  const update = (time: number) => {
    // Traveling optical readout wave across the SMD micro-LED matrix
    for (let k = 0; k < ledMeta.length; k++) {
      const m = ledMeta[k];
      const wave = 0.5 + 0.5 * Math.sin(m.z * 0.55 - time * 2.8 + m.x * 0.22);
      const intensity = 0.25 + Math.pow(wave, 2.6) * 1.45;
      if (m.isOrange) {
        pulseColor.setRGB(1.0 * intensity, 0.28 * intensity, 0.1 * intensity);
      } else {
        pulseColor.setRGB(0.75 * intensity, 0.92 * intensity, 1.0 * intensity);
      }
      ledInst.setColorAt(m.idx, pulseColor);
    }
    if (ledInst.instanceColor) {
      ledInst.instanceColor.needsUpdate = true;
    }
  };

  return { root, update };
}
