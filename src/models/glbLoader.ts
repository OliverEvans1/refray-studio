import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ProceduralTextures } from '../scene/textures';
import type { LensId } from './lenses';

export interface GlbIrisRig {
  root: THREE.Object3D;
  setClosure: (t: number) => void;
}

export interface GlbLens35Rig {
  root: THREE.Group;
  iris: GlbIrisRig;
  setExplode: (amount: number, staggered?: boolean) => void;
  setFocusSpin: (angle: number) => void;
}

export interface GlbSimpleLensRig {
  root: THREE.Group;
  iris: GlbIrisRig;
}

export interface GlbCameraBodyRig {
  root: THREE.Group;
  lensMountSocket: THREE.Object3D;
  shutterDial: THREE.Object3D | null;
  isoDial: THREE.Object3D | null;
  setExplode: (amount: number) => void;
  setEvfAttached: (attached: number) => void;
  pressShutter: (depth: number) => void;
}

export interface GlbIbisRig {
  root: THREE.Group;
  /**
   * 5-Stage Sequential Mechanical Assembly/Disassembly:
   * 0.0 = tightly bolted & assembled unit (Torx screws flush)
   * 1.0 = full sequential teardown (Torx screws unscrew 720° upward -> OLPF sapphire glass & retainer lift ->
   *       orange gimbal extracts along guide rods -> sensor floats -> copper coils & rubies lift off stator!)
   */
  setExplode: (amount: number) => void;
  updateGyro: (time: number, pulseStrength: number) => void;
}

export interface GlbPcbWorldRig {
  root: THREE.Group;
  update: (time: number) => void;
}

export interface GlbCorridorWorldRig {
  root: THREE.Group;
  setProgress: (t: number, time: number) => void;
}

export interface LoadedCadAssets {
  body: GlbCameraBodyRig;
  standaloneLens35: GlbLens35Rig;
  mountedLens35: GlbLens35Rig;
  mountedLenses: Record<LensId, { root: THREE.Group; iris: GlbIrisRig }>;
  ibisCore: GlbIbisRig;
  pcbWorld: GlbPcbWorldRig;
  corridorWorld: GlbCorridorWorldRig;
  setXRayMode: (enabled: boolean) => void;
  dispose: () => void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function smootherstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function createPortalGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 16, 256, 256, 250);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(235, 246, 255, 0.96)');
    grad.addColorStop(0.58, 'rgba(130, 188, 240, 0.42)');
    grad.addColorStop(1, 'rgba(6, 10, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Enhances imported Blender GLB PBR materials with tangent-space RGB normal maps,
 * bead-blasted satin micro-roughness, engraved dial faces, internal PCB traces,
 * live OLED/LCD canvases, and real shadow casting/receiving!
 */
function enhancePbrMaterials(
  root: THREE.Object3D,
  textures: ProceduralTextures,
  registry: {
    wireframeMats: THREE.MeshStandardMaterial[];
    orangeMats: THREE.MeshStandardMaterial[];
    allMats: Set<THREE.Material>;
  },
  enableShadows = true
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material as THREE.MeshStandardMaterial | undefined;
    if (!mat) return;

    const name = mat.name || '';
    const meshName = obj.name || '';

    const isGlass =
      name === 'M_OpticalGlass' || name === 'M_AnamorphicGlass' || name === 'M_RubyBearing';
    if (enableShadows) {
      obj.castShadow = !isGlass;
      obj.receiveShadow = true;
    }

    if (name === 'M_ShutterBlade') {
      mat.side = THREE.DoubleSide;
      mat.metalness = 0.88;
      mat.roughness = 0.25;
      mat.normalMap = textures.brushedMetalNormal;
      mat.normalScale.set(0.08, 0.08);
      mat.envMapIntensity = 1.35;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_AnodizedBlack') {
      mat.color.setHex(0x14161a);
      mat.metalness = 0.84;
      mat.roughness = 0.30;
      mat.roughnessMap = textures.beadBlastedRoughness;
      mat.normalMap = textures.beadBlastedNormal;
      mat.normalScale.set(0.055, 0.055);
      mat.envMapIntensity = 1.4;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_BeadBlastedBlack') {
      mat.color.setHex(0x16181e);
      mat.metalness = 0.80;
      mat.roughness = 0.36;
      mat.roughnessMap = textures.beadBlastedRoughness;
      mat.normalMap = textures.beadBlastedNormal;
      mat.normalScale.set(0.085, 0.085);
      mat.envMapIntensity = 1.38;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_MatteBlack') {
      mat.color.setHex(0x0b0c0f);
      mat.metalness = 0.32;
      mat.roughness = 0.64;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_BrushedTitanium') {
      mat.color.setHex(0x5a606a);
      mat.metalness = 0.93;
      mat.roughness = 0.24;
      mat.roughnessMap = textures.brushedMetal;
      mat.normalMap = textures.brushedMetalNormal;
      mat.normalScale.set(0.085, 0.085);
      mat.envMapIntensity = 1.55;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_MachinedSteel') {
      mat.color.setHex(0xd4d9e2);
      mat.metalness = 0.97;
      mat.roughness = 0.15;
      mat.normalMap = textures.brushedMetalNormal;
      mat.normalScale.set(0.04, 0.04);
      mat.envMapIntensity = 1.65;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_NickelMagnet') {
      mat.color.setHex(0xbcc3ce);
      mat.metalness = 0.96;
      mat.roughness = 0.18;
      mat.normalMap = textures.brushedMetalNormal;
      mat.normalScale.set(0.055, 0.055);
      mat.envMapIntensity = 1.62;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_VulcaniteGrip') {
      mat.color.setHex(0x15161a);
      mat.metalness = 0.04;
      mat.roughness = 0.88;
      mat.normalMap = textures.leatheretteNormal;
      mat.normalScale.set(0.58, 0.58);
      registry.wireframeMats.push(mat);
    } else if (name === 'M_Rubber') {
      mat.color.setHex(0x111216);
      mat.metalness = 0.02;
      mat.roughness = 0.92;
      mat.normalMap = textures.beadBlastedNormal;
      mat.normalScale.set(0.12, 0.12);
      registry.wireframeMats.push(mat);
    } else if (name === 'M_CeramicDark') {
      mat.color.setHex(0x1c1f24);
      mat.metalness = 0.18;
      mat.roughness = 0.38;
      mat.normalMap = textures.beadBlastedNormal;
      mat.normalScale.set(0.08, 0.08);
      registry.wireframeMats.push(mat);
    } else if (name === 'M_OrangeAnodized') {
      // Silky bead-blasted anodized magnesium-orange (authentic CNC satin finish)
      mat.color.setHex(0xf23d16);
      mat.metalness = 0.68;
      mat.roughness = 0.30;
      mat.roughnessMap = textures.beadBlastedRoughness;
      mat.normalMap = textures.beadBlastedNormal;
      mat.normalScale.set(0.075, 0.075);
      mat.emissive.setHex(0x2e0801);
      mat.emissiveIntensity = 0.22;
      mat.envMapIntensity = 1.45;
      registry.orangeMats.push(mat);
    } else if (name === 'M_MachinedBrass') {
      mat.color.setHex(0xd8a852);
      mat.metalness = 0.94;
      mat.roughness = 0.2;
      mat.roughnessMap = textures.brushedMetal;
      mat.normalMap = textures.brushedMetalNormal;
      mat.normalScale.set(0.06, 0.06);
      mat.envMapIntensity = 1.55;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_KaptonFlex') {
      mat.color.setHex(0xd47d1e);
      mat.metalness = 0.56;
      mat.roughness = 0.22;
      mat.normalMap = textures.brushedMetalNormal;
      mat.normalScale.set(0.04, 0.04);
      mat.envMapIntensity = 1.5;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_CopperCoil') {
      mat.color.setHex(0xd66a32);
      mat.metalness = 0.94;
      mat.roughness = 0.2;
      mat.normalMap = textures.copperWireNormal;
      mat.normalScale.set(0.55, 0.55);
      mat.envMapIntensity = 1.6;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_GoldContact') {
      mat.color.setHex(0xeac058);
      mat.metalness = 0.97;
      mat.roughness = 0.15;
      mat.envMapIntensity = 1.65;
    } else if (name === 'M_OpticalGlass') {
      const glassMat = new THREE.MeshPhysicalMaterial({
        name: 'M_OpticalGlass_Phys',
        color: 0xdcf4ff,
        metalness: 0.04,
        roughness: 0.03,
        transmission: 0.86,
        transparent: true,
        opacity: 0.95,
        ior: 1.54,
        thickness: 0.48,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        iridescence: 0.88,
        iridescenceIOR: 1.38,
        envMapIntensity: 1.8,
      });
      obj.material = glassMat;
      registry.allMats.add(glassMat);
      return;
    } else if (name === 'M_AnamorphicGlass') {
      const anaMat = new THREE.MeshPhysicalMaterial({
        name: 'M_AnamorphicGlass_Phys',
        color: 0x7fd6ff,
        metalness: 0.06,
        roughness: 0.03,
        transmission: 0.82,
        transparent: true,
        opacity: 0.94,
        ior: 1.62,
        thickness: 0.56,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        iridescence: 1.0,
        iridescenceIOR: 1.44,
        emissive: new THREE.Color(0x0a2e4d),
        emissiveIntensity: 0.35,
        envMapIntensity: 1.9,
      });
      obj.material = anaMat;
      registry.allMats.add(anaMat);
      return;
    } else if (name === 'M_RubyBearing') {
      const rubyMat = new THREE.MeshPhysicalMaterial({
        name: 'M_RubyBearing_Phys',
        color: 0xd91038,
        metalness: 0.04,
        roughness: 0.05,
        transmission: 0.65,
        ior: 1.77,
        thickness: 0.25,
        clearcoat: 1,
        envMapIntensity: 1.75,
      });
      obj.material = rubyMat;
      registry.allMats.add(rubyMat);
      return;
    } else if (name === 'M_SiliconSensor') {
      const silMat = new THREE.MeshPhysicalMaterial({
        name: 'M_SiliconSensor_Phys',
        map: textures.siliconDie,
        metalness: 0.88,
        roughness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        iridescence: 1.0,
        iridescenceIOR: 1.62,
        emissive: new THREE.Color(0x0f2d3e),
        emissiveIntensity: 0.42,
        envMapIntensity: 1.75,
      });
      obj.material = silMat;
      registry.allMats.add(silMat);
      return;
    } else if (name === 'M_Scale35') {
      mat.map = textures.lensMarkings35;
      mat.color.setHex(0xffffff);
      mat.metalness = 0.58;
      mat.roughness = 0.32;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_Scale85') {
      mat.map = textures.lensMarkings85;
      mat.color.setHex(0xffffff);
      mat.metalness = 0.58;
      mat.roughness = 0.32;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_Scale120') {
      mat.map = textures.lensMarkings120;
      mat.color.setHex(0xffffff);
      mat.metalness = 0.6;
      mat.roughness = 0.3;
      registry.wireframeMats.push(mat);
    } else if (name === 'M_DialShutterFace') {
      mat.map = textures.dialShutterFace;
      mat.color.setHex(0xffffff);
      mat.metalness = 0.72;
      mat.roughness = 0.26;
      mat.envMapIntensity = 1.4;
    } else if (name === 'M_DialIsoFace') {
      mat.map = textures.dialIsoFace;
      mat.color.setHex(0xffffff);
      mat.metalness = 0.72;
      mat.roughness = 0.26;
      mat.envMapIntensity = 1.4;
    } else if (name === 'M_StatorPcb') {
      mat.map = textures.statorPcbTexture;
      mat.color.setHex(0xffffff);
      mat.metalness = 0.52;
      mat.roughness = 0.32;
      mat.envMapIntensity = 1.3;
    } else if (name === 'M_TopOled' || meshName === 'TopOledScreen') {
      mat.map = textures.oledTexture;
      mat.emissiveMap = textures.oledTexture;
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 1.45;
      mat.roughness = 0.12;
      mat.metalness = 0.1;
    } else if (name === 'M_RearLcd' || meshName === 'RearLcdScreen') {
      mat.map = textures.rearScreenTexture;
      mat.emissiveMap = textures.rearScreenTexture;
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 1.1;
      mat.roughness = 0.1;
      mat.metalness = 0.12;
    } else if (name === 'M_PcbSurface') {
      mat.map = textures.pcbColor;
      mat.emissiveMap = textures.pcbEmissive;
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 1.15;
      mat.metalness = 0.58;
      mat.roughness = 0.34;
    } else if (name === 'M_LedWhite') {
      mat.emissive.setHex(0xe8f6ff);
      mat.emissiveIntensity = 2.6;
    } else if (name === 'M_LedOrange') {
      mat.emissive.setHex(0xff4a1f);
      mat.emissiveIntensity = 3.2;
    } else if (name === 'M_LedCyan') {
      mat.emissive.setHex(0x45ccff);
      mat.emissiveIntensity = 2.8;
    }

    mat.needsUpdate = true;
    registry.allMats.add(mat);
  });
}

function wireIrisRig(root: THREE.Object3D, prefix: string, bladeCount = 9): GlbIrisRig {
  const irisRoot = root.getObjectByName(`${prefix}_IrisRoot`) ?? root;
  const blades: Array<{ node: THREE.Object3D; baseZ: number }> = [];

  for (let i = 0; i < bladeCount; i++) {
    const node = root.getObjectByName(`${prefix}_IrisBlade_${i}`);
    if (node) {
      blades.push({ node, baseZ: node.rotation.z });
    }
  }

  const setClosure = (t: number) => {
    const clamped = clamp01(t);
    const swing = clamped * 0.62;
    for (const b of blades) {
      b.node.rotation.z = b.baseZ + swing;
    }
  };
  setClosure(0.12);

  return { root: irisRoot, setClosure };
}

function wireLens35Rig(scene: THREE.Group): GlbLens35Rig {
  const iris = wireIrisRig(scene, 'L35', 9);
  const parts = [
    { node: scene.getObjectByName('L35_RearBayonet'), offset: -1.18, start: 0.0, end: 0.58 },
    { node: scene.getObjectByName('L35_RearGlass'), offset: -0.68, start: 0.06, end: 0.66 },
    { node: scene.getObjectByName('L35_BrassHelicoid'), offset: -0.22, start: 0.14, end: 0.74 },
    { node: scene.getObjectByName('L35_MainBarrel'), offset: 0.02, start: 0.18, end: 0.78 },
    { node: scene.getObjectByName('L35_IrisRoot'), offset: 0.36, start: 0.24, end: 0.84 },
    { node: scene.getObjectByName('L35_FrontGlass'), offset: 0.94, start: 0.32, end: 0.92 },
    { node: scene.getObjectByName('L35_Hood'), offset: 1.56, start: 0.4, end: 1.0 },
  ].map((p) => ({
    ...p,
    baseZ: p.node ? p.node.position.z : 0,
  }));

  const brassNode = scene.getObjectByName('L35_BrassHelicoid');
  const barrelNode = scene.getObjectByName('L35_MainBarrel');
  const frontGlassNode = scene.getObjectByName('L35_FrontGlass');

  const setExplode = (amount: number, staggered = false) => {
    const t = Math.max(0, Math.min(1.2, amount));
    for (const p of parts) {
      if (!p.node) continue;
      const localT = staggered ? smoothstep(p.start, p.end, t) : t;
      p.node.position.z = p.baseZ + p.offset * localT;
    }
    if (brassNode) brassNode.rotation.z = t * 1.15;
    if (frontGlassNode) frontGlassNode.rotation.z = -t * 0.4;
  };

  const setFocusSpin = (angle: number) => {
    if (barrelNode) barrelNode.rotation.z = angle;
  };

  return { root: scene, iris, setExplode, setFocusSpin };
}

function wireCameraBodyRig(scene: THREE.Group): GlbCameraBodyRig {
  const topDeck = scene.getObjectByName('Body_TopDeck');
  const bayonet = scene.getObjectByName('Body_Bayonet');
  const rearDeck = scene.getObjectByName('Body_RearDeck');
  const bottomDeck = scene.getObjectByName('Body_BottomDeck');
  const battery = scene.getObjectByName('Body_Battery');
  const evf = scene.getObjectByName('Body_EVF');
  const shutterDial = scene.getObjectByName('ShutterDial') ?? null;
  const isoDial = scene.getObjectByName('IsoDial') ?? null;
  const shutterButton = scene.getObjectByName('ShutterButton');
  const lensMountSocket = scene.getObjectByName('LensMountSocket') ?? scene;

  const baseTopY = topDeck ? topDeck.position.y : 0.94;
  const baseBayonetZ = bayonet ? bayonet.position.z : 0.56;
  const baseRearZ = rearDeck ? rearDeck.position.z : -0.56;
  const baseBottomY = bottomDeck ? bottomDeck.position.y : -0.98;
  const baseBatteryY = battery ? battery.position.y : 0.36;
  const baseEvfY = evf ? evf.position.y : 1.48;
  const baseShutterY = shutterButton ? shutterButton.position.y : 0.43;

  let explode = 0;
  let evfAttach = 0;

  const update = () => {
    const tTop = smoothstep(0.0, 0.85, explode);
    const tSides = smoothstep(0.08, 0.95, explode);
    const tDeep = smoothstep(0.16, 1.0, explode);

    if (topDeck) topDeck.position.y = baseTopY + tTop * 0.86;
    if (bottomDeck) bottomDeck.position.y = baseBottomY - tSides * 0.84;
    if (battery) battery.position.y = baseBatteryY - tDeep * 0.46;
    if (rearDeck) rearDeck.position.z = baseRearZ - tSides * 1.02;
    if (bayonet) bayonet.position.z = baseBayonetZ + tTop * 0.68;

    if (evf) {
      const evfLift = (1 - evfAttach) * 1.75;
      evf.position.y = baseEvfY + tTop * 1.25 + evfLift;
      evf.visible = evfAttach > 0.02;
      evf.scale.setScalar(0.55 + evfAttach * 0.45);
    }
  };

  update();

  return {
    root: scene,
    lensMountSocket,
    shutterDial,
    isoDial,
    setExplode: (amount: number) => {
      explode = Math.max(0, Math.min(1.15, amount));
      update();
    },
    setEvfAttached: (attached: number) => {
      evfAttach = clamp01(attached);
      update();
    },
    pressShutter: (depth: number) => {
      if (shutterButton) {
        shutterButton.position.y = baseShutterY - clamp01(depth) * 0.065;
      }
    },
  };
}

/**
 * Wires the 9-node Blender 5-Axis IBIS Sensor Core with TRUE sequential mechanical
 * disassembly & reassembly:
 *   Stage 1 (0.00 -> 0.36): 4 stainless Torx screws spin 720° counter-clockwise & unscrew upward!
 *   Stage 2 (0.20 -> 0.60): Sapphire OLPF optical plate separates above the monolithic titanium retainer!
 *   Stage 3 (0.34 -> 0.76): Monolithic International Orange CNC gimbal extracts smoothly off guide rods!
 *   Stage 4 (0.46 -> 0.88): CMOS sensor + curved Kapton flex ribbons float free!
 *   Stage 5 (0.56 -> 1.00): Copper voice coils & 4 ruby ceramic bearings lift out of machined stator sockets!
 */
function wireIbisRig(scene: THREE.Group): GlbIbisRig {
  const screwsGroup = scene.getObjectByName('IBIS_Screws');
  const screws = [0, 1, 2, 3]
    .map((idx) => scene.getObjectByName(`IBIS_Screw_${idx}`))
    .filter((n): n is THREE.Object3D => Boolean(n));
  const glass = scene.getObjectByName('IBIS_Glass');
  const retainer = scene.getObjectByName('IBIS_Retainer');
  const gimbal = scene.getObjectByName('IBIS_Gimbal');
  const sensor = scene.getObjectByName('IBIS_Sensor');
  const coils = scene.getObjectByName('IBIS_Coils');
  const rubies = scene.getObjectByName('IBIS_Rubies');
  const stator = scene.getObjectByName('IBIS_Stator');

  const baseScrewY = screws.map((s) => s.position.y);
  const baseY = {
    screwsGroup: screwsGroup ? screwsGroup.position.y : 0.36,
    glass: glass ? glass.position.y : 0.36,
    retainer: retainer ? retainer.position.y : 0.36,
    gimbal: gimbal ? gimbal.position.y : 0.14,
    sensor: sensor ? sensor.position.y : 0.0,
    coils: coils ? coils.position.y : -0.18,
    rubies: rubies ? rubies.position.y : -0.2,
    stator: stator ? stator.position.y : -0.46,
  };

  let currentExplode = 0;

  const setExplode = (amount: number) => {
    currentExplode = Math.max(0, Math.min(1.1, amount));
    const p = clamp01(currentExplode);

    // Stage timings (clean kinetic overlap so parts never interpenetrate!)
    const sRetainer = smootherstep(0.22, 0.64, p);
    const sGlass = smootherstep(0.32, 0.76, p);
    const sGimbal = smootherstep(0.34, 0.78, p);
    const sSensor = smootherstep(0.45, 0.88, p);
    const sCoils = smootherstep(0.54, 0.96, p);
    const sRubies = smootherstep(0.58, 1.0, p);
    const sStator = smootherstep(0.48, 0.94, p);

    // Retainer & separate Sapphire OLPF glass plate
    const retainerY = baseY.retainer + sRetainer * 1.06;
    if (retainer) retainer.position.y = retainerY;
    if (glass) glass.position.y = baseY.glass + sRetainer * 1.06 + sGlass * 0.38;

    // 4 Individually Rotating Threaded Torx Screws unscrew FIRST with staggered torque break!
    if (screwsGroup) screwsGroup.position.y = retainerY;
    screws.forEach((sc, idx) => {
      const delay = idx * 0.035;
      const unscrewT = smootherstep(delay, 0.32 + delay, p);
      const floatUpT = smootherstep(0.26, 0.72, p);
      sc.position.y = baseScrewY[idx] + unscrewT * 0.34 + floatUpT * 0.42;
      // Two full 360° rotations while unscrewing out of threaded counterbores!
      sc.rotation.y = -unscrewT * Math.PI * 4.0;
    });

    // Orange CNC Gimbal extracts smoothly upward along stainless guide rods
    if (gimbal) gimbal.position.y = baseY.gimbal + sGimbal * 0.54;

    // Sensor carrier sits poised near center
    if (sensor) sensor.position.y = baseY.sensor + sSensor * 0.04;

    // Copper Voice Coils & 4 Ruby Bearings lift crisply off stator magnet yokes & race cups
    if (coils) coils.position.y = baseY.coils - sCoils * 0.44;
    if (rubies) rubies.position.y = baseY.rubies - sRubies * 0.56;

    // Finned Magnesium Stator lowers cleanly to reveal full PCB + Hall sensors + gold pogo pins
    if (stator) stator.position.y = baseY.stator - sStator * 1.02;
  };

  const updateGyro = (time: number, pulseStrength: number) => {
    // Only oscillate laterally when gimbal has clearance (exploded > 0.25) or during explicit gyro test
    const clearance = Math.max(smoothstep(0.25, 0.65, currentExplode), pulseStrength);
    const amp = (0.025 + pulseStrength * 0.22) * clearance;
    const freq = 1.65 + pulseStrength * 4.8;
    const gx = Math.sin(time * freq) * amp;
    const gz = Math.cos(time * freq * 0.85) * amp * 0.7;

    if (gimbal) {
      gimbal.position.x = gx;
      gimbal.position.z = gz;
      gimbal.rotation.z = Math.sin(time * freq) * (0.02 + pulseStrength * 0.12) * clearance;
      gimbal.rotation.x = Math.cos(time * freq * 0.9) * (0.015 + pulseStrength * 0.08) * clearance;
    }
    if (sensor) {
      sensor.position.x = -gx * 0.55;
      sensor.position.z = -gz * 0.55;
      sensor.rotation.y = Math.sin(time * freq * 0.7) * (0.02 + pulseStrength * 0.14) * clearance;
    }
  };

  setExplode(0.0);
  return { root: scene, setExplode, updateGyro };
}

function wirePcbWorldRig(scene: THREE.Group): GlbPcbWorldRig {
  const cols = 14;
  const rows = 14;
  const count = cols * rows;

  const smdMat = new THREE.MeshStandardMaterial({
    color: 0x121418,
    metalness: 0.78,
    roughness: 0.28,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xdbb355,
    metalness: 0.94,
    roughness: 0.18,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xdcf4ff),
    emissiveIntensity: 2.8,
    roughness: 0.18,
  });

  const smdInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.15, 0.38), smdMat, count);
  const capInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.19, 0.14), capMat, count);
  const ledInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), ledMat, count);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const meta: Array<{ x: number; z: number; idx: number; isOrange: boolean }> = [];

  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) * 0.5) * 1.68;
      const z = (r - (rows - 1) * 0.5) * 1.68 - 1.5;

      const inWafer = Math.abs(x) < 4.5 && z > -5.5 && z < 0.8;
      const inBga =
        Math.abs(x) > 4.9 &&
        Math.abs(x) < 7.9 &&
        (Math.abs(z - 1.8) < 1.6 || Math.abs(z + 5.2) < 1.6);

      if (inWafer || inBga) {
        dummy.position.set(0, -10, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        smdInst.setMatrixAt(i, dummy.matrix);
        capInst.setMatrixAt(i, dummy.matrix);
        ledInst.setMatrixAt(i, dummy.matrix);
        i++;
        continue;
      }

      dummy.position.set(x, 0.08, z);
      dummy.scale.set(1, 0.8 + ((r + c) % 3) * 0.35, 1);
      dummy.updateMatrix();
      smdInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x + 0.42, 0.1, z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x - 0.16, 0.18, z + 0.14);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ledInst.setMatrixAt(i, dummy.matrix);

      const isOrange = (r + c) % 6 === 0;
      color.setHex(isOrange ? 0xff4b1f : 0xcff0ff);
      ledInst.setColorAt(i, color);
      meta.push({ x, z, idx: i, isOrange });
      i++;
    }
  }

  smdInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  ledInst.instanceMatrix.needsUpdate = true;
  if (ledInst.instanceColor) ledInst.instanceColor.needsUpdate = true;

  scene.add(smdInst, capInst, ledInst);

  const pulseColor = new THREE.Color();
  const update = (time: number) => {
    for (let k = 0; k < meta.length; k++) {
      const m = meta[k];
      const wave = 0.5 + 0.5 * Math.sin(m.z * 0.55 - time * 3.1 + m.x * 0.24);
      const gain = 0.22 + Math.pow(wave, 2.8) * 1.65;
      if (m.isOrange) {
        pulseColor.setRGB(1.1 * gain, 0.26 * gain, 0.08 * gain);
      } else {
        pulseColor.setRGB(0.75 * gain, 0.93 * gain, 1.1 * gain);
      }
      ledInst.setColorAt(m.idx, pulseColor);
    }
    if (ledInst.instanceColor) ledInst.instanceColor.needsUpdate = true;
  };

  return { root: scene, update };
}

function wireCorridorWorldRig(scene: THREE.Group): GlbCorridorWorldRig {
  const irises: GlbIrisRig[] = [0, 1, 2, 3].map((idx) =>
    wireIrisRig(scene, `CorridorIris${idx}`, 9)
  );

  const lightLead = new THREE.PointLight(0xdaf0ff, 14, 22, 1.25);
  lightLead.position.set(0, 1.5, 0.5);
  const lightDeep = new THREE.PointLight(0x88ccff, 22, 26, 1.15);
  lightDeep.position.set(0, 0.35, -11.2);
  const lightOrange = new THREE.PointLight(0xff4a1f, 11, 18, 1.35);
  lightOrange.position.set(-1.1, -1.2, -4.8);
  scene.add(lightLead, lightDeep, lightOrange);

  const portalTex = createPortalGlowTexture();
  const portalMat = new THREE.MeshBasicMaterial({
    map: portalTex,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 8.4), portalMat);
  portal.position.set(0, 0.08, -13.6);
  scene.add(portal);

  const beamGeo = new THREE.CylinderGeometry(1.0, 3.6, 15.2, 36, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xd0e8ff,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.08, -6.2);
  scene.add(beam);

  const setProgress = (t: number, time: number) => {
    const clamped = clamp01(t);
    irises.forEach((iris, idx) => {
      const closure = clamp01(0.86 - clamped * 1.18 + idx * 0.22);
      iris.setClosure(closure);
      iris.root.rotation.z = idx * 0.26 + clamped * 0.85 + Math.sin(time * 0.45 + idx) * 0.035;
    });
    beamMat.opacity = 0.1 + clamped * 0.18;
    lightLead.position.z = 3.2 - clamped * 11.5;
  };

  setProgress(0, 0);
  return { root: scene, setProgress };
}

export async function loadBlenderCadAssets(
  textures: ProceduralTextures,
  onProgress?: (ratio: number) => void
): Promise<LoadedCadAssets> {
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL || '/';
  const urls = [
    `${base}models/helios_body.glb`,
    `${base}models/lens_35mm.glb`,
    `${base}models/lens_85mm.glb`,
    `${base}models/lens_120mm.glb`,
    `${base}models/ibis_core.glb`,
    `${base}models/pcb_world.glb`,
    `${base}models/corridor_world.glb`,
  ];

  let doneCount = 0;
  const loadOne = (url: string) =>
    loader.loadAsync(url).then((gltf) => {
      doneCount += 1;
      onProgress?.(doneCount / urls.length);
      return gltf;
    });

  const [bodyGltf, l35Gltf, l85Gltf, l120Gltf, ibisGltf, pcbGltf, corridorGltf] =
    await Promise.all(urls.map(loadOne));

  const standaloneLens35Scene = l35Gltf.scene.clone(true);
  const mountedLens35Scene = l35Gltf.scene;

  const registry = {
    wireframeMats: [] as THREE.MeshStandardMaterial[],
    orangeMats: [] as THREE.MeshStandardMaterial[],
    allMats: new Set<THREE.Material>(),
  };

  // Hero studio hardware casts & receives real soft PCF studio shadows!
  [bodyGltf.scene, standaloneLens35Scene, mountedLens35Scene, l85Gltf.scene, l120Gltf.scene, ibisGltf.scene].forEach(
    (grp) => enhancePbrMaterials(grp, textures, registry, true)
  );
  // Macro noir environments stay shadow-free for ultra-high FPS + crisp rim lighting
  [pcbGltf.scene, corridorGltf.scene].forEach((grp) =>
    enhancePbrMaterials(grp, textures, registry, false)
  );

  const body = wireCameraBodyRig(bodyGltf.scene);
  const standaloneLens35 = wireLens35Rig(standaloneLens35Scene);
  const mountedLens35 = wireLens35Rig(mountedLens35Scene);

  const lens85: GlbSimpleLensRig = {
    root: l85Gltf.scene,
    iris: wireIrisRig(l85Gltf.scene, 'L85', 9),
  };
  const lens120: GlbSimpleLensRig = {
    root: l120Gltf.scene,
    iris: wireIrisRig(l120Gltf.scene, 'L120', 9),
  };

  const mountedLenses: Record<LensId, { root: THREE.Group; iris: GlbIrisRig }> = {
    '35mm': { root: mountedLens35.root, iris: mountedLens35.iris },
    '85mm': lens85,
    '120mm': lens120,
  };

  const ibisCore = wireIbisRig(ibisGltf.scene);
  const pcbWorld = wirePcbWorldRig(pcbGltf.scene);
  const corridorWorld = wireCorridorWorldRig(corridorGltf.scene);

  const setXRayMode = (enabled: boolean) => {
    for (const mat of registry.wireframeMats) {
      mat.wireframe = enabled;
      if (enabled) {
        mat.emissive.setHex(0x144563);
        mat.emissiveIntensity = 0.65;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
      mat.needsUpdate = true;
    }
    for (const mat of registry.orangeMats) {
      mat.wireframe = enabled;
      mat.emissiveIntensity = enabled ? 1.4 : 0.22;
      mat.needsUpdate = true;
    }
  };

  const dispose = () => {
    registry.allMats.forEach((m) => m.dispose());
  };

  return {
    body,
    standaloneLens35,
    mountedLens35,
    mountedLenses,
    ibisCore,
    pcbWorld,
    corridorWorld,
    setXRayMode,
    dispose,
  };
}
