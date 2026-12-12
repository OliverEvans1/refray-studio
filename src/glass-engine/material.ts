import { Color, Matrix4, MeshPhysicalMaterial, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import type { Texture } from 'three';
import type { VideoProjection } from './content';
import type { LightingPreset, Studio } from './lighting';
import recipe from './studio.json';
import { sphereTransportFragment } from './sphere-transport';
import { videoProjectionFragment } from './video-projection';

export type OpticalModel = 'hollow' | 'solid';

export interface GlassMaterialParameters {
  ior: number;
  roughness: number;
  transmission: number;
  thickness: number;
  dispersion: number;
  absorption: number;
}

export type VideoProjectionMode = 'immersive' | 'depth';
export interface VideoOpticsParameters {
  mode: VideoProjectionMode;
  fill: number;
  contentDepth: number;
  curvature: number;
  refractionStrength: number;
  edgeDistortion: number;
  parallaxStrength: number;
  scale: number;
  positionX: number;
  positionY: number;
  rotation: number;
  brightness: number;
  contrast: number;
  saturation: number;
  opacity: number;
  surfaceReflectionStrength: number;
}

export const DEFAULT_VIDEO_OPTICS: Readonly<VideoOpticsParameters> = {
  mode: 'immersive', fill: 0.96, contentDepth: 0.36, curvature: 1.15,
  refractionStrength: 1, edgeDistortion: 0.85, parallaxStrength: 0.72,
  scale: 1, positionX: 0, positionY: 0, rotation: 0,
  brightness: 1, contrast: 1, saturation: 1, opacity: 1, surfaceReflectionStrength: 0.84,
};

export const DEFAULT_GLASS: Readonly<GlassMaterialParameters> = {
  ior: 1.50, roughness: 0.035, transmission: 1,
  thickness: recipe.wall, dispersion: 0.015, absorption: 0.16,
};

export function createPhysicalGlassMaterial(thickness: number) {
  return new MeshPhysicalMaterial({
    color: 0xf6f6f6, metalness: 0, thickness, roughness: 0.026, ior: 1.5, transmission: 1,
    attenuationColor: new Color(0.87, 0.87, 0.87), attenuationDistance: 1,
  });
}

const shellVertex = /* glsl */ `
varying vec3 vSurface;
varying vec3 vVideoForward;
varying vec3 vLocalSurface;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vSurface = world.xyz;
  vVideoForward = normalize(modelMatrix[2].xyz);
  vLocalSurface = position;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const shellFragment = /* glsl */ `
uniform sampler2D uInterior;
uniform mat4 uViewProjection;
uniform vec3 uCenter;
uniform float uRadius, uIOR, uRoughness, uTransmission, uWall, uDispersion, uAbsorption, uIntensity;
uniform float uContent, uCycloramaGain, uReveal, uSecondaryGain;
uniform mat4 uVideoMatrix;
varying vec3 vSurface, vLocalSurface;

${videoProjectionFragment}
${sphereTransportFragment}

vec2 projectUV(vec3 point) {
  vec4 clip = uViewProjection * vec4(point + uCenter, 1.0);
  return clip.xy / clip.w * 0.5 + 0.5;
}

void main() {
  vec3 viewer = cameraPosition - uCenter;
  vec3 ray = normalize(vSurface - cameraPosition);
  float along = dot(viewer, ray);
  float discriminant = along * along - dot(viewer, viewer) + uRadius * uRadius;
  vec3 entry = viewer + ray * (-along - sqrt(max(0.0, discriminant)));
  vec3 normal = normalize(entry);
  float cosine = clamp(dot(-ray, normal), 0.0, 1.0);
  float reflectance = dielectricFresnel(cosine, 1.0, uIOR);
  vec3 firstReflection = reflectedRadiance(reflect(ray, normal));
  vec3 glassRay = refract(ray, normal, 1.0 / uIOR);
  float cavity = uRadius * (1.0 - uWall / ${recipe.radius});
  SphereLight path = tracePolishedSphere(entry, glassRay, uRadius, cavity);

  // Arbitrary meshes remain a screen-space approximation. Their buffer
  // contains only the interior layer, separate from both environment maps.
  vec3 samplePoint = mix(path.mediaPoint, entry + glassRay * (uRadius * 0.20), uContent * 0.56);
  vec2 texel = projectUV(samplePoint);
  vec2 shift = (texel - projectUV(entry)) * uDispersion * mix(2.2, 0.7, uContent);
  float mip = max(0.0, uRoughness - 0.025) * mix(12.0, 7.0, uContent);
  vec3 inside = texture2DLodEXT(uInterior, texel, mip).rgb;
  if (uDispersion > 0.0001) {
    inside.r = texture2DLodEXT(uInterior, texel - shift, mip).r;
    inside.b = texture2DLodEXT(uInterior, texel + shift, mip).b;
  }

  vec3 background = path.transmitted * uCycloramaGain;
  float videoCoverage = 0.0;
  if (uVideoAspect > 0.0) {
    vec3 localOrigin = mat3(uVideoMatrix) * path.mediaOrigin;
    vec3 localDirection = normalize(mat3(uVideoMatrix) * path.mediaDirection);
    vec3 localViewer = mat3(uVideoMatrix) * viewer;
    vec4 media = projectVideo(localOrigin, localDirection, localViewer, uRadius,
      uHollow ? uRadius - uWall : uRadius);
    float reveal = smoothstep(0.06, 0.92, uReveal);
    videoCoverage = media.a * smoothstep(0.0, 0.28, path.mediaWeight) * reveal;
    vec3 picture = media.rgb * path.mediaWeight;
    background = mix(background, picture, videoCoverage);
  }
  float surfaceReflection = mix(1.0, uVideoState.x, videoCoverage);
  vec3 volume = background + path.reflected * uSecondaryGain * surfaceReflection + inside * path.mediaWeight * mix(1.0, 0.32, videoCoverage);
  vec3 solid = vec3(0.038 + 0.12 * max(0.0, dot(normal, normalize(vec3(-1, 2, 1)))));
  float videoReflection = mix(0.35, 2.2, clamp(uVideoState.x / 1.5, 0.0, 1.0));
  vec3 shellReflection = firstReflection * reflectance * mix(1.0, videoReflection, videoCoverage);
  vec3 color = mix(solid, volume, uTransmission) * (1.0 - reflectance) + shellReflection;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class OpticalMaterial {
  readonly parameters = { ...DEFAULT_GLASS };
  readonly videoParameters: VideoOpticsParameters = { ...DEFAULT_VIDEO_OPTICS };
  #studio: Studio;
  #finishOverrides = new Map<LightingPreset, Partial<GlassMaterialParameters>>();
  readonly lenses = [0.092, 0.132, 0.076].map(createPhysicalGlassMaterial);
  readonly shell: ShaderMaterial;

  constructor(texture: Texture, studio: Studio) {
    this.#studio = studio;
    this.shell = new ShaderMaterial({
      uniforms: {
        uInterior: { value: texture },
        uViewProjection: { value: new Matrix4() },
        uCenter: { value: new Vector3() },
        uRadius: { value: recipe.radius },
        uIOR: { value: DEFAULT_GLASS.ior },
        uRoughness: { value: DEFAULT_GLASS.roughness },
        uTransmission: { value: DEFAULT_GLASS.transmission },
        uWall: { value: DEFAULT_GLASS.thickness },
        uDispersion: { value: DEFAULT_GLASS.dispersion },
        uAbsorption: { value: DEFAULT_GLASS.absorption },
        uCycloramaGain: { value: 1 },
        uSecondaryGain: { value: 1 },
        uContent: { value: 0 },
        uReveal: { value: 0 },
        uVideoMatrix: { value: new Matrix4() },
        uVideoOffset: { value: new Vector2() },
        uVideoTuning: { value: new Vector4() },
        uVideoColor: { value: new Vector4() },
        uVideoState: { value: new Vector4() },
        uVideoRotation: { value: 0 },
        uVideoMode: { value: 0 },
        uVideoMap: { value: null },
        uVideoAspect: { value: 0 },
        uReflectionMap: { value: null },
        uTransmissionMap: { value: null },
        uReflectionRotation: { value: studio.rotation },
        uHollow: { value: true },
        uIntensity: { value: 1 },
      },
      vertexShader: shellVertex, fragmentShader: shellFragment,
    });
  }

  get effectiveParameters(): Readonly<GlassMaterialParameters> {
    const finish = this.#studio.finish;
    return finish
      ? { ...this.parameters, ...finish.material, ...this.#finishOverrides.get(this.#studio.preset) }
      : this.parameters;
  }

  setParameters(patch: Partial<GlassMaterialParameters>) {
    if (this.#studio.finish) {
      const preset = this.#studio.preset;
      const overrides = this.#finishOverrides.get(preset) ?? {};
      Object.assign(overrides, patch);
      this.#finishOverrides.set(preset, overrides);
    } else {
      Object.assign(this.parameters, patch);
    }
  }

  resetParameters() {
    Object.assign(this.parameters, DEFAULT_GLASS);
    this.#finishOverrides.clear();
  }

  update(hover: number, content: boolean, model: OpticalModel, video?: VideoProjection, videoMatrix = new Matrix4()) {
    const p = this.effectiveParameters;
    const u = this.shell.uniforms;
    u.uIOR.value = p.ior;
    u.uRoughness.value = p.roughness;
    u.uTransmission.value = p.transmission;
    u.uWall.value = p.thickness;
    u.uDispersion.value = p.dispersion;
    u.uAbsorption.value = p.absorption;
    u.uCycloramaGain.value = this.#studio.finish?.cycloramaGain ?? 1;
    // The fitted studio probe already contains secondary paths from the reference.
    u.uSecondaryGain.value = this.#studio.preset === 'refray-signature' ? 0.015 : 1;
    u.uContent.value = Number(content && !video);
    u.uVideoMap.value = video?.texture ?? null;
    u.uVideoAspect.value = video?.aspect ?? 0;
    u.uVideoMode.value = this.videoParameters.mode === 'depth' ? 1 : 0;
    u.uReveal.value = video ? hover : 0;
    u.uVideoMatrix.value.copy(videoMatrix);
    const v = this.videoParameters;
    u.uVideoOffset.value.set(v.positionX, v.positionY);
    u.uVideoTuning.value.set(v.fill, v.contentDepth, v.curvature, v.refractionStrength);
    u.uVideoColor.value.set(v.brightness, v.contrast, v.saturation, v.opacity);
    u.uVideoState.value.set(v.surfaceReflectionStrength, v.edgeDistortion, v.parallaxStrength, v.scale);
    u.uVideoRotation.value = v.rotation * Math.PI / 180;
    u.uHollow.value = model === 'hollow';
    u.uReflectionMap.value = this.#studio.reflectionMap;
    u.uTransmissionMap.value = this.#studio.transmissionMap;
    u.uIntensity.value = this.#studio.parameters.intensity;
    for (const lens of this.lenses) {
      lens.ior = Math.max(1, p.ior - 0.015 + hover * 0.025);
      lens.roughness = Math.max(0.015, p.roughness * 0.73);
      lens.transmission = Math.max(0.01, p.transmission);
      lens.attenuationDistance = 1 / Math.max(0.01, p.absorption * 6);
      lens.envMapIntensity = content ? 0.42 : 1.0;
    }
  }

  dispose() {
    this.shell.dispose();
    for (const lens of this.lenses) lens.dispose();
  }
}
