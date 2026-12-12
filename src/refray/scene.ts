import { liquidNormal, liquidVertex, prismFunctions, SurfacePointer, surfacePose } from './liquid-glass';
import { assetURL } from './asset-url';
import { requiredElement } from './required-element';
import {
  AgXToneMapping, Box3, Color, Group, MathUtils, Material, Mesh, MeshPhysicalMaterial, PerspectiveCamera,
  MeshBasicMaterial, PMREMGenerator, Scene, ShaderChunk, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { HeroLens, type LensBounds } from './hero-lens';
import { StudioFloor } from './studio-floor';
import { PageTypeLens } from './page-type-lens';
import { IntelligenceSequence } from './intelligence-sequence';
import { CapabilitiesExperience } from './capabilities-experience';
import { ProcessExperience } from './process-experience';
import { PortfolioExperience } from './portfolio-experience';
import { Section06Camera } from './section06-camera';
import { Section07Camera, type Section07Trajectory } from './section07-camera';
import { Section08Camera } from './section08-camera';
import { PricingExperience } from './pricing-experience';
import { GlassInterior, interiorUniforms, interiorComposite } from './glass-interior';
import { GrowthSupportExperience } from './growth-support-experience';
import { ContactExperience } from './contact-experience';

const MODEL_FILE = 'refray_sphere.glb';
const SPHERE_RADIUS = 1.21;
const CAMERA_HEIGHT = 0.08;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
type Placement = { pos: Vector3; scale: number; rot: [number, number, number]; camZ: number };

export const OPTICS = {
  pointerX: 21,
  pointerY: 10,
  focusRadius: 86,
  lift: 8,
  scaleGain: 0.01,
  dampingSeconds: 0.52,
  releaseSeconds: 1.02,
  focusDispersion: 0.0012,
} as const;

/** Local, scroll-seekable camera and optical tuning for the Section 03 → 04 handoff. */
export const PROCESS_CAMERA = {
  start: { x: 0.035, y: 0.135, z: 3.55 },
  finish: { x: 0, y: 0.08, z: 3.15 },
  orbitX: 0.28,
  orbitY: 0.12,
  dollyIn: 0.58,
  maxRollDegrees: 5.2,
  fovPushDegrees: 1.8,
} as const;

/** Gentle camera reframe as the same sphere becomes the Section 05 project showcase. */
export const PORTFOLIO_CAMERA = {
  start: { x: 0, y: 0.08, z: 3.15 },
  finish: { x: 0, y: 0.08, z: 5.3 },
  orbitX: 0.14,
  orbitY: 0.045,
  dollyIn: 0.28,
  maxRollDegrees: 3.2,
  fovPushDegrees: 0.8,
} as const;

/** One reusable, interactive glass sphere accompanies the studio story. */
export class RefrayScene {
  readonly scene = new Scene();
  readonly #typeScene = new Scene();
  readonly camera = new PerspectiveCamera(35, 1, 0.1, 80);
  readonly renderer: WebGLRenderer;
  readonly stage: HTMLElement;
  #sphere?: Group;
  #body?: Mesh;
  #environment?: ReturnType<PMREMGenerator['fromEquirectangular']>;
  #ready = false;
  #active = 0;
  #targetProgress = 0;
  #currentProgress = 0;
  #width = 1;
  #pointerTarget = new Vector2();
  #pointerCurrent = new Vector2();
  #pointerClient = new Vector2(-10000, -10000);
  #focus = 0;
  #focusTarget = 0;
  #lastFrame = 0;
  #turnTime = 0;
  readonly #floor = new StudioFloor(this.scene);
  #lens?: HeroLens;
  #pageLens?: PageTypeLens;
  #intelligence?: IntelligenceSequence;
  #capabilities?: CapabilitiesExperience;
  #process?: ProcessExperience;
  #portfolio?: PortfolioExperience;
  #growthSupport?: GrowthSupportExperience;
  #section06Camera?: Section06Camera;
  #section07Camera?: Section07Camera;
  #section08Camera?: Section08Camera;
  #pricing?: PricingExperience;
  readonly #interior = new GlassInterior();
  #contact?: ContactExperience;
  #opticalMaterial?: MeshPhysicalMaterial;
  readonly #surfacePointer = new SurfacePointer();
  readonly #lateDirection = new Vector3(0, 0, 1);
  #latePressure = 0;
  #pricingImpulse = 0;
  #impulseAge = 0;
  readonly #opticalCursor = new Vector4(0, 0, 1, 0);
  readonly #surface = new Vector4();
  readonly #heroPointerDirection = new Vector3(0, 0, 1);
  #heroPointerPressure = 0;
  readonly #viewPosition = new Vector3();
  readonly #position = new Vector3();
  #placements: Placement[] = [];
  #backgroundProgress = -1;
  #height = 1;
  #reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  #finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  readonly #performanceDiagnostics = new URLSearchParams(window.location.search).get('perf') === '1';
  #performanceVariant = 'A';
  #performancePaused = false;
  #diagnosticBasicMaterials = new Map<Mesh, Material>();
  #diagnosticBasicInstances = new Set<MeshBasicMaterial>();
  #lodGeometry = new Map<string, Map<Mesh, import('three').BufferGeometry>>();
  #lodOriginalGeometry = new Map<Mesh, import('three').BufferGeometry>();
  #activeLod = '';

  constructor(canvas: HTMLCanvasElement, stage: HTMLElement) {
    this.stage = stage;
    this.stage.dataset.scene = '1';
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.autoClear = false;
    this.renderer.toneMapping = AgXToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.scene.background = null;
    this.renderer.setClearColor('#030406', 0);
    this.camera.position.set(0, CAMERA_HEIGHT, 5.3);
    this.camera.lookAt(0, 0, 0);
  }

  async load() {
    const gltfLoader = new GLTFLoader();
    const [hdr, gltf] = await Promise.all([
      new RGBELoader().loadAsync(assetURL('glass/environments/refray-signature.hdr')),
      gltfLoader.loadAsync(assetURL(`refray/models/${MODEL_FILE}`)),
    ]);
    const pmrem = new PMREMGenerator(this.renderer);
    this.#environment = pmrem.fromEquirectangular(hdr);
    this.scene.environment = this.#environment.texture;
    this.scene.environmentIntensity = 1.05;
    hdr.dispose();
    pmrem.dispose();

    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(root);
    const size = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3());
    const modelScale = 2 * SPHERE_RADIUS / Math.max(size.x, size.y, size.z, 0.001);
    root.scale.setScalar(modelScale);
    root.position.copy(center).multiplyScalar(-modelScale);
    root.updateMatrixWorld(true);
    root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = false;
      node.receiveShadow = false;
      const old = Array.isArray(node.material) ? node.material : [node.material];
      const optical = new MeshPhysicalMaterial({
        color: new Color('#f4f7fb'),
        metalness: 0,
        roughness: 0.048,
        transmission: 1,
        thickness: 0.9,
        ior: 1.46,
        attenuationColor: new Color('#141821'),
        attenuationDistance: 1.8,
        dispersion: 0.0015,
        envMapIntensity: 1.1,
        clearcoat: 0.28,
        clearcoatRoughness: 0.045,
      });
      optical.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.#interior.uniforms);
        shader.fragmentShader = interiorUniforms + 'uniform vec4 uSurface;\n' + prismFunctions + shader.fragmentShader;
        shader.uniforms.uOpticalCursor = { value: this.#opticalCursor };
        shader.uniforms.uSurface = { value: this.#surface };
        shader.vertexShader = liquidVertex + shader.vertexShader
          .replace('#include <beginnormal_vertex>', liquidNormal)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += radial * deformation.w;');
        // Three fills a transparent transmission buffer with half-alpha white.
        // Use the studio's dark backdrop for empty rays and retain opaque samples.
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <transmission_pars_fragment>',
          ShaderChunk.transmission_pars_fragment.replace(
            'return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );',
            'vec4 sampleColor = textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );\n' +
            'sampleColor.rgb = mix(vec3(0.005, 0.007, 0.011), sampleColor.rgb, smoothstep(0.51, 1.0, sampleColor.a));\n' +
            'sampleColor.a = 1.0;\n' +
            'return sampleColor;',
          ),
        );
        // Composite reflection radiance over the live page. Bright highlights
        // occlude more of the DOM than the clear center of the glass.
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <premultiplied_alpha_fragment>',
          `float edge = 1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0);
           gl_FragColor.rgb = refrayGlass(gl_FragColor.rgb, normal, geometryViewDir, uSurface.x, uSurface.w);
           float reflected = max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b);
           gl_FragColor.a = max(0.22 + 0.26 * edge * edge, reflected);
           ${interiorComposite}`,
        );
      };
      this.#opticalMaterial = optical;
      if (!this.#body) this.#body = node;
      node.material = optical;
      old.forEach((material) => { material.dispose(); });
    });

    if (!this.#body || !this.#opticalMaterial) throw new Error('The optical sphere mesh is required for the Business Intelligence nodes.');

    this.#sphere = new Group();
    this.#sphere.name = MODEL_FILE;
    this.#sphere.add(root);
    this.scene.add(this.#sphere);
    this.#intelligence = new IntelligenceSequence(
      this.scene,
      this.#opticalMaterial,
    );
    if (this.#performanceDiagnostics) {
      this.#applyDiagnosticVariant();
      await this.#setDiagnosticLod(this.#performanceVariant.startsWith('I') ? this.#performanceVariant : '');
    }
    this.#capabilities = new CapabilitiesExperience(
      requiredElement(document, '#capabilities'),
      (direction, strength) => {
        if (this.#currentProgress >= 2.54) return;
        this.#opticalCursor.set(direction.x, direction.y, direction.z, strength);
      },
    );
    this.#process = new ProcessExperience(
      requiredElement(document, '#process'),
      requiredElement(document, '.process-active-indicator'),
      (direction, strength) => {
        if (this.#currentProgress < 2.54) return;
        this.#opticalCursor.set(direction.x, direction.y, direction.z, strength);
      },
    );
    this.#portfolio = new PortfolioExperience(
      requiredElement(document, '#portfolio'),
    );
    this.#growthSupport = new GrowthSupportExperience(requiredElement(document, '#growth-support'));
    this.#section06Camera = new Section06Camera(this.camera, this.#width, SPHERE_RADIUS);
    this.#section07Camera = new Section07Camera(this.camera, this.#width);
    this.#section08Camera = new Section08Camera(this.camera, this.#width);
    this.#pricing = new PricingExperience(requiredElement(document, '#pricing'));
    this.#contact = new ContactExperience(requiredElement(document, '#contact'));
    this.#lens = new HeroLens(this.#typeScene);
    this.#pageLens = new PageTypeLens();
    this.resize();
    this.setScene(0);
    await Promise.all([
      this.renderer.compileAsync(this.scene, this.camera),
      this.renderer.compileAsync(this.#typeScene, this.camera),
    ]);
    this.#ready = true;
  }

  #createPlacements(): Placement[] {
    const compact = this.#width < 900;
    const aspect = this.#width / this.#height;
    const phone = this.#width <= 700;
    const list: Array<{ pos: [number, number, number]; scale: number; rot: [number, number, number]; camZ: number }> = [
      { pos: [compact ? 0 : 0.52, phone ? -0.4 : compact ? 0.72 : -0.02, 0], scale: phone ? 0.85 : compact ? 1.02 : 1.17, rot: [0, 0.22, 0], camZ: compact ? 9.2 : 5.3 },
      { pos: [0, compact ? 0.05 : -0.06, 0], scale: compact ? 0.92 : 1.06, rot: [-0.08, -0.16, -0.05], camZ: compact ? 9.2 : 5.3 },
      { pos: [phone ? 0.13 : compact ? 0.61 : 0.77 * Math.min(aspect, 1.95), phone ? 0.06 : compact ? 0.05 : -0.04, 0],
        scale: phone ? 0.59 : compact ? 0.56 : Math.min(1.08, aspect * 0.65), rot: [0, 0.22, 0], camZ: compact ? 9.2 : 5.3 },
      { pos: [phone ? 1.35 : compact ? 0.89 : 1.28, phone ? 2.62 : compact ? 1.21 : 1.18, 0], scale: phone ? 0.56 : compact ? 0.9 : 1.05, rot: [0, 0.22, -0.05], camZ: phone ? 6.7 : compact ? 4.45 : 3.15 },
      { pos: [compact ? 0 : 1.34, phone ? -2.0 : compact ? 0.55 : 0.13, 0], scale: compact ? 0.96 : 0.98, rot: [0, 0.22, 0], camZ: compact ? 9.2 : 5.3 },
      { pos: [compact ? 0 : 1.34, phone ? -2.0 : compact ? 0.55 : -0.22, 0], scale: compact ? 0.96 : 0.98, rot: [0, 0.22, 0], camZ: compact ? 9.2 : 5.3 },
      { pos: [compact ? 0 : 0.88, compact ? 0.5 : -0.04, 0], scale: compact ? 0.84 : 0.96, rot: [0, 0.22, 0], camZ: compact ? 9.2 : 5.3 },
      { pos: [compact ? 0 : 0.94, compact ? -0.3 : -0.32, 0], scale: compact ? 0.68 : 0.76, rot: [0, 0.22, 0], camZ: compact ? 9.2 : 5.8 },
    ];
    return list.map(placement => ({ ...placement, pos: new Vector3(...placement.pos) }));
  }

  setScrollProgress(progress: number, snap = false) {
    this.#targetProgress = clamp(progress, 0, 7);
    if (snap) this.#currentProgress = this.#targetProgress;
  }

  #updateBackdrop(progress: number) {
    if (progress === this.#backgroundProgress) return;
    this.#backgroundProgress = progress;
    const nearest = Math.round(progress);
    if (nearest !== this.#active) {
      this.#active = nearest;
      this.stage.dataset.scene = String(this.#active + 1);
    }
    const smooth = MathUtils.smoothstep;
    this.stage.style.setProperty('--bi-background', String(smooth(progress, .28, .85) * (1 - smooth(progress, 1.15, 1.68))));
    this.stage.style.setProperty('--contact-background', String(smooth(progress, 6.35, 6.96)));
    const clearWash = smooth(progress, 1.44, 1.76) * (1 - smooth(progress, 3.48, 3.86));
    this.stage.style.setProperty('--scene-wash', String((1 - clearWash) * (1 - .85 * smooth(progress, 6.35, 6.96))));
  }

  setScene(index: number) {
    this.setScrollProgress(index, !this.#ready);
  }

  #projectSphere(position: Vector3, radius: number): LensBounds {
    this.#viewPosition.copy(position).applyMatrix4(this.camera.matrixWorldInverse);
    const { x, y, z } = this.#viewPosition;
    const depth = -z;
    // During the grazing camera pass the silhouette can be unbounded.
    // No readable lens is projected until both tangents are in front.
    const denominator = depth * depth - radius * radius;
    if (denominator <= 0.001) return { x: 0, y: 0, rx: 0, ry: 0 };
    const focalPixels = this.camera.projectionMatrix.elements[5] * this.#height / 2;
    // The projected silhouette is bounded by the camera rays tangent to the sphere.
    return {
      x: this.#width / 2 + focalPixels * x * depth / denominator,
      y: this.#height / 2 - focalPixels * y * depth / denominator,
      rx: focalPixels * radius * Math.sqrt(denominator + x * x) / denominator,
      ry: focalPixels * radius * Math.sqrt(denominator + y * y) / denominator,
    };
  }

  pointerMove(clientX: number, clientY: number) {
    if (this.#reducedMotion.matches) return;
    this.#pointerClient.set(clientX, clientY);
  }

  pointerDown(clientX: number, clientY: number) {
    this.pointerMove(clientX, clientY);
    if (!this.#sphere || this.#reducedMotion.matches || Math.abs(this.#currentProgress - 6) > .3) return;
    const lens = this.#projectSphere(this.#sphere.position, SPHERE_RADIUS * this.#sphere.scale.x);
    const x = (clientX - lens.x) / lens.rx;
    if (Math.hypot(x, (clientY - lens.y) / lens.ry) > 1.03) return;
    this.#pricingImpulse = x > 0 ? -1 : 1;
    this.#impulseAge = 0;
  }

  pointerLeave() {
    this.#pointerClient.set(-10000, -10000);
  }

  resize() {
    const rect = this.stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.#width = rect.width;
    this.#height = rect.height;
    this.#placements = this.#createPlacements();
    this.#section06Camera?.resize(rect.width);
    this.#section07Camera?.resize(rect.width);
    this.#section08Camera?.resize(rect.width);
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();
    const lowPower = rect.width < 700 || navigator.hardwareConcurrency <= 4;
    this.renderer.transmissionResolutionScale = this.#performanceDiagnostics && (this.#performanceVariant === 'D' || this.#performanceVariant === 'L')
      ? 0.3 : lowPower ? 0.6 : 0.72;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 1.5));
    this.renderer.setSize(rect.width, rect.height, false);
  }

  render(time: number) {
    if (!this.#ready || !this.#sphere || !this.#body) return;
    const dt = this.#lastFrame ? Math.min((time - this.#lastFrame) / 1000, 0.12) : 1 / 60;
    this.#lastFrame = time;
    const reduced = this.#reducedMotion.matches;
    const distance = this.#targetProgress - this.#currentProgress;
    // Discrete wheel input can deliver an entire viewport in one event.
    // Limit acceleration after a late frame and converge at every scroll stop.
    const pullback = MathUtils.smoothstep(this.#currentProgress, 4.93, 5.19)
      * (1 - MathUtils.smoothstep(this.#currentProgress, 5.78, 6.07));
    const settleTime = .085 + .025 * pullback;
    const maxStep = Math.min(.42, .10 + Math.max(0, Math.abs(distance) - 1) * .05);
    const step = clamp(distance * (1 - Math.exp(-dt / settleTime)), -maxStep, maxStep);
    this.#currentProgress = reduced || Math.abs(distance) < 0.001
      ? this.#targetProgress
      : this.#currentProgress + step;
    if (reduced) {
      this.#pointerCurrent.set(0, 0);
      this.#focus = 0;
      this.#focusTarget = 0;
    }

    const progress = this.#currentProgress;
    surfacePose(this.#surface, progress, time * 0.001, reduced);
    const heroSurface = reduced ? 0 : 1 - MathUtils.smoothstep(progress, 0.12, 0.55);
    this.#surface.y = MathUtils.lerp(this.#surface.y, 0.41, heroSurface);
    this.#surface.w = MathUtils.lerp(this.#surface.w, 0.635, heroSurface);
    if (this.#performanceDiagnostics && (this.#performanceVariant === 'F' || this.#performanceVariant === 'L')) {
      this.#surface.y = 0;
      this.#surface.w = 0;
    }
    this.#updateBackdrop(progress);
    const placementChapter = Math.min(4, Math.floor(progress));
    const localProgress = placementChapter === 1
      ? MathUtils.smoothstep(progress, 1.46, 2)
      : placementChapter === 4
        ? MathUtils.smoothstep(progress, 4.12, 4.76)
        : easeInOut(progress - placementChapter);
    const from = this.#placements[placementChapter];
    const to = this.#placements[placementChapter + 1];
    const position = this.#position.lerpVectors(from.pos, to.pos, localProgress);
    const aspect = this.#width / this.#height;
    const portfolioPose = MathUtils.smoothstep(progress, 3.32, 4) * (1 - MathUtils.smoothstep(progress, 4.1, 4.5));
    const portfolioScale = this.#width <= 700 ? Math.min(0.81, aspect * 1.78)
      : this.#width < 900 ? Math.min(1, aspect) : Math.min(1, aspect / 1.76);
    if (this.#width > 700) {
      position.x += portfolioPose * (aspect * (this.#width < 900 ? 1.42 : 0.78) - this.#placements[4].pos.x);
    } else {
      position.y += portfolioPose * 0.39;
    }
    const scale = MathUtils.lerp(from.scale, to.scale, localProgress)
      * MathUtils.lerp(1, portfolioScale, portfolioPose);

    const baseCameraZ = MathUtils.lerp(from.camZ, to.camZ, localProgress);
    const pushIn = MathUtils.smoothstep(progress - 1, 0.56, 0.99);
    const pullOut = 1 - MathUtils.smoothstep(progress, 2.78, 3.0);
    const cameraPush = pushIn * pullOut;
    const cameraArc = Math.sin(Math.PI * pushIn) * pullOut * (reduced ? 0 : 1);
    const macroCameraZ = this.#width <= 700 ? 6.7 : this.#width < 900 ? 4.45 : 3.55;
    const processCameraZ = this.#width <= 700 ? 6.25 : this.#width < 900 ? 4.45 : PROCESS_CAMERA.finish.z;
    const processAimY = this.#width < 900 ? 1.25 : 0;
    const processAimX = this.#width <= 700 ? 0.28 : 0;
    this.camera.position.set(
      0.035 * cameraPush + 0.12 * cameraArc,
      CAMERA_HEIGHT + 0.055 * cameraPush + 0.065 * cameraArc,
      MathUtils.lerp(baseCameraZ, macroCameraZ, cameraPush),
    );
    this.camera.lookAt(0.015 * cameraPush, -0.02 * cameraPush, 0);
    if (progress >= 2 && progress <= 3) {
      const t = MathUtils.clamp(progress - 2, 0, 1);
      const framed = MathUtils.smoothstep(t, 0, 1);
      const reducedMotionGain = reduced ? 0.32 : 1;
      const orbit = Math.sin(Math.PI * framed);
      const dolly = orbit * orbit;
      this.camera.position.set(
        MathUtils.lerp(PROCESS_CAMERA.start.x, PROCESS_CAMERA.finish.x, framed) + PROCESS_CAMERA.orbitX * orbit * reducedMotionGain,
        MathUtils.lerp(PROCESS_CAMERA.start.y, PROCESS_CAMERA.finish.y, framed) + PROCESS_CAMERA.orbitY * orbit * reducedMotionGain,
        MathUtils.lerp(macroCameraZ, processCameraZ, framed) - PROCESS_CAMERA.dollyIn * dolly * reducedMotionGain,
      );
      this.camera.lookAt(
        MathUtils.lerp(0.015, processAimX, framed) + 0.12 * orbit * reducedMotionGain,
        MathUtils.lerp(-0.02, processAimY, framed) + 0.07 * orbit * reducedMotionGain,
        0,
      );
      this.camera.fov = 35 + PROCESS_CAMERA.fovPushDegrees * dolly * reducedMotionGain;
      this.camera.updateProjectionMatrix();
      this.camera.rotateZ(MathUtils.degToRad(PROCESS_CAMERA.maxRollDegrees * orbit * reducedMotionGain));
    } else if (progress > 3 && progress <= 4) {
      const t = MathUtils.clamp(progress - 3, 0, 1);
      const framed = MathUtils.smoothstep(t, 0, 1);
      const reducedMotionGain = reduced ? 0.32 : 1;
      const orbit = Math.sin(Math.PI * framed);
      const dolly = orbit * orbit;
      this.camera.position.set(
        MathUtils.lerp(PORTFOLIO_CAMERA.start.x, PORTFOLIO_CAMERA.finish.x, framed) + PORTFOLIO_CAMERA.orbitX * orbit * reducedMotionGain,
        MathUtils.lerp(PORTFOLIO_CAMERA.start.y, PORTFOLIO_CAMERA.finish.y, framed) + PORTFOLIO_CAMERA.orbitY * orbit * reducedMotionGain,
        MathUtils.lerp(processCameraZ, this.#width < 900 ? 9.2 : PORTFOLIO_CAMERA.finish.z, framed) - PORTFOLIO_CAMERA.dollyIn * dolly * reducedMotionGain,
      );
      this.camera.lookAt(
        processAimX * (1 - framed) + 0.1 * orbit * reducedMotionGain,
        processAimY * (1 - framed) + 0.045 * orbit * reducedMotionGain,
        0,
      );
      this.camera.fov = 35 + PORTFOLIO_CAMERA.fovPushDegrees * dolly * reducedMotionGain;
      this.camera.updateProjectionMatrix();
      this.camera.rotateZ(MathUtils.degToRad(PORTFOLIO_CAMERA.maxRollDegrees * orbit * reducedMotionGain));
    } else {
      this.camera.fov = 35;
      this.camera.updateProjectionMatrix();
    }
    this.#section06Camera?.update(progress);
    const growth = this.#placements[5];
    const span = 2 * 20.5 * Math.tan(MathUtils.degToRad(35 / 2));
    const framing = this.#width < 900 ? 0 : growth.pos.x + 7.8 - aspect * 0.37 * span;
    this.#section07Camera?.update(progress, growth.pos, SPHERE_RADIUS * growth.scale, framing);
    this.#section08Camera?.update(progress);
    if (progress >= 6) this.camera.position.x += framing * (1 - MathUtils.smoothstep(progress, 6.07, 6.79));
    this.camera.updateMatrixWorld(true);

    const smooth = MathUtils.smoothstep;
    const grounded = smooth(progress, 4.77, 5) * (1 - smooth(progress, 5.06, 5.45));
    const contact = smooth(progress, 6.62, 7);
    const pricing = smooth(progress, 5.55, 5.96) * (1 - smooth(progress, 6.05, 6.58));
    const lateMotion = reduced ? 0 : grounded + pricing + contact;
    const heroActive = this.#currentProgress < 0.18 && this.#finePointer.matches && !reduced && window.innerWidth > 700;
    const pointerInside = (heroActive || lateMotion > 0) && this.#pointerClient.x >= 0 && this.#pointerClient.x <= window.innerWidth
      && this.#pointerClient.y >= 0 && this.#pointerClient.y <= window.innerHeight;
    if (pointerInside) {
      this.#pointerTarget.set(
        clamp((this.#pointerClient.x / window.innerWidth * 2 - 1) * OPTICS.pointerX, -OPTICS.pointerX, OPTICS.pointerX),
        clamp((this.#pointerClient.y / window.innerHeight * 2 - 1) * OPTICS.pointerY, -OPTICS.pointerY, OPTICS.pointerY),
      );
    } else {
      this.#pointerTarget.set(0, 0);
    }
    const damping = lateMotion ? 0.23 : OPTICS.dampingSeconds;
    const pointerSmoothing = 1 - Math.exp(-dt / (pointerInside ? damping : OPTICS.releaseSeconds));

    if (pointerInside) {
      const bounds = this.#projectSphere(position, SPHERE_RADIUS * scale);
      const dx = this.#pointerClient.x - bounds.x;
      const dy = this.#pointerClient.y - bounds.y;
      const outsideDistance = Math.hypot(dx, dy) - bounds.ry;
      this.#focusTarget = 1 - MathUtils.smoothstep(outsideDistance, -12, OPTICS.focusRadius);
    } else {
      this.#focusTarget = 0;
    }
    if (!reduced) {
      const focusSeconds = this.#focusTarget > this.#focus ? OPTICS.dampingSeconds : OPTICS.releaseSeconds;
      const focusSmoothing = 1 - Math.exp(-dt / focusSeconds);
      this.#focus += (this.#focusTarget - this.#focus) * focusSmoothing;
      this.#pointerCurrent.lerp(this.#pointerTarget, pointerSmoothing);
    }

    const pixelsPerWorld = window.innerHeight / (2 * this.camera.position.length() * Math.tan(MathUtils.degToRad(this.camera.fov / 2)));
    const heroInteraction = 1 - MathUtils.smoothstep(progress, 0.1, 0.55);
    if (!reduced) this.#turnTime += dt * (heroInteraction + lateMotion);
    const bodyFlow = this.#surface.y;
    const turn = reduced ? 0 : heroInteraction + lateMotion;
    this.#impulseAge += dt;
    const nudge = this.#pricingImpulse * Math.sin(this.#impulseAge * 7.5) * Math.exp(-this.#impulseAge * 2.8);
    const drift = reduced ? 0 : pricing * (0.079 * Math.sin(time * 0.00073)
      + this.#lateDirection.x * this.#latePressure * 0.16 + nudge * .28);
    const roll = 0.087 * bodyFlow * Math.sin(this.#surface.x) - drift / (scale * SPHERE_RADIUS);
    const yaw = turn * (0.12 * Math.sin(this.#turnTime * 0.82) + 0.24 * this.#pointerCurrent.x / OPTICS.pointerX);
    const pitch = turn * (0.055 * Math.sin(this.#turnTime * 0.64) + 0.12 * this.#pointerCurrent.y / OPTICS.pointerY);
    this.#sphere.rotation.set(
      MathUtils.lerp(from.rot[0], to.rot[0], localProgress) + pitch,
      MathUtils.lerp(from.rot[1], to.rot[1], localProgress) + yaw,
      MathUtils.lerp(from.rot[2], to.rot[2], localProgress) + roll,
    );
    this.scene.environmentRotation.set(pitch * (0.18 + lateMotion * 0.58), yaw * (0.22 + lateMotion * 0.52) + roll * 1.65, -roll * 0.86);
    // Pricing is a wide shot. Move the contact point and the floor lighting
    // together by a fraction of a radius, leaving the cards clear.
    position.x += drift;
    // Keep the growth sphere tangent to the floor. In the final close-up
    // the camera has left the floor and the glass can drift on both axes.
    position.x += lateMotion * (0.038 * Math.sin(time * 0.00073)
      + this.#pointerCurrent.x / OPTICS.pointerX * (0.07 + this.#focus * 0.051));
    if (!reduced) position.y += contact * (0.033 * Math.cos(time * 0.00086)
      - this.#pointerCurrent.y / OPTICS.pointerY * 0.077);
    const yLift = this.#focus * OPTICS.lift / Math.max(pixelsPerWorld, 1);
    position.x += this.#pointerCurrent.x / Math.max(pixelsPerWorld, 1) * heroInteraction;
    position.y += (-this.#pointerCurrent.y / Math.max(pixelsPerWorld, 1) + yLift) * heroInteraction;
    const interactiveScale = scale * (1 + this.#focus * OPTICS.scaleGain * heroInteraction);
    const rest = this.#placements[0];
    const floor = MathUtils.lerp(rest.pos.y - SPHERE_RADIUS * rest.scale,
      this.#placements[5].pos.y - SPHERE_RADIUS * this.#placements[5].scale, smooth(progress, 4, 4.36));
    if (progress < 0.83) position.y = Math.max(position.y, floor + SPHERE_RADIUS * interactiveScale);
    this.#sphere.position.copy(position);
    const coreScale = this.#intelligence?.update(
      progress,
      this.#sphere,
      interactiveScale,
      this.camera,
      { width: this.#width, height: this.#height },
      reduced, dt, time, this.#pointerClient,
    ) ?? 1;
    this.#sphere.scale.setScalar(interactiveScale * Math.max(0.0001, coreScale));
    this.#sphere.visible = coreScale > 0.0001 && !this.#intelligence?.fusing;
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const radius = SPHERE_RADIUS * interactiveScale * coreScale;
    const hit = !reduced && this.#surface.y > 0
      ? this.#surfacePointer.project(this.#pointerClient, this.#width, this.#height, this.camera, this.#body, position, radius)
      : null;
    this.#capabilities?.update(progress, dt, hit);
    this.#process?.update(progress, dt, hit);
    const heroPointer = (1 - MathUtils.smoothstep(progress, 0.1, 0.55)) * (reduced ? 0 : 1);
    if (heroPointer > 0) {
      if (hit) this.#heroPointerDirection.lerp(hit, 1 - Math.exp(-dt / 0.24)).normalize();
      const target = hit ? this.#focus * 0.5 : 0;
      this.#heroPointerPressure += (target - this.#heroPointerPressure)
        * (1 - Math.exp(-dt / (hit ? 0.22 : 0.62)));
      this.#opticalCursor.set(this.#heroPointerDirection.x, this.#heroPointerDirection.y,
        this.#heroPointerDirection.z, this.#heroPointerPressure * heroPointer);
    } else {
      this.#heroPointerPressure = 0;
    }
    const media = this.#portfolio?.update(progress);
    this.#growthSupport?.update(progress);
    this.#pricing?.update(progress, reduced);
    this.#contact?.update(progress, reduced);
    if (this.#opticalMaterial) {
      this.#opticalMaterial.dispersion = 0.0015 + this.#focus * OPTICS.focusDispersion;
      this.scene.environmentIntensity = 1.05 + (reduced ? 0 : Math.sin(time * 0.00012) * 0.018) + this.#focus * 0.045;
    }
    const bounds = this.#projectSphere(position, radius);
    this.#latePressure += ((hit && lateMotion ? 1 : 0) - this.#latePressure)
      * (1 - Math.exp(-dt / (hit ? 0.19 : 0.51)));
    if (lateMotion > 0) {
      const direction = this.#lateDirection;
      if (hit) direction.lerp(hit, 1 - Math.exp(-dt / 0.16)).normalize();
      this.#opticalCursor.set(direction.x, direction.y, direction.z, this.#latePressure * lateMotion);
    }
    if (reduced || this.#performanceDiagnostics && (this.#performanceVariant === 'F' || this.#performanceVariant === 'L')) this.#opticalCursor.w = 0;
    this.#lens?.update(bounds, this.#focus, this.#width, this.#height, this.#intelligence?.heroOpacity ?? 1);
    const contactOpticsGain = MathUtils.lerp(1, this.#width <= 700 ? 0.03 : 0.35, MathUtils.smoothstep(progress, 6, 6.7));
    this.#pageLens?.update(bounds, this.#focus, this.#height, contactOpticsGain);
    this.#floor.update(position, radius, floor, progress, this.#sphere.quaternion, this.#width, this.#height, this.#surface.x);
    if (this.#performanceDiagnostics && (this.#performanceVariant === 'G' || this.#performanceVariant === 'L')) this.#floor.mesh.visible = false;
    this.#interior.update(this.renderer, bounds, this.#width, this.#height,
      this.#performanceDiagnostics && (this.#performanceVariant === 'H' || this.#performanceVariant === 'L') ? undefined : media);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if ((!this.#performanceDiagnostics || this.#performanceVariant !== 'J' && this.#performanceVariant !== 'L') && this.#lens?.mesh.visible) this.renderer.render(this.#typeScene, this.camera);
  }

  inspect() {
    let meshes = 0;
    let triangles = 0;
    this.#sphere?.traverse((object) => {
      if (object instanceof Mesh) {
        meshes++;
        triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
      }
    });
    return {
      scene: this.#active + 1,
      progress: Number(this.#currentProgress.toFixed(3)),
      targetProgress: Number(this.#targetProgress.toFixed(3)),
      file: MODEL_FILE,
      surface: this.#surface.toArray(),
      surfacePressure: this.#opticalCursor.w,
      shadowVariant: 'studio-floor',
      shadowOpacity: this.#floor.opacity,
      groundClearance: this.#floor.clearance,
      spherePosition: this.#sphere?.position.toArray(),
      meshes,
      triangles,
      rotation: this.#sphere?.rotation.toArray(),
      pointerOffset: this.#pointerCurrent.toArray(),
      focus: Number(this.#focus.toFixed(3)),
      dispersion: this.#opticalMaterial?.dispersion,
      drawCalls: this.renderer.info.render.calls,
      fusing: this.#intelligence?.fusing,
      analyticalNodes: this.#intelligence?.nodeCount ?? 0,
      capabilities: this.#capabilities?.inspect(),
      process: this.#process?.inspect(),
      section06: {
        minimumCameraClearance: Number((this.#section06Camera?.minimumClearance ?? 0).toFixed(3)),
        phoneMode: this.#section06Camera?.phoneMode,
        trajectory: this.#section06Camera?.variant,
        cameraPosition: this.camera.position.toArray().map((value) => Number(value.toFixed(3))),
        cameraTargetProgress: Number(this.#targetProgress.toFixed(3)),
      },
      section07: {
        pricingVisible: this.#pricing?.isVisible ?? false,
        floorLighting: 'projected-caustics',
        trajectory: this.#section07Camera?.trajectory ?? 'wide-reveal',
        worldCameraPosition: this.camera.position.toArray().map((value) => Number(value.toFixed(3))),
      },
      ready: this.#ready,
    };
  }

  getPerformanceSnapshot() {
    const environmentImage = this.#environment?.texture.image as { width?: number; height?: number } | undefined;
    const videoImage = this.#interior.uniforms.uReel.value?.image as { width?: number; height?: number; videoWidth?: number; videoHeight?: number } | undefined;
    return {
      scene: this.#active + 1, progress: this.#currentProgress, ready: this.#ready,
      environmentMap: environmentImage ? { width: environmentImage.width ?? null, height: environmentImage.height ?? null } : null,
      videoTexture: videoImage ? { width: videoImage.videoWidth ?? videoImage.width ?? null, height: videoImage.videoHeight ?? videoImage.height ?? null } : null,
    };
  }

  setSection06Trajectory(variant: 'straight' | 'arc' | 'flyby') {
    this.#section06Camera?.setVariant(variant);
  }

  setSection07Trajectory(trajectory: Section07Trajectory) {
    this.#section07Camera?.setTrajectory(trajectory);
  }

  async setPerformanceVariant(variant: string) {
    if (!this.#performanceDiagnostics) return;
    if (window.matchMedia('(min-width: 701px)').matches) return;
    const variants = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I20', 'I10', 'I5', 'J', 'K', 'L', 'M', 'N']);
    if (!variants.has(variant)) throw new Error(`Unknown diagnostic variant: ${variant}`);
    document.documentElement.classList.toggle('refray-perf-no-effects', variant === 'N');
    this.#performancePaused = variant === 'M';
    this.#performanceVariant = variant === 'M' || variant === 'K' ? 'A' : variant;
    this.#restoreDiagnosticMaterials();
    await this.#setDiagnosticLod(variant.startsWith('I') ? variant : '');
    this.#applyDiagnosticVariant();
    this.resize();
  }

  get performancePaused() { return this.#performancePaused; }

  #restoreDiagnosticMaterials() {
    for (const [mesh, material] of this.#diagnosticBasicMaterials) {
      mesh.material = material;
    }
    this.#diagnosticBasicMaterials.clear();
    this.#diagnosticBasicInstances.forEach(material => material.dispose());
    this.#diagnosticBasicInstances.clear();
  }

  #applyDiagnosticVariant() {
    const variant = this.#performanceVariant;
    const materials: MeshPhysicalMaterial[] = [];
    this.#sphere?.traverse(object => {
      if (object instanceof Mesh && object.material instanceof MeshPhysicalMaterial) materials.push(object.material);
    });
    if (this.#opticalMaterial && !materials.includes(this.#opticalMaterial)) materials.push(this.#opticalMaterial);

    if (variant === 'B' && this.#sphere) {
      this.#sphere.traverse(object => {
        if (!(object instanceof Mesh) || !(object.material instanceof MeshPhysicalMaterial)) return;
        const material = new MeshBasicMaterial({ color: '#75829a', transparent: true, opacity: 0.92, depthWrite: false });
        this.#diagnosticBasicMaterials.set(object, object.material);
        this.#diagnosticBasicInstances.add(material);
        object.material = material;
      });
      this.#intelligence?.setDiagnosticMaterial('basic');
      return;
    }
    const simpleTransmission = variant === 'C';
    const simple = variant === 'L';
    materials.forEach(material => {
      material.transmission = simpleTransmission ? 0 : 1;
      material.dispersion = variant === 'E' || simple ? 0 : material === this.#opticalMaterial ? 0.0015 : 0.001;
      material.needsUpdate = true;
    });
    this.#intelligence?.setDiagnosticMaterial(
      variant === 'C' ? 'no-transmission' : variant === 'E' || simple ? 'no-dispersion' : 'baseline',
    );
  }

  async #setDiagnosticLod(variant: string) {
    if (!this.#sphere) return;
    if (this.#activeLod) {
      this.#lodOriginalGeometry.forEach((geometry, mesh) => { mesh.geometry = geometry; });
      this.#activeLod = '';
    }
    if (!variant) return;
    let simplified = this.#lodGeometry.get(variant);
    if (!simplified) {
      const targetTriangles = Number(variant.slice(1)) * 1000;
      const { SimplifyModifier } = await import('three/addons/modifiers/SimplifyModifier.js');
      const modifier = new SimplifyModifier();
      simplified = new Map();
      this.#sphere.traverse(object => {
        if (!(object instanceof Mesh)) return;
        const geometry = object.geometry;
        this.#lodOriginalGeometry.set(object, geometry);
        const vertices = geometry.attributes.position.count;
        const tris = (geometry.index?.count ?? vertices) / 3;
        const removal = Math.min(vertices - 4, Math.floor(vertices * (1 - targetTriangles / Math.max(1, tris))));
        const next = modifier.modify(geometry, Math.max(0, removal));
        simplified?.set(object, next);
      });
      this.#lodGeometry.set(variant, simplified);
    }
    simplified.forEach((geometry, mesh) => { mesh.geometry = geometry; });
    this.#activeLod = variant;
  }

  dispose() {
    const geometries = new Set<import('three').BufferGeometry>();
    const materials = new Set<import('three').Material>();
    this.#sphere?.traverse((object) => {
      if (object instanceof Mesh) {
        geometries.add(object.geometry);
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => { materials.add(material); });
      }
    });
    this.#lodOriginalGeometry.forEach(geometry => geometries.add(geometry));
    geometries.forEach((geometry) => { geometry.dispose(); });
    this.#diagnosticBasicInstances.forEach(material => material.dispose());
    this.#lodGeometry.forEach(variant => variant.forEach(geometry => geometry.dispose()));
    this.#lens?.dispose();
    this.#pageLens?.dispose();
    this.#capabilities?.dispose();
    this.#process?.dispose();
    this.#portfolio?.dispose();
    this.#growthSupport?.dispose();
    this.#pricing?.dispose();
    this.#contact?.dispose();
    this.#intelligence?.dispose();
    this.#floor.dispose();
    materials.forEach((material) => { material.dispose(); });
    this.#environment?.dispose();
    this.renderer.dispose();
  }
}
