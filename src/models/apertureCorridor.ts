import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import { createIrisDiaphragm, type IrisController } from './lenses';

export interface ApertureCorridorRig {
  root: THREE.Group;
  setProgress: (t: number, time: number) => void;
}

function createPortalGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 18, 256, 256, 252);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(225, 240, 255, 0.92)');
    grad.addColorStop(0.65, 'rgba(128, 178, 224, 0.38)');
    grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Scene 4 — "APERTURE CORRIDOR" (Dark Noir Macro Cutscene II)
 * Monumental chiaroscuro fly-through between towering focal-plane shutter curtains
 * and 4 concentric giant 9-blade iris diaphragms with sculpted rim catchlights
 * and luminous volumetric light shafts.
 */
export function createApertureCorridor(materials: MaterialLibrary): ApertureCorridorRig {
  const root = new THREE.Group();

  // Giant dark architectural shutter walls flanking the fly-through chasm
  const wallGeo = new THREE.BoxGeometry(4.2, 8.8, 20);
  const leftWall = new THREE.Mesh(wallGeo, materials.anodizedBlack);
  leftWall.position.set(-3.2, 0, -4.5);
  const rightWall = new THREE.Mesh(wallGeo, materials.anodizedBlack);
  rightWall.position.set(3.2, 0, -4.5);

  // Razor-thin silver machined bevel strips along the chasm floor & ceiling
  const trimGeo = new THREE.BoxGeometry(0.06, 0.08, 20);
  const floorRailLeft = new THREE.Mesh(trimGeo, materials.machinedSteel);
  floorRailLeft.position.set(-1.05, -1.65, -4.5);
  const floorRailRight = new THREE.Mesh(trimGeo, materials.machinedSteel);
  floorRailRight.position.set(1.05, -1.65, -4.5);

  const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 20), materials.anodizedCharcoal);
  floorDeck.position.set(0, -1.82, -4.5);

  // Vertical ribbed titanium shutter slats with gleaming brushed-steel chamfered inner edges
  const ribEdgeGeo = new THREE.BoxGeometry(0.04, 7.2, 0.06);
  for (let i = 0; i < 16; i++) {
    const z = 3.2 - i * 1.05;
    const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 7.2, 0.28), materials.brushedTitanium);
    ribL.position.set(-1.18, 0.2, z);
    const edgeL = new THREE.Mesh(ribEdgeGeo, materials.machinedSteel);
    edgeL.position.set(-1.07, 0.2, z + 0.14);

    const ribR = ribL.clone();
    ribR.position.x = 1.18;
    const edgeR = edgeL.clone();
    edgeR.position.x = 1.07;

    root.add(ribL, edgeL, ribR, edgeR);
  }

  root.add(leftWall, rightWall, floorRailLeft, floorRailRight, floorDeck);

  // 4 Monumental Giant Mechanical Iris Rings receding along -Z with crisp brushed steel rings
  const irises: IrisController[] = [];
  const zOffsets = [1.2, -2.4, -6.0, -9.6];
  zOffsets.forEach((zPos, idx) => {
    const radius = 2.45 + idx * 0.14;
    const iris = createIrisDiaphragm(radius, materials, 9);
    iris.group.position.set(0, 0.05, zPos);
    iris.group.rotation.z = idx * 0.24;

    // Gleaming brushed titanium outer chamfer & subtle accent tick ring so blades catch rim light!
    const steelBevel = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.9, 0.032, 16, 64),
      materials.machinedSteel
    );
    steelBevel.position.z = 0.06;
    iris.group.add(steelBevel);

    if (idx % 2 === 0) {
      const orangeThread = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.99, 0.018, 12, 64),
        materials.orangeAnodized
      );
      orangeThread.position.z = 0.09;
      iris.group.add(orangeThread);
    }

    root.add(iris.group);
    irises.push(iris);
  });

  // Sculpted internal corridor rim lights so titanium ribs & giant blades gleam in chiaroscuro!
  const corridorLightFront = new THREE.PointLight(0xd8ecff, 12, 18, 1.3);
  corridorLightFront.position.set(0, 1.4, -1.2);
  const corridorLightDeep = new THREE.PointLight(0x88c8ff, 16, 22, 1.2);
  corridorLightDeep.position.set(0, 0.4, -10.5);
  const corridorOrangeRim = new THREE.PointLight(0xff4a1f, 8.5, 16, 1.4);
  corridorOrangeRim.position.set(-1.1, -1.2, -4.5);
  root.add(corridorLightFront, corridorLightDeep, corridorOrangeRim);

  // Radiant gradient optical portal glow at the far end of the corridor
  const portalTex = createPortalGlowTexture();
  const portalMat = new THREE.MeshBasicMaterial({
    map: portalTex,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), portalMat);
  portal.position.set(0, 0.05, -13.4);
  root.add(portal);

  // Soft additive volumetric light beam cone slicing down the corridor
  const beamGeo = new THREE.CylinderGeometry(0.95, 3.4, 14.5, 32, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd0e6ff,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const lightBeam = new THREE.Mesh(beamGeo, beamMat);
  lightBeam.position.set(0, 0.05, -6.2);
  root.add(lightBeam);

  // Subtle warm orange optical laser alignment guide along corridor floor
  const guideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.024, 18), materials.ledOrange);
  guideStrip.position.set(0, -1.68, -4.5);
  root.add(guideStrip);

  const setProgress = (t: number, time: number) => {
    const clamped = Math.max(0, Math.min(1, t));
    irises.forEach((iris, idx) => {
      const wave = Math.max(0, Math.min(1, 0.84 - clamped * 1.1 + idx * 0.2));
      iris.setClosure(wave);
      iris.group.rotation.z = idx * 0.24 + clamped * 0.72 + Math.sin(time * 0.4 + idx) * 0.04;
    });
    const spread = clamped * 0.55;
    leftWall.position.x = -3.2 - spread;
    rightWall.position.x = 3.2 + spread;
    beamMat.opacity = 0.1 + clamped * 0.14;
    corridorLightFront.position.z = 2.0 - clamped * 8.5;
  };

  setProgress(0, 0);

  return { root, setProgress };
}
