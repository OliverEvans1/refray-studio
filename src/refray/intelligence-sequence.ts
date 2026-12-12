import { fusionPhase, GlassFusion } from './glass-fusion';
import { prismFunctions } from './liquid-glass';
import { requiredElement } from './required-element';
import {
  type BufferGeometry, type Camera, type Group, MathUtils, Mesh, type MeshPhysicalMaterial, type Scene,
  SphereGeometry, Vector2, Vector3, Vector4,
} from 'three';

const smooth = (from: number, to: number, value: number) => MathUtils.smoothstep(value, from, to);

const desktopArrival = [2, 0, 4, 3, 1, 5];
const mobileArrival = [0, 2, 4, 1, 3, 5];
const NODE_DATA = [
  { index: '01', word: 'LEADS', dir: [-0.78, 0.58, 0.24] },
  { index: '02', word: 'TRAFFIC', dir: [-0.98, 0.03, 0.18] },
  { index: '03', word: 'ROI', dir: [-0.78, -0.58, 0.24] },
  { index: '04', word: 'AUDIENCE', dir: [0.78, 0.58, 0.24] },
  { index: '05', word: 'COMPETITORS', dir: [0.98, 0.03, 0.18] },
  { index: '06', word: 'CONVERSION', dir: [0.78, -0.58, 0.24] },
] as const;

type SequenceNode = {
  mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  label: HTMLElement;
  direction: Vector3;
  wave: Vector4;
  attraction: Vector2;
  focus: number;
};

/** Scroll-seekable glass node release for the Hero → Business Intelligence passage. */
export class IntelligenceSequence {
  readonly #fusion: GlassFusion;
  get fusing() { return this.#fusion.active; }

  readonly #nodes: SequenceNode[] = [];
  readonly #geometry: BufferGeometry;
  readonly #section: HTMLElement;
  readonly #heroElements: HTMLElement[];
  readonly #labelLayer: HTMLElement;
  readonly #labelPlaceholders = new Map<HTMLElement, Comment>();
  readonly #offset = new Vector3();
  readonly #temp = new Vector3();
  #lastProgress = -1;
  heroOpacity = 1;

  constructor(scene: Scene, sphereMaterial: MeshPhysicalMaterial) {
    this.#section = requiredElement(document, '#intelligence');
    this.#section.dataset.sequenceReady = 'true';
    this.#heroElements = [
      document.querySelector<HTMLElement>('.hero-copy'),
      document.querySelector<HTMLElement>('.hero-services'),
      document.querySelector<HTMLElement>('.hero-scroll'),
    ].filter((element): element is HTMLElement => element !== null);
    const labels = [...this.#section.querySelectorAll<HTMLElement>('[data-optical-node]')];
    if (labels.length !== NODE_DATA.length) throw new Error('Each analytical node needs a label.');
    this.#labelLayer = document.createElement('div');
    this.#labelLayer.className = 'bi-node-label-layer';
    this.#labelLayer.setAttribute('role', 'presentation');
    document.body.appendChild(this.#labelLayer);
    labels.forEach((label) => {
      const placeholder = document.createComment(`BI label ${label.dataset.opticalNode ?? ''}`);
      label.before(placeholder);
      this.#labelPlaceholders.set(label, placeholder);
      this.#labelLayer.appendChild(label);
    });
    // The full-resolution hero mesh (39k triangles) was being drawn once per
    // analytical node. These smaller bubbles stay optically smooth with a
    // dedicated, shared 2.1k-triangle sphere instead.
    this.#geometry = new SphereGeometry(1, 40, 28);
    this.#fusion = new GlassFusion(scene, sphereMaterial);

    NODE_DATA.forEach((data, index) => {
      const material = sphereMaterial.clone();
      // The node is much smaller than the hero shell. Keep its optical path
      // proportionate to its radius so the center stays clear rather than milky.
      material.thickness = 0.72;
      material.roughness = 0.012;
      material.clearcoatRoughness = 0.012;
      material.dispersion = 0.001;
      material.color.set('#344153');
      material.attenuationColor.set('#0b1018');
      material.attenuationDistance = 0.72;
      // A travelling surface wave changes the silhouette and the reflected
      // studio lights together. Each cloned material owns its own phase.
      const wave = new Vector4();
      material.onBeforeCompile = shader => {
        shader.uniforms.uWave = { value: wave };
        shader.fragmentShader = 'uniform vec4 uWave;\n' + prismFunctions + shader.fragmentShader
          .replace('#include <premultiplied_alpha_fragment>',
            'gl_FragColor.rgb = refrayGlass(gl_FragColor.rgb, normal, geometryViewDir, uWave.z * 0.18, 0.23);');
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform vec4 uWave;')
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
            vec3 axis = normalize(vec3(uWave.xy, 0.62));
            float d = dot(normal, axis);
            float phase = d * 6.0 - uWave.z;
            float offset = uWave.w * sin(phase);
            objectNormal -= (axis - normal * d) * (6.0 * uWave.w * cos(phase));`)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * offset;');
      };

      const mesh = new Mesh(this.#geometry, material);
      mesh.name = `REFRAY analytical node ${data.index} ${data.word}`;
      mesh.visible = false;
      scene.add(mesh);

      material.emissive.set('#dceaff');
      material.emissiveIntensity = 0;

      const label = labels[index];
      label.setAttribute('aria-label', `${data.index} ${data.word}`);
      this.#nodes.push({
        mesh, label, direction: new Vector3(...data.dir).normalize(),
        wave, attraction: new Vector2(), focus: 0,
      });
    });
  }

  update(progress: number, sphere: Group, baseScale: number, camera: Camera,
    viewport: { width: number; height: number }, reducedMotion: boolean, dt: number, time: number, pointer: Vector2) {
    const { width, height } = viewport;
    const mobile = width <= 700;
    const chapterExit = 1 - smooth(1, 1.24, progress);
    const phase = fusionPhase(progress);
    const outsideSequence = phase >= 1.79;
    if (progress === this.#lastProgress && outsideSequence) return 1;
    if (progress !== this.#lastProgress) {
      this.#lastProgress = progress;
      const leave = smooth(0.06, 0.36, progress);
      this.heroOpacity = 1 - leave;
      this.#heroElements.forEach((element, index) => {
        const distance = index === 0 ? 34 : 18;
        element.style.opacity = String(this.heroOpacity);
        element.style.transform = `translate3d(0,${-distance * leave}px,0)`;
      });
      this.#setReveal('--bi-heading', smooth(0.87, 0.96, progress) * chapterExit);
      this.#setReveal('--bi-subtitle', smooth(0.89, 0.98, progress) * chapterExit);
      this.#setReveal('--bi-kicker', smooth(0.9, 0.99, progress) * chapterExit);
      this.#setReveal('--bi-foot', smooth(0.91, 1, progress) * chapterExit);
    }

    if (outsideSequence) {
      this.#fusion.update(phase, camera, sphere.position, 0, this.#nodes);
      this.#nodes.forEach((node) => {
        const { mesh, label, wave, attraction } = node;
        node.focus = 0;
        mesh.visible = false;
        label.style.visibility = 'hidden';
        wave.w = 0;
        attraction.set(0, 0);
      });
      return 1;
    }

    const coreScale = 0.22 * smooth(1.09, 1.32, phase) + 0.78 * smooth(1.3, 1.79, phase);
    const radius = 1.21 * baseScale * coreScale;
    const units = 2 * camera.position.distanceTo(sphere.position) / (height * camera.projectionMatrix.elements[5]);
    const nodeRadius = units * (mobile ? Math.min(width * 0.168, height * 0.081) : Math.min(height * 0.108, width * 0.078));
    const idle = reducedMotion ? 0 : 1 - smooth(1, 1.38, phase);

    this.#nodes.forEach((node, index) => {
      const side = index < 3 ? -1 : 1;
      const row = index % 3 - 1;
      const arrival = 1.49 + (mobile ? mobileArrival : desktopArrival)[index] * 0.056;
      const travel = 1 - smooth(arrival - 0.49, arrival, phase);
      const birth = 1 - smooth(arrival - 0.092, arrival, phase);
      const driftPhase = time * 0.001 + index * 1.91;
      const target = this.#offset.set(
        side * width * (mobile ? 0.226 : 0.395 - Math.abs(row) * 0.024) * units,
        (mobile ? -0.15 - row * 0.183 : -row * 0.268) * height * units,
        0,
      );
      const direction = this.#temp.copy(node.direction).applyQuaternion(sphere.quaternion);
      node.mesh.position.copy(sphere.position)
        .addScaledVector(direction, (1 - travel) * radius * 0.65)
        .addScaledVector(target, travel);
      const arc = Math.sin(travel * Math.PI) * nodeRadius;
      node.mesh.position.y += arc * (row ? -row : side) * 0.54;
      node.mesh.position.z += arc * 0.76;
      const driftX = Math.cos(driftPhase * 0.75) * 0.092;
      const driftY = Math.sin(driftPhase * 0.91) * (mobile ? 0.065 : 0.125);
      this.#temp.copy(node.mesh.position).project(camera);
      const dx = (pointer.x - (this.#temp.x + 1) * width / 2) * units / nodeRadius;
      const dy = ((1 - this.#temp.y) * height / 2 - pointer.y) * units / nodeRadius;
      const focus = idle * (1 - smooth(0.65, 1.9, Math.hypot(dx, dy)));
      const damping = 1 - Math.exp(-dt / (focus > node.focus ? 0.14 : 0.46));
      node.focus += (focus - node.focus) * damping;
      node.attraction.x += (dx * focus - node.attraction.x) * damping;
      node.attraction.y += (dy * focus - node.attraction.y) * damping;
      const { x, y } = node.attraction;
      node.mesh.position.x += nodeRadius * idle * (driftX + x * 0.19);
      node.mesh.position.y += nodeRadius * idle * (driftY + y * 0.19);
      node.wave.set(x + 0.43 * side, y + 0.38, reducedMotion ? 0 : driftPhase * 4.1, idle * (0.004 + 0.024 * node.focus));
      node.mesh.scale.setScalar(Math.max(0.0001, nodeRadius * birth * (mobile ? 0.48 + 0.52 * travel : 1)));
      node.mesh.visible = birth > 0.008;
      const labelProgress = smooth(0.82, 1, travel) * birth * (1 - smooth(1.03, 1.31, phase));
      node.label.style.visibility = labelProgress > 0.005 ? 'visible' : 'hidden';
      if (labelProgress <= 0.005) return;
      this.#temp.copy(node.mesh.position).project(camera);
      const cx = (this.#temp.x + 1) * width / 2;
      const cy = (1 - this.#temp.y) * height / 2;
      node.label.style.transform = `translate3d(${cx}px,${cy}px,0) translate(-50%,-50%) scale(${0.92 + 0.08 * labelProgress})`;
      node.label.style.opacity = String(labelProgress);
    });
    this.#fusion.update(phase, camera, sphere.position, radius, this.#nodes);
    return coreScale;
  }

  #setReveal(name: string, value: number) {
    const reveal = MathUtils.clamp(value, 0, 1);
    this.#section.style.setProperty(name, String(reveal));
    const blurName = `${name}-blur`;
    this.#section.style.setProperty(blurName, `${(1 - reveal) * 7}px`);
    this.#section.style.setProperty(`${name}-rise`, `${(1 - reveal) * (this.#lastProgress > 1 ? -24 : 12)}px`);
  }

  dispose() {
    this.#fusion.dispose();
    this.#nodes.forEach(({ mesh }) => {
      mesh.removeFromParent();
      mesh.material.dispose();
    });
    this.#labelPlaceholders.forEach((placeholder, label) => {
      label.remove();
      placeholder.replaceWith(label);
    });
    this.#labelLayer.remove();
    this.#geometry.dispose();
    this.#heroElements.forEach((element) => {
      element.style.removeProperty('opacity');
      element.style.removeProperty('transform');
    });
    ['--bi-heading', '--bi-subtitle', '--bi-kicker', '--bi-foot', '--bi-heading-blur', '--bi-subtitle-blur', '--bi-kicker-blur', '--bi-foot-blur', '--bi-heading-rise', '--bi-subtitle-rise', '--bi-kicker-rise', '--bi-foot-rise'].forEach((name) => { this.#section.style.removeProperty(name); });
    delete this.#section.dataset.sequenceReady;
  }

  get nodeCount() { return this.#nodes.length; }

  setDiagnosticMaterial(mode: 'baseline' | 'basic' | 'no-transmission' | 'no-dispersion') {
    this.#nodes.forEach(({ mesh }) => {
      const material = mesh.material;
      if (mode === 'basic') {
        material.transmission = 0;
        material.roughness = 0.62;
        material.clearcoat = 0;
        material.dispersion = 0;
        material.envMapIntensity = 0;
      } else {
        material.transmission = mode === 'no-transmission' ? 0 : 1;
        material.roughness = 0.012;
        material.clearcoat = 0.28;
        material.dispersion = mode === 'no-dispersion' ? 0 : 0.001;
        material.envMapIntensity = 1.1;
      }
      material.needsUpdate = true;
    });
  }
}
