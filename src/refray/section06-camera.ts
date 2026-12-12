import { CatmullRomCurve3, MathUtils, type PerspectiveCamera, Vector3 } from 'three';
import { phoneGrowthTarget, tabletGrowthTarget } from './phone-camera-poses';

const START_PROGRESS = 4.1;
const ARRIVAL_PROGRESS = 5;

/** Camera choreography for the Section 05 → 06 handoff. All poses are absolute and seekable. */
export class Section06Camera {
  readonly #camera: PerspectiveCamera;
  #compact: boolean;
  #phone: boolean;
  readonly #reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  readonly #desktopPosition = this.#curve([
    [0, 0.08, 5.3],       // Section 05 camera, exact handoff pose
    [0.18, -0.22, 4.12],  // begin the dolly and descend
    [0.55, -0.8, 2.45],   // arc toward the lower front edge
    [0.45, -1.02, 1.12],  // tangent flyby, clear of the glass
    [0.2, -0.96, 2.05],   // emerge from the optical pass
    [-0.65, -0.95, 3.85], // low, settled composition above the studio floor
  ]);
  readonly #arcPosition = this.#curve([
    [0, 0.08, 5.3], [0.18, -0.22, 4.12], [0.55, -0.8, 2.45], [0.45, -1.02, 1.12], [-0.65, -0.95, 3.85],
  ]);
  readonly #straightPosition = this.#curve([[0, 0.08, 5.3], [-0.65, -0.95, 3.85]]);
  readonly #desktopTarget = this.#curve([
    [0, 0, 0],
    [0.08, -0.05, 0],
    [0.58, -0.32, 0.02],
    [0.76, -0.64, 0.04],
    [0.38, -0.86, 0],
    [0.18, -1.2, 0],
  ]);
  readonly #arcTarget = this.#curve([
    [0, 0, 0], [0.08, -0.05, 0], [0.58, -0.32, 0.02], [0.76, -0.64, 0.04], [0.18, -1.2, 0],
  ]);
  readonly #straightTarget = this.#curve([[0, 0, 0], [0.18, -1.2, 0]]);
  readonly #compactPosition = this.#curve([
    [0, 0.08, 9.2], [0.14, -0.12, 8.7], [0.16, -0.2, 8.15], [0, -0.18, 8.05],
  ]);
  readonly #compactTarget = this.#curve([
    [0, 0, 0], [-0.22, -0.06, 0], [-0.75, -0.23, 0], tabletGrowthTarget.toArray(),
  ]);
  readonly #phoneTarget = this.#curve([
    [0, 0, 0], [-0.12, -0.8, 0], [-0.45, -2.12, 0], phoneGrowthTarget.toArray(),
  ]);
  readonly #positionScratch = new Vector3();
  readonly #targetScratch = new Vector3();
  #minClearance = Number.POSITIVE_INFINITY;
  #variant: 'straight' | 'arc' | 'flyby' = 'flyby';

  constructor(camera: PerspectiveCamera, width: number, sphereRadius: number) {
    this.#camera = camera;
    this.#compact = width < 900;
    this.#phone = width <= 700;
    this.#minClearance = this.#measureClearance(sphereRadius);
  }

  #curve(points: number[][]) {
    return new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal', 0.42);
  }

  #measureClearance(radius: number) {
    const path = this.#compact ? this.#compactPosition : this.#positionForVariant();
    let minDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= 240; i++) {
      const t = i / 240;
      const position = path.getPointAt(t);
      const sphereY = 0.13 - 0.35 * MathUtils.smoothstep(t, 0, 0.18);
      minDistance = Math.min(minDistance, position.distanceTo(new Vector3(1.34, sphereY, 0)) - radius * 0.98);
    }
    return minDistance;
  }

  update(progress: number) {
    if (progress < START_PROGRESS || progress >= ARRIVAL_PROGRESS) return;
    const desktop = !this.#compact;
    const travel = MathUtils.smoothstep(progress, START_PROGRESS, ARRIVAL_PROGRESS);
    const path = desktop ? this.#positionForVariant() : this.#compactPosition;
    const aim = desktop ? this.#targetForVariant() : this.#phone ? this.#phoneTarget : this.#compactTarget;
    const position = path.getPointAt(travel, this.#positionScratch);
    const target = aim.getPointAt(travel, this.#targetScratch);
    this.#camera.position.copy(position);
    this.#camera.lookAt(target);
    if (desktop && !this.#reducedMotion.matches) {
      this.#camera.rotateZ(MathUtils.degToRad(4.2 * Math.sin(Math.PI * travel)));
    }
    this.#camera.fov = 35;
    this.#camera.updateProjectionMatrix();
    this.#camera.updateMatrixWorld(true);
  }

  get minimumClearance() { return this.#minClearance; }
  get phoneMode() { return this.#phone; }
  get variant() { return this.#variant; }

  #positionForVariant() {
    return this.#variant === 'straight' ? this.#straightPosition : this.#variant === 'arc' ? this.#arcPosition : this.#desktopPosition;
  }

  #targetForVariant() {
    return this.#variant === 'straight' ? this.#straightTarget : this.#variant === 'arc' ? this.#arcTarget : this.#desktopTarget;
  }

  setVariant(variant: 'straight' | 'arc' | 'flyby') {
    this.#variant = variant;
    this.#minClearance = this.#measureClearance(1.21);
  }

  resize(width: number) {
    this.#compact = width < 900;
    this.#phone = width <= 700;
  }
}
