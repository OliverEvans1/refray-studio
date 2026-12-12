import { CanvasTexture, Color, CustomBlending, LinearFilter, Mesh, OneFactor, OneMinusDstAlphaFactor, PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector4 } from 'three';

export interface LensBounds {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

const GLYPH_PADDING = 4;
const MAX_TEXTURE_WIDTH = 4096;

/** Project high-resolution glyph coverage through a continuous screen-space lens. */
export class HeroLens {
  readonly #title = document.querySelector<HTMLElement>('#hero .hero-title');
  readonly #hero = document.getElementById('hero');
  readonly #canvas = document.createElement('canvas');
  readonly #context = this.#canvas.getContext('2d');
  readonly #lines: Array<{ element: HTMLElement; baseline: HTMLElement }> = [];
  readonly #uniforms = {
    uGlyphs: { value: null as CanvasTexture | null },
    uViewport: { value: new Vector2() },
    uTitle: { value: new Vector4() },
    uLens: { value: new Vector4() },
    uCrop: { value: new Vector2() },
    uFocus: { value: 0 },
    uOpacity: { value: 1 },
    uInk: { value: new Color('#f2f1ef') },
  };
  readonly mesh = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: this.#uniforms,
    transparent: true,
    // Destination-over preserves the glass highlights already in the framebuffer.
    blending: CustomBlending,
    blendSrc: OneMinusDstAlphaFactor,
    blendDst: OneFactor,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      uniform vec2 uViewport;
      uniform vec4 uTitle, uLens;
      varying vec2 vScreen;
      void main() {
        vec2 padding = uLens.zw * 0.12 + 2.0;
        vScreen = uTitle.xy - padding + vec2(uv.x, 1.0 - uv.y) * (uTitle.zw + 2.0 * padding);
        gl_Position = vec4(vScreen / uViewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uGlyphs;
      uniform vec4 uTitle, uLens;
      uniform vec2 uCrop;
      uniform float uFocus;
      uniform float uOpacity;
      uniform vec3 uInk;
      varying vec2 vScreen;
      void main() {
        if (vScreen.y < uCrop.x || vScreen.y > uCrop.y) discard;
        vec2 radial = (vScreen - uLens.xy) / uLens.zw;
        float r2 = dot(radial, radial);
        float interior = 1.0 - smoothstep(0.34, 1.0, r2);
        // Inverse mapping: sampling closer to the center enlarges the lettering.
        float magnification = 1.0 + (0.075 + 0.063 * uFocus) * interior;
        vec2 bend = radial * uLens.zw * (1.0 / magnification - 1.0);
        vec2 uv = (vScreen + bend - uTitle.xy) / uTitle.zw;
        uv.y = 1.0 - uv.y;
        // Sample the pixel footprint so warped curves stay smooth at DPR 1.
        vec2 dx = dFdx(uv) * 0.25;
        vec2 dy = dFdy(uv) * 0.25;
        float coverage = uOpacity * 0.25 * (
          texture2D(uGlyphs, uv - dx - dy).a + texture2D(uGlyphs, uv + dx - dy).a +
          texture2D(uGlyphs, uv - dx + dy).a + texture2D(uGlyphs, uv + dx + dy).a
        );
        gl_FragColor = vec4(uInk, coverage);
        #include <colorspace_fragment>
        gl_FragColor.rgb *= coverage;
      }
    `,
  }));
  readonly #rasterBounds = new Vector4();
  #rasterKey = '';

  constructor(scene: Scene) {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    scene.add(this.mesh);
    for (const element of this.#title?.querySelectorAll<HTMLElement>(':scope > span') ?? []) {
      const baseline = document.createElement('i');
      baseline.className = 'hero-title-baseline';
      baseline.setAttribute('aria-hidden', 'true');
      element.append(baseline);
      this.#lines.push({ element, baseline });
    }
  }

  #rasterize(rect: DOMRect, style: CSSStyleDeclaration) {
    if (!this.#title || !this.#context || !this.#lines.length) return false;
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    if (!document.fonts.check(font)) return false;
    const horizontalScale = style.transform === 'none' ? 1 : new DOMMatrixReadOnly(style.transform).a;
    const strokeWidth = Number.parseFloat(style.getPropertyValue('-webkit-text-stroke-width')) || 0;
    const scaledStroke = strokeWidth * horizontalScale;
    const text = this.#lines.map(({ element }) => (element.textContent ?? '').toUpperCase());
    const key = [font, style.letterSpacing, style.lineHeight, horizontalScale, strokeWidth, rect.width, rect.height, ...text].join('|');
    if (key === this.#rasterKey) return true;

    const ctx = this.#context;
    ctx.font = font;
    ctx.letterSpacing = style.letterSpacing;
    const lines = this.#lines.map(({ element, baseline }, index) => ({
      text: text[index],
      x: element.getBoundingClientRect().left - rect.left,
      y: baseline.getBoundingClientRect().top - rect.top,
      ink: ctx.measureText(text[index]),
    }));
    // The font can draw outside its CSS line box. Fit the texture to the ink.
    const left = Math.floor(Math.min(...lines.map(({ x, ink }) => x - ink.actualBoundingBoxLeft * horizontalScale))) - scaledStroke / 2 - GLYPH_PADDING;
    const top = Math.floor(Math.min(...lines.map(({ y, ink }) => y - ink.actualBoundingBoxAscent))) - strokeWidth / 2 - GLYPH_PADDING;
    const right = Math.ceil(Math.max(...lines.map(({ x, ink }) => x + ink.actualBoundingBoxRight * horizontalScale))) + scaledStroke / 2 + GLYPH_PADDING;
    const bottom = Math.ceil(Math.max(...lines.map(({ y, ink }) => y + ink.actualBoundingBoxDescent))) + strokeWidth / 2 + GLYPH_PADDING;
    const width = right - left;
    const height = bottom - top;
    const density = Math.min(4, MAX_TEXTURE_WIDTH / width);
    const pixelWidth = Math.min(MAX_TEXTURE_WIDTH, Math.ceil(width * density));
    const pixelHeight = Math.ceil(height * density);
    let texture = this.#uniforms.uGlyphs.value;
    if (!texture || this.#canvas.width !== pixelWidth || this.#canvas.height !== pixelHeight) {
      // WebGL keeps the storage dimensions from the first upload.
      texture?.dispose();
      this.#canvas.width = pixelWidth;
      this.#canvas.height = pixelHeight;
      texture = new CanvasTexture(this.#canvas);
      texture.generateMipmaps = false;
      texture.minFilter = LinearFilter;
      texture.magFilter = LinearFilter;
      this.#uniforms.uGlyphs.value = texture;
    }
    ctx.resetTransform();
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.scale(this.#canvas.width / width, this.#canvas.height / height);
    ctx.scale(horizontalScale, 1);
    ctx.font = font;
    ctx.letterSpacing = style.letterSpacing;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = strokeWidth;
    for (const line of lines) {
      if (strokeWidth > 0) ctx.strokeText(line.text, line.x - left, line.y - top);
      ctx.fillText(line.text, line.x - left, line.y - top);
    }
    this.#rasterBounds.set(left, top, width, height);
    this.#rasterKey = key;
    texture.needsUpdate = true;
    return true;
  }

  update(bounds: LensBounds, focus: number, width: number, height: number, opacity: number) {
    if (!this.#title || !this.#hero) return;
    if (opacity <= 0.001) {
      this.mesh.visible = false;
      this.#title.removeAttribute('data-refracted');
      return;
    }
    const rect = this.#title.getBoundingClientRect();
    const hero = this.#hero.getBoundingClientRect();
    const eligible = width > 700 && rect.bottom > 0 && rect.top < height && !matchMedia('(forced-colors: active)').matches;
    const visible = eligible && this.#rasterize(rect, getComputedStyle(this.#title));
    this.mesh.visible = visible;
    this.#title.toggleAttribute('data-refracted', visible);
    if (!visible) return;
    const { x, y, z: textWidth, w: textHeight } = this.#rasterBounds;
    this.#uniforms.uViewport.value.set(width, height);
    this.#uniforms.uTitle.value.set(rect.left + x, rect.top + y, textWidth, textHeight);
    this.#uniforms.uLens.value.set(bounds.x, bounds.y, bounds.rx, bounds.ry);
    this.#uniforms.uCrop.value.set(hero.top, hero.bottom);
    this.#uniforms.uFocus.value = focus;
    this.#uniforms.uOpacity.value = opacity;
  }

  dispose() {
    this.#title?.removeAttribute('data-refracted');
    this.#lines.forEach(({ baseline }) => baseline.remove());
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.#uniforms.uGlyphs.value?.dispose();
  }
}
