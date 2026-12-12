import {
  type Camera, MathUtils, type MeshPhysicalMaterial, Mesh, PlaneGeometry, type Scene,
  ShaderChunk, Vector3, Vector4,
} from 'three';

// Business Intelligence rests at 1. Both sides sample the same path,
// including the per-drop delay and the width of the liquid bridges.
export function fusionPhase(progress: number) {
  return 1 + Math.abs(progress - 1);
}

// Trace a single surface while the drops split or rejoin. The analytic gradient shares
// the same blend weights as the distance, including at a three-way junction.
const field = `
  uniform vec4 uDrops[7];
  uniform vec2 uRayScale;
  uniform float uNeck;
  varying vec2 vClip;

  float unionDistance(vec3 p) {
    float d = length(p - uDrops[0].xyz) - uDrops[0].w;
    for (int i = 1; i < 7; i++) {
      vec4 b = uDrops[i];
      if (b.w <= 0.) continue;
      float r = length(p - b.xyz) - b.w;
      float k = min(uNeck, .88 * b.w);
      float h = clamp(.5 + .5 * (d - r) / k, 0., 1.);
      d = mix(d, r, h) - k * h * (1. - h);
    }
    return d;
  }

  vec3 unionNormal(vec3 p) {
    vec3 n = normalize(p - uDrops[0].xyz);
    float d = length(p - uDrops[0].xyz) - uDrops[0].w;
    for (int i = 1; i < 7; i++) {
      vec4 b = uDrops[i];
      if (b.w <= 0.) continue;
      vec3 delta = p - b.xyz;
      float r = length(delta) - b.w;
      float k = min(uNeck, .88 * b.w);
      float h = clamp(.5 + .5 * (d - r) / k, 0., 1.);
      d = mix(d, r, h) - k * h * (1. - h);
      n = mix(n, normalize(delta), h);
    }
    return normalize(n);
  }

  vec3 traceSurface(vec3 ray) {
    // Limit expensive tracing to rays intersecting an inflated bounding sphere.
    float nearT = 1.e4;
    float farT = 0.;
    for (int i = 0; i < 7; i++) {
      vec4 b = uDrops[i];
      if (b.w <= 0.) continue;
      float reach = b.w + .55 * uNeck;
      float t = dot(ray, b.xyz);
      vec3 perp = b.xyz - t * ray;
      float disc = reach * reach - dot(perp, perp);
      if (disc < 0.) continue;
      float span = sqrt(disc);
      nearT = min(nearT, t - span);
      farT = max(farT, t + span);
    }
    if (nearT > farT) discard;
    float t = nearT;
    for (int i = 0; i < 48; i++) {
      float d = unionDistance(ray * t);
      if (d < .00024) return ray * t;
      t += d;
      if (t > farT) break;
    }
    discard;
    return vec3(0.);
  }
`;

export class GlassFusion {
  readonly #drops = Array.from({ length: 7 }, () => new Vector4());
  readonly #rayScale = { x: 1, y: 1 };
  readonly #neck = { value: 0 };
  readonly #point = new Vector3();
  readonly #mesh: Mesh<PlaneGeometry, MeshPhysicalMaterial>;

  constructor(scene: Scene, glass: MeshPhysicalMaterial) {
    const material = glass.clone();
    material.onBeforeCompile = (shader, renderer) => {
      // Share the actual HDR environment, dispersion, exposure and rim lighting.
      glass.onBeforeCompile(shader, renderer);
      shader.uniforms.uDrops = { value: this.#drops };
      shader.uniforms.uRayScale = { value: this.#rayScale };
      shader.uniforms.uNeck = this.#neck;
      shader.vertexShader = `
        varying vec2 vClip;
        varying vec3 vViewPosition;
        varying vec3 vWorldPosition;
        varying vec3 vNormal;
        void main() {
          vClip = position.xy;
          vViewPosition = vec3(0.,0.,1.);
          vWorldPosition = vec3(0.);
          vNormal = vViewPosition;
          gl_Position = vec4(position.xy, 0., 1.);
        }`;
      shader.fragmentShader = field + shader.fragmentShader
        .replace('#include <normal_fragment_begin>', `
          vec3 pointVS = traceSurface(normalize(vec3(vClip * uRayScale, -1.)));
          vec3 normal = unionNormal(pointVS);
          vec3 nonPerturbedNormal = normal;
          float faceDirection = 1.;
          float incidence = abs(dot(normal, normalize(pointVS)));
          float silhouette = smoothstep(.0, max(.045, .93 * fwidth(incidence)), incidence);
        `)
        .replace('#include <lights_fragment_begin>',
          ShaderChunk.lights_fragment_begin.replaceAll('vViewPosition', '(-pointVS)'))
        .replace('#include <transmission_fragment>',
          ShaderChunk.transmission_fragment.replace('vWorldPosition',
            '(cameraPosition + transpose(mat3(viewMatrix)) * pointVS)'))
        .replace('#include <dithering_fragment>', 'gl_FragColor *= silhouette;');
    };
    this.#mesh = new Mesh(new PlaneGeometry(2, 2), material);
    this.#mesh.visible = false;
    this.#mesh.frustumCulled = false;
    scene.add(this.#mesh);
  }

  get active() { return this.#mesh.visible; }

  update(phase: number, camera: Camera, center: Vector3, radius: number, nodes: readonly { mesh: Mesh }[]) {
    this.#mesh.visible = phase >= 1.19 && phase < 1.742;
    if (!this.active) return;
    const projection = camera.projectionMatrix.elements;
    this.#rayScale.x = 1 / projection[0];
    this.#rayScale.y = 1 / projection[5];
    const neckGain = MathUtils.smoothstep(phase, 1.19, 1.31)
      * (1 - MathUtils.smoothstep(phase, 1.64, 1.742));
    this.#neck.value = Math.max(.0001, Math.min(radius * .76, .31) * neckGain);
    this.#setDrop(0, center, radius, camera);
    nodes.forEach(({ mesh }, i) => {
      this.#setDrop(i + 1, mesh.position, mesh.visible ? mesh.scale.x : 0, camera);
      mesh.visible = false;
    });
  }

  #setDrop(i: number, position: Vector3, radius: number, camera: Camera) {
    const p = this.#point.copy(position).applyMatrix4(camera.matrixWorldInverse);
    this.#drops[i].set(p.x, p.y, p.z, radius);
  }

  dispose() {
    this.#mesh.removeFromParent();
    this.#mesh.geometry.dispose();
    this.#mesh.material.dispose();
  }
}
