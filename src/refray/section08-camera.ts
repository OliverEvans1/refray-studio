import { CatmullRomCurve3, MathUtils, type PerspectiveCamera, Vector3 } from 'three';
import { phonePricingPosition, phonePricingTarget, tabletPricingPosition, tabletPricingTarget } from './phone-camera-poses';

const START = 6;
const END = 7;

/** Camera-only pull-in from the stable Pricing wide shot to the Contact macro composition. */
export class Section08Camera {
  readonly #camera: PerspectiveCamera;
  #compact = false;
  #phone = false;
  readonly #desktopPositions = new CatmullRomCurve3([
    new Vector3(-7.8, 1.05, 20.5),
    new Vector3(-6.0, 1.6, 16.4),
    new Vector3(-3.3, 1.85, 10.8),
    new Vector3(-0.2, 0.95, 6.1),
    new Vector3(2.02, -0.22, 3.35),
  ], false, 'centripetal');
  readonly #desktopTargets = new CatmullRomCurve3([
    new Vector3(-7.8, -0.6, 0),
    new Vector3(-5.4, -0.3, 0),
    new Vector3(-2.2, -0.12, 0),
    new Vector3(0.35, -0.04, 0),
    new Vector3(2.02, -0.22, 0),
  ], false, 'centripetal');
  readonly #compactPositions = new CatmullRomCurve3([
    tabletPricingPosition,
    new Vector3(-0.88, 1, 12.5),
    new Vector3(0.12, 0.8, 8.3),
    new Vector3(0.98, 0.5, 6.05),
  ], false, 'centripetal');
  readonly #compactTargets = new CatmullRomCurve3([
    tabletPricingTarget,
    new Vector3(-1.36, 0.68, 0),
    new Vector3(0.1, 0.85, 0),
    new Vector3(0.98, 0.5, 0),
  ], false, 'centripetal');
  readonly #phonePositions = new CatmullRomCurve3([
    phonePricingPosition,
    new Vector3(-0.5, -0.45, 12.2),
    new Vector3(0.1, -1.25, 8.2),
    new Vector3(1.5, -2.0, 5.55),
  ], false, 'centripetal');
  readonly #phoneTargets = new CatmullRomCurve3([
    phonePricingTarget,
    new Vector3(-1.14, -3.2, 0),
    new Vector3(0.4, -2.5, 0),
    new Vector3(1.5, -2.0, 0),
  ], false, 'centripetal');

  constructor(camera: PerspectiveCamera, width: number) {
    this.#camera = camera;
    this.#compact = width < 900;
    this.#phone = width <= 700;
  }

  resize(width: number) {
    this.#compact = width < 900;
    this.#phone = width <= 700;
  }

  update(progress: number) {
    if (progress < START) return;
    const raw = MathUtils.clamp((progress - START) / (END - START), 0, 1);
    const t = MathUtils.smoothstep(raw, 0.07, 0.94);
    const positions = this.#phone ? this.#phonePositions : this.#compact ? this.#compactPositions : this.#desktopPositions;
    const targets = this.#phone ? this.#phoneTargets : this.#compact ? this.#compactTargets : this.#desktopTargets;
    this.#camera.fov = 35;
    this.#camera.position.copy(positions.getPointAt(t));
    this.#camera.lookAt(targets.getPointAt(t));
    this.#camera.updateProjectionMatrix();
    this.#camera.updateMatrixWorld(true);
  }
}
