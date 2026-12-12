import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

export type LensId = '35mm' | '85mm' | '120mm';

export interface LensSpec {
  id: LensId;
  shortLabel: string;
  name: string;
  apertureRange: string;
  minFStop: number;
  maxFStop: number;
  elements: string;
  weight: string;
}

export const LENS_SPECS: Record<LensId, LensSpec> = {
  '35mm': {
    id: '35mm',
    shortLabel: '35MM APO',
    name: 'HELIOS APO-35mm f/1.4 ASPH',
    apertureRange: 'f/1.4 – f/16',
    minFStop: 1.4,
    maxFStop: 16,
    elements: '9 elements / 7 groups',
    weight: '310 g',
  },
  '85mm': {
    id: '85mm',
    shortLabel: '85MM CINE',
    name: 'HELIOS CINE-85mm T1.5 2x Anamorphic',
    apertureRange: 'T1.5 – T16',
    minFStop: 1.5,
    maxFStop: 16,
    elements: '13 elements / 9 groups',
    weight: '640 g',
  },
  '120mm': {
    id: '120mm',
    shortLabel: '120MM MACRO',
    name: 'HELIOS MACRO-120mm f/2.0 APO-Probe',
    apertureRange: 'f/2.0 – f/22',
    minFStop: 2.0,
    maxFStop: 22,
    elements: '11 elements / 8 groups + LED Ring',
    weight: '485 g',
  },
};

export interface IrisController {
  group: THREE.Group;
  setClosure: (t: number) => void;
}

/**
 * Builds a physically overlapping 9-blade mechanical iris diaphragm.
 * Closure t = 0 (wide open) -> t = 1 (tightly stopped down pinhole).
 */
export function createIrisDiaphragm(
  outerRadius: number,
  materials: MaterialLibrary,
  bladeCount = 9
): IrisController {
  const group = new THREE.Group();

  // Machined actuator ring housing
  const ringGeo = new THREE.TorusGeometry(outerRadius * 0.96, outerRadius * 0.055, 16, 48);
  const ring = new THREE.Mesh(ringGeo, materials.anodizedBlack);
  group.add(ring);

  // Crescent blade shape
  const bladeShape = new THREE.Shape();
  const len = outerRadius * 0.88;
  const width = outerRadius * 0.36;
  bladeShape.moveTo(0, -width * 0.2);
  bladeShape.quadraticCurveTo(len * 0.52, -width * 0.42, len, 0.02);
  bladeShape.quadraticCurveTo(len * 0.56, width * 0.62, 0, width * 0.42);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.012,
    bevelEnabled: false,
  });

  const pivots: THREE.Group[] = [];
  const pivotRadius = outerRadius * 0.88;

  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(
      Math.cos(angle) * pivotRadius,
      Math.sin(angle) * pivotRadius,
      (i - bladeCount / 2) * 0.0022
    );
    pivot.rotation.z = angle + Math.PI * 0.52;

    const bladeMesh = new THREE.Mesh(bladeGeo, materials.shutterBlade);
    pivot.add(bladeMesh);

    // Brass micro pivot pin
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(outerRadius * 0.025, outerRadius * 0.025, 0.026, 10),
      materials.machinedBrass
    );
    pin.rotation.x = Math.PI / 2;
    pivot.add(pin);

    group.add(pivot);
    pivots.push(pivot);
  }

  const setClosure = (t: number) => {
    const clamped = Math.max(0, Math.min(1, t));
    // Swing blades inward smoothly
    const swing = clamped * 0.62;
    for (let i = 0; i < pivots.length; i++) {
      const baseAngle = (i / bladeCount) * Math.PI * 2 + Math.PI * 0.52;
      pivots[i].rotation.z = baseAngle + swing;
    }
  };

  setClosure(0.14);

  return { group, setClosure };
}

function createDomedLensElement(
  radius: number,
  thickness: number,
  material: THREE.Material
): THREE.Mesh {
  const points: THREE.Vector2[] = [];
  const steps = 16;
  // Front convex curve
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const r = u * radius;
    const y = thickness * 0.5 + Math.cos(u * Math.PI * 0.5) * thickness * 0.65;
    points.push(new THREE.Vector2(r, y));
  }
  // Edge bevel
  points.push(new THREE.Vector2(radius, -thickness * 0.35));
  // Rear gentle concave curve
  for (let i = steps; i >= 0; i--) {
    const u = i / steps;
    const r = u * radius;
    const y = -thickness * 0.35 - (1 - Math.cos(u * Math.PI * 0.5)) * thickness * 0.25;
    points.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(points, 48);
  geo.rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

function createGearRing(
  radius: number,
  width: number,
  teeth: number,
  material: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  const outer = radius + 0.045;
  const inner = radius;
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.28;
    const a2 = a0 + step * 0.52;
    const a3 = a0 + step * 0.8;
    const fn = i === 0 ? 'moveTo' : 'lineTo';
    shape[fn](Math.cos(a0) * inner, Math.sin(a0) * inner);
    shape.lineTo(Math.cos(a1) * outer, Math.sin(a1) * outer);
    shape.lineTo(Math.cos(a2) * outer, Math.sin(a2) * outer);
    shape.lineTo(Math.cos(a3) * inner, Math.sin(a3) * inner);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, radius - 0.08, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  return new THREE.Mesh(geo, material);
}

export interface ExplodableLens35 {
  root: THREE.Group;
  iris: IrisController;
  setExplode: (amount: number) => void;
  setFocusSpin: (angle: number) => void;
}

/**
 * Hero 35mm f/1.4 Prime Lens — engineered with 7 coaxial explodable sub-assemblies
 * for Scene 1 (Exploded Optical Core), Scene 2 (Bayonet Docking), and the Modular Lab.
 */
export function createPrime35Lens(materials: MaterialLibrary): ExplodableLens35 {
  const root = new THREE.Group();

  // Layer 0 (Rear): Stainless steel bayonet mount + 8 gold contact pins
  const rearBayonet = new THREE.Group();
  const mountFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.72, 0.14, 48),
    materials.machinedSteel
  );
  mountFlange.rotation.x = Math.PI / 2;
  rearBayonet.add(mountFlange);

  // Rear optical baffle & lock tabs
  const rearTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.54, 0.24, 40, 1, true),
    materials.anodizedBlack
  );
  rearTube.rotation.x = Math.PI / 2;
  rearTube.position.z = 0.06;
  rearBayonet.add(rearTube);

  for (let i = 0; i < 8; i++) {
    const a = -0.6 + i * 0.17;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.055, 0.03), materials.goldContact);
    pin.position.set(Math.cos(a) * 0.58, Math.sin(a) * 0.58, -0.075);
    pin.rotation.z = a;
    rearBayonet.add(pin);
  }
  root.add(rearBayonet);

  // Layer 1: Rear floating optical doublet glass
  const rearGlassGroup = new THREE.Group();
  const rearGlass = createDomedLensElement(0.46, 0.12, materials.opticalGlass);
  const rearCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.032, 16, 48),
    materials.anodizedBlack
  );
  rearGlassGroup.add(rearGlass, rearCollar);
  rearGlassGroup.position.z = 0.22;
  root.add(rearGlassGroup);

  // Layer 2: Machined Brass Helicoid Focusing Sleeve
  const brassGroup = new THREE.Group();
  const helicoid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.61, 0.61, 0.42, 48, 1, true),
    materials.machinedBrass
  );
  helicoid.rotation.x = Math.PI / 2;
  const threadRing1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.625, 0.018, 12, 48),
    materials.machinedBrass
  );
  threadRing1.position.z = -0.1;
  const threadRing2 = threadRing1.clone();
  threadRing2.position.z = 0.1;
  brassGroup.add(helicoid, threadRing1, threadRing2);
  brassGroup.position.z = 0.42;
  root.add(brassGroup);

  // Layer 3: Functional 9-blade Mechanical Iris Diaphragm
  const iris = createIrisDiaphragm(0.56, materials, 9);
  iris.group.position.z = 0.62;
  root.add(iris.group);

  // Layer 4: Outer Engraved Barrel + International Orange Anodized Index Ring
  const barrelGroup = new THREE.Group();
  const engravedShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.73, 0.72, 0.56, 56, 1, true),
    materials.lensBarrel35
  );
  engravedShell.rotation.x = Math.PI / 2;
  engravedShell.rotation.y = Math.PI * 0.5;
  barrelGroup.add(engravedShell);

  const knurledGrip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, 0.24, 56),
    materials.anodizedCharcoal
  );
  knurledGrip.rotation.x = Math.PI / 2;
  knurledGrip.position.z = -0.12;
  barrelGroup.add(knurledGrip);

  // Signature International Orange Anodized Ring
  const orangeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.745, 0.028, 16, 64),
    materials.orangeAnodized
  );
  orangeRing.position.z = 0.18;
  barrelGroup.add(orangeRing);

  // Red bayonet alignment bead
  const redDot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 16), materials.orangeAnodized);
  redDot.position.set(0, 0.74, -0.24);
  barrelGroup.add(redDot);

  barrelGroup.position.z = 0.54;
  root.add(barrelGroup);

  // Layer 5: Floating Front Aspherical Coated Crown Glass
  const frontGlassGroup = new THREE.Group();
  const frontGlass = createDomedLensElement(0.59, 0.18, materials.opticalGlass);
  const innerGlass = createDomedLensElement(0.5, 0.11, materials.anamorphicGlass);
  innerGlass.position.z = -0.14;
  const retainerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.605, 0.038, 16, 56),
    materials.anodizedBlack
  );
  frontGlassGroup.add(frontGlass, innerGlass, retainerRing);
  frontGlassGroup.position.z = 0.92;
  root.add(frontGlassGroup);

  // Layer 6 (Front): Machined Chamfered Lens Hood & Filter Bezel
  const frontHoodGroup = new THREE.Group();
  const hoodPts = [
    new THREE.Vector2(0.64, 0),
    new THREE.Vector2(0.75, 0),
    new THREE.Vector2(0.78, 0.26),
    new THREE.Vector2(0.74, 0.34),
    new THREE.Vector2(0.68, 0.34),
    new THREE.Vector2(0.66, 0.08),
  ];
  const hoodGeo = new THREE.LatheGeometry(hoodPts, 56);
  hoodGeo.rotateX(Math.PI / 2);
  const hoodMesh = new THREE.Mesh(hoodGeo, materials.anodizedBlack);
  const frontSilverTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.72, 0.012, 12, 56),
    materials.machinedSteel
  );
  frontSilverTrim.position.z = 0.33;
  frontHoodGroup.add(hoodMesh, frontSilverTrim);
  frontHoodGroup.position.z = 0.98;
  root.add(frontHoodGroup);

  // Rest Z coordinates vs exploded offsets
  const layers: Array<{ obj: THREE.Object3D; baseZ: number; explodeOffset: number }> = [
    { obj: rearBayonet, baseZ: 0.0, explodeOffset: -1.15 },
    { obj: rearGlassGroup, baseZ: 0.22, explodeOffset: -0.68 },
    { obj: brassGroup, baseZ: 0.42, explodeOffset: -0.24 },
    { obj: iris.group, baseZ: 0.62, explodeOffset: 0.28 },
    { obj: barrelGroup, baseZ: 0.54, explodeOffset: -0.05 },
    { obj: frontGlassGroup, baseZ: 0.92, explodeOffset: 0.88 },
    { obj: frontHoodGroup, baseZ: 0.98, explodeOffset: 1.52 },
  ];

  const setExplode = (amount: number) => {
    const t = Math.max(0, Math.min(1.2, amount));
    for (const layer of layers) {
      layer.obj.position.z = layer.baseZ + layer.explodeOffset * t;
    }
    // Slight helical rotation of brass sleeve & barrel during explosion
    brassGroup.rotation.z = t * 0.9;
    frontGlassGroup.rotation.z = -t * 0.35;
  };

  const setFocusSpin = (angle: number) => {
    barrelGroup.rotation.z = angle;
  };

  return { root, iris, setExplode, setFocusSpin };
}

/**
 * Swappable Model 2: 85mm T1.5 Anamorphic Cinema Lens with 0.8-MOD gear rings & matte box.
 */
export function createCine85Lens(materials: MaterialLibrary): {
  root: THREE.Group;
  iris: IrisController;
} {
  const root = new THREE.Group();

  const mount = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.72, 0.16, 48),
    materials.machinedSteel
  );
  mount.rotation.x = Math.PI / 2;
  root.add(mount);

  const mainBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.76, 1.38, 56, 1, true),
    materials.lensBarrel85
  );
  mainBarrel.rotation.x = Math.PI / 2;
  mainBarrel.position.z = 0.72;
  root.add(mainBarrel);

  // Dark matte internal optical baffle behind anamorphic glass (prevents UV bleed)
  const innerBaffle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.73, 0.68, 1.24, 48),
    materials.anodizedBlack
  );
  innerBaffle.rotation.x = Math.PI / 2;
  innerBaffle.position.z = 0.68;
  root.add(innerBaffle);

  // Twin Cinema Follow-Focus Gear Rings
  const focusGear = createGearRing(0.86, 0.18, 44, materials.anodizedBlack);
  focusGear.position.z = 0.88;
  const irisGear = createGearRing(0.82, 0.14, 40, materials.anodizedBlack);
  irisGear.position.z = 0.42;
  root.add(focusGear, irisGear);

  // Cyan cine witness stripe + orange index marker
  const cineStripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.845, 0.024, 16, 64),
    materials.ledCyan
  );
  cineStripe.position.z = 1.18;
  root.add(cineStripe);

  const iris = createIrisDiaphragm(0.64, materials, 9);
  iris.group.position.z = 1.15;
  root.add(iris.group);

  // Blue-flare front anamorphic glass
  const frontOptic = createDomedLensElement(0.72, 0.22, materials.anamorphicGlass);
  frontOptic.position.z = 1.38;
  root.add(frontOptic);

  // Sculpted Rectangular Cinema Matte-Box Hood
  const hoodOuter = new THREE.Shape();
  const hw = 1.12;
  const hh = 0.86;
  const r = 0.14;
  hoodOuter.moveTo(-hw + r, -hh);
  hoodOuter.lineTo(hw - r, -hh);
  hoodOuter.quadraticCurveTo(hw, -hh, hw, -hh + r);
  hoodOuter.lineTo(hw, hh - r);
  hoodOuter.quadraticCurveTo(hw, hh, hw - r, hh);
  hoodOuter.lineTo(-hw + r, hh);
  hoodOuter.quadraticCurveTo(-hw, hh, -hw, hh - r);
  hoodOuter.lineTo(-hw, -hh + r);
  hoodOuter.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const hoodHole = new THREE.Path();
  const iw = 0.96;
  const ih = 0.72;
  hoodHole.moveTo(-iw, -ih);
  hoodHole.lineTo(iw, -ih);
  hoodHole.lineTo(iw, ih);
  hoodHole.lineTo(-iw, ih);
  hoodHole.closePath();
  hoodOuter.holes.push(hoodHole);

  const matteBoxGeo = new THREE.ExtrudeGeometry(hoodOuter, {
    depth: 0.42,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 3,
  });
  const matteBox = new THREE.Mesh(matteBoxGeo, materials.anodizedBlack);
  matteBox.position.z = 1.44;
  root.add(matteBox);

  // Top French Flag visor
  const flag = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.03, 0.46), materials.brushedTitanium);
  flag.position.set(0, 0.92, 1.78);
  flag.rotation.x = -0.28;
  root.add(flag);

  return { root, iris };
}

/**
 * Swappable Model 3: 120mm Macro APO-Probe Lens with stepped precision tube & glowing LED ring.
 */
export function createMacro120Lens(materials: MaterialLibrary): {
  root: THREE.Group;
  iris: IrisController;
} {
  const root = new THREE.Group();

  const mount = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.72, 0.16, 48),
    materials.machinedSteel
  );
  mount.rotation.x = Math.PI / 2;
  root.add(mount);

  const baseBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.74, 0.82, 56, 1, true),
    materials.lensBarrel120
  );
  baseBarrel.rotation.x = Math.PI / 2;
  baseBarrel.position.z = 0.48;
  root.add(baseBarrel);

  const macroCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.69, 0.7, 0.8, 48),
    materials.anodizedBlack
  );
  macroCore.rotation.x = Math.PI / 2;
  macroCore.position.z = 0.48;
  root.add(macroCore);

  const midKnurl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, 0.28, 56),
    materials.anodizedCharcoal
  );
  midKnurl.rotation.x = Math.PI / 2;
  midKnurl.position.z = 0.56;
  root.add(midKnurl);

  // Gold macro precision collar
  const goldCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.71, 0.026, 16, 56),
    materials.machinedBrass
  );
  goldCollar.position.z = 0.9;
  root.add(goldCollar);

  // Stepped telescoping probe snout
  const probeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.58, 1.32, 48),
    materials.brushedTitanium
  );
  probeTube.rotation.x = Math.PI / 2;
  probeTube.position.z = 1.54;
  root.add(probeTube);

  const tipCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.48, 0.26, 48),
    materials.anodizedBlack
  );
  tipCollar.rotation.x = Math.PI / 2;
  tipCollar.position.z = 2.24;
  root.add(tipCollar);

  const iris = createIrisDiaphragm(0.38, materials, 9);
  iris.group.position.z = 2.08;
  root.add(iris.group);

  const frontMacroGlass = createDomedLensElement(0.36, 0.14, materials.opticalGlass);
  frontMacroGlass.position.z = 2.3;
  root.add(frontMacroGlass);

  // 12-LED Integrated Macro Illumination Ring
  const ledGeo = new THREE.SphereGeometry(0.028, 12, 12);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const led = new THREE.Mesh(ledGeo, materials.ledWhite);
    led.position.set(Math.cos(a) * 0.44, Math.sin(a) * 0.44, 2.37);
    root.add(led);
  }

  const orangeAccent = new THREE.Mesh(
    new THREE.TorusGeometry(0.51, 0.018, 12, 48),
    materials.orangeAnodized
  );
  orangeAccent.position.z = 2.15;
  root.add(orangeAccent);

  return { root, iris };
}
