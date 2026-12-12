import * as THREE from 'three';

export interface TelemetryData {
  lensLabel: string;
  aperture: string;
  shutter: string;
  iso: string;
  mode: string;
  shots: number;
}

export interface ProceduralTextures {
  brushedMetal: THREE.CanvasTexture;
  brushedMetalNormal: THREE.DataTexture;
  beadBlastedNormal: THREE.DataTexture;
  beadBlastedRoughness: THREE.CanvasTexture;
  knurlBump: THREE.CanvasTexture;
  leatheretteBump: THREE.CanvasTexture;
  leatheretteNormal: THREE.DataTexture;
  copperWireNormal: THREE.DataTexture;
  lensMarkings35: THREE.CanvasTexture;
  lensMarkings85: THREE.CanvasTexture;
  lensMarkings120: THREE.CanvasTexture;
  dialShutterFace: THREE.CanvasTexture;
  dialIsoFace: THREE.CanvasTexture;
  statorPcbTexture: THREE.CanvasTexture;
  pcbColor: THREE.CanvasTexture;
  pcbEmissive: THREE.CanvasTexture;
  siliconDie: THREE.CanvasTexture;
  oledTexture: THREE.CanvasTexture;
  rearScreenTexture: THREE.CanvasTexture;
  heroTypeTexture: THREE.CanvasTexture;
  redrawHeroTypography: () => void;
  updateOled: (data: TelemetryData) => void;
  updateRearScreen: (data: TelemetryData, flashLevel?: number) => void;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D context');
  return [canvas, ctx];
}

/**
 * Converts a greyscale heightfield canvas into a true tangent-space RGB Normal Map
 * via Sobel convolution — delivers crisp realistic metallic micro-grain and pebble leatherette.
 */
function heightCanvasToNormalTexture(
  canvas: HTMLCanvasElement,
  strength: number,
  repeatX = 2,
  repeatY = 2
): THREE.DataTexture {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Missing 2D context for normal map');
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedMetalMaps(): {
  roughness: THREE.CanvasTexture;
  normal: THREE.DataTexture;
} {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y++) {
    const shade = 110 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 28 + Math.random() * 180;
    const alpha = 0.05 + Math.random() * 0.12;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(14,14,18,${alpha})`;
    ctx.fillRect(x, y, w, 1);
  }

  const normal = heightCanvasToNormalTexture(canvas, 0.42, 3, 3);
  const roughness = new THREE.CanvasTexture(canvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(3, 3);
  return { roughness, normal };
}

function createBeadBlastedMaps(): {
  roughness: THREE.CanvasTexture;
  normal: THREE.DataTexture;
} {
  const [canvas, ctx] = makeCanvas(512, 512);
  const img = ctx.createImageData(512, 512);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    // Ultra-fine bead-blasted anodized micro-satin grain
    const v = 114 + Math.floor((Math.random() + Math.random()) * 16);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const normal = heightCanvasToNormalTexture(canvas, 0.34, 4, 4);
  const roughness = new THREE.CanvasTexture(canvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(4, 4);
  return { roughness, normal };
}

function createCopperWireNormal(): THREE.DataTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin((y / 256) * Math.PI * 36) * 0.5 + 0.5;
    const shade = Math.round(40 + wave * 200);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  return heightCanvasToNormalTexture(canvas, 2.2, 2, 2);
}

function createKnurlBumpTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, 512, 128);

  const ribs = 128;
  const step = 512 / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * step;
    const grad = ctx.createLinearGradient(x, 0, x + step, 0);
    grad.addColorStop(0, '#181818');
    grad.addColorStop(0.45, '#e8e8e8');
    grad.addColorStop(0.55, '#ffffff');
    grad.addColorStop(1, '#181818');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 6, step, 116);
  }

  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, 512, 6);
  ctx.fillRect(0, 122, 512, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createLeatheretteMaps(): {
  bump: THREE.CanvasTexture;
  normal: THREE.DataTexture;
} {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#282828';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1.2 + Math.random() * 2.8;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const peak = 155 + Math.floor(Math.random() * 90);
    g.addColorStop(0, `rgb(${peak},${peak},${peak})`);
    g.addColorStop(1, 'rgba(20,20,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const normal = heightCanvasToNormalTexture(canvas, 2.4, 4, 3);
  const bump = new THREE.CanvasTexture(canvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(4, 3);
  return { bump, normal };
}

function createRadialDialTexture(labels: string[], accentLabel: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;

  // Radial brushed satin dark steel face
  const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 256);
  grad.addColorStop(0, '#22252b');
  grad.addColorStop(0.55, '#15171c');
  grad.addColorStop(1, '#262a31');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concentric lathe turning grooves
  for (let r = 36; r < 252; r += 4) {
    ctx.strokeStyle = r % 8 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Engraved outer silver hairline ring
  ctx.strokeStyle = 'rgba(220,226,236,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  // Radial precision speed/ISO markings
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  labels.forEach((lbl, idx) => {
    const ang = (idx / labels.length) * Math.PI * 2 - Math.PI * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang + Math.PI * 0.5);
    const isAccent = lbl === accentLabel;
    ctx.fillStyle = isAccent ? '#ff431a' : '#e6eaef';
    ctx.font = isAccent
      ? '700 28px "Space Grotesk", sans-serif'
      : '600 24px "JetBrains Mono", monospace';
    ctx.fillText(lbl, 0, -172);
    // Fine tick mark toward outer bezel
    ctx.fillStyle = isAccent ? '#ff431a' : 'rgba(230,234,240,0.65)';
    ctx.fillRect(-1.5, -226, 3, 18);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createStatorPcbTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 704);
  ctx.fillStyle = '#090e0d';
  ctx.fillRect(0, 0, 1024, 704);

  // Precision micro-grid silkscreen
  ctx.strokeStyle = 'rgba(85, 130, 114, 0.22)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 1024; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 704);
    ctx.stroke();
  }
  for (let y = 0; y <= 704; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Routed gold copper bus traces feeding all 4 voice-coil actuators & Hall sensors
  const drawTrace = (pts: Array<[number, number]>, color = '#cfa952', width = 2.6) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  };

  for (let i = 0; i < 6; i++) {
    const off = (i - 2.5) * 14;
    drawTrace([[120, 352 + off], [310, 352 + off], [360, 290 + off], [512, 290 + off]]);
    drawTrace([[904, 352 + off], [714, 352 + off], [664, 414 + off], [512, 414 + off]]);
    drawTrace([[512 + off, 95], [512 + off, 260], [548 + off, 300], [548 + off, 610]], '#8bb8a4', 1.8);
  }

  // Gold through-hole micro-vias
  for (let x = 64; x < 980; x += 64) {
    for (let y = 64; y < 650; y += 64) {
      ctx.strokeStyle = '#d4b058';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#060808';
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Laser-etched industrial PCB nomenclature
  ctx.fillStyle = 'rgba(232, 238, 244, 0.78)';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('HELIOS IBIS-05 // 5-AXIS MAG-LEV STATOR', 44, 52);
  ctx.fillStyle = '#ff431a';
  ctx.fillText('REV 4.2 · SN 09-4412', 748, 52);
  ctx.fillStyle = 'rgba(212, 176, 88, 0.72)';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText('VCM-X1   HALL-A   5.0V BUS   12-PIN POGO INTERFACE   VCM-Y2', 44, 668);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createLensMarkingsTexture(
  title: string,
  apertureTicks: string[],
  accentHex: string
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);
  ctx.fillStyle = '#141619';
  ctx.fillRect(0, 0, 1024, 256);

  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(1024, 26);
  ctx.moveTo(0, 228);
  ctx.lineTo(1024, 228);
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 122, 1024, 7);

  ctx.fillStyle = '#eceef2';
  ctx.font = '600 22px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText(title, 36, 76);
  ctx.fillText(title, 548, 76);

  const distances = ['0.3m', '0.5', '0.7', '1.0', '1.5', '3', '5', '∞'];
  ctx.font = '500 18px "JetBrains Mono", monospace';
  distances.forEach((d, idx) => {
    const x = 44 + idx * 58;
    ctx.fillStyle = idx === 3 ? accentHex : '#d4d8df';
    ctx.fillText(d, x, 110);
    ctx.fillRect(x + 8, 114, 2, 8);
  });

  apertureTicks.forEach((ap, idx) => {
    const x = 48 + idx * 66;
    ctx.fillStyle = idx === 0 ? accentHex : '#e6e8ec';
    ctx.fillText(ap, x, 194);
    ctx.fillRect(x + 10, 152, 2, 16);
  });

  apertureTicks.forEach((ap, idx) => {
    const x = 560 + idx * 62;
    ctx.fillStyle = '#8b909a';
    ctx.fillText(ap, x, 194);
    ctx.fillRect(x + 10, 152, 2, 12);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createPcbTextures(): { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const [cCanvas, cCtx] = makeCanvas(1024, 1024);
  const [eCanvas, eCtx] = makeCanvas(1024, 1024);

  cCtx.fillStyle = '#070b0a';
  cCtx.fillRect(0, 0, 1024, 1024);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 1024, 1024);

  cCtx.strokeStyle = 'rgba(72, 115, 98, 0.25)';
  cCtx.lineWidth = 1;
  for (let i = 0; i <= 1024; i += 32) {
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i, 1024);
    cCtx.moveTo(0, i);
    cCtx.lineTo(1024, i);
    cCtx.stroke();
  }

  for (let row = 0; row < 32; row++) {
    const y = row * 32 + 16;
    cCtx.strokeStyle = row % 4 === 0 ? 'rgba(218, 178, 92, 0.55)' : 'rgba(90, 138, 118, 0.42)';
    cCtx.lineWidth = row % 4 === 0 ? 2 : 1.2;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(280 + (row % 5) * 40, y);
    cCtx.lineTo(312 + (row % 5) * 40, y + 16);
    cCtx.lineTo(1024, y + 16);
    cCtx.stroke();

    if (row % 6 === 0) {
      eCtx.strokeStyle = row % 12 === 0 ? '#ff4a1f' : '#8fd8ff';
      eCtx.lineWidth = 1.6;
      eCtx.beginPath();
      eCtx.moveTo(0, y);
      eCtx.lineTo(280 + (row % 5) * 40, y);
      eCtx.lineTo(312 + (row % 5) * 40, y + 16);
      eCtx.lineTo(1024, y + 16);
      eCtx.stroke();
    }
  }

  for (let gx = 32; gx < 1024; gx += 64) {
    for (let gy = 32; gy < 1024; gy += 64) {
      cCtx.strokeStyle = '#c8a354';
      cCtx.lineWidth = 2;
      cCtx.beginPath();
      cCtx.arc(gx, gy, 5, 0, Math.PI * 2);
      cCtx.stroke();

      cCtx.fillStyle = '#040606';
      cCtx.beginPath();
      cCtx.arc(gx, gy, 2.2, 0, Math.PI * 2);
      cCtx.fill();

      cCtx.strokeStyle = 'rgba(220,235,228,0.22)';
      cCtx.lineWidth = 1;
      cCtx.strokeRect(gx - 22, gy - 14, 44, 28);
    }
  }

  const color = new THREE.CanvasTexture(cCanvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = THREE.RepeatWrapping;
  color.wrapT = THREE.RepeatWrapping;
  color.repeat.set(3, 3);
  color.anisotropy = 8;

  const emissive = new THREE.CanvasTexture(eCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;
  emissive.repeat.set(3, 3);

  return { color, emissive };
}

function createSiliconDieTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 340);

  const grad = ctx.createLinearGradient(0, 0, 512, 340);
  grad.addColorStop(0, '#0d1d2b');
  grad.addColorStop(0.28, '#16454e');
  grad.addColorStop(0.52, '#2d2255');
  grad.addColorStop(0.78, '#123e4a');
  grad.addColorStop(1, '#0e1928');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 340);

  ctx.strokeStyle = 'rgba(130, 225, 255, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 20; x < 492; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, 320);
    ctx.stroke();
  }
  for (let y = 20; y < 320; y += 6) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(492, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#d4af57';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 320);

  ctx.fillStyle = '#e0bc66';
  for (let x = 28; x < 484; x += 14) {
    ctx.fillRect(x, 4, 6, 8);
    ctx.fillRect(x, 328, 6, 8);
  }
  for (let y = 28; y < 312; y += 14) {
    ctx.fillRect(4, y, 8, 6);
    ctx.fillRect(500, y, 8, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createProceduralTextures(): ProceduralTextures {
  const brushed = createBrushedMetalMaps();
  const bead = createBeadBlastedMaps();
  const leather = createLeatheretteMaps();
  const copperWireNormal = createCopperWireNormal();
  const knurlBump = createKnurlBumpTexture();

  const dialShutterFace = createRadialDialTexture(
    ['A', '4000', '2000', '1000', '500', '250', '125', '60', '30', '15', '8', 'B'],
    'A'
  );
  const dialIsoFace = createRadialDialTexture(
    ['A', '100', '200', '400', '800', '1600', '3200', '6400'],
    'A'
  );
  const statorPcbTexture = createStatorPcbTexture();

  const lensMarkings35 = createLensMarkingsTexture(
    'HELIOS APO-35mm  1:1.4  ASPH',
    ['1.4', '2', '2.8', '4', '5.6', '8', '11', '16'],
    '#ff431a'
  );
  const lensMarkings85 = createLensMarkingsTexture(
    'HELIOS CINE-85mm  T1.5  ANAMORPHIC 2x',
    ['1.5', '2', '2.8', '4', '5.6', '8', '11', '16'],
    '#32b5ff'
  );
  const lensMarkings120 = createLensMarkingsTexture(
    'HELIOS MACRO-120mm  1:2.0  APO-PROBE',
    ['2.0', '2.8', '4', '5.6', '8', '11', '16', '22'],
    '#f2b644'
  );
  const pcb = createPcbTextures();
  const siliconDie = createSiliconDieTexture();

  const [oledCanvas, oledCtx] = makeCanvas(512, 256);
  const oledTexture = new THREE.CanvasTexture(oledCanvas);
  oledTexture.colorSpace = THREE.SRGBColorSpace;

  const updateOled = (data: TelemetryData) => {
    oledCtx.fillStyle = '#060709';
    oledCtx.fillRect(0, 0, 512, 256);

    oledCtx.strokeStyle = 'rgba(255,255,255,0.16)';
    oledCtx.lineWidth = 2;
    oledCtx.strokeRect(12, 12, 488, 232);

    oledCtx.fillStyle = '#ff431a';
    oledCtx.fillRect(28, 30, 12, 12);
    oledCtx.fillStyle = '#9aa1ab';
    oledCtx.font = '600 22px "JetBrains Mono", monospace';
    oledCtx.fillText(`HELIOS M-09 // ${data.mode}`, 52, 44);

    oledCtx.strokeStyle = '#ffffff';
    oledCtx.lineWidth = 2;
    oledCtx.strokeRect(430, 26, 44, 20);
    oledCtx.fillStyle = '#ffffff';
    oledCtx.fillRect(434, 30, 32, 12);
    oledCtx.fillRect(475, 31, 4, 10);

    oledCtx.fillStyle = '#ffffff';
    oledCtx.font = '700 62px "Space Grotesk", sans-serif';
    oledCtx.fillText(data.aperture, 28, 138);

    oledCtx.fillStyle = '#ff431a';
    oledCtx.font = '600 44px "JetBrains Mono", monospace';
    oledCtx.fillText(data.shutter, 236, 134);

    oledCtx.strokeStyle = 'rgba(255,255,255,0.12)';
    oledCtx.beginPath();
    oledCtx.moveTo(28, 168);
    oledCtx.lineTo(484, 168);
    oledCtx.stroke();

    oledCtx.fillStyle = '#c5cbd4';
    oledCtx.font = '500 24px "JetBrains Mono", monospace';
    oledCtx.fillText(`ISO ${data.iso}`, 28, 212);
    oledCtx.fillText(data.lensLabel, 178, 212);
    oledCtx.fillStyle = '#ffffff';
    oledCtx.fillText(`#${String(data.shots).padStart(4, '0')}`, 392, 212);

    oledTexture.needsUpdate = true;
  };

  const [rearCanvas, rearCtx] = makeCanvas(640, 420);
  const rearScreenTexture = new THREE.CanvasTexture(rearCanvas);
  rearScreenTexture.colorSpace = THREE.SRGBColorSpace;

  const updateRearScreen = (data: TelemetryData, flashLevel = 0) => {
    rearCtx.fillStyle = '#090b0f';
    rearCtx.fillRect(0, 0, 640, 420);

    const grad = rearCtx.createRadialGradient(320, 210, 20, 320, 210, 290);
    grad.addColorStop(0, 'rgba(255, 67, 26, 0.16)');
    grad.addColorStop(0.5, 'rgba(92, 130, 168, 0.10)');
    grad.addColorStop(1, 'rgba(5, 7, 10, 0.95)');
    rearCtx.fillStyle = grad;
    rearCtx.fillRect(0, 0, 640, 420);

    rearCtx.strokeStyle = 'rgba(255,255,255,0.16)';
    rearCtx.lineWidth = 1;
    rearCtx.strokeRect(48, 48, 544, 324);

    rearCtx.strokeStyle = '#ff431a';
    rearCtx.lineWidth = 2;
    const cx = 320;
    const cy = 210;
    rearCtx.beginPath();
    rearCtx.moveTo(cx - 24, cy);
    rearCtx.lineTo(cx - 8, cy);
    rearCtx.moveTo(cx + 8, cy);
    rearCtx.lineTo(cx + 24, cy);
    rearCtx.moveTo(cx, cy - 24);
    rearCtx.lineTo(cx, cy - 8);
    rearCtx.moveTo(cx, cy + 8);
    rearCtx.lineTo(cx, cy + 24);
    rearCtx.stroke();

    rearCtx.fillStyle = '#ffffff';
    rearCtx.font = '500 20px "JetBrains Mono", monospace';
    rearCtx.fillText(
      `${data.lensLabel}   ${data.aperture}   ${data.shutter}   ISO ${data.iso}`,
      56,
      398
    );

    for (let i = 0; i < 24; i++) {
      const h = 10 + Math.sin(i * 0.45 + data.shots) * 14 + 16;
      rearCtx.fillStyle = i > 18 ? 'rgba(255,67,26,0.75)' : 'rgba(255,255,255,0.38)';
      rearCtx.fillRect(468 + i * 5, 356 - h, 3, h);
    }

    if (flashLevel > 0.01) {
      rearCtx.fillStyle = `rgba(255,255,255,${Math.min(0.85, flashLevel)})`;
      rearCtx.fillRect(0, 0, 640, 420);
    }

    rearScreenTexture.needsUpdate = true;
  };

  const initialTelemetry: TelemetryData = {
    lensLabel: '35MM APO',
    aperture: 'f/1.4',
    shutter: '1/4000s',
    iso: '400',
    mode: 'STUDIO',
    shots: 1,
  };
  updateOled(initialTelemetry);
  updateRearScreen(initialTelemetry);

  // Monumental Screaming 3D Hero Backdrop Typography (rendered physically BEHIND the 3D camera!)
  const [heroCanvas, heroCtx] = makeCanvas(2048, 1024);
  const heroTypeTexture = new THREE.CanvasTexture(heroCanvas);
  heroTypeTexture.colorSpace = THREE.SRGBColorSpace;
  heroTypeTexture.anisotropy = 8;

  const redrawHeroTypography = () => {
    heroCtx.clearRect(0, 0, 2048, 1024);
    heroCtx.save();
    heroCtx.textAlign = 'center';
    heroCtx.textBaseline = 'middle';

    // Single colossal edge-to-edge pure-white Swiss display wordmark towering physically BEHIND the 3D camera
    heroCtx.translate(1024, 512);
    heroCtx.scale(1.0, 1.16);
    heroCtx.fillStyle = '#ffffff';
    heroCtx.font = '700 500px "Space Grotesk", system-ui, sans-serif';
    heroCtx.fillText('HELIOS', 0, 0);
    heroCtx.restore();

    heroTypeTexture.needsUpdate = true;
  };
  redrawHeroTypography();

  return {
    brushedMetal: brushed.roughness,
    brushedMetalNormal: brushed.normal,
    beadBlastedNormal: bead.normal,
    beadBlastedRoughness: bead.roughness,
    knurlBump,
    leatheretteBump: leather.bump,
    leatheretteNormal: leather.normal,
    copperWireNormal,
    lensMarkings35,
    lensMarkings85,
    lensMarkings120,
    dialShutterFace,
    dialIsoFace,
    statorPcbTexture,
    pcbColor: pcb.color,
    pcbEmissive: pcb.emissive,
    siliconDie,
    oledTexture,
    rearScreenTexture,
    heroTypeTexture,
    redrawHeroTypography,
    updateOled,
    updateRearScreen,
    dispose: () => {
      brushed.roughness.dispose();
      brushed.normal.dispose();
      bead.roughness.dispose();
      bead.normal.dispose();
      knurlBump.dispose();
      leather.bump.dispose();
      leather.normal.dispose();
      copperWireNormal.dispose();
      lensMarkings35.dispose();
      lensMarkings85.dispose();
      lensMarkings120.dispose();
      dialShutterFace.dispose();
      dialIsoFace.dispose();
      statorPcbTexture.dispose();
      pcb.color.dispose();
      pcb.emissive.dispose();
      siliconDie.dispose();
      oledTexture.dispose();
      rearScreenTexture.dispose();
      heroTypeTexture.dispose();
    },
  };
}
