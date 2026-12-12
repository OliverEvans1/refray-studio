import { Euler, Group, MathUtils, Mesh, Object3D, ShaderMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { OpticalModelPass } from './optical-material';
import { assetURL } from './asset-url';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function hashRand(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface MorphShard {
  mesh: Mesh;
  srcPos: Vector3;
  dstPos: Vector3;
  restRot: Euler;
  dir: Vector3;
  swirlAxis: Vector3;
  spin: Vector3;
  speed: number;
  isCore: number; // 0 = outer face silhouette, 1 = inner volume core
}

function bindMorphMesh(root: Group, mat: ShaderMaterial): Mesh | undefined {
  let target: Mesh | undefined;
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (node.name.toLowerCase().includes('studio')) {
      node.visible = false;
      return;
    }
    if (!target) target = node;
    const old = Array.isArray(node.material) ? node.material : [node.material];
    old.forEach((m) => m.dispose());
    node.material = mat;
  });
  return target;
}

function bindMorphShards(root: Group, mat: ShaderMaterial, salt: number): MorphShard[] {
  const shards: MorphShard[] = [];
  let idx = 0;
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (node.name.toLowerCase().includes('studio')) {
      node.visible = false;
      return;
    }
    const old = Array.isArray(node.material) ? node.material : [node.material];
    old.forEach((m) => m.dispose());
    node.material = mat;

    const srcPos = node.position.clone();
    const ud = node.userData as { dstX?: number; dstY?: number; dstZ?: number };
    const dstPos = new Vector3(
      typeof ud.dstX === 'number' ? ud.dstX : srcPos.x,
      typeof ud.dstY === 'number' ? ud.dstY : srcPos.y,
      typeof ud.dstZ === 'number' ? ud.dstZ : srcPos.z,
    );
    const restRot = node.rotation.clone();

    const radial = srcPos.lengthSq() > 1e-4
      ? srcPos.clone().normalize()
      : new Vector3(hashRand(idx, salt) - 0.5, hashRand(idx, salt + 1) - 0.5, hashRand(idx, salt + 2) - 0.5).normalize();
    const jitter = new Vector3(
      (hashRand(idx, salt + 3) - 0.5) * 0.72,
      (hashRand(idx, salt + 4) - 0.5) * 0.72,
      (hashRand(idx, salt + 5) - 0.5) * 0.72,
    );
    const dir = radial.clone().add(jitter).normalize();
    const swirlAxis = new Vector3(
      hashRand(idx, salt + 10) - 0.5,
      0.8 + hashRand(idx, salt + 11) * 0.4,
      hashRand(idx, salt + 12) - 0.5,
    ).normalize();

    // Outer fragments fly faster and spin sharper than heavy inner core fragments
    const dstRadius = dstPos.length();
    const isCore = clamp01(1.0 - dstRadius / 0.88);
    const speed = (0.72 + hashRand(idx, salt + 6) * 0.88) * (1.18 - 0.35 * isCore);
    const spin = new Vector3(
      (hashRand(idx, salt + 7) - 0.5) * 2.2,
      (hashRand(idx, salt + 8) - 0.5) * 2.2,
      (hashRand(idx, salt + 9) - 0.5) * 2.2,
    );

    shards.push({ mesh: node, srcPos, dstPos, restRot, dir, swirlAxis, spin, speed, isCore });
    idx++;
  });
  return shards;
}

export interface Placement {
  pos: Vector3;
  scale: number;
  rot: [number, number, number];
}

/**
 * Drives all 5 Blender-authored structural transitions using the unified OpticalModelPass
 * and solid morphing Voronoi glass shards (zero alpha-dissolve artifacts).
 */
export class RefrayTransitions {
  readonly group = new Group();
  #m0102?: { group: Group; mesh: Mesh; mat: ShaderMaterial };
  #m0304?: { group: Group; mesh: Mesh; mat: ShaderMaterial };
  #m0506?: { group: Group; mesh: Mesh; mat: ShaderMaterial };
  #s0203?: { group: Group; items: MorphShard[]; mat: ShaderMaterial };
  #s0405?: { group: Group; items: MorphShard[]; mat: ShaderMaterial };
  readonly activeGlassTargets: Object3D[] = [];

  constructor() {
    this.group.name = 'REFRAY optical transitions';
  }

  async load(loader: GLTFLoader, optics: OpticalModelPass) {
    const [g0102, g0304, g0506, gS0203, gS0405] = await Promise.all([
      loader.loadAsync(assetURL('refray/models/refray_trans_01_02.glb')),
      loader.loadAsync(assetURL('refray/models/refray_trans_03_04.glb')),
      loader.loadAsync(assetURL('refray/models/refray_trans_05_06.glb')),
      loader.loadAsync(assetURL('refray/models/refray_shards_02_03.glb')),
      loader.loadAsync(assetURL('refray/models/refray_shards_04_05.glb')),
    ]);

    const mat0102 = optics.material(0.58, true, false, 0.016);
    const mesh0102 = bindMorphMesh(g0102.scene, mat0102);
    if (mesh0102) {
      g0102.scene.visible = false;
      this.group.add(g0102.scene);
      this.#m0102 = { group: g0102.scene, mesh: mesh0102, mat: mat0102 };
    }

    const mat0304 = optics.material(0.54, true, false, 0.015);
    const mesh0304 = bindMorphMesh(g0304.scene, mat0304);
    if (mesh0304) {
      g0304.scene.visible = false;
      this.group.add(g0304.scene);
      this.#m0304 = { group: g0304.scene, mesh: mesh0304, mat: mat0304 };
    }

    const mat0506 = optics.material(0.72, true, false, 0.018);
    const mesh0506 = bindMorphMesh(g0506.scene, mat0506);
    if (mesh0506) {
      g0506.scene.visible = false;
      this.group.add(g0506.scene);
      this.#m0506 = { group: g0506.scene, mesh: mesh0506, mat: mat0506 };
    }

    const matS0203 = optics.material(0.32, true, false, 0.022);
    const items0203 = bindMorphShards(gS0203.scene, matS0203, 17);
    gS0203.scene.visible = false;
    this.group.add(gS0203.scene);
    this.#s0203 = { group: gS0203.scene, items: items0203, mat: matS0203 };

    const matS0405 = optics.material(0.28, true, false, 0.026);
    const items0405 = bindMorphShards(gS0405.scene, matS0405, 43);
    gS0405.scene.visible = false;
    this.group.add(gS0405.scene);
    this.#s0405 = { group: gS0405.scene, items: items0405, mat: matS0405 };
  }

  hideAll() {
    this.activeGlassTargets.length = 0;
    if (this.#m0102) this.#m0102.group.visible = false;
    if (this.#m0304) this.#m0304.group.visible = false;
    if (this.#m0506) this.#m0506.group.visible = false;
    if (this.#s0203) this.#s0203.group.visible = false;
    if (this.#s0405) this.#s0405.group.visible = false;
  }

  get morph0506Material(): ShaderMaterial | undefined {
    return this.#m0506?.mat;
  }

  /**
   * 01 -> 02: Sphere -> Lens (Melting, Viscous Gravity Pour & Lateral Spread).
   */
  apply01to02(t: number, placeA: Placement, placeB: Placement, idleX: number, idleY: number): Vector3 {
    const center = new Vector3().lerpVectors(placeA.pos, placeB.pos, easeInOutCubic(t));
    if (!this.#m0102) return center;
    const { group, mesh, mat } = this.#m0102;
    group.visible = true;
    this.activeGlassTargets.push(mesh);

    const inf = mesh.morphTargetInfluences;
    if (inf && inf.length >= 4) {
      // Sequential C1 partition across k1_drop, k2_stream, k3_puddle, k4_lens
      const c1 = smooth(0.00, 0.26, t);
      const c2 = smooth(0.22, 0.52, t);
      const c3 = smooth(0.48, 0.78, t);
      const c4 = smooth(0.74, 1.00, t);
      inf[0] = Math.max(0, c1 - c2);
      inf[1] = Math.max(0, c2 - c3);
      inf[2] = Math.max(0, c3 - c4);
      inf[3] = c4;
    }

    // Stream descends under gravity as it pours past the bottom edge, then rises as the lens condenses
    const pourDip = Math.sin(clamp01(t / 0.72) * Math.PI) * (t < 0.72 ? -0.62 : 0);
    group.position.copy(center);
    group.position.y += pourDip;
    group.scale.setScalar(MathUtils.lerp(placeA.scale, placeB.scale, easeInOutCubic(t)));

    // Smoothly tilt only after the pooled matter condenses into the convex lens
    const tilt = smooth(0.70, 1.00, t);
    group.rotation.set(
      MathUtils.lerp(placeA.rot[0], placeB.rot[0], tilt) + idleX,
      MathUtils.lerp(placeA.rot[1], placeB.rot[1], tilt) + idleY,
      MathUtils.lerp(placeA.rot[2], placeB.rot[2], tilt),
    );
    mat.uniforms.uIOR.value = MathUtils.lerp(1.48, 1.52, Math.sin(t * Math.PI));
    return group.position;
  }

  /**
   * 02 -> 03: Lens -> Lightbulb (Internal Fracture Propagation, Shatter & Controlled Reverse Assembly).
   */
  apply02to03(t: number, placeA: Placement, placeB: Placement): {
    mode: 'crack' | 'shards' | 'bulb';
    crackAmount: number;
    bulbInterior: number;
  } {
    // Phase A (0.00..0.18): Internal stress cracks propagate across the intact Lens
    if (t < 0.18) {
      return { mode: 'crack', crackAmount: smooth(0.01, 0.175, t), bulbInterior: 0 };
    }

    // Phase D (0.94..1.00): Unified glass lightbulb with live interior mount & filament
    if (t >= 0.94) {
      return { mode: 'bulb', crackAmount: 0, bulbInterior: smooth(0.94, 1.00, t) };
    }

    // Phase B & C (0.18..0.94): 36 solid refractive Voronoi shards separate, tumble, decelerate & reassemble into Bulb
    if (this.#s0203) {
      const { group, items, mat } = this.#s0203;
      group.visible = true;
      this.activeGlassTargets.push(group);

      const u = (t - 0.18) / 0.76; // 0..1
      // Asymmetric physics: crisp outward drift -> slow weightless hang at u~0.42 -> controlled reverse pull
      const scatter = u < 0.42
        ? easeOutQuart(u / 0.42)
        : 1 - easeInOutCubic((u - 0.42) / 0.58);
      const travel = easeInOutCubic(smooth(0.32, 0.94, u));
      const morphT = easeInOutCubic(smooth(0.28, 0.88, u));

      group.position.lerpVectors(placeA.pos, placeB.pos, travel);
      group.scale.setScalar(MathUtils.lerp(placeA.scale, placeB.scale, travel));
      group.rotation.set(
        MathUtils.lerp(placeA.rot[0], placeB.rot[0], travel),
        MathUtils.lerp(placeA.rot[1], placeB.rot[1], travel),
        MathUtils.lerp(placeA.rot[2], placeB.rot[2], travel),
      );

      // Dissolve residual fracture glint as shards seal flush at u -> 1
      mat.uniforms.uCrack.value = (1 - smooth(0.84, 0.99, u)) * 0.25 * (1 - scatter);
      mat.uniforms.uGain.value = 1.0 + scatter * 0.16;

      const tmpBase = new Vector3();
      const tmpSwirl = new Vector3();
      const radius = 1.68 * scatter;

      items.forEach((s) => {
        if (s.mesh.morphTargetInfluences && s.mesh.morphTargetInfluences.length > 0) {
          s.mesh.morphTargetInfluences[0] = morphT;
        }
        tmpBase.lerpVectors(s.srcPos, s.dstPos, morphT);
        tmpSwirl.copy(s.dir).applyAxisAngle(s.swirlAxis, scatter * 0.45);
        s.mesh.position.copy(tmpBase).addScaledVector(tmpSwirl, radius * s.speed);
        s.mesh.rotation.set(
          s.restRot.x + s.spin.x * scatter * 2.3,
          s.restRot.y + s.spin.y * scatter * 2.3,
          s.restRot.z + s.spin.z * scatter * 2.3,
        );
      });
    }
    return { mode: 'shards', crackAmount: 0, bulbInterior: 0 };
  }

  /**
   * 03 -> 04: Lightbulb -> Heart (Continuous Organic Morphing without Destruction).
   */
  apply03to04(t: number, placeA: Placement, placeB: Placement, idleX: number, idleY: number): {
    mode: 'bulb_dim' | 'morph' | 'heart_emerge';
    bulbInterior: number;
    vesselScale: number;
  } {
    if (t < 0.06) {
      return { mode: 'bulb_dim', bulbInterior: 1 - smooth(0.00, 0.06, t), vesselScale: 0 };
    }
    if (t > 0.94) {
      return { mode: 'heart_emerge', bulbInterior: 0, vesselScale: MathUtils.lerp(0.82, 1.0, smooth(0.94, 1.00, t)) };
    }

    if (this.#m0304) {
      const { group, mesh, mat } = this.#m0304;
      group.visible = true;
      this.activeGlassTargets.push(mesh);

      const u = (t - 0.06) / 0.88; // 0..1 across continuous glass morph
      const inf = mesh.morphTargetInfluences;
      if (inf && inf.length >= 3) {
        const c1 = smooth(0.00, 0.34, u);
        const c2 = smooth(0.30, 0.68, u);
        const c3 = smooth(0.64, 1.00, u);
        inf[0] = Math.max(0, c1 - c2);
        inf[1] = Math.max(0, c2 - c3);
        inf[2] = c3;
      }

      const glide = easeInOutCubic(u);
      group.position.lerpVectors(placeA.pos, placeB.pos, glide);
      group.scale.setScalar(MathUtils.lerp(placeA.scale, placeB.scale, glide));
      group.rotation.set(
        MathUtils.lerp(placeA.rot[0], placeB.rot[0], glide) + idleX,
        MathUtils.lerp(placeA.rot[1], placeB.rot[1], glide) + idleY,
        MathUtils.lerp(placeA.rot[2], placeB.rot[2], smooth(0.45, 1.0, u)),
      );
      mat.uniforms.uDepth.value = MathUtils.lerp(0.38, 0.68, glide);
    }
    return { mode: 'morph', bulbInterior: 0, vesselScale: 0 };
  }

  /**
   * 04 -> 05: Heart -> Cube (Escalating Double-Beat Cardiac Pulse, POWER Explosion & Staged Cube Reconstruction).
   */
  apply04to05(t: number, placeA: Placement, placeB: Placement): {
    mode: 'pulse' | 'shards' | 'cube';
    pulseScale: number;
    pulseCrack: number;
    pulseGain: number;
  } {
    // Phase A (0.00..0.20): Two escalating lub-dub cardiac pulses
    if (t < 0.20) {
      const p = t / 0.20; // 0..1
      // Realistic double-peak lub-dub waveform x2 with escalating intensity
      const cycle = (p * 2.0) % 1.0;
      const beatIdx = p < 0.5 ? 0.55 : 1.0;
      const lub = Math.exp(-Math.pow((cycle - 0.18) / 0.08, 2)) * 0.65;
      const dub = Math.exp(-Math.pow((cycle - 0.42) / 0.09, 2)) * 1.0;
      const pulse = (lub + dub) * beatIdx;
      return {
        mode: 'pulse',
        pulseScale: 1.0 + pulse * 0.115,
        pulseCrack: smooth(0.72, 0.99, p) * 0.85,
        pulseGain: 1.0 + pulse * 0.26,
      };
    }

    if (t >= 0.95) {
      return { mode: 'cube', pulseScale: 1, pulseCrack: 0, pulseGain: 1 };
    }

    // Phase B & C (0.20..0.95): High-energy 68-shard radial detonation -> hang-time -> outer-faces-first cube rebuild
    if (this.#s0405) {
      const { group, items, mat } = this.#s0405;
      group.visible = true;
      this.activeGlassTargets.push(group);

      const u = (t - 0.20) / 0.75; // 0..1
      const travel = easeInOutCubic(smooth(0.34, 0.94, u));
      group.position.lerpVectors(placeA.pos, placeB.pos, travel);
      group.scale.setScalar(MathUtils.lerp(placeA.scale, placeB.scale, travel));
      group.rotation.set(
        MathUtils.lerp(placeA.rot[0], placeB.rot[0], travel),
        MathUtils.lerp(placeA.rot[1], placeB.rot[1], travel),
        MathUtils.lerp(placeA.rot[2], placeB.rot[2], travel),
      );

      const tmpBase = new Vector3();
      const tmpVel = new Vector3();
      let maxScatter = 0;

      items.forEach((s) => {
        // Outer cube face shards begin reconstructing earlier (forming cubic silhouette), inner core fills volume next
        const rebuildDelay = s.isCore * 0.14;
        let scatter: number;
        if (u < 0.40) {
          scatter = easeOutQuart(u / 0.40);
        } else {
          const recT = clamp01((u - 0.40 - rebuildDelay) / (0.58 - rebuildDelay));
          scatter = 1 - easeInOutCubic(recT);
        }
        if (scatter > maxScatter) maxScatter = scatter;

        const morphT = easeInOutCubic(smooth(0.24 + rebuildDelay * 0.5, 0.86 + rebuildDelay * 0.5, u));
        if (s.mesh.morphTargetInfluences && s.mesh.morphTargetInfluences.length > 0) {
          s.mesh.morphTargetInfluences[0] = morphT;
        }

        tmpBase.lerpVectors(s.srcPos, s.dstPos, morphT);
        tmpVel.copy(s.dir).applyAxisAngle(s.swirlAxis, scatter * 0.65);
        // Powerful wide-screen radial dispersion (~3.35 units!)
        const dist = 3.35 * scatter * s.speed;
        s.mesh.position.copy(tmpBase).addScaledVector(tmpVel, dist);
        s.mesh.rotation.set(
          s.restRot.x + s.spin.x * scatter * 4.8,
          s.restRot.y + s.spin.y * scatter * 4.8,
          s.restRot.z + s.spin.z * scatter * 4.8,
        );
      });

      mat.uniforms.uGain.value = 1.0 + maxScatter * 0.24;
      mat.uniforms.uDispersion.value = 0.020 + maxScatter * 0.016;
    }

    return { mode: 'shards', pulseScale: 1, pulseCrack: 0, pulseGain: 1 };
  }

  /**
   * 05 -> 06: Cube -> Sphere (Continuous Rotation, Edge Rounding & Surface Tension).
   */
  apply05to06(t: number, placeA: Placement, placeB: Placement, idleX: number, idleY: number): { pos: Vector3; scale: number } {
    const glide = easeInOutCubic(t);
    const pos = new Vector3().lerpVectors(placeA.pos, placeB.pos, glide);
    const scale = MathUtils.lerp(placeA.scale, placeB.scale, glide);
    if (!this.#m0506) return { pos, scale };

    const { group, mesh } = this.#m0506;
    group.visible = true;
    this.activeGlassTargets.push(mesh);

    const inf = mesh.morphTargetInfluences;
    if (inf && inf.length >= 3) {
      const c1 = smooth(0.00, 0.36, t);
      const c2 = smooth(0.32, 0.70, t);
      const c3 = smooth(0.66, 1.00, t);
      inf[0] = Math.max(0, c1 - c2);
      inf[1] = Math.max(0, c2 - c3);
      inf[2] = c3;
    }

    group.position.copy(pos);
    group.scale.setScalar(scale);
    // Continuous rotation as hard cube corners melt into organic spherical surface tension
    const spinTurn = easeInOutCubic(t) * Math.PI * 0.5;
    group.rotation.set(
      MathUtils.lerp(placeA.rot[0], placeB.rot[0], glide) + Math.sin(t * Math.PI) * 0.18 + idleX,
      MathUtils.lerp(placeA.rot[1], placeB.rot[1], glide) + spinTurn + idleY,
      MathUtils.lerp(placeA.rot[2], placeB.rot[2], glide),
    );
    return { pos, scale };
  }
}
