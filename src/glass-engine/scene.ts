import {
  AgXToneMapping, Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils,
  Matrix4, PerspectiveCamera, Quaternion, Scene, SRGBColorSpace, UnsignedByteType, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import type { Texture } from 'three';
import { ContentSlot } from './content';
import type { GlassContent } from './content';
import { loadOptics } from './geometry';
import type { OpticalGeometry } from './geometry';
import { GlassInteraction } from './interaction';
import { DEFAULT_STUDIO, Studio } from './lighting';
import type { LightingPreset, StudioParameters } from './lighting';
import { OpticalMaterial } from './material';
import type { GlassMaterialParameters, OpticalModel, VideoOpticsParameters } from './material';
import environments from './environments.json';
import recipe from './studio.json';
import { OpticalTimeline } from './timeline';

export type GlassState = 'idle' | 'hover' | 'reveal' | 'active';
export type Quality = 'auto' | 'low' | 'balanced' | 'high';
export type InteractionParameters = { hover: boolean; orbit: boolean; ambientMotion: boolean };
export interface InternalLensSettings {
  enabled: boolean;
  rear: boolean;
  core: boolean;
  front: boolean;
}

export interface Diagnostics {
  fps: number;
  objects: number;
  meshes: number;
  calls: number;
  triangles: number;
  dpr: number;
  quality: Exclude<Quality, 'auto'>;
}

const CAPTURE_LAYER = 0;
const PRESENTATION_LAYER = 1;
const QUALITY = {
  low: { dpr: 0.85, capture: 0.50, lenses: 0.72 },
  balanced: { dpr: 1.25, capture: 0.73, lenses: 0.9 },
  high: { dpr: 1.65, capture: 0.94, lenses: 1 },
} as const;

export class GlassObject {
  readonly id: string;
  readonly geometry: OpticalGeometry;
  readonly optical: OpticalMaterial;
  readonly content = new ContentSlot();
  readonly timeline = new OpticalTimeline();
  #invalidate: () => void;
  #time = 0;
  #contentTime = 0;
  #hover = 0;
  #cursorX = 0;
  #cursorY = 0;
  #speed = 1;
  #motion = true;
  #manual = false;
  #opticalModel: OpticalModel = 'hollow';
  readonly videoMatrix = new Matrix4();
  #orientation = new Quaternion();

  constructor(id: string, geometry: OpticalGeometry, buffer: Texture, studio: Studio, invalidate: () => void) {
    this.id = id;
    this.geometry = geometry;
    this.#invalidate = invalidate;
    this.optical = new OpticalMaterial(buffer, studio);
    this.setInternalLenses({ enabled: false });
    geometry.shell.layers.set(PRESENTATION_LAYER);
    geometry.shell.material = this.optical.shell;
    geometry.lenses.forEach((lens, index) => { lens.material = this.optical.lenses[index]; });
    geometry.root.add(this.content.root);
  }

  get progress() { return this.timeline.progress; }
  get opticalModel() { return this.#opticalModel; }
  get materialParameters() { return this.optical.effectiveParameters; }
  get videoParameters() { return this.optical.videoParameters; }
  get hoverWeight() { return this.#manual ? this.progress : this.#hover; }
  get animating() { return (this.#motion && !this.#manual) || this.timeline.direction !== 0 || this.content.animated; }
  get internalLenses(): InternalLensSettings {
    const [rear, core, front] = this.geometry.lenses;
    return {
      enabled: this.geometry.interior.visible,
      rear: rear.visible,
      core: core.visible,
      front: front.visible,
    };
  }

  get visibleMeshes() {
    let count = 0;
    this.geometry.root.traverseVisible((object) => {
      if ('isMesh' in object) count++;
    });
    return count;
  }

  setPosition(x: number, y: number, z: number) {
    if (![x, y, z].every(Number.isFinite)) return;
    this.geometry.root.position.set(x, y, z);
    this.#invalidate();
  }

  setRotation(x: number, y: number, z: number) {
    if (![x, y, z].every(Number.isFinite)) return;
    this.geometry.root.rotation.set(x, y, z);
    this.#invalidate();
  }

  setScale(value: number) {
    if (!Number.isFinite(value) || value <= 0) return;
    this.geometry.root.scale.setScalar(value);
    this.#invalidate();
  }

  setInternalLenses({ enabled, rear, core, front }: Partial<InternalLensSettings>) {
    const [rearLens, coreLens, frontLens] = this.geometry.lenses;
    if (enabled !== undefined) this.geometry.interior.visible = enabled;
    if (rear !== undefined) rearLens.visible = rear;
    if (core !== undefined) coreLens.visible = core;
    if (front !== undefined) frontLens.visible = front;
    this.#invalidate();
  }

  setOpticalModel(model: OpticalModel) {
    if (model !== 'hollow' && model !== 'solid') return;
    this.#opticalModel = model;
    this.#invalidate();
  }

  setMaterial(patch: Partial<GlassMaterialParameters>) {
    const bounded: Partial<GlassMaterialParameters> = {};
    const ranges: Record<keyof GlassMaterialParameters, [number, number]> = {
      ior: [1, 2.4], roughness: [0, 0.5], transmission: [0, 1],
      thickness: [0.025, 0.45], dispersion: [0, 0.4], absorption: [0, 4],
    };
    for (const key of Object.keys(ranges) as (keyof GlassMaterialParameters)[]) {
      const value = patch[key];
      if (value !== undefined && Number.isFinite(value)) {
        bounded[key] = MathUtils.clamp(value, ...ranges[key]);
      }
    }
    this.optical.setParameters(bounded);
    this.#invalidate();
  }

  async setContent(source: GlassContent) {
    await this.content.set(source);
    this.#invalidate();
  }

  setVideoParameters(patch: Partial<VideoOpticsParameters>) {
    const ranges: Record<Exclude<keyof VideoOpticsParameters, 'mode'>, [number, number]> = {
      fill: [0.35, 1.65], contentDepth: [0, 1], curvature: [0, 2.5], refractionStrength: [0, 2.5],
      edgeDistortion: [0, 2], parallaxStrength: [0, 1.5], scale: [0.25, 2.5],
      positionX: [-0.5, 0.5], positionY: [-0.5, 0.5], rotation: [-180, 180],
      brightness: [0, 2], contrast: [0, 2], saturation: [0, 2], opacity: [0, 1],
      surfaceReflectionStrength: [0, 1.5],
    };
    if (patch.mode === 'immersive' || patch.mode === 'depth') this.optical.videoParameters.mode = patch.mode;
    for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
      const value = patch[key];
      if (value !== undefined && Number.isFinite(value)) {
        this.optical.videoParameters[key] = MathUtils.clamp(value, ...ranges[key]);
      }
    }
    this.#invalidate();
  }

  setVideoLoop(loop: boolean) { this.content.setLoop(loop); this.#invalidate(); }
  setVideoSpeed(speed: number) { this.content.setPlaybackRate(speed); this.#invalidate(); }
  seekVideo(time: number) { this.content.seekVideo(time); this.#invalidate(); }

  playContent(playing: boolean) {
    this.content.setPlaying(playing);
    this.#invalidate();
  }

  setSpeed(multiplier: number) {
    if (Number.isFinite(multiplier) && multiplier > 0) this.#speed = multiplier;
  }

  setMotion(enabled: boolean) {
    this.#motion = enabled;
    this.#invalidate();
  }

  setProgress(normalized: number) {
    if (!Number.isFinite(normalized)) return;
    this.#manual = true;
    this.#hover = this.#cursorX = this.#cursorY = 0;
    this.timeline.seek(normalized);
    this.#invalidate();
  }

  setState(state: GlassState) {
    const value = state === 'active' || state === 'hover' ? 1 : state === 'reveal' ? 0.58 : 0;
    this.setProgress(value);
    this.#manual = state !== 'idle';
  }

  transitionTo(state: GlassState, options: { duration?: number } = {}) {
    if (options.duration !== undefined && (!Number.isFinite(options.duration) || options.duration <= 0)) return;
    this.#manual = true;
    this.timeline.playTo(state === 'idle' ? 0 : state === 'reveal' ? 0.58 : 1, options.duration);
    this.#invalidate();
  }

  pause() { this.timeline.pause(); }

  reset() {
    this.setState('idle');
    this.setPosition(0, 0, 0);
    this.setRotation(0, 0, 0);
    this.setScale(1);
    this.optical.resetParameters();
    this.setOpticalModel('hollow');
    this.setInternalLenses({ enabled: false, rear: true, core: true, front: true });
    this.#time = this.#contentTime = this.#hover = this.#cursorX = this.#cursorY = 0;
    this.#speed = 1;
  }

  update(dt: number, target: number, x: number, y: number, reduced: boolean) {
    this.timeline.advance(dt, this.#speed);
    if (this.#motion) this.#time += Math.min(dt, 0.08) * this.#speed;
    this.#hover = reduced ? target : MathUtils.damp(this.#hover, target, 8, dt);
    this.#cursorX = reduced ? 0 : MathUtils.damp(this.#cursorX, x, 6, dt);
    this.#cursorY = reduced ? 0 : MathUtils.damp(this.#cursorY, y, 6, dt);
    const time = this.#manual ? 0 : this.#time;
    const amount = Math.max(this.#manual ? MathUtils.smoothstep(this.progress, 0, 1) : 0, this.#hover);
    const towardX = this.#cursorX;
    const towardY = this.#cursorY;
    const [pitch, yaw, roll] = recipe.assemblyRotation;
    this.geometry.interior.rotation.set(
      pitch - towardY * amount * 0.17 + Math.sin(time * 0.42) * 0.029,
      yaw + towardX * amount * 0.25 + Math.sin(time * 0.32) * 0.078,
      roll - amount * 0.10,
    );
    this.geometry.pose(time, amount, towardX, towardY);
    this.geometry.root.getWorldQuaternion(this.#orientation);
    this.videoMatrix.makeRotationFromQuaternion(this.#orientation.invert());
    if (this.content.animated) this.#contentTime += dt;
    this.content.update(this.#contentTime);
    return !reduced && !this.#manual && (
      Math.abs(this.#hover - target) > 0.003 ||
      Math.abs(this.#cursorX - x) + Math.abs(this.#cursorY - y) > 0.003
    );
  }

  dispose() {
    this.content.dispose();
    this.optical.dispose();
    this.geometry.dispose();
  }
}

export class GlassScene {
  readonly canvas: HTMLCanvasElement;
  readonly interaction: GlassInteraction;
  readonly reducedMotion: MediaQueryList;
  #renderer: WebGLRenderer;
  #capture: WebGLRenderTarget;
  #studio: Studio;
  #scene = new Scene();
  #visibleBackground = new Color(0x010102);
  #interiorBackground = new Color(0x000000);
  #camera = new PerspectiveCamera(environments.verticalFov, 1, 0.1, 48);
  #objects = new Map<string, GlassObject>();
  #loading = new Set<string>();
  #abort = new AbortController();
  #resize: ResizeObserver;
  #visibility: IntersectionObserver;
  #visible = true;
  #invalidated = true;
  #smoothing = false;
  #reduced = false;
  #ambientMotion = true;
  #lost = false;
  #disposed = false;
  #animationFrame = 0;
  #last = 0;
  #fps = 0;
  #sampleStart = 0;
  #sampleFrames = 0;
  #quality: Quality = 'auto';
  #tier: Exclude<Quality, 'auto'>;
  #ceiling: Exclude<Quality, 'auto'>;
  #lastAdapt = 0;
  #slowSamples = 0;
  #dpr = 1;
  #needsResize = true;

  constructor(canvas: HTMLCanvasElement, onContextLost?: (lost: boolean) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!context) throw new Error('WebGL 2 is unavailable.');
    this.#renderer = new WebGLRenderer({ canvas, context });
    this.#renderer.outputColorSpace = SRGBColorSpace;
    this.#renderer.toneMapping = AgXToneMapping;
    this.#renderer.info.autoReset = false;
    this.#capture = new WebGLRenderTarget(1, 1, {
      type: context.getExtension('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
    });
    this.#studio = new Studio(this.#renderer);
    this.#studio.floor.traverse((object) => object.layers.set(PRESENTATION_LAYER));
    this.#studio.direct.layers.set(CAPTURE_LAYER);
    this.#scene.add(this.#studio.floor, this.#studio.direct);
    this.#scene.background = this.#visibleBackground;
    this.#camera.position.fromArray(recipe.camera);
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.#reduced = this.reducedMotion.matches;
    this.#ceiling = innerWidth < 720 ? 'low' : 'balanced';
    this.#tier = this.#ceiling;
    this.interaction = new GlassInteraction(canvas, this.#camera, this.invalidate);
    this.interaction.orbit.enableDamping = !this.#reduced;
    const opts = { signal: this.#abort.signal };
    this.reducedMotion.addEventListener('change', (event) => {
      this.#reduced = event.matches;
      this.interaction.orbit.enableDamping = !this.#reduced;
      this.#applyMotionPreference();
    }, opts);
    this.#resize = new ResizeObserver(() => {
      this.#needsResize = true;
      this.#ceiling = innerWidth < 720 ? 'low' : 'balanced';
      if (this.#quality === 'auto' && this.#ceiling === 'low') this.#tier = 'low';
      this.invalidate();
    });
    this.#resize.observe(canvas);
    this.#visibility = new IntersectionObserver(([entry]) => {
      this.#visible = entry.isIntersecting;
      this.#syncVisibility();
    });
    this.#visibility.observe(canvas);
    document.addEventListener('visibilitychange', () => this.#syncVisibility(), opts);
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.#lost = true;
      this.#syncVisibility();
      onContextLost?.(true);
    }, opts);
    canvas.addEventListener('webglcontextrestored', () => {
      this.#lost = false;
      this.#needsResize = true;
      this.#studio.invalidate();
      this.#syncVisibility();
      onContextLost?.(false);
    }, opts);
  }

  async add(id: string, url: string) {
    if (this.#disposed) throw new Error('GlassScene has been disposed.');
    if (!id || this.#objects.has(id) || this.#loading.has(id)) throw new Error(`Invalid or duplicate glass id: ${id}`);
    this.#loading.add(id);
    try {
      await this.#studio.prepare();
      if (this.#disposed) throw new DOMException('GlassScene has been disposed.', 'AbortError');
      const geometry = await loadOptics(url);
      if (this.#disposed) {
        geometry.dispose();
        throw new DOMException('GlassScene has been disposed.', 'AbortError');
      }
      const object = new GlassObject(id, geometry, this.#capture.texture, this.#studio, this.invalidate);
      object.setMotion(this.#ambientMotion && !this.#reduced);
      object.content.setActive(this.#active);
      this.#scene.add(geometry.root);
      this.#objects.set(id, object);
      this.invalidate();
      return object;
    } finally {
      this.#loading.delete(id);
    }
  }

  get(id: string) { return this.#objects.get(id); }

  remove(id: string) {
    this.#objects.get(id)?.dispose();
    this.#objects.delete(id);
    this.invalidate();
  }

  get lightingPreset() { return this.#studio.preset; }

  setLightingPreset(preset: LightingPreset) {
    this.#studio.setPreset(preset);
    this.#visibleBackground.set(this.#studio.preset === 'refray-signature' ? 0x010102 : environments.background);
    this.invalidate();
  }

  setLighting(values: Partial<StudioParameters>) {
    const patch: Partial<StudioParameters> = {};
    for (const key of Object.keys(DEFAULT_STUDIO) as (keyof StudioParameters)[]) {
      const value = values[key];
      if (value === undefined || !Number.isFinite(value)) continue;
      patch[key] = key === 'intensity' || key === 'exposure' ? MathUtils.clamp(value, 0, 4) : value;
    }
    this.#studio.set(patch);
    this.invalidate();
  }

  setInteraction(parameters: Partial<InteractionParameters>) {
    if (parameters.hover !== undefined) this.interaction.enabled = parameters.hover;
    if (parameters.orbit !== undefined) this.interaction.orbit.enabled = parameters.orbit;
    if (parameters.ambientMotion !== undefined) this.#ambientMotion = parameters.ambientMotion;
    this.#applyMotionPreference();
  }

  setQuality(quality: Quality) {
    this.#quality = quality;
    this.#tier = quality === 'auto' ? this.#ceiling : quality;
    this.#slowSamples = 0;
    this.#needsResize = true;
    this.invalidate();
  }

  resetView() { this.interaction.reset(); this.invalidate(); }

  get diagnostics(): Diagnostics {
    const { calls, triangles } = this.#renderer.info.render;
    const objects = [...this.#objects.values()];
    return {
      fps: this.#fps, objects: objects.length,
      meshes: objects.reduce((total, object) => total + object.visibleMeshes, 0),
      calls, triangles, dpr: this.#dpr, quality: this.#tier,
    };
  }

  invalidate = () => {
    this.#invalidated = true;
    if (!this.#animationFrame && this.#active) this.#animationFrame = requestAnimationFrame(this.#frame);
  };

  get #active() { return this.#visible && !this.#disposed && !this.#lost && !document.hidden; }

  #syncVisibility() {
    for (const object of this.#objects.values()) object.content.setActive(this.#active);
    if (this.#active) this.invalidate();
    else {
      cancelAnimationFrame(this.#animationFrame);
      this.#animationFrame = this.#last = this.#fps = this.#sampleStart = this.#sampleFrames = 0;
    }
  }

  #applyMotionPreference() {
    for (const object of this.#objects.values()) object.setMotion(this.#ambientMotion && !this.#reduced);
    this.invalidate();
  }

  #sizeToCanvas() {
    this.#needsResize = false;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const quality = QUALITY[this.#tier];
    this.#dpr = Math.min(devicePixelRatio, quality.dpr, Math.sqrt(3_000_000 / (width * height)));
    this.#renderer.setPixelRatio(this.#dpr);
    this.#renderer.setSize(width, height, false);
    const scale = this.#dpr * quality.capture;
    this.#capture.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    this.#renderer.transmissionResolutionScale = quality.lenses * quality.capture;
    this.#camera.aspect = width / height;
    this.#camera.fov = Math.max(environments.verticalFov, MathUtils.radToDeg(
      2 * Math.atan(0.34 / this.#camera.aspect),
    ));
    this.#camera.updateProjectionMatrix();
  }

  #observePerformance(now: number) {
    if (!this.#sampleStart) this.#sampleStart = now;
    this.#sampleFrames++;
    const elapsed = now - this.#sampleStart;
    if (elapsed < 1000) return;
    const frames = this.#sampleFrames - 1;
    this.#sampleFrames = 1;
    this.#sampleStart = now;
    // Discard suspended/cold frames before selecting a rendering tier.
    if (elapsed > 1800) return;
    this.#fps = Math.round(frames * 1000 / elapsed);
    this.#slowSamples = this.#fps < 43 ? this.#slowSamples + 1 : 0;
    if (this.#quality !== 'auto' || now - this.#lastAdapt < 5500) return;
    const next = this.#slowSamples >= 2 ? 'low' :
      this.#fps > 57 && this.#ceiling === 'balanced' ? 'balanced' : this.#tier;
    if (next === this.#tier) return;
    this.#tier = next;
    this.#lastAdapt = now;
    this.#needsResize = true;
  }

  #frame = (now: number) => {
    this.#animationFrame = 0;
    if (!this.#active) return;
    const objects = [...this.#objects.values()];
    const continuous = this.#smoothing || objects.some((object) => object.animating);
    if (!this.#invalidated && !continuous) return;
    const dt = this.#last ? Math.min((now - this.#last) / 1000, 1) : 1 / 60;
    this.#last = now;
    this.#invalidated = false;
    if (this.#needsResize) this.#sizeToCanvas();
    this.interaction.orbit.update(dt);
    this.#camera.updateMatrixWorld();
    this.#scene.updateMatrixWorld();
    const hovered = this.interaction.update(this.#camera, objects.map((object) => object.geometry.shell));
    this.canvas.classList.toggle('over-glass', Boolean(hovered));
    const pointer = this.interaction.pointer;
    this.#smoothing = false;
    this.#studio.update(this.#renderer, this.#scene);
    for (const object of objects) {
      const hit = hovered === object.geometry.shell;
      const moving = object.update(dt, hit && !this.#reduced ? 1 : 0, hit ? pointer.x : 0, hit ? pointer.y : 0, this.#reduced);
      this.#smoothing ||= moving;
      const material = object.optical;
      material.update(
        object.hoverWeight, object.content.hasContent, object.opticalModel, object.content.videoProjection, object.videoMatrix,
      );
      const uniforms = material.shell.uniforms;
      object.geometry.root.getWorldPosition(uniforms.uCenter.value);
      uniforms.uRadius.value = recipe.radius * object.geometry.root.scale.x;
      uniforms.uViewProjection.value.multiplyMatrices(this.#camera.projectionMatrix, this.#camera.matrixWorldInverse);
    }
    if (objects.length === 1) {
      const { position, scale } = objects[0].geometry.root;
      this.#studio.floor.position.set(position.x, position.y - recipe.radius * scale.x - 0.08, position.z);
      this.#studio.floor.scale.setScalar(scale.x);
    }
    this.#renderer.info.reset();
    this.#camera.layers.set(CAPTURE_LAYER);
    this.#scene.background = this.#interiorBackground;
    this.#renderer.setRenderTarget(this.#capture);
    this.#renderer.render(this.#scene, this.#camera);
    this.#camera.layers.set(PRESENTATION_LAYER);
    this.#scene.background = this.#visibleBackground;
    this.#renderer.setRenderTarget(null);
    this.#renderer.render(this.#scene, this.#camera);
    if (continuous) this.#observePerformance(now);
    if ((this.#invalidated || continuous || this.#smoothing) && !this.#animationFrame) {
      this.#animationFrame = requestAnimationFrame(this.#frame);
    } else if (!this.#animationFrame) {
      this.#last = this.#fps = this.#sampleStart = this.#sampleFrames = 0;
    }
  };

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    cancelAnimationFrame(this.#animationFrame);
    this.#abort.abort();
    this.#resize.disconnect();
    this.#visibility.disconnect();
    this.interaction.dispose();
    for (const object of this.#objects.values()) object.dispose();
    this.#objects.clear();
    this.#studio.dispose();
    this.#capture.dispose();
    this.#renderer.dispose();
  }
}
