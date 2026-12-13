import { floorLight } from './floor-light';
import { MathUtils, Mesh, PlaneGeometry, type Quaternion, type Scene, ShaderMaterial, Vector3, Vector4 } from 'three';

const STUDIO_KEY = new Vector3(2.85, 3.65, -0.64);
const STUDIO_FILL = new Vector3(-2.45, 3.4, -0.46);

/** A matte floor lit by stationary softboxes with a moving spherical occluder. */
export class StudioFloor {
  readonly #uniforms = {
    uSphere: { value: new Vector3() },
    uFloorOrigin: { value: new Vector3() },
    uRadius: { value: 1 },
    uKey: { value: STUDIO_KEY },
    uFill: { value: STUDIO_FILL },
    uShellAxis: { value: new Vector3() },
    uClearance: { value: 0 },
    uVisibility: { value: 0 },
    uFloorShot: { value: new Vector4() },
    uGrounded: { value: 0 },
  };
  readonly mesh = new Mesh(new PlaneGeometry(52, 46), new ShaderMaterial({
    uniforms: this.#uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec3 vFloor;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vFloor = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uSphere, uFloorOrigin, uKey, uFill, uShellAxis;
      uniform float uRadius, uClearance, uVisibility, uGrounded;
      varying vec3 vFloor;

      float gaussian(vec2 p) { return exp(-dot(p, p)); }

      ${floorLight}

      // Approximate a fold caustic from a long strip light. A weak optical
      // asymmetry in the shell steers the focal line when the glass turns.
      vec3 stripCaustic(vec3 light, float side, vec3 tint) {
        float gap = uClearance / uRadius;
        vec2 incident = (uSphere.xz - light.xz) / (light.y - uSphere.y);
        vec2 q = (vFloor.xz - uSphere.xz) / uRadius - incident * (0.08 + gap);
        float axis = uShellAxis.x * side + 0.6 * uShellAxis.y;
        float x = q.x - side * (side < 0.0 ? 0.18 : 0.48) - 0.30 * axis;
        float ridge = 0.22 + 0.23 * x * x - side * x * 0.25 + side * 0.03
          + axis * (0.12 + 0.19 * x) + gap * 0.55;
        float d = q.y - ridge;
        float spread = 0.022 + 0.50 * gap + 0.013 * abs(x);
        float width = max(spread, fwidth(d));
        float envelope = exp(-x * x / 0.21) / (1.0 + gap * 5.0);
        float halo = exp(-pow(abs(d) / (width * 4.5), 2.0));
        vec3 distanceRGB = (vec3(d) + side * vec3(-0.005, 0.0, 0.006)) / width;
        vec3 crest = exp(-distanceRGB * distanceRGB);
        float glint = exp(-pow(abs(x - axis * 0.55) / 0.22, 2.0));
        float split = d - 0.28 * x * x + 0.14 * side * x;
        float branch = exp(-pow(abs(split) / (width * 1.65), 2.0));
        return envelope * (tint * (halo * 0.24 + branch * 0.24)
            + mix(tint, vec3(1.0), glint * 0.40) * crest * (0.22 + 0.94 * glint));
      }

      // Fraction of a softbox obscured by the sphere as seen from this floor point.
      float occlusion(vec3 light, float size) {
        vec3 toSphere = uSphere - vFloor;
        vec3 toLight = light - vFloor;
        float distanceToLight = length(toLight);
        vec3 direction = toLight / distanceToLight;
        float along = dot(toSphere, direction);
        if (along <= 0.0 || along >= distanceToLight) return 0.0;
        float distanceToAxis = length(toSphere - direction * along);
        float spread = max(0.06, size * along / distanceToLight);
        return 1.0 - smoothstep(uRadius - spread, uRadius + spread, distanceToAxis);
      }

      // Shape the focused light along the continuation of each softbox ray.
      float caustic(vec3 light, float direction) {
        float height = uSphere.y - vFloor.y;
        vec3 ray = uSphere - light;
        vec2 axis = normalize(ray.xz);
        vec2 across = vec2(-axis.y, axis.x);
        vec2 base = uSphere.xz + ray.xz * height / max(-ray.y, 0.1);
        vec2 delta = (vFloor.xz - base) / uRadius;
        float x = dot(delta, across);
        float z = dot(delta, axis);
        float fold = z - (0.08 + 0.18 * x * x + direction * x * 0.22);
        float blur = 0.095 + uClearance / uRadius * 1.55;
        float focus = exp(-fold * fold / (blur * blur) - x * x * 0.82);
        return focus / (1.0 + uClearance / uRadius * 6.0);
      }

      void main() {
        vec2 p = vFloor.xz;
        float pool = gaussian((p - vec2(0.45, 0.33)) / vec2(2.05, 0.78));
        float contactWidth = uRadius * 0.50 + uClearance * 1.75;
        float contact = gaussian((p - uSphere.xz) / vec2(contactWidth, contactWidth * 1.06));
        contact /= 1.0 + uClearance / uRadius * 14.0;

        float warmPool = gaussian((p - vec2(-0.49, 0.45)) / vec2(1.53, 0.64));
        float coolPool = gaussian((p - vec2(1.43, 0.38)) / vec2(1.45, 0.60));
        vec3 warm = vec3(0.084, 0.067, 0.055);
        vec3 cool = vec3(0.046, 0.061, 0.087);
        vec3 lit = warm * warmPool * (1.0 - 0.70 * occlusion(uKey, 1.30))
          + cool * coolPool * (1.0 - 0.65 * occlusion(uFill, 1.54));
        float bounce = gaussian((p - vec2(0.35, 0.68)) / vec2(1.02, 0.36));
        lit += vec3(0.070, 0.060, 0.052) * bounce * (1.0 - 0.39 * occlusion(uKey, 1.55));
        vec3 focused = warm * caustic(uKey, 1.0) * 1.15 + cool * caustic(uFill, -1.0) * 1.24;
        vec3 irradiance = lit * (1.0 - 0.96 * contact) + focused * (1.0 - 0.86 * contact);
        irradiance += stripCaustic(uKey, -1.0, vec3(0.94, 0.63, 0.38))
          + stripCaustic(uFill, 1.0, vec3(0.47, 0.65, 0.91));

        // The softboxes stay in the studio. Only the occluder and its shadow move.
        if (uGrounded > 0.0) {
          vec2 q = (p - uSphere.xz) / uRadius;
          vec2 studio = (p - uFloorOrigin.xz) / uRadius;
          float falloff = gaussian((studio - vec2(0., 0.16)) / vec2(1.65, 0.86));
          float occluded = 0.55 * occlusion(uKey, 1.16) + 0.45 * occlusion(uFill, 1.36);
          vec3 surround = mix(vec3(0.081, 0.064, 0.052), vec3(0.041, 0.064, 0.097),
                              smoothstep(-1.25, 1.05, studio.x));
          vec3 ground = surround * (1.0 - 0.68 * occluded) * falloff;
          ground += 0.54 * focused + 0.24 * (
            stripCaustic(uKey, -1.0, vec3(0.88, 0.56, 0.33)) +
            stripCaustic(uFill, 1.0, vec3(0.45, 0.65, 0.93)));
          // Lift softens the contact shadow without shifting the studio ribbon.
          float lift = uClearance / uRadius * uFloorShot.x;
          float umbra = gaussian(q / (vec2(0.58, 0.38) + lift * .7)) / (1. + 4. * lift);
          ground *= (1.0 - 0.96 * umbra) * (1.0 - 0.7 * contact);
          irradiance = mix(irradiance, ground, uGrounded);
          pool = mix(pool, falloff, uGrounded);
          vec4 caustics = floorRadiance(p);
          irradiance += caustics.rgb;
          pool = max(pool, caustics.a);
        }
        gl_FragColor = vec4(irradiance, pool * uVisibility);
        #include <colorspace_fragment>
      }
    `,
  }));

  constructor(scene: Scene) {
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.visible = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);
  }

  update(sphere: Vector3, radius: number, floor: number, progress: number, orientation: Quaternion, width: number, height: number, phase: number, studioOrigin: Vector3) {
    const heroShadow = 1 - MathUtils.smoothstep(progress, 0.03, 0.83);
    // Keep the approved Hero shadow's original scroll range. The same stationary
    // floor expands into the wide Pricing view and fades only as the camera hands off.
    const growthCaustics = MathUtils.smoothstep(progress, 4.36, 4.74)
      * (1 - MathUtils.smoothstep(progress, 6.78, 7));
    const mobilePricingGain = width < 700 ? 1 - 0.25 * MathUtils.smoothstep(progress, 5.48, 5.82) : 1;
    const visibility = Math.max(heroShadow, growthCaustics * mobilePricingGain);
    this.#uniforms.uFloorShot.value.set(
      MathUtils.smoothstep(progress, 5.02, 5.94), phase,
      MathUtils.smoothstep(progress, 4.72, 5.14) * (1 - MathUtils.smoothstep(progress, 6.12, 6.6)),
      MathUtils.clamp(width / height / 1.76, 0.46, 1.35),
    );
    this.mesh.visible = visibility > 0;
    this.#uniforms.uVisibility.value = visibility;
    this.#uniforms.uGrounded.value = progress > 4 ? 1 : 0;
    this.#uniforms.uSphere.value.copy(sphere);
    this.#uniforms.uFloorOrigin.value.copy(sphere).lerp(studioOrigin, this.#uniforms.uFloorShot.value.x);
    this.#uniforms.uShellAxis.value.set(0, 0, 1).applyQuaternion(orientation);
    this.#uniforms.uRadius.value = radius;
    this.#uniforms.uClearance.value = Math.max(0, sphere.y - radius - floor);
    this.mesh.position.y = floor;
    this.mesh.position.x = progress > 4 ? this.#uniforms.uFloorOrigin.value.x : 0;
  }

  get opacity() { return this.#uniforms.uVisibility.value; }
  get clearance() { return this.#uniforms.uClearance.value; }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
