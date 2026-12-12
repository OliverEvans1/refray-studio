import { Vector2, Vector4, type Texture, type WebGLRenderer } from 'three';
import type { LensBounds } from './hero-lens';

/** Cover-crop the reel to the projected glass silhouette. */
export class GlassInterior {
  readonly uniforms = {
    uReel: { value: null as Texture | null },
    uReelOpacity: { value: 0 },
    uCrop: { value: new Vector2() },
    uViewport: { value: new Vector2() },
    uLens: { value: new Vector4() },
  };

  update(renderer: WebGLRenderer, bounds: LensBounds,
    width: number, height: number, media?: { texture: Texture; aspect: number; opacity: number }) {
    const u = this.uniforms;
    u.uReelOpacity.value = media?.opacity ?? 0;
    u.uReel.value = media?.texture ?? null;
    if (!media) return;
    renderer.getDrawingBufferSize(u.uViewport.value);
    u.uLens.value.set(bounds.x / width, 1 - bounds.y / height, bounds.rx / width, bounds.ry / height);
    const ratio = (bounds.rx / bounds.ry) / media.aspect;
    u.uCrop.value.set(Math.min(ratio, 1), Math.min(1 / ratio, 1));
  }
}

export const interiorUniforms = `
  uniform sampler2D uReel;
  uniform float uReelOpacity;
  uniform vec2 uCrop, uViewport;
  uniform vec4 uLens;
`;

// Composite the reel in display space after the glass tone map.
export const interiorComposite = `
  if (uReelOpacity > 0.0) {
    vec2 screen = gl_FragCoord.xy / uViewport;
    vec2 lens = (screen - uLens.xy) / uLens.zw;
    float r2 = dot(lens, lens);
    float transmissionWeight = 1.0 - smoothstep(0.52, 1.0, edge);
    vec2 uv = 0.5 + 0.5 * lens * uCrop * (0.90 + 0.10 * r2);
    vec3 content = texture2D(uReel, clamp(uv, 0., 1.)).rgb;
    // Roll off bright footage behind the player copy without
    // dimming the specular highlights on the outside of the glass.
    float luma = dot(content, vec3(0.213, 0.715, 0.072));
    content *= 1.0 - 0.40 * smoothstep(0.31, 0.92, luma);
    float coverage = uReelOpacity * (0.8 - 0.26 * smoothstep(0.23, 1., r2));
    coverage *= transmissionWeight;
    vec3 reflection = gl_FragColor.rgb;
    gl_FragColor.rgb += content * coverage * (1.0 - reflection);
    gl_FragColor.a = mix(gl_FragColor.a, 1.0, coverage);
  }
`;
