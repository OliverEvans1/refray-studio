import { MathUtils, Raycaster, Sphere, Vector2, Vector3, type Vector4, type Camera, type Mesh } from 'three';

const { smoothstep } = MathUtils;

/** Use the undeformed optical shell for picking. Feedback from a moving
 * depression would displace its own hit point at the silhouette. */
export class SurfacePointer {
  readonly #caster = new Raycaster();
  readonly #shell = new Sphere();
  readonly #hit = new Vector3();
  readonly #ndc = new Vector2();

  project(pointer: Vector2, width: number, height: number, camera: Camera,
          body: Mesh, position: Vector3, radius: number) {
    if (pointer.x < 0 || pointer.x > width || pointer.y < 0 || pointer.y > height) return null;
    this.#ndc.set(pointer.x / width * 2 - 1, 1 - pointer.y / height * 2);
    this.#caster.setFromCamera(this.#ndc, camera);
    this.#shell.set(position, radius);
    if (!this.#caster.ray.intersectSphere(this.#shell, this.#hit)) return null;
    return body.worldToLocal(this.#hit).normalize();
  }
}

/** x = phase, y = displacement, z = ground constraint, w = optical flow. */
export function surfacePose(out: Vector4, progress: number, seconds: number, reduced: boolean) {
  const section = (a: number, b: number, c: number, d: number) =>
    smoothstep(progress, a, b) * (1 - smoothstep(progress, c, d));
  const settled = section(1.742, 1.97, 3.24, 3.9);
  const orbit = section(2.04, 2.45, 2.56, 3.16);
  const turn = section(3.05, 3.37, 3.47, 3.85);
  const flyby = section(4.09, 4.43, 4.73, 5.1);
  const closeup = section(4.65, 5, 5.12, 5.76);
  const pricing = section(5.43, 5.92, 6.12, 6.64);
  const finale = smoothstep(progress, 6.12, 6.91);
  const distortion = settled * 0.82 + orbit * 0.48 + turn * 0.43
    + flyby * 0.68 + closeup * 0.73 + pricing * 0.43 + finale * 0.48;
  const phase = reduced ? 0.55 : seconds * 0.69 + progress * 1.72;
  return out.set(phase, reduced ? 0 : distortion,
    section(4.45, 4.78, 6.55, 6.93), reduced ? 0 : 0.27 + 0.73 * Math.min(1, distortion));
}

export const liquidVertex = `
  uniform vec4 uSurface;
  uniform vec4 uOpticalCursor;

  // xyz is the analytic gradient of the radial displacement in w.
  // Removing its radial component below gives the surface normal.
  vec4 ripple(vec3 n, vec3 axis, float phase, float gain) {
    float x = dot(n, axis) + phase;
    return gain * vec4(axis * cos(x), sin(x));
  }

  vec4 pressure(vec3 n, vec3 axis, float radius, float gain) {
    float depth = gain * exp((dot(n, axis) - 1.) * radius);
    return vec4(axis * radius * depth, depth);
  }

  vec4 glassOffset(vec3 n) {
    float t = uSurface.x;
    vec4 delta = ripple(n, vec3(3.6, 2.1, 1.2), t, 0.048)
      + ripple(n, vec3(1.4, -3.1, 2.6), -t * 0.79, 0.035)
      + ripple(n, vec3(-4.2, 1.4, 3.7), -t * 1.17, 0.016);
    vec3 fold = normalize(vec3(-0.74 + 0.46 * sin(t), -0.81, 0.43 + 0.27 * cos(t)));
    delta += pressure(n, fold, 10.0, -0.128);
    delta += pressure(n, normalize(vec3(-0.8, 0.33 * cos(t), 0.35)), 17., -0.052);
    vec3 pointer = normalize(uOpticalCursor.xyz);
    delta += uOpticalCursor.w * (pressure(n, pointer, 23., -0.119)
      + pressure(n, pointer, 7., 0.048));
    delta *= uSurface.y;

    // Freeze the lower pole in world space even as the mesh rotates.
    vec3 up = normalize(vec3(modelMatrix[0].y, modelMatrix[1].y, modelMatrix[2].y));
    float h = clamp((dot(n, up) + 0.93) / 0.48, 0., 1.);
    float weight = mix(1., h * h * (3. - 2. * h), uSurface.z);
    delta.xyz = delta.xyz * weight + delta.w * up * (uSurface.z * 6. * h * (1. - h) / 0.48);
    delta.w *= weight;
    return delta;
  }
`;

export const liquidNormal = `#include <beginnormal_vertex>
  vec3 radial = normalize(position);
  vec4 deformation = glassOffset(radial);
  vec3 slope = deformation.xyz - radial * dot(radial, deformation.xyz);
  objectNormal = normalize(objectNormal - slope / (1. + deformation.w));
`;

// Reflected strip lights, coloured by the optical path through the glass.
// Evaluate against the deformed view normal so bands fold at the depressions.
export const prismFunctions = `
  vec3 spectrum(float distanceToLight, float width, float split) {
    vec3 v = (distanceToLight + vec3(-split, 0., split)) / width;
    return exp(-v * v);
  }

  vec3 refrayGlass(vec3 studio, vec3 n, vec3 viewDir, float t, float flow) {
    float facing = clamp(dot(n, viewDir), 0., 1.);
    vec2 p = n.xy - facing * viewDir.xy;
    vec2 a = p * inversesqrt(max(dot(p,p), 0.001));
    float diagonal = a.x * 0.72 + a.y * 0.69;
    float sweep = sin(t * 0.92 + a.x * 2.6 - a.y * 1.9);
    float light = max(studio.r, max(studio.g, studio.b));
    vec3 lilac = vec3(0.65, 0.61, 1.0);
    vec3 azure = vec3(0.33, 0.54, 1.0);
    vec3 honey = vec3(1., 0.61, 0.32);
    vec3 tint = mix(lilac, azure, smoothstep(-0.8, 0.8, a.x - a.y));
    float warmth = smoothstep(0.40, 0.94, abs(diagonal + 0.12 * sweep));
    vec3 key = mix(tint, honey, warmth);
    vec3 color = studio * mix(tint, vec3(1.), 0.34 + 0.34 * light) * (0.34 + 0.19 * light);
    color *= .55 + .45 * smoothstep(.08, .58, 1. - facing);
    float path = 0.44 + 0.19 * a.x * a.y + 0.08 * a.x + 0.12 * flow * sweep;
    float s = facing - path;
    float caustic = pow(abs(a.x * 0.72 - a.y * 0.69), 4.0);
    float focus = 0.18 + 0.82 * caustic;
    float spread = 0.016 + 0.052 * (1. - caustic);
    color += focus * (vec3(0.94, 0.87, 1.0) * spectrum(s, spread, 0.018)
       + tint * spectrum(s, 0.115, 0.033) * 0.39);
    // A broad, oblique inner reflection crosses the near rim as the
    // window bends. The blue and amber edges separate at the fold.
    float fold = facing - (0.54 + 0.102 * sin(a.x * 3.2 + t * .46) - .14 * a.x);
    float under = smoothstep(.18, .86, -a.y + .26 * a.x) * (.14 + .79 * flow);
    color += under * (spectrum(fold, .025, .009) * vec3(1., .82, .88)
      + lilac * spectrum(fold, .134, -.035) * .30 + honey * spectrum(fold - .018, .046, .019) * .31);
    float rim = facing - (0.16 + 0.068 * diagonal + 0.047 * flow * sweep);
    color += (0.28 + 0.65 * warmth) * spectrum(rim, 0.043, -0.023);
    color += key * (0.15 + 0.28 * warmth) * exp(-rim * rim * 32.);
    float glint = pow(abs(diagonal), 8.) * (0.64 + 0.26 * flow * sweep);
    color += glint * (vec3(1.0, 0.91, 0.85) * exp(-rim * rim * 75.)
      + lilac * exp(-s * s * 12.) * 0.31);
    color += lilac * (0.042 + 0.083 * smoothstep(0.3, 0.88, a.y)) * (1. - facing);
    return min(color, vec3(1.));
  }
`;
