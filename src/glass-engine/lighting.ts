import {
  DirectionalLight, Euler, Group, LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh, PMREMGenerator,
  PlaneGeometry, RepeatWrapping, ShaderMaterial,
} from 'three';
import type { DataTexture, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import environments from './environments.json';

type StudioPreset = keyof typeof environments.presets;
type SoftVaultVariant = keyof typeof environments.softVaultVariants;
export type LightingPreset = StudioPreset | SoftVaultVariant;
export const DEFAULT_LIGHTING_PRESET = environments.defaultPreset as LightingPreset;

function isSoftVaultVariant(preset: LightingPreset): preset is SoftVaultVariant {
  return Object.hasOwn(environments.softVaultVariants, preset);
}

export interface StudioParameters {
  intensity: number;
  azimuth: number;
  elevation: number;
  exposure: number;
}

export const DEFAULT_STUDIO: Readonly<StudioParameters> = {
  intensity: 1, azimuth: 0, elevation: 0, exposure: 1,
};

const shadowVertex = /* glsl */ `
varying vec2 vUV;
void main() {
  vUV = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const shadowFragment = /* glsl */ `
uniform float uIntensity;
varying vec2 vUV;
void main() {
  vec2 p = (vUV - 0.5) * 2.0;
  float radius = length(p);
  float falloff = exp(-radius * radius * 2.1) * (1.0 - smoothstep(0.52, 1.0, radius));
  float contact = exp(-dot(p * vec2(5.2, 8.0), p * vec2(5.2, 8.0)));
  vec3 graphite = vec3(0.020 * uIntensity * falloff * (1.0 - 0.95 * contact));
  gl_FragColor = vec4(graphite, falloff);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Studio {
  readonly parameters = { ...DEFAULT_STUDIO };
  readonly rotation = new Matrix3();
  readonly floor = new Group();
  readonly direct = new DirectionalLight(0xffffff);
  #preset: LightingPreset = DEFAULT_LIGHTING_PRESET;
  #geometry = new PlaneGeometry(1, 1);
  #pmrem: PMREMGenerator;
  #maps = new Map<string, DataTexture>();
  #prefiltered = new Map<LightingPreset, WebGLRenderTarget>();
  #prepared?: Promise<void>;
  #disposed = false;
  #dirty = true;
  #shadow: Mesh<PlaneGeometry, ShaderMaterial>;
  #angles = new Euler(0, 0, 0, 'YXZ');
  #matrix = new Matrix4();

  constructor(renderer: WebGLRenderer) {
    this.#pmrem = new PMREMGenerator(renderer);
    this.#shadow = new Mesh(this.#geometry, new ShaderMaterial({
      uniforms: { uIntensity: { value: 1 } },
      vertexShader: shadowVertex,
      fragmentShader: shadowFragment,
      transparent: true,
      depthWrite: false,
    }));
    this.#shadow.rotation.x = -Math.PI / 2;
    this.#shadow.scale.set(8, 6, 1);
    this.floor.position.y = -1.50;
    this.floor.add(this.#shadow);
  }

  get preset() { return this.#preset; }
  get finish() {
    return isSoftVaultVariant(this.#preset) ? environments.softVaultVariants[this.#preset] : undefined;
  }
  get reflectionMap() { return this.#maps.get(this.#preset) ?? null; }
  get transmissionMap() { return this.#maps.get(environments.transmission) ?? null; }

  prepare() {
    this.#prepared ??= this.#loadMaps().catch((error: unknown) => {
      this.#prepared = undefined;
      throw error;
    });
    return this.#prepared;
  }

  async #loadMaps() {
    const names = [
      ...Object.keys(environments.presets), ...Object.keys(environments.softVaultVariants), environments.transmission,
    ];
    const loader = new RGBELoader();
    const results = await Promise.allSettled(names.map((name) =>
      loader.loadAsync(`${import.meta.env.BASE_URL}glass/environments/${name}.hdr`),
    ));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure || this.#disposed) {
      for (const result of results) if (result.status === 'fulfilled') result.value.dispose();
      if (failure) throw failure.reason;
      throw new DOMException('Studio has been disposed.', 'AbortError');
    }
    results.forEach((result, index) => {
      if (result.status !== 'fulfilled') return;
      const texture = result.value;
      texture.wrapS = RepeatWrapping;
      texture.generateMipmaps = true;
      texture.minFilter = LinearMipmapLinearFilter;
      this.#maps.set(names[index], texture);
    });
    this.#dirty = true;
  }

  setPreset(preset: LightingPreset) {
    if (this.#preset === preset || (!Object.hasOwn(environments.presets, preset) && !isSoftVaultVariant(preset))) return;
    this.#preset = preset;
    this.#dirty = true;
  }

  set(parameters: Partial<StudioParameters>) {
    const { azimuth, elevation } = this.parameters;
    Object.assign(this.parameters, parameters);
    this.#dirty ||= azimuth !== this.parameters.azimuth || elevation !== this.parameters.elevation;
    this.#shadow.material.uniforms.uIntensity.value = this.parameters.intensity;
  }

  invalidate() {
    for (const target of this.#prefiltered.values()) target.dispose();
    this.#prefiltered.clear();
    this.#dirty = true;
  }

  update(renderer: WebGLRenderer, scene: Scene) {
    const rig = environments.presets[isSoftVaultVariant(this.#preset) ? 'soft-vault' : this.#preset];
    renderer.toneMappingExposure = this.parameters.exposure;
    scene.environmentIntensity = this.parameters.intensity;
    this.floor.visible = this.#preset !== 'refray-signature';
    this.direct.intensity = this.parameters.intensity * rig.direct.intensity;
    if (!this.#dirty) return;
    this.#dirty = false;
    const { azimuth, elevation } = this.parameters;
    scene.environmentRotation.set(elevation, azimuth, 0, 'YXZ');
    this.rotation.setFromMatrix4(this.#matrix.makeRotationFromEuler(this.#angles.set(-elevation, -azimuth, 0)));
    this.direct.position.fromArray(rig.direct.direction);
    this.#matrix.invert();
    this.direct.position.applyMatrix4(this.#matrix);
    let prefiltered = this.#prefiltered.get(this.#preset);
    if (!prefiltered && this.reflectionMap) {
      prefiltered = this.#pmrem.fromEquirectangular(this.reflectionMap);
      this.#prefiltered.set(this.#preset, prefiltered);
    }
    scene.environment = prefiltered?.texture ?? null;
  }

  dispose() {
    this.#disposed = true;
    this.floor.removeFromParent();
    this.direct.removeFromParent();
    this.direct.dispose();
    this.#geometry.dispose();
    this.#shadow.material.dispose();
    this.invalidate();
    for (const texture of this.#maps.values()) texture.dispose();
    this.#maps.clear();
    this.#pmrem.dispose();
  }
}
