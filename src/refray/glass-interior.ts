import { Vector2, Vector4, type Texture, type WebGLRenderer } from 'three';
import type { LensBounds } from './hero-lens';
import type { ScreenFrame } from './reel-screen';

/** Cover-crop the reel to the projected glass silhouette. */
export class GlassInterior {
  readonly uniforms = {
    uReel: { value: null as Texture | null },
    uReelOpacity: { value: 0 },
    uCrop: { value: new Vector2() },
    uViewport: { value: new Vector2() },
    uLens: { value: new Vector4() },
    uScreen: { value: new Vector4() },
    uBevel: { value: new Vector2() },
  };

  update(renderer: WebGLRenderer, bounds: LensBounds,
    width: number, height: number, media?: { texture: Texture; aspect: number; opacity: number }, frame?: ScreenFrame) {
    const u = this.uniforms;
    u.uReelOpacity.value = media?.opacity ?? 0;
    u.uReel.value = media?.texture ?? null;
    if (!media && !frame) return;
    renderer.getDrawingBufferSize(u.uViewport.value);
    u.uLens.value.set(bounds.x / width, 1 - bounds.y / height, bounds.rx / width, bounds.ry / height);
    if (frame) {
      u.uScreen.value.set(frame.x / width, 1 - frame.y / height, frame.width / width / 2, frame.height / height / 2);
      u.uBevel.value.set(frame.corner * u.uViewport.value.y / height, frame.expansion);
    }
    const ratio = (frame ? frame.width / frame.height : bounds.rx / bounds.ry) / (media?.aspect ?? 1);
    u.uCrop.value.set(Math.min(ratio, 1), Math.min(1 / ratio, 1));
  }
}

export const interiorUniforms = `
  uniform sampler2D uReel;
  uniform float uReelOpacity;
  uniform vec2 uCrop, uViewport;
  uniform vec4 uLens;
  #ifdef REEL_SCREEN
    uniform vec4 uScreen;
    uniform vec2 uBevel;
    varying vec3 vCenter;
    varying vec2 vRayScale;
  #endif
`;

// Evaluate the opening lens in pixels so the glass bevel keeps its physical
// width on every edge. At the handoff the rays hit the original sphere.
export const screenSurface = `
  float opening = uBevel.y;
  vec2 screenUV = gl_FragCoord.xy / uViewport;
  vec2 local = (screenUV - uScreen.xy) / uScreen.zw;
  vec2 halfSize = uScreen.zw * uViewport;
  float roundness = uBevel.x;
  vec2 q = abs(local * halfSize) - halfSize + roundness;
  vec2 outside = max(q, 0.);
  float inset = roundness - length(outside) - min(max(q.x,q.y),0.);
  float shortSide = min(halfSize.x, halfSize.y);
  inset = mix((1. - length(local)) * shortSide, inset, smoothstep(0., .3, opening));
  if (inset < -.6) discard;
  float bevel = mix(shortSide, min(12., halfSize.y * .04), opening);
  // Once open, only the narrow rim needs the studio reflections.
  if (opening >= 1. && inset > bevel) {
    gl_FragColor = vec4(texture2D(uReel, .5 + .5 * local).rgb, 1.);
    return;
  }
  // Carry the sphere's normals with the stretching rim, even when the
  // centre travels horizontally from the project grid to the viewport.
  vec2 disk = local / max(.0001, length(local)) * clamp(1. - inset / shortSide, 0., .9999);
  vec2 sourceUV = uLens.xy + disk * uLens.zw;
  vec3 ray = normalize(vec3((sourceUV * 2. - 1.) * vRayScale, -1.));
  vec3 closest = ray * dot(ray, vCenter) - vCenter;
  vec3 sphereN = normalize(closest - ray * sqrt(max(0., worldRadius * worldRadius - dot(closest,closest))));
  vec2 slope = sign(local) * outside / max(.001, length(outside));
  float bend = clamp(1. - inset / bevel, 0., 1.);
  vec3 bevelN = vec3(slope * bend, sqrt(1. - bend * bend));
  float flatten = smoothstep(0., .56, opening);
  vec3 N = normalize(mix(sphereN, bevelN, flatten));
  vec3 V = normalize(mix(-ray, vec3(0.,0.,1.), flatten));
`;

export const screenComposite = `
  float flatness = smoothstep(.02, 1., opening);
  float glassBand = 1. - smoothstep(.25, 1., inset / bevel);
  vec3 rimLight = mix(vec3(.40,.58,1.),vec3(1.,.72,.52),smoothstep(-.8,.8,local.x * local.y));
  float gleam = .48 + .32 * sin(4. * local.x + 2. * local.y + uSurface.x);
  gl_FragColor.rgb += rimLight * gleam * glassBand * flatness;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, content, flatness * (1. - glassBand));
  gl_FragColor.a = mix(gl_FragColor.a, 1., flatness);
  gl_FragColor *= smoothstep(-.55,.55,inset);
`;

// Composite the reel in display space after the glass tone map.
export const interiorComposite = `
  if (uReelOpacity > 0.0) {
    vec2 screen = gl_FragCoord.xy / uViewport;
    vec2 lens = (screen - uLens.xy) / uLens.zw;
    #ifdef REEL_SCREEN
      lens = local;
    #endif
    float r2 = dot(lens, lens);
    float transmissionWeight = 1.0 - smoothstep(0.52, 1.0, edge);
    vec2 uv = 0.5 + 0.5 * lens * uCrop * (0.90 + 0.10 * r2);
    #ifdef REEL_SCREEN
      uv = mix(uv, 0.5 + 0.5 * lens * uCrop, opening);
    #endif
    vec3 content = texture2D(uReel, clamp(uv, 0., 1.)).rgb;
    // Roll off bright footage behind the player copy without
    // dimming the specular highlights on the outside of the glass.
    float luma = dot(content, vec3(0.213, 0.715, 0.072));
    vec3 shaded = content * (1.0 - 0.40 * smoothstep(0.31, 0.92, luma));
    float coverage = uReelOpacity * (0.8 - 0.26 * smoothstep(0.23, 1., r2));
    coverage *= transmissionWeight;
    vec3 reflection = gl_FragColor.rgb;
    gl_FragColor.rgb += shaded * coverage * (1.0 - reflection);
    gl_FragColor.a = mix(gl_FragColor.a, 1.0, coverage);
    #ifdef REEL_SCREEN
      ${screenComposite}
    #endif
  }
`;
