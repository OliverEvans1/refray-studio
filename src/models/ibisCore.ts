import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

export interface IbisCoreRig {
  root: THREE.Group;
  setExplode: (amount: number) => void;
  updateGyro: (time: number, pulseStrength: number) => void;
}

/**
 * Scene 7 — "5-AXIS IBIS SENSOR CORE" (Hero Exploded Mechanism Showcase)
 * Directly inspired by the iconic tilted floating exploded-switch centerpiece:
 * 5 floating CNC & optical layers (Sapphire OLPF Retainer, International Orange
 * 5-Axis Gimbal Frame, Iridescent CMOS Die + Gold Flex Arms, Copper Voice Coils
 * + Ruby Bearings, Sculpted Magnesium Stator Housing).
 */
export function createIbisCore(materials: MaterialLibrary): IbisCoreRig {
  const root = new THREE.Group();

  // --- Layer 1 (Top): Optical Low-Pass Filter Glass + Black Titanium Retainer ---
  const topRetainer = new THREE.Group();
  const outer = new THREE.Shape();
  outer.moveTo(-1.15, -0.82);
  outer.lineTo(1.15, -0.82);
  outer.lineTo(1.15, 0.82);
  outer.lineTo(-1.15, 0.82);
  outer.closePath();

  const windowHole = new THREE.Path();
  windowHole.moveTo(-0.88, -0.58);
  windowHole.lineTo(0.88, -0.58);
  windowHole.lineTo(0.88, 0.58);
  windowHole.lineTo(-0.88, 0.58);
  windowHole.closePath();
  outer.holes.push(windowHole);

  const retainerGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.1,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 3,
  });
  retainerGeo.rotateX(-Math.PI / 2);
  const retainerMesh = new THREE.Mesh(retainerGeo, materials.anodizedBlack);
  const olpfGlass = new THREE.Mesh(
    new THREE.BoxGeometry(1.76, 0.04, 1.16),
    materials.opticalGlass
  );
  olpfGlass.position.y = 0.06;

  // 4 stainless micro Torx corner screws
  const screwGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.14, 16);
  const corners = [
    [-1.0, -0.68],
    [1.0, -0.68],
    [-1.0, 0.68],
    [1.0, 0.68],
  ];
  corners.forEach(([x, z]) => {
    const screw = new THREE.Mesh(screwGeo, materials.machinedSteel);
    screw.position.set(x, 0.07, z);
    topRetainer.add(screw);
  });
  topRetainer.add(retainerMesh, olpfGlass);
  root.add(topRetainer);

  // --- Layer 2 (Hero Visual Anchor): Vivid International Orange 5-Axis Gimbal Frame ---
  const orangeGimbal = new THREE.Group();
  const gimbalShape = new THREE.Shape();
  gimbalShape.moveTo(-1.32, -0.96);
  gimbalShape.lineTo(1.32, -0.96);
  gimbalShape.lineTo(1.32, 0.96);
  gimbalShape.lineTo(-1.32, 0.96);
  gimbalShape.closePath();

  const gimbalHole = new THREE.Path();
  gimbalHole.moveTo(-0.96, -0.64);
  gimbalHole.lineTo(0.96, -0.64);
  gimbalHole.lineTo(0.96, 0.64);
  gimbalHole.lineTo(-0.96, 0.64);
  gimbalHole.closePath();
  gimbalShape.holes.push(gimbalHole);

  const gimbalGeo = new THREE.ExtrudeGeometry(gimbalShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelSize: 0.035,
    bevelThickness: 0.035,
    bevelSegments: 4,
  });
  gimbalGeo.rotateX(-Math.PI / 2);
  const gimbalMesh = new THREE.Mesh(gimbalGeo, materials.orangeAnodized);

  // Twin side guide rods protruding downward (reminiscent of switch contact pins!)
  const rodGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.72, 16);
  const rodL = new THREE.Mesh(rodGeo, materials.machinedSteel);
  rodL.position.set(-1.12, -0.34, 0);
  const rodR = rodL.clone();
  rodR.position.x = 1.12;

  orangeGimbal.add(gimbalMesh, rodL, rodR);
  root.add(orangeGimbal);

  // --- Layer 3: Full-Frame Iridescent CMOS Sensor Die + Gold Ceramic Carrier ---
  const sensorLayer = new THREE.Group();
  const ceramicCarrier = new THREE.Mesh(
    new THREE.BoxGeometry(1.94, 0.1, 1.32),
    materials.anodizedCharcoal
  );
  const goldBezel = new THREE.Mesh(
    new THREE.BoxGeometry(1.82, 0.12, 1.2),
    materials.goldContact
  );
  const siliconChip = new THREE.Mesh(
    new THREE.BoxGeometry(1.66, 0.14, 1.06),
    materials.siliconSensor
  );

  // Twin gold flex-circuit data ribbons extending from sensor sides
  const ribbonGeo = new THREE.BoxGeometry(0.65, 0.025, 0.34);
  const ribbonL = new THREE.Mesh(ribbonGeo, materials.machinedBrass);
  ribbonL.position.set(-1.25, -0.02, 0.22);
  ribbonL.rotation.z = 0.22;
  const ribbonR = new THREE.Mesh(ribbonGeo, materials.machinedBrass);
  ribbonR.position.set(1.25, -0.02, -0.22);
  ribbonR.rotation.z = -0.22;

  sensorLayer.add(ceramicCarrier, goldBezel, siliconChip, ribbonL, ribbonR);
  root.add(sensorLayer);

  // --- Layer 4: 4 Wound Copper Electromagnetic Voice Coils + Ruby Micro-Bearings ---
  const actuatorLayer = new THREE.Group();
  const coilGeo = new THREE.TorusGeometry(0.22, 0.075, 16, 32);
  const coilPositions: Array<[number, number]> = [
    [-0.95, 0],
    [0.95, 0],
    [0, -0.68],
    [0, 0.68],
  ];
  coilPositions.forEach(([x, z]) => {
    const coil = new THREE.Mesh(coilGeo, materials.copperCoil);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(x, 0, z);
    actuatorLayer.add(coil);
  });

  // 4 gleaming ruby low-friction stabilizer ball bearings at the corners
  const rubyGeo = new THREE.SphereGeometry(0.085, 20, 20);
  corners.forEach(([x, z]) => {
    const ruby = new THREE.Mesh(rubyGeo, materials.rubyBearing);
    ruby.position.set(x * 0.92, 0.06, z * 0.92);
    actuatorLayer.add(ruby);
  });
  root.add(actuatorLayer);

  // --- Layer 5 (Bottom): Sculpted Dark Magnesium Stator Base + Gold Contact Pins ---
  const statorBase = new THREE.Group();
  const baseMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.42, 0.24, 1.78),
    materials.anodizedBlack
  );
  // Heat-sink cooling ribs underneath
  for (let i = -4; i <= 4; i++) {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.16, 1.66),
      materials.brushedTitanium
    );
    fin.position.set(i * 0.24, -0.16, 0);
    statorBase.add(fin);
  }
  // 10 gold spring pogo pins protruding cleanly underneath
  const pinGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.34, 12);
  for (let i = 0; i < 10; i++) {
    const pin = new THREE.Mesh(pinGeo, materials.goldContact);
    pin.position.set(-0.9 + i * 0.2, -0.3, 0.65);
    statorBase.add(pin);
  }
  statorBase.add(baseMesh);
  root.add(statorBase);

  let explode = 0.85;

  const setExplode = (amount: number) => {
    explode = Math.max(0, Math.min(1.25, amount));
    topRetainer.position.y = 0.28 + explode * 1.25;
    orangeGimbal.position.y = 0.06 + explode * 0.56;
    sensorLayer.position.y = 0.0 + explode * 0.02;
    actuatorLayer.position.y = -0.12 - explode * 0.54;
    statorBase.position.y = -0.34 - explode * 1.18;
  };

  const updateGyro = (time: number, pulseStrength: number) => {
    const amp = 0.04 + pulseStrength * 0.24;
    const freq = 1.6 + pulseStrength * 4.5;
    // Counter-phase 5-axis magnetic stabilization dance
    orangeGimbal.position.x = Math.sin(time * freq) * amp;
    orangeGimbal.position.z = Math.cos(time * freq * 0.85) * amp * 0.7;
    orangeGimbal.rotation.z = Math.sin(time * freq) * (0.03 + pulseStrength * 0.14);
    orangeGimbal.rotation.x = Math.cos(time * freq * 0.9) * (0.02 + pulseStrength * 0.1);

    sensorLayer.position.x = -orangeGimbal.position.x * 0.55;
    sensorLayer.position.z = -orangeGimbal.position.z * 0.55;
    sensorLayer.rotation.y = Math.sin(time * freq * 0.7) * (0.02 + pulseStrength * 0.16);

    topRetainer.rotation.y = Math.sin(time * 0.8) * 0.03;
  };

  setExplode(0.85);

  return { root, setExplode, updateGyro };
}
