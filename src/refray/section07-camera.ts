import { GlassDolly } from './glass-dolly';
import { CatmullRomCurve3, MathUtils, type PerspectiveCamera, Vector3 } from 'three';
import { phoneGrowthPosition, phoneGrowthTarget, phonePricingPosition, phonePricingTarget, tabletGrowthTarget, tabletPricingPosition, tabletPricingTarget } from './phone-camera-poses';

const START = 5;
const DEPART = 5.02;
const STABILIZE = 5.96;
export type Section07Trajectory = 'linear' | 'cinematic-arc' | 'wide-reveal';
/** Scroll-seekable pullback from the exact Section 06 endpoint into the pricing wide shot. */
export class Section07Camera {
  readonly #camera: PerspectiveCamera;
  #compact = false;
  #phone = false;
  #trajectory: Section07Trajectory = 'wide-reveal';
  readonly #linearStart = new Vector3(-0.65, -0.95, 3.85);
  readonly #linearTargetStart = new Vector3(0.18, -1.2, 0);
  readonly #wideEnd = new Vector3(-7.8, 1.05, 20.5);
  readonly #wideTargetEnd = new Vector3(-7.8, -0.6, 0);
  readonly #dolly = new GlassDolly();
  readonly #end = new Vector3();
  readonly #endAim = new Vector3();
  readonly #arcPositions = new CatmullRomCurve3([
    new Vector3(-0.65, -0.95, 3.85),
    new Vector3(-0.9, -0.45, 5.2),
    new Vector3(-0.1, 0.3, 8.0),
    new Vector3(1.3, 0.95, 12.0),
    new Vector3(-2.6, 1.05, 17.0),
    new Vector3(-7.8, 1.05, 20.5),
  ], false, 'centripetal');
  readonly #arcTargets = new CatmullRomCurve3([
    new Vector3(0.18, -1.2, 0),
    new Vector3(0.16, -1.1, 0),
    new Vector3(0.05, -0.8, 0),
    new Vector3(-1.0, -0.62, 0),
    new Vector3(-4.6, -0.6, 0),
    new Vector3(-7.8, -0.6, 0),
  ], false, 'centripetal');
  readonly #compactStart = new Vector3(0, -0.18, 8.05);
  readonly #target = new Vector3();
  constructor(camera: PerspectiveCamera, width: number) {
    this.#camera = camera;
    this.resize(width);
  }

  resize(width: number) {
    this.#compact = width < 900;
    this.#phone = width <= 700;
  }
  setTrajectory(trajectory: Section07Trajectory) { this.#trajectory = trajectory; }
  get trajectory() { return this.#trajectory; }

  update(progress: number, center: Vector3, radius: number, framingOffset: number) {
    if (progress < START || progress >= 6) return;
    this.#camera.fov = 35;
    const t = MathUtils.smoothstep(progress, DEPART, STABILIZE);
    this.#end.copy(this.#wideEnd);
    this.#endAim.copy(this.#wideTargetEnd);
    this.#end.x += framingOffset;
    this.#endAim.x += framingOffset;
    if (this.#compact || this.#trajectory === 'wide-reveal') {
      this.#dolly.update(this.#camera, center, radius, t,
        this.#phone ? phoneGrowthPosition : this.#compact ? this.#compactStart : this.#linearStart,
        this.#phone ? phoneGrowthTarget : this.#compact ? tabletGrowthTarget : this.#linearTargetStart,
        this.#phone ? phonePricingPosition : this.#compact ? tabletPricingPosition : this.#end,
        this.#phone ? phonePricingTarget : this.#compact ? tabletPricingTarget : this.#endAim);
    } else if (this.#trajectory === 'linear') {
      this.#camera.position.copy(this.#linearStart).lerp(this.#end, t);
      this.#camera.lookAt(this.#target.copy(this.#linearTargetStart).lerp(this.#endAim, t));
    } else {
      this.#arcPositions.getPointAt(t, this.#camera.position);
      this.#arcTargets.getPointAt(t, this.#target);
      this.#camera.position.x += framingOffset * t;
      this.#target.x += framingOffset * t;
      this.#camera.lookAt(this.#target);
    }
    this.#camera.updateProjectionMatrix();
    this.#camera.updateMatrixWorld(true);
  }

}
