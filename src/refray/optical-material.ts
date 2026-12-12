import {
  BackSide, DataTexture as ThreeDataTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, RGBAFormat, Scene, ShaderMaterial, Texture, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import type { DataTexture, Group, Object3D, PerspectiveCamera, WebGLRenderer } from 'three';

const vertex = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;
void main() {
  vec3 objectNormal = vec3(normal);
  #include <morphnormal_vertex>
  vec3 transformed = vec3(position);
  #include <morphtarget_vertex>
  vLocal = transformed;
  vec4 p = modelMatrix * vec4(transformed, 1.0);
  vWorld = p.xyz;
  vec3 n = normalize(normalMatrix * objectNormal);
  vNormal = normalize(vec3(
    dot(viewMatrix[0].xyz, n),
    dot(viewMatrix[1].xyz, n),
    dot(viewMatrix[2].xyz, n)
  ));
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const backFragment = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  float depth = -(viewMatrix * vec4(vWorld, 1.0)).z;
  gl_FragColor = vec4(normalize(vNormal) * 0.5 + 0.5, depth);
}`;

const fragment = /* glsl */ `
uniform sampler2D uEnvironment, uBackface, uInterior;
uniform sampler2D uMediaA, uMediaB;
uniform mat4 uProjectionMatrix;
uniform vec2 uResolution;
uniform vec3 uSphereCenter;
uniform float uSphereRadius;
uniform float uIOR, uDepth, uCapture, uInteriorWeight, uGain, uDispersion, uCrack;
uniform float uMediaWeight, uMediaMix, uMediaDistort, uTime;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vLocal;

vec2 envUV(vec3 d) {
  vec3 n = normalize(d);
  return vec2(atan(n.z, n.x) * 0.159154943 + 0.5, asin(clamp(n.y, -1.0, 1.0)) * 0.318309886 + 0.5);
}

vec3 radiance(vec3 d) {
  vec3 c = texture2D(uEnvironment, envUV(d)).rgb * 0.68;
  return mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), 0.44);
}

float fresnel(float c, float ior) {
  float f = pow((ior - 1.0) / (ior + 1.0), 2.0);
  return f + (1.0 - f) * pow(1.0 - c, 5.0);
}

vec2 projectPoint(vec3 p) {
  vec4 q = uProjectionMatrix * viewMatrix * vec4(p, 1.0);
  return q.xy / q.w * 0.5 + 0.5;
}

vec3 hash3(vec3 p) {
  p = vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6))
  );
  return fract(sin(p) * 43758.5453123);
}

// Returns vec4(cellNormal.xyz, distanceToFracturePlane)
vec4 voronoiCleavage(vec3 x) {
  vec3 n = floor(x);
  vec3 f = fract(x);
  float d1 = 8.0, d2 = 8.0;
  vec3 r1 = vec3(0.0), r2 = vec3(1.0);
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 o = hash3(n + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; r2 = r1; d1 = d; r1 = r; }
    else if (d < d2) { d2 = d; r2 = r; }
  }
  vec3 planeDir = normalize(r2 - r1 + vec3(1e-5));
  float edgeDist = dot(0.5 * (r1 + r2), planeDir);
  return vec4(planeDir, edgeDist);
}

vec3 sampleSphericalMedia(vec3 entryWorld, vec3 glassRay, float dispShift) {
  vec3 rel = entryWorld - uSphereCenter;
  float innerR = uSphereRadius * (0.76 - 0.10 * uMediaDistort);
  float b = dot(rel, glassRay);
  float disc = b * b - dot(rel, rel) + innerR * innerR;
  vec3 hit = disc > 0.0
    ? rel + glassRay * (-b + sqrt(disc))
    : normalize(rel - glassRay * b + vec3(1e-5)) * innerR;
  vec3 dir = normalize(hit);

  vec3 viewAxis = normalize(cameraPosition - uSphereCenter);
  vec3 up = normalize(vec3(0.0, 1.0, 0.0) - viewAxis * viewAxis.y);
  vec3 right = normalize(cross(up, viewAxis));

  float cosine = clamp(dot(dir, viewAxis), -1.0, 1.0);
  float radial = acos(cosine) / 3.14159265;
  vec2 planeDir = normalize(vec2(dot(dir, right), dot(dir, up)) + vec2(1e-5));
  float edge = smoothstep(0.28, 0.95, radial);
  float curvedR = pow(max(radial, 1e-4), mix(1.0, 0.72, edge));

  // Optical caustic swirl & focal magnification during sphere-to-sphere swap
  float swirl = uMediaDistort * 0.55 * (1.0 - edge * 0.5);
  mat2 rot = mat2(cos(swirl), -sin(swirl), sin(swirl), cos(swirl));
  float zoom = 1.35 - 0.22 * uMediaDistort + 0.14 * sin(radial * 8.0 - uTime * 2.2) * uMediaDistort;
  vec2 uvBase = 0.5 + (rot * planeDir) * curvedR * zoom + planeDir * dispShift;
  vec2 uvA = clamp(uvBase, vec2(0.01), vec2(0.99));
  vec2 uvB = clamp(0.5 + (uvBase - 0.5) * (1.0 + 0.18 * (1.0 - uMediaMix) * uMediaDistort), vec2(0.01), vec2(0.99));

  vec3 colA = texture2D(uMediaA, uvA).rgb;
  vec3 colB = texture2D(uMediaB, uvB).rgb;
  vec3 media = mix(colA, colB, smoothstep(0.10, 0.90, uMediaMix));
  float vignette = 1.0 - smoothstep(0.45, 0.98, radial) * 0.42;
  return media * vignette;
}

vec3 traceExitChannel(vec3 I, vec3 N, vec3 exitNormal, float ior) {
  vec3 entry = refract(I, N, 1.0 / ior);
  vec3 outRay = refract(entry, -exitNormal, ior);
  if (length(outRay) < 0.001) outRay = reflect(entry, -exitNormal);
  if (uInteriorWeight > 0.5) outRay = normalize(mix(I, outRay, 0.3));
  return radiance(outRay);
}

void main() {
  vec3 I = normalize(vWorld - cameraPosition);
  vec3 N = normalize(vNormal);
  if (dot(N, I) > 0.0) N = -N;

  // Internal optical cleavage stress lines (before physical shatter)
  float crackGlint = 0.0;
  if (uCrack > 0.004) {
    vec4 vc = voronoiCleavage(vLocal * 3.6);
    float distFromOrigin = length(vLocal) / 1.15;
    float waveFront = smoothstep(distFromOrigin - 0.18, distFromOrigin + 0.04, uCrack * 1.28);
    float seam = (1.0 - smoothstep(0.003, 0.032, vc.w)) * waveFront;
    N = normalize(N + vc.xyz * seam * 0.34);
    crackGlint = seam * (0.45 + 0.55 * pow(1.0 - clamp(dot(-I, N), 0.0, 1.0), 2.0));
  }

  float cosine = clamp(dot(-I, N), 0.0, 1.0);
  float F = fresnel(cosine, uIOR);
  vec3 entry = refract(I, N, 1.0 / uIOR);

  vec2 uv = gl_FragCoord.xy / uResolution;
  vec4 back = texture2D(uBackface, uv);
  float frontDepth = -(viewMatrix * vec4(vWorld, 1.0)).z;
  float depth = uDepth;
  if (uCapture > 0.5 && back.a > frontDepth + 0.0003) {
    depth = clamp(back.a - frontDepth, 0.014, 1.85);
  }

  vec3 viewRay = mat3(viewMatrix) * entry;
  vec3 exitPoint = vWorld + entry * depth / max(0.3, abs(viewRay.z));
  vec2 exitUV = clamp(projectPoint(exitPoint), vec2(0.001), vec2(0.999));
  vec4 exitBack = texture2D(uBackface, exitUV);

  vec3 exitNormal = normalize(N - entry * 2.0 * dot(N, entry));
  if (uCapture > 0.5 && exitBack.a > frontDepth + 0.0003) {
    exitNormal = normalize(mix(exitNormal, normalize(exitBack.rgb * 2.0 - 1.0), smoothstep(0.025, 0.14, depth)));
  }

  vec3 reflected = radiance(reflect(I, N)) * F;

  // Subtle physical chromatic dispersion across R/G/B exit rays
  float disp = uDispersion * (0.4 + 0.6 * (1.0 - cosine));
  vec3 transmitted;
  if (disp > 0.0005) {
    transmitted = vec3(
      traceExitChannel(I, N, exitNormal, uIOR - disp).r,
      traceExitChannel(I, N, exitNormal, uIOR).g,
      traceExitChannel(I, N, exitNormal, uIOR + disp).b
    ) * (1.0 - F);
  } else {
    transmitted = traceExitChannel(I, N, exitNormal, uIOR) * (1.0 - F);
  }

  vec3 internal = reflect(entry, -exitNormal);
  float exitF = fresnel(clamp(dot(entry, exitNormal), 0.0, 1.0), uIOR);
  vec3 secondary = radiance(reflect(internal, N)) * (0.038 + exitF * 0.13);
  vec3 color = reflected + transmitted * 0.76 + secondary;

  // Refracted spherical media inside the glass sphere (sections 06-08)
  if (uMediaWeight > 0.005) {
    float cShift = (0.008 + 0.024 * uMediaDistort) * (1.0 - cosine * 0.6);
    vec3 mCol = vec3(
      sampleSphericalMedia(vWorld, entry, -cShift).r,
      sampleSphericalMedia(vWorld, entry, 0.0).g,
      sampleSphericalMedia(vWorld, entry, cShift).b
    );
    vec3 refractedMedia = mCol * (1.0 - F) * 0.96;
    color = mix(color, reflected * 1.08 + secondary * 0.65 + refractedMedia, uMediaWeight);
  }

  if (uInteriorWeight > 0.01) {
    vec3 hollowShell = reflected + min(secondary * 0.18, vec3(0.035)) + vec3(0.008, 0.01, 0.014);
    vec2 shift = (exitUV - uv) * 0.12;
    vec3 inside = texture2D(uInterior, clamp(uv + shift, vec2(0.001), vec2(0.999))).rgb;
    vec3 bulbCol = hollowShell + inside * (1.0 - F) * 0.94;
    color = mix(color, bulbCol, uInteriorWeight);
  }

  // Internal cleavage Fresnel highlight
  color += radiance(reflect(I, exitNormal)) * crackGlint * 0.85 + vec3(0.75, 0.88, 1.0) * crackGlint * 0.18;

  color *= uGain;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface OpticalMaterialOptions {
  depth?: number;
  capture?: boolean;
  interior?: boolean;
  ior?: number;
  dispersion?: number;
  gain?: number;
}

/**
 * Unified dark-studio optical glass pipeline supporting arbitrary GLB meshes,
 * GPU morph targets, multi-shard backface capture, internal stress fractures,
 * and ray-refracted spherical media projection.
 */
export class OpticalModelPass {
  readonly backface = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
  readonly interior = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter });
  readonly materials: ShaderMaterial[] = [];
  #backMaterial = new ShaderMaterial({
    side: BackSide,
    vertexShader: vertex,
    fragmentShader: backFragment,
  });
  #resolution = new Vector2(1, 1);
  #projection = new Matrix4();
  #emptyTex = (() => {
    const t = new ThreeDataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, RGBAFormat);
    t.needsUpdate = true;
    return t;
  })();
  #targets = new Set<Mesh>();
  #bulb?: Group;

  constructor(readonly environment: DataTexture) {}

  material(depth: number, body = false, interior = false, dispersion = 0.014): ShaderMaterial {
    const material = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uEnvironment: { value: this.environment },
        uBackface: { value: this.backface.texture },
        uInterior: { value: this.interior.texture },
        uMediaA: { value: this.#emptyTex },
        uMediaB: { value: this.#emptyTex },
        uProjectionMatrix: { value: this.#projection },
        uResolution: { value: this.#resolution },
        uSphereCenter: { value: new Vector3() },
        uSphereRadius: { value: 1.21 },
        uIOR: { value: 1.48 },
        uDepth: { value: depth },
        uCapture: { value: Number(body) },
        uInteriorWeight: { value: Number(interior) },
        uGain: { value: 1.0 },
        uDispersion: { value: dispersion },
        uCrack: { value: 0.0 },
        uMediaWeight: { value: 0.0 },
        uMediaMix: { value: 0.0 },
        uMediaDistort: { value: 0.0 },
        uTime: { value: 0.0 },
      },
    });
    this.materials.push(material);
    return material;
  }

  setTarget(body: Mesh | Object3D | Object3D[] | undefined, bulb?: Group) {
    this.#targets.clear();
    const addObj = (root?: Object3D) => {
      if (!root) return;
      root.traverse((node) => {
        if (node instanceof Mesh && node.visible) {
          const n = node.name.toLowerCase();
          if (!/tungsten|nickel|molybdenum|studio/.test(n)) {
            this.#targets.add(node);
          }
        }
      });
    };
    if (Array.isArray(body)) body.forEach(addObj);
    else addObj(body);
    this.#bulb = bulb;
  }

  setMediaUniforms(
    mat: ShaderMaterial,
    texA: Texture,
    texB: Texture,
    weight: number,
    mixVal: number,
    distort: number,
    center: Vector3,
    radius: number,
    timeSec: number,
  ) {
    mat.uniforms.uMediaA.value = texA;
    mat.uniforms.uMediaB.value = texB;
    mat.uniforms.uMediaWeight.value = weight;
    mat.uniforms.uMediaMix.value = mixVal;
    mat.uniforms.uMediaDistort.value = distort;
    (mat.uniforms.uSphereCenter.value as Vector3).copy(center);
    mat.uniforms.uSphereRadius.value = radius;
    mat.uniforms.uTime.value = timeSec;
  }

  resize(width: number, height: number) {
    this.#resolution.set(width, height);
    this.backface.setSize(width, height);
    this.interior.setSize(width, height);
  }

  capture(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.#projection.copy(camera.projectionMatrix);
    if (this.#targets.size === 0) return;
    const target = renderer.getRenderTarget();
    const saved: Array<[Mesh, boolean]> = [];
    const clearAlpha = renderer.getClearAlpha();
    const background = scene.background;
    const override = scene.overrideMaterial;
    try {
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          saved.push([o, o.visible]);
          o.visible = o.visible && this.#targets.has(o);
        }
      });
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.backface);
      scene.overrideMaterial = this.#backMaterial;
      renderer.clear();
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      if (this.#bulb) {
        saved.forEach(([o, visible]) => {
          o.visible = visible && !this.#targets.has(o);
        });
        this.materials.forEach((m) => { m.uniforms.uInterior.value = this.backface.texture; });
        renderer.setRenderTarget(this.interior);
        renderer.clear();
        renderer.render(scene, camera);
        this.materials.forEach((m) => { m.uniforms.uInterior.value = this.interior.texture; });
      }
    } finally {
      saved.forEach(([o, visible]) => { o.visible = visible; });
      scene.background = background;
      scene.overrideMaterial = override;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x030406, clearAlpha);
    }
  }

  dispose() {
    this.#emptyTex.dispose();
    this.backface.dispose();
    this.interior.dispose();
    this.#backMaterial.dispose();
    this.materials.forEach((m) => m.dispose());
  }
}
