import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

export interface CameraBodyRig {
  root: THREE.Group;
  lensMountSocket: THREE.Group;
  shutterButton: THREE.Mesh;
  shutterDial: THREE.Group;
  isoDial: THREE.Group;
  evfModule: THREE.Group;
  setExplode: (amount: number) => void;
  setEvfAttached: (attached: number) => void;
  pressShutter: (depth: number) => void;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw, hh);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Builds the modular HELIOS M-09 CNC Rangefinder / Cinema Body.
 * Every major sub-module (top titanium deck, rear OLED display, battery cartridge,
 * IBIS sensor bay, detachable EVF prism) is cleanly grouped for animated explosion
 * and modular hot-swap interactions.
 */
export function createCameraBody(materials: MaterialLibrary): CameraBodyRig {
  const root = new THREE.Group();

  // --- 1. Main Chassis Core (extruded rounded monolith + vulcanite grip wrap) ---
  const chassisGroup = new THREE.Group();
  const bodyShape = createRoundedRectShape(3.55, 1.88, 0.28);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.04,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.065,
    bevelSegments: 5,
  });
  bodyGeo.translate(0, 0, -0.52);
  const bodyCore = new THREE.Mesh(bodyGeo, materials.anodizedBlack);
  chassisGroup.add(bodyCore);

  // Textured vulcanite leatherette wrap band around middle chassis
  const gripShape = createRoundedRectShape(3.61, 1.48, 0.29);
  const gripGeo = new THREE.ExtrudeGeometry(gripShape, {
    depth: 0.96,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  gripGeo.translate(0, -0.1, -0.48);
  const gripWrap = new THREE.Mesh(gripGeo, materials.vulcaniteGrip);
  chassisGroup.add(gripWrap);

  // Subtle ergonomic right-hand sculpted grip bolster
  const bolsterGeo = new THREE.CylinderGeometry(0.28, 0.31, 1.48, 28);
  const bolster = new THREE.Mesh(bolsterGeo, materials.vulcaniteGrip);
  bolster.position.set(1.42, -0.1, 0.42);
  bolster.scale.set(1.15, 1, 0.72);
  chassisGroup.add(bolster);

  // Front rangefinder viewfinder optical window + bright illumination window
  const vfFrame = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.1), materials.brushedTitanium);
  vfFrame.position.set(-1.12, 0.62, 0.56);
  const vfGlass = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.28, 0.12), materials.darkGlass);
  vfGlass.position.set(-1.12, 0.62, 0.57);
  chassisGroup.add(vfFrame, vfGlass);

  // Secondary optical focus-assist window
  const subVf = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.1), materials.darkGlass);
  subVf.position.set(-0.48, 0.62, 0.56);
  chassisGroup.add(subVf);

  // Signature Helios Orange Front Emblem Disc
  const badgeRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.05, 32),
    materials.orangeAnodized
  );
  badgeRing.rotation.x = Math.PI / 2;
  badgeRing.position.set(1.26, 0.58, 0.58);
  const badgeCenter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.06, 24),
    materials.anodizedBlack
  );
  badgeCenter.rotation.x = Math.PI / 2;
  badgeCenter.position.set(1.26, 0.58, 0.585);
  chassisGroup.add(badgeRing, badgeCenter);

  // Side CNC strap lugs
  const lugGeo = new THREE.TorusGeometry(0.11, 0.025, 12, 24);
  const leftLug = new THREE.Mesh(lugGeo, materials.machinedSteel);
  leftLug.position.set(-1.86, 0.48, 0);
  leftLug.rotation.y = Math.PI / 2;
  const rightLug = leftLug.clone();
  rightLug.position.x = 1.86;
  chassisGroup.add(leftLug, rightLug);

  root.add(chassisGroup);

  // --- 2. Front Bayonet Mount & Recessed Full-Frame CMOS Sensor ---
  const bayonetGroup = new THREE.Group();
  bayonetGroup.position.set(0.06, -0.08, 0.6);

  const outerBezel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.9, 0.14, 56),
    materials.anodizedBlack
  );
  outerBezel.rotation.x = Math.PI / 2;
  bayonetGroup.add(outerBezel);

  const steelFlange = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.065, 16, 56),
    materials.machinedSteel
  );
  steelFlange.position.z = 0.06;
  bayonetGroup.add(steelFlange);

  // Dark sensor mirror chamber
  const chamber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.68, 0.24, 48),
    materials.anodizedBlack
  );
  chamber.rotation.x = Math.PI / 2;
  chamber.position.z = -0.08;
  bayonetGroup.add(chamber);

  // Visible Full-Frame Iridescent CMOS Sensor behind bayonet!
  const sensorPlane = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.58, 0.04),
    materials.siliconSensor
  );
  sensorPlane.position.z = -0.03;
  const sensorGoldFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.65, 0.03),
    materials.goldContact
  );
  sensorGoldFrame.position.z = -0.045;
  bayonetGroup.add(sensorGoldFrame, sensorPlane);

  // Orange bayonet index dot & stainless release lever
  const alignDot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 16), materials.orangeAnodized);
  alignDot.position.set(0, 0.78, 0.1);
  const releaseBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.12, 24),
    materials.machinedSteel
  );
  releaseBtn.rotation.x = Math.PI / 2;
  releaseBtn.position.set(0.96, -0.22, 0.02);
  bayonetGroup.add(alignDot, releaseBtn);

  // Socket where swappable lenses dock
  const lensMountSocket = new THREE.Group();
  lensMountSocket.position.set(0, 0, 0.12);
  bayonetGroup.add(lensMountSocket);

  root.add(bayonetGroup);

  // --- 3. CNC Brushed Titanium Top Deck (Explodes Upward) ---
  const topDeckGroup = new THREE.Group();
  const topPlateShape = createRoundedRectShape(3.56, 1.06, 0.26);
  const topPlateGeo = new THREE.ExtrudeGeometry(topPlateShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    bevelSegments: 4,
  });
  topPlateGeo.rotateX(Math.PI / 2);
  const topPlate = new THREE.Mesh(topPlateGeo, materials.brushedTitanium);
  topPlate.position.set(0, 1.15, 0);
  topDeckGroup.add(topPlate);

  // Live Top OLED Exposure Telemetry Display
  const oledFrame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 0.46), materials.anodizedBlack);
  oledFrame.position.set(-0.92, 1.19, -0.02);
  const oledGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.39), materials.oledScreen);
  oledGlass.rotation.x = -Math.PI / 2;
  oledGlass.position.set(-0.92, 1.213, -0.02);
  topDeckGroup.add(oledFrame, oledGlass);

  // Stainless Hot-Shoe Rails (Center Top)
  const hotShoeBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.52), materials.machinedSteel);
  hotShoeBase.position.set(0.04, 1.21, -0.02);
  const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.52), materials.machinedSteel);
  railLeft.position.set(-0.22, 1.25, -0.02);
  const railRight = railLeft.clone();
  railRight.position.x = 0.3;
  topDeckGroup.add(hotShoeBase, railLeft, railRight);

  // Knurled Shutter Speed Dial
  const shutterDial = new THREE.Group();
  const dialBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.31, 0.2, 40),
    materials.anodizedCharcoal
  );
  const dialCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.22, 32),
    materials.anodizedBlack
  );
  const dialTick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14), materials.orangeAnodized);
  dialTick.position.set(0, 0.11, 0.12);
  shutterDial.add(dialBody, dialCap, dialTick);
  shutterDial.position.set(0.84, 1.28, -0.04);
  topDeckGroup.add(shutterDial);

  // Knurled ISO Dial (Left-Center)
  const isoDial = new THREE.Group();
  const isoBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.23, 0.18, 36),
    materials.anodizedCharcoal
  );
  const isoDot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 12), materials.machinedSteel);
  isoDot.position.set(0, 0.095, 0.1);
  isoDial.add(isoBody, isoDot);
  isoDial.position.set(-1.46, 1.26, -0.02);
  topDeckGroup.add(isoDial);

  // Iconic International Orange Shutter Release Button + Machined Collar
  const shutterCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.24, 0.12, 32),
    materials.machinedSteel
  );
  shutterCollar.position.set(1.42, 1.24, 0.16);
  const shutterButton = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.16, 32),
    materials.orangeAnodized
  );
  shutterButton.position.set(1.42, 1.32, 0.16);
  topDeckGroup.add(shutterCollar, shutterButton);

  root.add(topDeckGroup);

  // --- 4. Detachable Electronic Viewfinder (EVF) Prism Module ---
  const evfModule = new THREE.Group();
  const evfBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.44, 0.72),
    materials.anodizedBlack
  );
  const evfBevelTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.34, 0.72, 4),
    materials.brushedTitanium
  );
  evfBevelTop.rotation.x = Math.PI / 2;
  evfBevelTop.rotation.z = Math.PI / 4;
  evfBevelTop.position.set(0, 0.24, 0);
  evfBevelTop.scale.set(1.25, 1, 0.55);

  const eyecup = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.055, 16, 32),
    materials.vulcaniteGrip
  );
  eyecup.position.set(0, 0.02, -0.38);
  const evfEyepiece = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 0.08, 28),
    materials.anamorphicGlass
  );
  evfEyepiece.rotation.x = Math.PI / 2;
  evfEyepiece.position.set(0, 0.02, -0.35);

  const evfShoeFoot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), materials.machinedSteel);
  evfShoeFoot.position.set(0, -0.25, 0);

  const evfStripe = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.03, 0.08), materials.orangeAnodized);
  evfStripe.position.set(0, 0.14, 0.34);

  evfModule.add(evfBody, evfBevelTop, eyecup, evfEyepiece, evfShoeFoot, evfStripe);
  evfModule.position.set(0.04, 1.54, -0.02);
  root.add(evfModule);

  // --- 5. Rear Sapphire Glass Monitor & Tactile Controls (Explodes Backwards) ---
  const rearDeckGroup = new THREE.Group();
  const rearBezel = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.56, 0.07), materials.anodizedBlack);
  rearBezel.position.set(-0.36, -0.06, -0.61);

  const rearDisplay = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 1.42), materials.rearScreen);
  rearDisplay.rotation.y = Math.PI;
  rearDisplay.position.set(-0.36, -0.06, -0.648);

  // Rear CNC thumb wheel & action buttons
  const thumbWheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.08, 32),
    materials.anodizedCharcoal
  );
  thumbWheel.rotation.x = Math.PI / 2;
  thumbWheel.position.set(1.26, -0.18, -0.61);

  const recBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.08, 20),
    materials.orangeAnodized
  );
  recBtn.rotation.x = Math.PI / 2;
  recBtn.position.set(1.26, 0.44, -0.61);

  const rearVfEyepiece = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.2, 0.12, 28),
    materials.darkGlass
  );
  rearVfEyepiece.rotation.x = Math.PI / 2;
  rearVfEyepiece.position.set(-1.12, 0.62, -0.62);

  rearDeckGroup.add(rearBezel, rearDisplay, thumbWheel, recBtn, rearVfEyepiece);
  root.add(rearDeckGroup);

  // --- 6. Bottom Titanium Baseplate + Removable Lithium Cell (Explodes Downward) ---
  const bottomGroup = new THREE.Group();
  const basePlateGeo = new THREE.ExtrudeGeometry(topPlateShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 3,
  });
  basePlateGeo.rotateX(Math.PI / 2);
  const basePlate = new THREE.Mesh(basePlateGeo, materials.brushedTitanium);
  basePlate.position.set(0, -0.96, 0);

  // Tripod 1/4" stainless socket
  const tripodRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.06, 24),
    materials.machinedSteel
  );
  tripodRing.position.set(0, -1.14, 0);

  // Internal Pop-out Lithium-Silicon Battery Cartridge (visible when exploded!)
  const batteryCell = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.72, 0.56),
    materials.anodizedCharcoal
  );
  batteryCell.position.set(1.06, -0.52, 0);
  const batteryStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 0.08, 0.58),
    materials.orangeAnodized
  );
  batteryStripe.position.set(1.06, -0.34, 0);

  bottomGroup.add(basePlate, tripodRing, batteryCell, batteryStripe);
  root.add(bottomGroup);

  // State control helpers
  let evfAttachProgress = 0; // 0 = detached/hidden above, 1 = docked on hot-shoe
  let explodeProgress = 0;

  const updateOffsets = () => {
    topDeckGroup.position.y = explodeProgress * 0.92;
    bottomGroup.position.y = -explodeProgress * 0.92;
    batteryCell.position.y = -0.52 - explodeProgress * 0.42;
    batteryStripe.position.y = -0.34 - explodeProgress * 0.42;
    rearDeckGroup.position.z = -explodeProgress * 1.05;
    bayonetGroup.position.z = 0.6 + explodeProgress * 0.72;
    sensorPlane.position.z = -0.03 - explodeProgress * 0.25;
    sensorGoldFrame.position.z = -0.045 - explodeProgress * 0.25;

    // EVF floats down into hot-shoe when attached, and also lifts when chassis explodes
    const evfBaseY = 1.54 + explodeProgress * 1.48;
    const evfLift = (1 - evfAttachProgress) * 1.85;
    evfModule.position.y = evfBaseY + evfLift;
    evfModule.visible = evfAttachProgress > 0.02;
    evfModule.scale.setScalar(0.55 + evfAttachProgress * 0.45);
  };

  const setExplode = (amount: number) => {
    explodeProgress = Math.max(0, Math.min(1.2, amount));
    updateOffsets();
  };

  const setEvfAttached = (attached: number) => {
    evfAttachProgress = Math.max(0, Math.min(1, attached));
    updateOffsets();
  };

  const pressShutter = (depth: number) => {
    shutterButton.position.y = 1.32 - Math.max(0, Math.min(1, depth)) * 0.065;
  };

  updateOffsets();

  return {
    root,
    lensMountSocket,
    shutterButton,
    shutterDial,
    isoDial,
    evfModule,
    setExplode,
    setEvfAttached,
    pressShutter,
  };
}
