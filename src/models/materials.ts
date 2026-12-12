import * as THREE from 'three';
import type { ProceduralTextures } from '../scene/textures';

export interface MaterialLibrary {
  anodizedBlack: THREE.MeshStandardMaterial;
  anodizedCharcoal: THREE.MeshStandardMaterial;
  brushedTitanium: THREE.MeshStandardMaterial;
  machinedSteel: THREE.MeshStandardMaterial;
  vulcaniteGrip: THREE.MeshStandardMaterial;
  orangeAnodized: THREE.MeshStandardMaterial;
  machinedBrass: THREE.MeshStandardMaterial;
  copperCoil: THREE.MeshStandardMaterial;
  goldContact: THREE.MeshStandardMaterial;
  rubyBearing: THREE.MeshPhysicalMaterial;
  opticalGlass: THREE.MeshPhysicalMaterial;
  anamorphicGlass: THREE.MeshPhysicalMaterial;
  darkGlass: THREE.MeshPhysicalMaterial;
  lensBarrel35: THREE.MeshStandardMaterial;
  lensBarrel85: THREE.MeshStandardMaterial;
  lensBarrel120: THREE.MeshStandardMaterial;
  oledScreen: THREE.MeshStandardMaterial;
  rearScreen: THREE.MeshStandardMaterial;
  siliconSensor: THREE.MeshPhysicalMaterial;
  pcbSurface: THREE.MeshStandardMaterial;
  ledWhite: THREE.MeshStandardMaterial;
  ledOrange: THREE.MeshStandardMaterial;
  ledCyan: THREE.MeshStandardMaterial;
  shutterBlade: THREE.MeshStandardMaterial;
  setXRayMode: (enabled: boolean) => void;
  dispose: () => void;
}

export function createMaterialLibrary(textures: ProceduralTextures): MaterialLibrary {
  const anodizedBlack = new THREE.MeshStandardMaterial({
    color: 0x16171a,
    metalness: 0.72,
    roughness: 0.34,
    roughnessMap: textures.brushedMetal,
  });

  const anodizedCharcoal = new THREE.MeshStandardMaterial({
    color: 0x282b30,
    metalness: 0.78,
    roughness: 0.28,
    bumpMap: textures.knurlBump,
    bumpScale: 0.015,
  });

  const brushedTitanium = new THREE.MeshStandardMaterial({
    color: 0x454950,
    metalness: 0.88,
    roughness: 0.26,
    roughnessMap: textures.brushedMetal,
    bumpMap: textures.brushedMetal,
    bumpScale: 0.004,
  });

  const machinedSteel = new THREE.MeshStandardMaterial({
    color: 0xd0d4dc,
    metalness: 0.96,
    roughness: 0.16,
  });

  const vulcaniteGrip = new THREE.MeshStandardMaterial({
    color: 0x131417,
    metalness: 0.08,
    roughness: 0.84,
    bumpMap: textures.leatheretteBump,
    bumpScale: 0.024,
  });

  const orangeAnodized = new THREE.MeshStandardMaterial({
    color: 0xff431a,
    metalness: 0.56,
    roughness: 0.28,
    emissive: new THREE.Color(0x521204),
    emissiveIntensity: 0.35,
  });

  const machinedBrass = new THREE.MeshStandardMaterial({
    color: 0xd2a556,
    metalness: 0.92,
    roughness: 0.22,
  });

  const copperCoil = new THREE.MeshStandardMaterial({
    color: 0xc96c3b,
    metalness: 0.9,
    roughness: 0.24,
    bumpMap: textures.knurlBump,
    bumpScale: 0.018,
  });

  const goldContact = new THREE.MeshStandardMaterial({
    color: 0xe6be5a,
    metalness: 0.96,
    roughness: 0.16,
  });

  const rubyBearing = new THREE.MeshPhysicalMaterial({
    color: 0xd1153a,
    metalness: 0.05,
    roughness: 0.08,
    clearcoat: 1,
    transmission: 0.55,
    ior: 1.77,
    thickness: 0.2,
  });

  const opticalGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdaf2ff,
    metalness: 0.05,
    roughness: 0.04,
    transmission: 0.86,
    transparent: true,
    opacity: 0.95,
    ior: 1.54,
    thickness: 0.45,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    iridescence: 0.78,
    iridescenceIOR: 1.35,
    reflectivity: 0.95,
  });

  const anamorphicGlass = new THREE.MeshPhysicalMaterial({
    color: 0x8ad8ff,
    metalness: 0.08,
    roughness: 0.04,
    transmission: 0.8,
    transparent: true,
    opacity: 0.94,
    ior: 1.6,
    thickness: 0.55,
    clearcoat: 1,
    iridescence: 0.95,
    iridescenceIOR: 1.42,
    emissive: new THREE.Color(0x0b2d47),
    emissiveIntensity: 0.25,
  });

  const darkGlass = new THREE.MeshPhysicalMaterial({
    color: 0x090b10,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    reflectivity: 0.92,
  });

  const lensBarrel35 = new THREE.MeshStandardMaterial({
    map: textures.lensMarkings35,
    metalness: 0.62,
    roughness: 0.34,
  });

  const lensBarrel85 = new THREE.MeshStandardMaterial({
    map: textures.lensMarkings85,
    metalness: 0.65,
    roughness: 0.32,
  });

  const lensBarrel120 = new THREE.MeshStandardMaterial({
    map: textures.lensMarkings120,
    metalness: 0.68,
    roughness: 0.3,
  });

  const oledScreen = new THREE.MeshStandardMaterial({
    map: textures.oledTexture,
    emissiveMap: textures.oledTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.25,
    roughness: 0.12,
    metalness: 0.1,
  });

  const rearScreen = new THREE.MeshStandardMaterial({
    map: textures.rearScreenTexture,
    emissiveMap: textures.rearScreenTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.95,
    roughness: 0.1,
    metalness: 0.15,
  });

  const siliconSensor = new THREE.MeshPhysicalMaterial({
    map: textures.siliconDie,
    metalness: 0.86,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    iridescence: 1,
    iridescenceIOR: 1.6,
    emissive: new THREE.Color(0x0c2432),
    emissiveIntensity: 0.35,
  });

  const pcbSurface = new THREE.MeshStandardMaterial({
    map: textures.pcbColor,
    emissiveMap: textures.pcbEmissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.9,
    metalness: 0.55,
    roughness: 0.36,
  });

  const ledWhite = new THREE.MeshStandardMaterial({
    color: 0xeef8ff,
    emissive: new THREE.Color(0xdaf0ff),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const ledOrange = new THREE.MeshStandardMaterial({
    color: 0xff5a2b,
    emissive: new THREE.Color(0xff431a),
    emissiveIntensity: 2.6,
    roughness: 0.2,
  });

  const ledCyan = new THREE.MeshStandardMaterial({
    color: 0x70ddff,
    emissive: new THREE.Color(0x3bc8ff),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const shutterBlade = new THREE.MeshStandardMaterial({
    color: 0x111215,
    metalness: 0.85,
    roughness: 0.24,
    side: THREE.DoubleSide,
  });

  const wireframeEligible: THREE.MeshStandardMaterial[] = [
    anodizedBlack,
    anodizedCharcoal,
    brushedTitanium,
    machinedSteel,
    vulcaniteGrip,
    machinedBrass,
    copperCoil,
    lensBarrel35,
    lensBarrel85,
    lensBarrel120,
    shutterBlade,
  ];

  const setXRayMode = (enabled: boolean) => {
    for (const mat of wireframeEligible) {
      mat.wireframe = enabled;
      if (enabled) {
        mat.emissive.setHex(0x16425b);
        mat.emissiveIntensity = 0.55;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
      mat.needsUpdate = true;
    }
    orangeAnodized.wireframe = enabled;
    orangeAnodized.emissiveIntensity = enabled ? 1.2 : 0.35;
    orangeAnodized.needsUpdate = true;
  };

  const allMaterials: THREE.Material[] = [
    anodizedBlack,
    anodizedCharcoal,
    brushedTitanium,
    machinedSteel,
    vulcaniteGrip,
    orangeAnodized,
    machinedBrass,
    copperCoil,
    goldContact,
    rubyBearing,
    opticalGlass,
    anamorphicGlass,
    darkGlass,
    lensBarrel35,
    lensBarrel85,
    lensBarrel120,
    oledScreen,
    rearScreen,
    siliconSensor,
    pcbSurface,
    ledWhite,
    ledOrange,
    ledCyan,
    shutterBlade,
  ];

  return {
    anodizedBlack,
    anodizedCharcoal,
    brushedTitanium,
    machinedSteel,
    vulcaniteGrip,
    orangeAnodized,
    machinedBrass,
    copperCoil,
    goldContact,
    rubyBearing,
    opticalGlass,
    anamorphicGlass,
    darkGlass,
    lensBarrel35,
    lensBarrel85,
    lensBarrel120,
    oledScreen,
    rearScreen,
    siliconSensor,
    pcbSurface,
    ledWhite,
    ledOrange,
    ledCyan,
    shutterBlade,
    setXRayMode,
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
