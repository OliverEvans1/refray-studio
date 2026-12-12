import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';
import { createProceduralTextures, type ProceduralTextures, type TelemetryData } from './textures';
import { createStudioEnvironment } from './environment';
import { LENS_SPECS, type LensId } from '../models/lenses';
import { loadBlenderCadAssets, type LoadedCadAssets } from '../models/glbLoader';
import type { SoundEngine } from '../audio/soundEngine';

export type LightingRigMode = 'studio' | 'noir' | 'xray';

export interface StageStateSnapshot {
  activeChapter: number;
  effectiveTheme: 'studio' | 'noir' | 'xray';
  lensId: LensId;
  apertureIndex: number;
  apertureLabel: string;
  explodedChassis: boolean;
  lensReassembled: boolean;
  ibisAssembled: boolean;
  evfAttached: boolean;
  orbitEnabled: boolean;
  lightingMode: LightingRigMode;
  shotCount: number;
  ready: boolean;
}

export interface CinemaFrameTelemetry {
  /** Smooth continuous chapter coordinate u ∈ [0, 7] */
  u: number;
  /** Smooth normalized progress p ∈ [0, 1] */
  progress: number;
  /** Optical black cut opacity (0..1) */
  blackAlpha: number;
  /** Optical radiant whiteout aperture burst opacity (0..1) */
  whiteAlpha: number;
  /** Anamorphic 2.39:1 letterbox intensity (0..1) */
  letterbox: number;
  /** Horizontal anamorphic lens flare glint intensity (0..1) */
  flareAlpha: number;
}

type WorldTrackId = 'act1_studio' | 'act3_pcb' | 'act4_corridor' | 'act5_studio';

const APERTURE_STOPS = [
  { label: 'f/1.4', closure: 0.06, shutter: '1/8000s' },
  { label: 'f/2.8', closure: 0.28, shutter: '1/4000s' },
  { label: 'f/5.6', closure: 0.52, shutter: '1/1000s' },
  { label: 'f/11', closure: 0.76, shutter: '1/250s' },
  { label: 'f/16', closure: 0.94, shutter: '1/60s' },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** C2-continuous quintic easing: zero acceleration kinks at curve boundaries! */
function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Smooth cinema bell pulse peaking cleanly to 1.0 at center */
function cutPulse(x: number, center: number, halfWidth: number): number {
  const d = Math.abs(x - center) / halfWidth;
  if (d >= 1) return 0;
  const inv = 1 - d;
  return inv * inv * inv * (inv * (inv * 6 - 15) + 10);
}

export class StageDirector {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTexture: THREE.Texture;
  private textures: ProceduralTextures;
  private sound: SoundEngine;
  private assets: LoadedCadAssets | null = null;

  // Dynamic Studio + Cinema Lighting Rig
  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.SpotLight;
  private accentPoint: THREE.PointLight;
  private dustPoints: THREE.Points;
  private heroTypeBackdrop: THREE.Mesh;
  private heroTypeMat: THREE.MeshBasicMaterial;

  // Curved 3D Cinema Splines
  private pcbCamCurve: THREE.CatmullRomCurve3;
  private pcbLookCurve: THREE.CatmullRomCurve3;
  private corridorCamCurve: THREE.CatmullRomCurve3;
  private scratchVecA = new THREE.Vector3();
  private scratchVecB = new THREE.Vector3();
  private scratchSocketPos = new THREE.Vector3();
  private scratchSocketQuat = new THREE.Quaternion();
  private scratchLensStartPos = new THREE.Vector3();
  private scratchLensStartQuat = new THREE.Quaternion();
  private scratchEuler = new THREE.Euler();

  // Single-stage critically-damped cinema scroll integrator (zero double-lag mushiness!)
  private rawScrollProgress = 0;
  private smoothScrollProgress = 0;
  private prevSmoothProgress = 0;
  private scrollVelocity = 0;
  private lastWorldId: WorldTrackId = 'act1_studio';
  private directorsCutActive = false;

  // Interactive Hardware State Proxies
  private currentLensId: LensId = '35mm';
  private lensSwapBusy = false;
  private apertureIndex = 0;
  private irisClosureProxy = { value: 0.1 };
  private scene1ExplodeProxy = { value: 0.92 };
  private chassisExplodeProxy = { value: 0 };
  private evfProxy = { value: 0 };
  private dockingDetachProxy = { value: 0 };
  private gyroPulseProxy = { value: 0 };
  private ibisExplodeProxy = { value: 1.0 };
  private shutterDepressProxy = { value: 0 };
  private cameraRecoilProxy = { value: 0 };
  private flarePulseProxy = { value: 0 };

  private explodedChassis = false;
  private lensReassembled = false;
  private ibisAssembled = false;
  private evfAttached = false;
  private lightingOverride: LightingRigMode = 'studio';
  private orbitEnabled = false;
  private shotCount = 1;
  private reducedMotion = false;
  private assetsReady = false;
  private telemetryDirty = false;
  private pendingFlashLevel = 0;

  // Smooth Pointer Parallax & Free 360° Inertial Orbit
  private pointerTarget = new THREE.Vector2(0, 0);
  private pointerCurrent = new THREE.Vector2(0, 0);
  private isDragging = false;
  private dragLast = new THREE.Vector2(0, 0);
  private orbitTarget = new THREE.Vector2(0, 0);
  private orbitCurrent = new THREE.Vector2(0, 0);

  // Camera Kinematics (initial flagship Hero framing!)
  private camPos = new THREE.Vector3(0, 0.14, 7.35);
  private camLook = new THREE.Vector3(0, 0.02, 0);
  private camRoll = 0;
  private camFov = 32;
  private bgStudioColor = new THREE.Color(0x888b90);
  private bgNoirColor = new THREE.Color(0x030306);
  private bgXrayColor = new THREE.Color(0x09111c);
  private bgWorkingColor = new THREE.Color(0x888b90);
  private fog: THREE.FogExp2;

  private clock = new THREE.Clock();
  private rafId = 0;
  private running = true;
  private activeChapter = 0;
  private effectiveTheme: 'studio' | 'noir' | 'xray' = 'studio';

  private onStateChange?: (snapshot: StageStateSnapshot) => void;
  private onShutterPulse?: () => void;
  private onCinemaFrame?: (frame: CinemaFrameTelemetry) => void;
  private onLoadProgress?: (ratio: number) => void;

  private abortController = new AbortController();

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    callbacks: {
      onStateChange?: (snapshot: StageStateSnapshot) => void;
      onShutterPulse?: () => void;
      onCinemaFrame?: (frame: CinemaFrameTelemetry) => void;
      onLoadProgress?: (ratio: number) => void;
    }
  ) {
    this.canvas = canvas;
    this.sound = sound;
    this.onStateChange = callbacks.onStateChange;
    this.onShutterPulse = callbacks.onShutterPulse;
    this.onCinemaFrame = callbacks.onCinemaFrame;
    this.onLoadProgress = callbacks.onLoadProgress;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    // Cap DPR at 1.5 for locked 60/120fps fluid cinema rendering with zero perceptible sharpness loss
    const dpr = Math.min(window.devicePixelRatio, 1.5);

    // WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Scene & Commercial Cyclorama Environment
    this.scene = new THREE.Scene();
    this.scene.background = this.bgStudioColor.clone();
    this.fog = new THREE.FogExp2(0x888b90, 0.011);
    this.scene.fog = this.fog;

    this.envTexture = createStudioEnvironment(this.renderer);
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 1.25;

    // Cinema Perspective Camera
    this.camera = new THREE.PerspectiveCamera(this.camFov, w / h, 0.1, 95);
    this.camera.position.copy(this.camPos);

    // Fast High-FPS EffectComposer (2x MSAA + Half-Res Creamy Anamorphic Bloom!)
    try {
      const supportsHalfFloat =
        this.renderer.capabilities.isWebGL2 ||
        Boolean(this.renderer.extensions.get('EXT_color_buffer_half_float'));
      const renderTarget = new THREE.WebGLRenderTarget(w, h, {
        type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: this.renderer.capabilities.isWebGL2 ? 2 : 0,
      });
      this.composer = new EffectComposer(this.renderer, renderTarget);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      // Half-res bloom is 4x faster on GPU AND produces creamier filmic halation!
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.24,
        0.48,
        0.94
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch (err) {
      console.warn('EffectComposer unavailable, falling back to direct WebGL rendering:', err);
      this.composer = null;
      this.bloomPass = null;
    }

    // Commercial Studio + Noir Lighting Rig (tight 1024px PCF shadow map for locked 60fps!)
    this.ambientLight = new THREE.AmbientLight(0xdce2ec, 0.5);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.55);
    this.keyLight.position.set(5.5, 7.8, 6.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2.0;
    this.keyLight.shadow.camera.far = 22;
    this.keyLight.shadow.camera.left = -4.8;
    this.keyLight.shadow.camera.right = 4.8;
    this.keyLight.shadow.camera.top = 4.8;
    this.keyLight.shadow.camera.bottom = -4.8;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.radius = 2.4;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xc2d8f5, 1.15);
    this.fillLight.position.set(-6.5, 2.8, 4.5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.SpotLight(0xf0f6ff, 4.8, 40, Math.PI / 4, 0.55, 1.15);
    this.rimLight.position.set(-4.2, 5.2, -7.2);
    this.scene.add(this.rimLight);

    this.accentPoint = new THREE.PointLight(0xff4a1f, 1.3, 20, 1.35);
    this.accentPoint.position.set(2.8, 1.4, 2.5);
    this.scene.add(this.accentPoint);

    // Sweeping Curved Cinema Splines for Macro Cutscenes I & II
    this.pcbCamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.6, 2.15, 11.4),
      new THREE.Vector3(-1.5, 1.02, 5.6),
      new THREE.Vector3(0.35, 0.84, 1.0),
      new THREE.Vector3(2.35, 1.18, -3.0),
      new THREE.Vector3(0.45, 0.42, -6.8),
    ]);
    this.pcbLookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.5, -0.48, 2.2),
      new THREE.Vector3(0.0, -0.55, -2.0),
      new THREE.Vector3(-0.2, -0.55, -3.2),
      new THREE.Vector3(-0.35, -0.62, -6.0),
      new THREE.Vector3(0.0, -0.92, -9.8),
    ]);
    this.corridorCamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, -0.28, 6.2),
      new THREE.Vector3(0.28, -0.05, 1.2),
      new THREE.Vector3(-0.18, 0.14, -3.6),
      new THREE.Vector3(0.0, 0.08, -8.6),
    ]);

    this.textures = createProceduralTextures();
    this.dustPoints = this.createAtmosphericMotes();
    this.scene.add(this.dustPoints);

    // Monumental Screaming 3D Hero Typography Plane positioned physically BEHIND the centered 3D camera!
    this.heroTypeMat = new THREE.MeshBasicMaterial({
      map: this.textures.heroTypeTexture,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.heroTypeBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 4.25), this.heroTypeMat);
    this.heroTypeBackdrop.position.set(0, 1.02, -2.2);
    this.scene.add(this.heroTypeBackdrop);

    // Redraw crisp Space Grotesk 700 on 3D hero plane as soon as webfonts finish loading
    document.fonts?.ready.then(() => {
      this.textures.redrawHeroTypography();
    });

    this.bindEvents();
    this.syncTelemetry();
    this.emitState();
    this.startLoop();

    void this.initCadAssets();
  }

  private async initCadAssets(): Promise<void> {
    try {
      const loaded = await loadBlenderCadAssets(this.textures, (ratio) => {
        this.onLoadProgress?.(ratio);
      });
      this.assets = loaded;

      this.scene.add(loaded.standaloneLens35.root);
      this.scene.add(loaded.body.root);
      this.scene.add(loaded.pcbWorld.root);
      this.scene.add(loaded.corridorWorld.root);
      this.scene.add(loaded.ibisCore.root);

      Object.entries(loaded.mountedLenses).forEach(([id, lens]) => {
        lens.root.visible = id === this.currentLensId;
        loaded.body.lensMountSocket.add(lens.root);
      });

      loaded.pcbWorld.root.visible = false;
      loaded.corridorWorld.root.visible = false;
      loaded.ibisCore.root.visible = false;

      this.assetsReady = true;
      this.scheduleTelemetrySync();
      this.emitState();
    } catch (err) {
      console.error('Failed to load Blender CAD assets:', err);
    }
  }

  private createAtmosphericMotes(): THREE.Points {
    const count = 240;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 9;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd8ecff,
      size: 0.032,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Points(geo, mat);
  }

  private bindEvents(): void {
    const { signal } = this.abortController;

    window.addEventListener('resize', () => this.handleResize(), { signal });

    window.addEventListener(
      'pointermove',
      (e) => {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
        this.pointerTarget.set(nx, ny);

        if (this.isDragging && this.orbitEnabled) {
          const dx = e.clientX - this.dragLast.x;
          const dy = e.clientY - this.dragLast.y;
          this.dragLast.set(e.clientX, e.clientY);
          this.orbitTarget.x += dx * 0.0085;
          this.orbitTarget.y = Math.max(-1.05, Math.min(1.05, this.orbitTarget.y + dy * 0.0065));
        }
      },
      { signal }
    );

    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.orbitEnabled) return;
        this.isDragging = true;
        this.dragLast.set(e.clientX, e.clientY);
        this.canvas.setPointerCapture(e.pointerId);
      },
      { signal }
    );

    window.addEventListener(
      'pointerup',
      () => {
        this.isDragging = false;
      },
      { signal }
    );

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this.running = false;
        } else {
          this.running = true;
          this.clock.getDelta();
        }
      },
      { signal }
    );

    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener(
      'change',
      (ev) => {
        this.reducedMotion = ev.matches;
      },
      { signal }
    );
  }

  private handleResize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio, 1.5);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(dpr);
    this.composer?.setSize(w, h);
    this.composer?.setPixelRatio(dpr);
    this.bloomPass?.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
  }

  public setScrollProgress(p: number): void {
    this.rawScrollProgress = clamp01(p);
  }

  public setDirectorsCutActive(active: boolean): void {
    this.directorsCutActive = active;
  }

  public getSnapshot(): StageStateSnapshot {
    return {
      activeChapter: this.activeChapter,
      effectiveTheme: this.effectiveTheme,
      lensId: this.currentLensId,
      apertureIndex: this.apertureIndex,
      apertureLabel: APERTURE_STOPS[this.apertureIndex].label,
      explodedChassis: this.explodedChassis,
      lensReassembled: this.lensReassembled,
      ibisAssembled: this.ibisAssembled,
      evfAttached: this.evfAttached,
      orbitEnabled: this.orbitEnabled,
      lightingMode: this.lightingOverride,
      shotCount: this.shotCount,
      ready: this.assetsReady,
    };
  }

  private emitState(): void {
    this.onStateChange?.(this.getSnapshot());
  }

  private scheduleTelemetrySync(flashLevel = 0): void {
    this.telemetryDirty = true;
    this.pendingFlashLevel = flashLevel;
  }

  private syncTelemetry(flashLevel = 0): void {
    const ap = APERTURE_STOPS[this.apertureIndex];
    const spec = LENS_SPECS[this.currentLensId];
    const data: TelemetryData = {
      lensLabel: spec.shortLabel,
      aperture: ap.label,
      shutter: ap.shutter,
      iso: this.effectiveTheme === 'noir' ? '3200' : '400',
      mode: this.lightingOverride.toUpperCase(),
      shots: this.shotCount,
    };
    this.textures.updateOled(data);
    this.textures.updateRearScreen(data, flashLevel);
  }

  // =========================================================================
  // TACTILE MECHANICAL ACTIONS & LIVE 3D CUTSCENES
  // =========================================================================

  private triggerAnamorphicFlare(peak = 0.72): void {
    if (this.reducedMotion) return;
    gsap.killTweensOf(this.flarePulseProxy);
    const tl = gsap.timeline();
    tl.to(this.flarePulseProxy, { value: peak, duration: 0.14, ease: 'power2.out' }).to(
      this.flarePulseProxy,
      { value: 0, duration: 0.72, ease: 'power3.out' }
    );
  }

  private triggerMicroRecoil(strength = 1.0): void {
    if (this.reducedMotion) return;
    gsap.killTweensOf(this.cameraRecoilProxy);
    const tl = gsap.timeline();
    tl.to(this.cameraRecoilProxy, { value: strength, duration: 0.06, ease: 'power2.out' }).to(
      this.cameraRecoilProxy,
      { value: 0, duration: 0.42, ease: 'elastic.out(1, 0.58)' }
    );
  }

  public cycleAperture(): void {
    this.apertureIndex = (this.apertureIndex + 1) % APERTURE_STOPS.length;
    const target = APERTURE_STOPS[this.apertureIndex].closure;
    this.sound.playApertureSweep();
    gsap.to(this.irisClosureProxy, {
      value: target,
      duration: this.reducedMotion ? 0.12 : 0.72,
      ease: 'expo.out',
    });
    if (this.assets?.body.shutterDial) {
      gsap.to(this.assets.body.shutterDial.rotation, {
        y: `+=${Math.PI * 0.35}`,
        duration: this.reducedMotion ? 0.1 : 0.52,
        ease: 'power3.out',
      });
    }
    this.scheduleTelemetrySync();
    this.emitState();
  }

  public toggleLensAssembly(): void {
    this.lensReassembled = !this.lensReassembled;
    this.sound.playBayonetLock();
    gsap.to(this.scene1ExplodeProxy, {
      value: this.lensReassembled ? 0.0 : 0.92,
      duration: this.reducedMotion ? 0.15 : 1.35,
      ease: 'expo.inOut',
    });
    this.emitState();
  }

  public triggerBayonetDemo(): void {
    this.sound.playBayonetLock();
    const tl = gsap.timeline();
    tl.to(this.dockingDetachProxy, {
      value: 1,
      duration: this.reducedMotion ? 0.15 : 0.72,
      ease: 'power3.out',
    }).to(this.dockingDetachProxy, {
      value: 0,
      duration: this.reducedMotion ? 0.15 : 0.78,
      delay: 0.25,
      ease: 'back.out(1.35)',
      onStart: () => {
        this.sound.playBayonetLock();
        this.triggerMicroRecoil(0.65);
        this.triggerAnamorphicFlare(0.55);
      },
    });
  }

  public swapLens(nextId: LensId): void {
    if (!this.assets || nextId === this.currentLensId || this.lensSwapBusy) return;
    this.lensSwapBusy = true;

    const oldLens = this.assets.mountedLenses[this.currentLensId].root;
    const newLens = this.assets.mountedLenses[nextId].root;
    this.sound.playBayonetLock();

    if (this.reducedMotion) {
      oldLens.visible = false;
      oldLens.position.set(0, 0, 0);
      oldLens.rotation.set(0, 0, 0);
      newLens.visible = true;
      newLens.position.set(0, 0, 0);
      newLens.rotation.set(0, 0, 0);
      this.currentLensId = nextId;
      this.lensSwapBusy = false;
      this.scheduleTelemetrySync();
      this.emitState();
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        this.lensSwapBusy = false;
      },
    });

    tl.to(oldLens.rotation, { z: -0.68, duration: 0.3, ease: 'power2.inOut' })
      .to(oldLens.position, { z: 3.1, y: 0.95, duration: 0.46, ease: 'power3.in' }, '-=0.06')
      .add(() => {
        oldLens.visible = false;
        oldLens.position.set(0, 0, 0);
        oldLens.rotation.set(0, 0, 0);

        this.currentLensId = nextId;
        newLens.visible = true;
        newLens.position.set(0, -0.9, 3.3);
        newLens.rotation.set(0, 0, -0.68);
        this.scheduleTelemetrySync();
        this.emitState();
      })
      .to(newLens.position, { z: 0, y: 0, duration: 0.58, ease: 'expo.out' })
      .to(newLens.rotation, {
        z: 0,
        duration: 0.34,
        ease: 'back.out(1.6)',
        onStart: () => {
          this.sound.playBayonetLock();
          this.triggerMicroRecoil(0.75);
          this.triggerAnamorphicFlare(0.65);
        },
      });
  }

  public toggleExplodeChassis(force?: boolean): void {
    this.explodedChassis = force !== undefined ? force : !this.explodedChassis;
    this.sound.playApertureSweep();
    gsap.to(this.chassisExplodeProxy, {
      value: this.explodedChassis ? 1 : 0,
      duration: this.reducedMotion ? 0.15 : 1.15,
      ease: 'expo.inOut',
    });
    this.emitState();
  }

  public toggleEvf(force?: boolean): void {
    this.evfAttached = force !== undefined ? force : !this.evfAttached;
    this.sound.playBayonetLock();
    gsap.to(this.evfProxy, {
      value: this.evfAttached ? 1 : 0,
      duration: this.reducedMotion ? 0.15 : 0.78,
      ease: this.evfAttached ? 'back.out(1.28)' : 'expo.inOut',
    });
    this.emitState();
  }

  public fireShutter(): void {
    this.shotCount += 1;
    this.sound.playShutter();
    this.onShutterPulse?.();
    this.triggerMicroRecoil(0.55);
    this.triggerAnamorphicFlare(0.85);
    this.scheduleTelemetrySync(0.95);

    const savedClosure = this.irisClosureProxy.value;
    const tl = gsap.timeline();
    tl.to(this.shutterDepressProxy, { value: 1, duration: 0.055, ease: 'power2.out' })
      .to(this.irisClosureProxy, { value: 0.96, duration: 0.05, ease: 'power2.in' }, '<')
      .to(this.shutterDepressProxy, { value: 0, duration: 0.2, ease: 'power2.out' })
      .to(this.irisClosureProxy, { value: savedClosure, duration: 0.28, ease: 'expo.out' }, '<')
      .add(() => this.scheduleTelemetrySync(0));

    this.emitState();
  }

  public triggerGyroPulse(): void {
    this.sound.playApertureSweep();
    gsap.killTweensOf(this.gyroPulseProxy);
    const tl = gsap.timeline();
    tl.to(this.gyroPulseProxy, { value: 1, duration: 0.4, ease: 'power2.out' }).to(
      this.gyroPulseProxy,
      { value: 0, duration: 2.4, ease: 'power3.inOut' }
    );
  }

  public toggleIbisAssembly(forceAssembled?: boolean): void {
    this.ibisAssembled = forceAssembled !== undefined ? forceAssembled : !this.ibisAssembled;
    const targetVal = this.ibisAssembled ? 0.0 : 1.0;

    gsap.killTweensOf(this.ibisExplodeProxy);
    if (this.reducedMotion) {
      this.ibisExplodeProxy.value = targetVal;
      this.sound.playBayonetLock();
      this.emitState();
      return;
    }

    const tl = gsap.timeline();
    if (this.ibisAssembled) {
      this.sound.playApertureSweep();
      tl.to(this.ibisExplodeProxy, {
        value: 0.0,
        duration: 1.85,
        ease: 'power2.inOut',
      })
        .call(() => this.sound.playTick(1.15), [], 1.2)
        .call(() => this.sound.playTick(1.25), [], 1.38)
        .call(
          () => {
            this.sound.playBayonetLock();
            this.triggerMicroRecoil(0.45);
            this.triggerAnamorphicFlare(0.5);
          },
          [],
          1.7
        );
    } else {
      this.sound.playTick(0.95);
      tl.to(this.ibisExplodeProxy, {
        value: 1.0,
        duration: 1.95,
        ease: 'expo.inOut',
      })
        .call(() => this.sound.playTick(1.1), [], 0.24)
        .call(() => this.sound.playApertureSweep(), [], 0.58);
    }

    this.emitState();
  }

  public setLightingMode(mode: LightingRigMode): void {
    this.lightingOverride = mode;
    this.assets?.setXRayMode(mode === 'xray');
    this.sound.playTick(mode === 'noir' ? 0.75 : mode === 'xray' ? 1.35 : 1.0);
    this.scheduleTelemetrySync();
    this.emitState();
  }

  public cycleLightingMode(): void {
    const order: LightingRigMode[] = ['studio', 'noir', 'xray'];
    const next = order[(order.indexOf(this.lightingOverride) + 1) % order.length];
    this.setLightingMode(next);
  }

  public toggleOrbit(force?: boolean): void {
    this.orbitEnabled = force !== undefined ? force : !this.orbitEnabled;
    if (!this.orbitEnabled) {
      gsap.to(this.orbitTarget, { x: 0, y: 0, duration: 0.72, ease: 'expo.out' });
    }
    this.sound.playTick(this.orbitEnabled ? 1.25 : 0.85);
    this.emitState();
  }

  // =========================================================================
  // MAIN LOCKED-60FPS SILKY BOLT-ARM CINEMA LOOP
  // =========================================================================

  private startLoop(): void {
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      if (!this.running) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;
      this.updateScene(elapsed, dt);
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private updateScene(time: number, dt: number): void {
    // Upload deferred OLED/LCD canvas updates safely only when dirty (never mid-scroll spam!)
    if (this.telemetryDirty) {
      this.telemetryDirty = false;
      this.syncTelemetry(this.pendingFlashLevel);
    }

    // Single-stage liquid scroll integrator (fast, crisp, zero double-lag!)
    const scrollDamp = this.reducedMotion ? 1 : 1 - Math.exp(-9.2 * dt);
    this.prevSmoothProgress = this.smoothScrollProgress;
    this.smoothScrollProgress += (this.rawScrollProgress - this.smoothScrollProgress) * scrollDamp;

    // Velocity-driven Steadicam banking & kinetic FOV breathing!
    const rawVel = dt > 0.0001 ? (this.smoothScrollProgress - this.prevSmoothProgress) / dt : 0;
    const clampedVel = Math.max(-1.4, Math.min(1.4, rawVel));
    this.scrollVelocity += (clampedVel - this.scrollVelocity) * (1 - Math.exp(-6.5 * dt));

    const damp = 1 - Math.exp(-10.5 * dt);
    this.pointerCurrent.lerp(this.pointerTarget, 1 - Math.exp(-5.5 * dt));
    this.orbitCurrent.lerp(this.orbitTarget, 1 - Math.exp(-7.5 * dt));

    const aspect = this.camera.aspect;
    const isNarrow = aspect < 0.85;
    const mobileDistMul = isNarrow ? 2.28 : aspect < 1.15 ? 1.24 : 1.0;
    const mobileXScale = isNarrow ? 0.04 : 1.0;
    const mobileYShift = isNarrow ? 0.98 : 0.0;

    // Continuous Cinema Chapter Cursor u ∈ [0.0, 8.0] across all 9 chapters:
    //   0 = HERO (giant centered camera + screaming 3D behind-camera HELIOS / M-09 typography)
    //   1 = OPTICS (7-layer exploded 35mm core detached from camera!)
    //   2 = DOCKING (staggered helical assembly + 0.000mm world-space bayonet dock)
    //   3 = SILICON CANYON (Noir Cutscene I)
    //   4 = APERTURE CORRIDOR (Noir Cutscene II)
    //   5 = KINETIC MONOLITH (silk titanium top-deck macro + 360° orbital sweep)
    //   6 = MODULAR LAB (live 3-lens hot-swap, EVF, explode, shutter)
    //   7 = IBIS CORE (monolithic CNC 5-stage 720° screw-out assembly/disassembly)
    //   8 = MONOLITH OVERVIEW (hero diagonal finale + Configure)
    const u = this.smoothScrollProgress * 8.0;
    const newChapter = Math.max(0, Math.min(8, Math.round(u)));

    // --- Optical Seamless Cut Curtains + Anamorphic Letterbox + Flare Choreography ---
    const blackCut1 = cutPulse(u, 2.66, 0.11);
    const blackCut2 = cutPulse(u, 3.62, 0.09);
    const whiteCut3 = cutPulse(u, 4.60, 0.11);

    // 2.39:1 Anamorphic cinema letterbox bars glide smoothly in during Noir Cutscenes (Acts 3 & 4) OR Director's Cut!
    const noirLetterbox = smootherstep(2.42, 2.72, u) * (1 - smootherstep(4.52, 4.85, u));
    const letterbox = this.directorsCutActive ? Math.max(0.88, noirLetterbox) : noirLetterbox;

    // Subtle horizontal anamorphic lens flare glint at high-energy cut transitions & shutter clicks
    const cutFlare = Math.max(whiteCut3 * 0.95, cutPulse(u, 1.95, 0.08) * 0.45);
    const flareAlpha = Math.min(1, Math.max(cutFlare, this.flarePulseProxy.value));

    this.onCinemaFrame?.({
      u,
      progress: this.smoothScrollProgress,
      blackAlpha: Math.max(blackCut1, blackCut2),
      whiteAlpha: whiteCut3,
      letterbox,
      flareAlpha,
    });

    const worldId: WorldTrackId =
      u < 2.66
        ? 'act1_studio'
        : u < 3.62
          ? 'act3_pcb'
          : u < 4.60
            ? 'act4_corridor'
            : 'act5_studio';

    const snapCamera = worldId !== this.lastWorldId;
    this.lastWorldId = worldId;

    const autoNoir =
      worldId === 'act3_pcb' || worldId === 'act4_corridor'
        ? 1
        : smoothstep(2.38, 2.64, u) * (1 - smoothstep(4.52, 4.64, u));
    const noirBlend =
      this.lightingOverride === 'noir'
        ? 1
        : this.lightingOverride === 'xray'
          ? 0
          : autoNoir;
    const isXray = this.lightingOverride === 'xray';

    const nextTheme: 'studio' | 'noir' | 'xray' = isXray
      ? 'xray'
      : noirBlend > 0.48
        ? 'noir'
        : 'studio';

    if (newChapter !== this.activeChapter || nextTheme !== this.effectiveTheme) {
      this.activeChapter = newChapter;
      this.effectiveTheme = nextTheme;
      this.emitState();
    }

    this.sound.setNoirIntensity(noirBlend);

    // Living Studio Softbox Sweep (gliding key & rim specular catchlights across brushed metal!)
    const lightOrbit = u * 0.85 + (this.reducedMotion ? 0 : time * 0.14);
    this.keyLight.position.set(
      4.8 + Math.sin(lightOrbit) * 2.6,
      7.8 + Math.cos(lightOrbit * 0.6) * 0.8,
      6.0 + Math.cos(lightOrbit) * 1.9
    );
    this.rimLight.position.set(-4.2 - Math.sin(lightOrbit) * 2.4, 5.2, -7.2);

    if (isXray) {
      this.bgWorkingColor.copy(this.bgXrayColor);
      this.scene.environmentIntensity = 0.35;
      this.ambientLight.intensity = 0.42;
      this.keyLight.intensity = 1.1;
      this.fillLight.intensity = 0.85;
      this.rimLight.intensity = 3.5;
      this.accentPoint.intensity = 2.2;
      if (this.bloomPass) this.bloomPass.strength = 0.38;
    } else {
      this.bgWorkingColor.copy(this.bgStudioColor).lerp(this.bgNoirColor, noirBlend);
      this.scene.environmentIntensity = lerp(1.28, 0.22, noirBlend);
      this.ambientLight.intensity = lerp(0.52, 0.06, noirBlend);
      this.keyLight.intensity = lerp(2.55, 0.55, noirBlend);
      this.fillLight.intensity = lerp(1.15, 0.2, noirBlend);
      this.rimLight.intensity = lerp(3.6, 8.2, noirBlend);
      this.accentPoint.intensity = lerp(0.95, 3.6, noirBlend);
      if (this.bloomPass) this.bloomPass.strength = lerp(0.14, 0.32, noirBlend);
    }

    (this.scene.background as THREE.Color).copy(this.bgWorkingColor);
    this.fog.color.copy(this.bgWorkingColor);
    this.fog.density = isXray ? 0.016 : lerp(0.01, 0.042, noirBlend);

    const dustMat = this.dustPoints.material as THREE.PointsMaterial;
    dustMat.opacity = isXray ? 0.3 : noirBlend * 0.48;
    if (!this.reducedMotion) {
      this.dustPoints.rotation.y = time * 0.022;
    }

    if (!this.assets) return;

    const { body, standaloneLens35, mountedLens35, mountedLenses, pcbWorld, corridorWorld, ibisCore } =
      this.assets;

    // Live Hardware Mechanics
    const irisVal = this.irisClosureProxy.value;
    standaloneLens35.iris.setClosure(irisVal);
    Object.values(mountedLenses).forEach((l) => l.iris.setClosure(irisVal));
    body.setEvfAttached(this.evfProxy.value);
    body.pressShutter(this.shutterDepressProxy.value);

    // Organic Dual-Harmonic Steadicam & Zero-G Breathing (never robotic sine-wave bob!)
    const breathY = this.reducedMotion
      ? 0
      : Math.sin(time * 0.92) * 0.042 + Math.sin(time * 0.41) * 0.022;
    const breathRot = this.reducedMotion
      ? 0
      : Math.sin(time * 0.58) * 0.028 + Math.cos(time * 0.29) * 0.016;
    const camBreathX = this.reducedMotion ? 0 : Math.sin(time * 0.37) * 0.06;
    const camBreathY = this.reducedMotion ? 0 : Math.cos(time * 0.43) * 0.04;
    const velocityLean = this.reducedMotion ? 0 : this.scrollVelocity * 0.075;

    standaloneLens35.root.visible = false;
    body.root.visible = false;
    pcbWorld.root.visible = false;
    corridorWorld.root.visible = false;
    ibisCore.root.visible = false;
    this.heroTypeBackdrop.visible = false;

    let targetCamX = 0;
    let targetCamY = 0.16;
    let targetCamZ = 6.15 * mobileDistMul;
    let targetLookX = 0;
    let targetLookY = 0;
    let targetLookZ = 0;
    let targetRoll = 0;
    let targetFov = 32;

    // =========================================================================
    // WORLD 1 (u ∈ [0.0, 2.66]):
    //   0.0 = SCREAMING MONUMENTAL HERO (giant centered camera + 3D occluded HELIOS/M-09 typography)
    //   0.0 -> 1.0 = Lens unlocks from Hero camera, flies to center & bursts into 7 exploded layers!
    //   1.0 -> 2.0 = Exploded Optical Core compresses helically & docks 0.000mm into Bayonet!
    //   2.0 -> 2.66 = Dramatic plunge into front optic -> Noir Silicon Canyon!
    // =========================================================================
    if (worldId === 'act1_studio') {
      // Phase A: Hero (u=0) -> Detach & Explode into Optical Core (u=1)
      const leaveHero = smootherstep(0.04, 0.92, u);
      const heroTypeFade = 1 - smootherstep(0.02, 0.46, u);
      if (heroTypeFade > 0.005 && !isNarrow) {
        this.heroTypeBackdrop.visible = true;
        this.heroTypeMat.opacity = heroTypeFade;
        this.heroTypeBackdrop.scale.setScalar(1.0 + (1 - heroTypeFade) * 0.1);
        this.heroTypeBackdrop.position.set(
          -this.pointerCurrent.x * 0.22,
          1.06 - this.pointerCurrent.y * 0.12,
          -2.2 - (1 - heroTypeFade) * 1.4
        );
      }

      // Phase B: Optical Core (u=1) -> Bayonet Docking (u=2) -> Lens Plunge (u=2.66)
      const dockT = smootherstep(1.05, 1.96, u);
      const plungeT = smootherstep(2.18, 2.65, u);

      // Compute camera body motion across Hero -> Exit right during Scene 2 Optics -> Re-enter for Scene 3 Docking!
      const heroBodyExit = smootherstep(0.18, 0.88, u);
      const dockBodyEnter = smootherstep(1.22, 1.94, u);
      const lockPunch = cutPulse(dockT, 0.96, 0.065) * 0.055;

      if (u < 1.15) {
        // HERO pose (monumental dead-center flagship camera clearing top nav & bottom scroll!)
        body.root.position.set(
          lerp(0.0, 6.8, heroBodyExit),
          lerp((isNarrow ? 0.12 : -0.16) + breathY * 0.8, -1.2, heroBodyExit),
          lerp(0.24, -1.8, heroBodyExit)
        );
        body.root.rotation.set(
          lerp(0.09, 0.32, heroBodyExit) + velocityLean * 0.2,
          lerp(-0.26 + breathRot * 0.72, -1.15, heroBodyExit),
          lerp(-0.035, 0.18, heroBodyExit)
        );
      } else {
        // Scene 3 Bayonet Docking entrance from right
        body.root.position.set(
          lerp(6.4, 1.05 * mobileXScale, dockBodyEnter),
          lerp(-1.45, -0.02 + mobileYShift + breathY * 0.65, dockBodyEnter),
          lerp(-1.6, -lockPunch, dockBodyEnter)
        );
        body.root.rotation.set(
          lerp(0.36, 0.18, dockBodyEnter) + velocityLean * 0.25,
          lerp(-1.12, -0.52 + breathRot * 0.55, dockBodyEnter),
          lerp(0.16, 0.04 + lockPunch * 0.35, dockBodyEnter)
        );
      }
      body.setExplode(0);
      body.root.updateMatrixWorld(true);

      // Lens is physically mounted on Hero camera at u < 0.08 AND after Bayonet Docking at u >= 1.965
      const isHeroMounted = u < 0.08;
      const isDockMounted = dockT >= 0.965;
      const mountedVisible = isHeroMounted || isDockMounted;

      const bodyVisible = heroBodyExit < 0.98 || dockBodyEnter > 0.01;
      if (bodyVisible) {
        body.root.visible = true;
        Object.entries(mountedLenses).forEach(([id, l]) => {
          l.root.visible = mountedVisible && id === this.currentLensId;
        });
        if (isDockMounted) {
          const detachOffset = this.dockingDetachProxy.value;
          const activeLens = mountedLenses[this.currentLensId].root;
          activeLens.position.z = detachOffset * 1.45;
          activeLens.rotation.z = -detachOffset * 0.62;
        } else if (isHeroMounted) {
          const activeLens = mountedLenses[this.currentLensId].root;
          activeLens.position.set(0, 0, 0);
          activeLens.rotation.set(0, 0, 0);
        }
      }

      // 0.000mm ZERO-POP WORLD-SPACE DETACH (u: 0.08 -> 1.0) AND RE-DOCK (u: 1.0 -> 1.965)!
      if (!mountedVisible) {
        standaloneLens35.root.visible = true;
        body.lensMountSocket.getWorldPosition(this.scratchSocketPos);
        body.lensMountSocket.getWorldQuaternion(this.scratchSocketQuat);

        this.scratchLensStartPos.set(-0.42 * mobileXScale, 0.06 + mobileYShift * 0.72 + breathY, 0);
        this.scratchEuler.set(0.3 + velocityLean * 0.3, -0.8 + breathRot, 0.26);
        this.scratchLensStartQuat.setFromEuler(this.scratchEuler);

        if (u < 1.05) {
          // Detaching from Hero camera -> swooping into Exploded Optical Core!
          const detachFlight = smootherstep(0.08, 0.88, u);
          const explodeOpen = this.scene1ExplodeProxy.value * smootherstep(0.28, 0.96, u);
          standaloneLens35.setExplode(explodeOpen, true);

          standaloneLens35.root.position.lerpVectors(
            this.scratchSocketPos,
            this.scratchLensStartPos,
            detachFlight
          );
          standaloneLens35.root.position.y += Math.sin(detachFlight * Math.PI) * 0.22;
          standaloneLens35.root.quaternion.slerpQuaternions(
            this.scratchSocketQuat,
            this.scratchLensStartQuat,
            detachFlight
          );
          const unlockTwist = Math.sin(smootherstep(0.08, 0.42, u) * Math.PI) * -0.52;
          standaloneLens35.root.rotateZ(unlockTwist);
          standaloneLens35.setFocusSpin(time * (this.reducedMotion ? 0 : 0.16) * detachFlight);
        } else {
          // Compressing from Exploded Optical Core -> curved 0.000mm Bayonet Docking into Scene 3!
          const explodeVal = this.scene1ExplodeProxy.value * (1 - smootherstep(0.04, 0.70, dockT));
          standaloneLens35.setExplode(explodeVal, dockT > 0.04);

          const flightT = smootherstep(0.26, 0.965, dockT);
          standaloneLens35.root.position.lerpVectors(
            this.scratchLensStartPos,
            this.scratchSocketPos,
            flightT
          );
          standaloneLens35.root.position.y += Math.sin(flightT * Math.PI) * 0.28;
          const approachOffset = Math.sin(smootherstep(0.62, 0.965, dockT) * Math.PI) * 0.55;
          standaloneLens35.root.position.z += approachOffset;

          standaloneLens35.root.quaternion.slerpQuaternions(
            this.scratchLensStartQuat,
            this.scratchSocketQuat,
            flightT
          );
          const twistAngle =
            (1 - smootherstep(0.80, 0.965, dockT)) * -0.58 * smootherstep(0.60, 0.80, dockT);
          standaloneLens35.root.rotateZ(twistAngle);
          standaloneLens35.setFocusSpin(time * (this.reducedMotion ? 0 : 0.16) * (1 - flightT));
        }
      }

      // Flagship Hero Close Framing (u=0) -> Optical Core (u=1) -> Bayonet Docking (u=2) -> Lens Plunge!
      const heroToOpticsR = lerp(7.35, 9.6, leaveHero);
      const baseRadius = lerp(heroToOpticsR, 8.25, dockT) * mobileDistMul;
      const orbitAngle = lerp(0.0, -0.08, leaveHero) + lerp(0.0, 0.14, dockT);

      targetFov =
        lerp(32, 30, leaveHero) +
        lerp(0, 1, dockT) +
        plungeT * 16 +
        Math.abs(this.scrollVelocity) * 1.4;
      targetCamX =
        Math.sin(orbitAngle) * baseRadius * 0.35 + lerp(0.0, 0.12 * mobileXScale, dockT);
      targetCamY = lerp(0.14, 0.22, leaveHero) + lerp(0, 0.08, dockT);
      targetCamZ = Math.cos(orbitAngle) * baseRadius;
      targetLookX = lerp(0.0, 0.12 * mobileXScale, leaveHero * (1 - dockT));
      targetLookY = lerp(isNarrow ? 0.24 : -0.02, -0.02, leaveHero);

      if (plungeT > 0) {
        targetCamX = lerp(targetCamX, 0.55 * mobileXScale, plungeT);
        targetCamY = lerp(targetCamY, -0.05 + mobileYShift, plungeT);
        targetCamZ = lerp(targetCamZ, 1.35, plungeT);
        targetLookX = lerp(targetLookX, 0.88 * mobileXScale, plungeT);
        targetLookY = lerp(targetLookY, -0.06 + mobileYShift, plungeT);
        targetRoll = plungeT * 0.16;
      }
    }

    // =========================================================================
    // WORLD 2 (u ∈ [2.66, 3.62]): NOIR CUTSCENE I — SILICON CANYON (CURVED CRANE)
    // =========================================================================
    else if (worldId === 'act3_pcb') {
      pcbWorld.root.visible = true;
      pcbWorld.root.position.set(0, -0.65, 0);
      pcbWorld.update(time);

      const t = clamp01((u - 2.66) / (3.62 - 2.66));
      this.pcbCamCurve.getPoint(t, this.scratchVecA);
      this.pcbLookCurve.getPoint(t, this.scratchVecB);

      targetCamX = this.scratchVecA.x * (isNarrow ? 0.52 : 1.0);
      targetCamY = this.scratchVecA.y;
      targetCamZ = this.scratchVecA.z;

      targetLookX = this.scratchVecB.x;
      targetLookY = this.scratchVecB.y;
      targetLookZ = this.scratchVecB.z;
      targetRoll = lerp(-0.12, 0.10, smootherstep(0, 1, t)) + velocityLean * 0.45;
      targetFov = lerp(44, 49, Math.sin(t * Math.PI)) + Math.abs(this.scrollVelocity) * 2.2;

      this.accentPoint.position.set(Math.sin(t * Math.PI * 2) * 3.8, 1.6, lerp(4, -5, t));
    }

    // =========================================================================
    // WORLD 3 (u ∈ [3.62, 4.60]): NOIR CUTSCENE II — APERTURE CORRIDOR (CURVED DOLLY-ZOOM)
    // =========================================================================
    else if (worldId === 'act4_corridor') {
      corridorWorld.root.visible = true;
      const t = clamp01((u - 3.62) / (4.60 - 3.62));
      corridorWorld.setProgress(t, time);

      const speedRamp = lerp(t, t * t, 0.32);
      this.corridorCamCurve.getPoint(speedRamp, this.scratchVecA);

      targetCamX = this.scratchVecA.x;
      targetCamY = this.scratchVecA.y;
      targetCamZ = this.scratchVecA.z;

      targetLookX = 0;
      targetLookY = 0.06;
      targetLookZ = targetCamZ - 6.8;
      targetRoll = lerp(0.16, -0.14, smootherstep(0, 1, t)) - velocityLean * 0.4;
      targetFov = lerp(42, 55, speedRamp) + Math.abs(this.scrollVelocity) * 2.5;

      this.accentPoint.position.set(0, 0.45, targetCamZ - 3.8);
    }

    // =========================================================================
    // WORLD 4 (u ∈ [4.60, 8.0]): ONE UNBROKEN BOLT-ARM HIGH-KEY STUDIO SEQUENCE
    // Scene 6 (Titanium Macro Sweep + Spherical 360° Orbit) -> Scene 7 (Modular Lab)
    // -> Scene 8 (Cross-Glide + 5-Stage Screw-Out IBIS Core) -> Scene 9 (Diagonal Finale)
    // =========================================================================
    else {
      const s = u - 1.0; // maps u ∈ [4.60..8.0] cleanly onto [3.60..7.0]
      const sweepT = smootherstep(3.60, 4.28, s);
      const orbitT = smootherstep(4.10, 4.94, s);
      const labSettle = smootherstep(4.78, 5.05, s);
      const leaveLab = smootherstep(5.48, 5.88, s);
      const enterIbis = smootherstep(5.55, 5.96, s);
      const leaveIbis = smootherstep(6.28, 6.68, s);
      const enterFinale = smootherstep(6.42, 6.94, s);

      const bodyVisible = leaveLab < 0.995 || enterFinale > 0.005;
      if (bodyVisible) {
        body.root.visible = true;
        Object.entries(mountedLenses).forEach(([id, l]) => {
          l.root.visible = id === this.currentLensId;
        });
        if (!this.lensSwapBusy) {
          const activeLens = mountedLenses[this.currentLensId].root;
          activeLens.position.set(0, 0, 0);
          activeLens.rotation.set(0, 0, 0);
        }

        const explodeWeight = enterFinale > 0.01 ? enterFinale * 0.7 : labSettle * (1 - leaveLab);
        body.setExplode(this.chassisExplodeProxy.value * explodeWeight);
        mountedLens35.setExplode(
          this.currentLensId === '35mm' ? this.chassisExplodeProxy.value * 0.6 * explodeWeight : 0
        );

        if (s < 6.15) {
          const labYOffset = isNarrow ? 0.58 : -0.1;
          const posX = lerp(0.62 * mobileXScale, 0, labSettle) - leaveLab * 5.8;
          const posY = lerp(-0.08, labYOffset + breathY * 0.6, labSettle) - leaveLab * 2.8;
          const posZ = -leaveLab * 2.2;

          const whipRotX = lerp(0.58, 0.18, sweepT) + Math.sin(orbitT * Math.PI) * 0.36;
          const whipRotY = lerp(-1.26, -0.44, sweepT) + (1 - labSettle) * orbitT * Math.PI * 1.05;
          const whipRotZ = lerp(0.64, 0.04, sweepT) - Math.sin(orbitT * Math.PI) * 0.28;

          body.root.position.set(posX, posY, posZ);
          body.root.rotation.set(
            lerp(whipRotX, 0.18, labSettle) +
              (this.orbitEnabled ? this.orbitCurrent.y : 0) +
              velocityLean * 0.22,
            lerp(whipRotY, -0.44 + breathRot, labSettle) +
              (this.orbitEnabled ? this.orbitCurrent.x : 0) -
              leaveLab * 0.55,
            lerp(whipRotZ, 0.04, labSettle) + leaveLab * 0.28
          );
        } else {
          const finY = lerp(-3.6, 0.06 + mobileYShift * 0.35 + breathY * 0.75, enterFinale);
          const finX = lerp(-2.6, 0.0, enterFinale);
          body.root.position.set(finX, finY, lerp(-1.8, 0, enterFinale));
          body.root.rotation.set(
            lerp(0.48, 0.16, enterFinale) +
              (this.orbitEnabled ? this.orbitCurrent.y : 0) +
              velocityLean * 0.18,
            lerp(-1.18, -0.42 + breathRot * 0.85, enterFinale) +
              (this.orbitEnabled ? this.orbitCurrent.x : 0),
            lerp(0.88, 0.50, enterFinale)
          );
        }
      }

      if (enterIbis > 0.005 && leaveIbis < 0.995) {
        ibisCore.root.visible = true;
        const scrollUnpack = smootherstep(5.66, 6.02, s);
        const scrollRepack = 1 - smootherstep(6.24, 6.56, s);
        const scrollEnvelope = scrollUnpack * scrollRepack;
        ibisCore.setExplode(scrollEnvelope * this.ibisExplodeProxy.value);
        ibisCore.updateGyro(time, this.gyroPulseProxy.value);

        ibisCore.root.position.set(
          lerp(4.8, 0.88 * mobileXScale, enterIbis) + leaveIbis * 4.2,
          lerp(-2.2, 0.04 + mobileYShift * 0.5 + breathY, enterIbis) + leaveIbis * 2.4,
          lerp(-1.4, 0, enterIbis) - leaveIbis * 1.5
        );
        ibisCore.root.rotation.set(
          0.48 + (this.orbitEnabled ? this.orbitCurrent.y : 0) + velocityLean * 0.2,
          -0.54 +
            breathRot +
            enterIbis * 0.24 +
            leaveIbis * 0.65 +
            (this.orbitEnabled ? this.orbitCurrent.x : 0),
          -0.34
        );
      }

      const lensPull = this.currentLensId === '35mm' ? 0 : 1.15;
      const evfPull = this.evfProxy.value * 0.85 * labSettle * (1 - leaveLab);
      const explodePull = this.chassisExplodeProxy.value * 3.7 * labSettle * (1 - leaveLab);
      const labCamR = 9.75 + lensPull + evfPull + explodePull;
      const ibisCamR = 8.95;
      const finaleCamR = 9.95 + (this.currentLensId === '35mm' ? 0 : 1.9);

      const r56 = lerp(3.85, labCamR, smootherstep(3.80, 4.82, s));
      const r567 = lerp(r56, ibisCamR, enterIbis);
      const camRadius = lerp(r567, finaleCamR, enterFinale) * mobileDistMul;

      const azimuth =
        lerp(-0.26, 0.0, orbitT) +
        Math.sin(enterIbis * Math.PI) * 0.14 -
        Math.sin(enterFinale * Math.PI) * 0.16;
      const elevation = lerp(0.52, 0.04, sweepT) - enterFinale * 0.02;

      targetCamX = Math.sin(azimuth) * camRadius;
      targetCamY = Math.sin(elevation) * camRadius + 0.12;
      targetCamZ = Math.cos(azimuth) * Math.cos(elevation) * camRadius;

      targetLookX = lerp(0, 0.08 * mobileXScale, enterIbis * (1 - leaveIbis));
      targetLookY = lerp(0.52, 0.10, orbitT);
      targetLookY = lerp(targetLookY, 0.02, enterFinale);
      targetRoll = lerp(-0.18, 0, smootherstep(3.6, 4.48, s)) + velocityLean * 0.35;
      targetFov =
        lerp(42, 30, smootherstep(3.68, 4.78, s)) + Math.abs(this.scrollVelocity) * 1.4;

      this.accentPoint.position.set(2.6, 1.5, 2.6);
    }

    // Subtle Pointer Parallax + Organic Steadicam Drift + Tactile Micro-Recoil!
    const px = this.reducedMotion || this.orbitEnabled ? 0 : this.pointerCurrent.x * 0.22;
    const py = this.reducedMotion || this.orbitEnabled ? 0 : this.pointerCurrent.y * 0.14;
    const recoilZ = this.cameraRecoilProxy.value * 0.14;
    const recoilFov = this.cameraRecoilProxy.value * 1.35;

    if (snapCamera) {
      this.camPos.set(targetCamX + px + camBreathX, targetCamY + py + camBreathY, targetCamZ + recoilZ);
      this.camLook.set(targetLookX, targetLookY, targetLookZ);
      this.camRoll = targetRoll;
      this.camFov = targetFov + recoilFov;
    } else {
      this.camPos.x = lerp(this.camPos.x, targetCamX + px + camBreathX, damp);
      this.camPos.y = lerp(this.camPos.y, targetCamY + py + camBreathY, damp);
      this.camPos.z = lerp(this.camPos.z, targetCamZ + recoilZ, damp);

      this.camLook.x = lerp(this.camLook.x, targetLookX, damp);
      this.camLook.y = lerp(this.camLook.y, targetLookY, damp);
      this.camLook.z = lerp(this.camLook.z, targetLookZ, damp);
      this.camRoll = lerp(this.camRoll, targetRoll, damp);
      this.camFov = lerp(this.camFov, targetFov + recoilFov, damp);
    }

    if (Math.abs(this.camera.fov - this.camFov) > 0.015) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.rotateZ(this.camRoll);
  }

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.abortController.abort();
    this.heroTypeBackdrop.geometry.dispose();
    this.heroTypeMat.dispose();
    this.assets?.dispose();
    this.textures.dispose();
    this.envTexture.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
