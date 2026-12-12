import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const species = ['poppy', 'foxglove', 'daisy'] as const;
export type Species = typeof species[number];
const TAU = 2 * Math.PI;

export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

type Surface = (u: number, v: number) => [number, number, number, Color];

function surface(columns: number, rows: number, sample: Surface): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const [x, y, z, color] = sample(i / columns, j / rows);
      positions.push(x, y, z);
      colors.push(color.r, color.g, color.b);
      if (j < rows && i < columns) {
        const a = i + j * (columns + 1);
        indices.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function assemble(parts: BufferGeometry[]): BufferGeometry {
  const result = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!result) throw new Error('Could not assemble botanical geometry.');
  return result;
}

const up = new Vector3(0, 1, 0);
function bead(origin: Vector3, sx: number, sy: number, sz: number, pigment: string, detail = 9) {
  const color = new Color(pigment);
  return surface(detail, Math.max(4, Math.floor(detail * 0.6)), (u, v) => {
    const a = TAU * u;
    const b = Math.PI * v;
    return [
      origin.x + sx * Math.sin(b) * Math.cos(a),
      origin.y + sy * Math.cos(b),
      origin.z + sz * Math.sin(b) * Math.sin(a),
      color.clone().multiplyScalar(0.82 + 0.18 * Math.sin(b)),
    ];
  });
}

function stalk(from: Vector3, to: Vector3, radius: number, pigment: string, bow = 0.025) {
  const direction = to.clone().sub(from);
  const orient = new Quaternion().setFromUnitVectors(up, direction.clone().normalize());
  const color = new Color(pigment);
  return surface(7, 9, (u, v) => {
    const a = u * TAU;
    const r = radius * (1 - 0.55 * v);
    const p = new Vector3(Math.cos(a) * r + bow * Math.sin(Math.PI * v), v * direction.length(), Math.sin(a) * r);
    p.applyQuaternion(orient).add(from);
    return [p.x, p.y, p.z, color.clone().multiplyScalar(0.74 + 0.26 * (0.5 + 0.5 * Math.sin(a)))];
  });
}

function leaf(length: number, width: number, lift: number, seed: number, lobes: number) {
  const base = new Color('#435425');
  const tip = new Color('#829249');
  return surface(10, 23, (u, v) => {
    const across = u * 2 - 1;
    const serration = 1 - 0.24 * Math.abs(across) * (0.5 + 0.5 * Math.cos(v * TAU * lobes));
    const edge = Math.pow(Math.sin(Math.PI * v), 0.97) * width * serration;
    const vein = Math.exp(-Math.abs(across) * 29) * 0.34;
    const sideVeins = Math.max(0, Math.cos((v - Math.abs(across) * 0.13) * TAU * 11)) ** 12 * 0.12;
    const tint = base.clone().lerp(tip, v * 0.68).multiplyScalar(0.85 + vein + sideVeins);
    const y = Math.sin(v * 2.8) * lift - across * across * edge * 0.35 + Math.sin(v * 14 + seed) * edge * across * 0.1;
    return [v * length, y, across * edge, tint];
  });
}

function poppy(seed: number, detail: boolean) {
  const rng = random(seed);
  const parts: BufferGeometry[] = [];
  const crimson = new Color('#bf271e');
  const scarlet = new Color('#ed492e');
  const ink = new Color('#371420');

  for (let i = 0; i < 4; i++) {
    const phase = i * Math.PI * 0.5 + (rng() - 0.5) * 0.2;
    const skew = (rng() - 0.5) * 0.2;
    const radius = 0.21 + rng() * 0.044;
    parts.push(surface(detail ? 32 : 12, detail ? 27 : 10, (u, v) => {
      const side = u * 2 - 1;
      const wrinkle = Math.sin(side * 28 + v * 7 + i) * 0.004 + Math.sin(side * 61 + v * 11) * 0.0016;
      const wide = 0.197 * Math.pow(Math.sin(Math.PI * v * 0.77), 0.84) * (1 + 0.1 * Math.sin(u * 16 + i));
      const x = 0.008 + v * radius - Math.abs(side) ** 2 * v * v * 0.061;
      const z = wide * side + skew * v * 0.15;
      const y = 0.008 + Math.sin(v * 2.25) * 0.061 + v * v * 0.043 + side * side * wide * 0.23 + wrinkle * v;
      const color = crimson.clone().lerp(scarlet, v * 0.78 + (0.5 + 0.5 * Math.sin(side * 34 + v * 8)) * 0.13);
      color.lerp(ink, Math.max(0, 1 - v * 3.25 + 0.10 * Math.cos(u * 24)) ** 2);
      return [x, y + i * 0.002, z, color];
    }).rotateY(phase));
  }
  parts.push(bead(new Vector3(0, 0.027, 0), 0.036, 0.032, 0.036, '#7b8b45', 17));
  const filaments = detail ? 64 : 14;
  for (let i = 0; i < filaments; i++) {
    const a = i * 2.399963;
    const r = 0.035 + rng() * 0.039;
    const tip = new Vector3(Math.cos(a) * r, 0.025 + rng() * 0.035, Math.sin(a) * r);
    if (detail) parts.push(stalk(tip.clone().multiplyScalar(0.45), tip, 0.0018, '#442235', 0));
    parts.push(bead(tip, 0.005, 0.0065, 0.0046, i % 4 === 0 ? '#a58b60' : '#392538', 5));
  }
  for (let i = 0; i < 11; i++) {
    const a = i * TAU / 11;
    const end = new Vector3(Math.cos(a) * 0.028, 0.054, Math.sin(a) * 0.028);
    parts.push(stalk(new Vector3(0, 0.059, 0), end, 0.002, '#bfc07c', 0));
  }
  return assemble(parts);
}

function daisy(seed: number, detail: boolean) {
  const rng = random(seed);
  const parts: BufferGeometry[] = [];
  const white = new Color('#fffcdf');
  const ivory = new Color('#c4bf81');
  const rays = 22;
  for (let i = 0; i < rays; i++) {
    const length = 0.134 + rng() * 0.055;
    const turn = 0.14 * (rng() - 0.5);
    parts.push(surface(detail ? 10 : 4, detail ? 15 : 6, (u, v) => {
      const across = u * 2 - 1;
      const width = 0.018 * (0.23 + Math.sin(Math.PI * v * 0.88) * 0.77);
      const rib = Math.cos(across * 11) * 0.0018;
      return [
        0.051 + length * v - Math.abs(across) ** 2 * v ** 7 * 0.018,
        Math.sin(v * 3.7) * 0.029 - v * 0.017 + across * across * 0.007 + turn * across * v * 0.21 + rib,
        across * width,
        ivory.clone().lerp(white, Math.min(1, v * 3 + 0.2)).multiplyScalar(0.96 + rib * 13),
      ];
    }).rotateY(i * TAU / rays + turn));
  }
  parts.push(bead(new Vector3(0, 0.009, 0), 0.077, 0.034, 0.077, '#c38821', 22));
  const florets = detail ? 150 : 16;
  for (let i = 1; i <= florets; i++) {
    const r = Math.sqrt(i / florets) * 0.075;
    const a = i * 2.399963;
    const y = Math.sqrt(1 - (r / 0.078) ** 2) * 0.028 + 0.013;
    const s = detail ? 0.004 : 0.008;
    parts.push(bead(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), s, s * 1.55, s, i % 3 === 0 ? '#ecb231' : '#ffcc51', 5));
  }
  return assemble(parts);
}

function bell(seed: number, detail: boolean) {
  const rng = random(seed);
  const rose = new Color('#bd527e');
  const plum = new Color('#6d2549');
  const lip = new Color('#f3b3c2');
  const freckles = Array.from({ length: 65 }, () => [rng(), 0.43 + rng() * 0.55, 0.016 + rng() * 0.024]);
  return surface(detail ? 56 : 11, detail ? 36 : 8, (u, v) => {
    const angle = u * TAU;
    const lobe = Math.cos(angle * 5 + 0.72) * v ** 10;
    const r = 0.017 + 0.068 * Math.sin(v * 1.32) + lobe * 0.009;
    const color = plum.clone().lerp(rose, 0.44 + 0.45 * v).lerp(lip, v ** 5 * 0.94);
    color.multiplyScalar(0.86 + 0.14 * Math.cos(angle * 6 + v * 2) + 0.08 * Math.cos(angle));
    for (const [spotU, spotV, size] of freckles) {
      const diff = Math.abs(u - spotU);
      const d = Math.hypot(Math.min(diff, 1 - diff) * 1.9, v - spotV);
      if (d < size) color.lerp(plum, (1 - d / size) * 0.88);
    }
    return [0.26 * v + lobe * 0.023, -v * v * 0.103 + Math.sin(angle) * r * 0.82, Math.cos(angle) * r, color];
  });
}

export function plantGeometry(kind: Species, seed: number, detail: boolean) {
  const rng = random(seed + 500);
  const height = kind === 'foxglove' ? 1.27 : 0.72;
  const bend = 0.07 + rng() * 0.10;
  const green: BufferGeometry[] = [stalk(new Vector3(), new Vector3(bend, height, 0), 0.009, '#617146', 0.039)];
  const flowers: BufferGeometry[] = [];
  const leafCount = kind === 'foxglove' ? 9 : 6;
  for (let i = 0; i < leafCount; i++) {
    const v = (i + 1) / (leafCount + 2);
    const length = (0.32 - 0.17 * v + rng() * 0.1) * (kind === 'daisy' ? 0.75 : 1);
    green.push(leaf(length, length * (kind === 'poppy' ? 0.24 : 0.17), 0.065, seed, kind === 'poppy' ? 6 : 12)
      .rotateY(i * 2.39996 + seed).translate(bend * v + 0.025, v * height * 0.82, 0));
  }
  if (kind === 'foxglove') {
    for (let i = 0; i < (detail ? 16 : 9); i++) {
      const v = i / (detail ? 16 : 9);
      const size = 0.94 - v * 0.76;
      const angle = (i % 3 - 1) * (detail ? 0.82 : 1.05) + v * 1.4;
      const y = 0.59 + v * 0.69;
      flowers.push(bell(seed + i, detail).scale(size, size, size).rotateY(angle).translate(bend * y / height + 0.033, y, 0));
    }
  } else {
    const head = kind === 'poppy' ? poppy(seed, detail) : daisy(seed, detail);
    const tilt = kind === 'poppy' && detail ? 0.95 : 0.34 + rng() * 0.27;
    flowers.push(head.rotateX(tilt).rotateZ(-0.19).translate(bend, height, 0));
  }

  return { green: assemble(green), flowers: assemble(flowers) };
}

export function featuredPlant(kind: Species, seed: number, foliage: MeshStandardMaterial, blossom: MeshStandardMaterial) {
  const geometry = plantGeometry(kind, seed, true);
  const plant = new Group();
  const stem = new Mesh(geometry.green, foliage);
  const head = new Mesh(geometry.flowers, blossom);
  plant.add(stem, head);
  return { plant, head };
}

export function grassGeometry(seed: number) {
  const rng = random(seed);
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const length = 0.23 + rng() * 0.49;
    const width = 0.012 + rng() * 0.025;
    const green = new Color().setHSL(0.22 + rng() * 0.075, 0.31 + rng() * 0.23, 0.22 + rng() * 0.24);
    const dry = new Color('#b1a563');
    parts.push(surface(1, 5, (u, v) => {
      const across = u - 0.5;
      return [
        v * v * length * 0.48 - across * across * 0.019,
        v * length,
        across * width * (1 - v) ** 0.66,
        green.clone().lerp(dry, v * 0.41).multiplyScalar(0.64 + 0.5 * v + (1 - Math.abs(across) * 2) * 0.10),
      ];
    }).applyMatrix4(new Matrix4().makeRotationY(rng() * TAU)).translate((rng() - 0.5) * 0.24, 0, (rng() - 0.5) * 0.24));
  }
  return assemble(parts);
}
