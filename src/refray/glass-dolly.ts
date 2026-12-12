import { MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three';

/** Define the pullback by the projected silhouette, then solve the camera
 * position. Interpolating aim and position separately creates lateral reversals. */
export class GlassDolly {
  readonly #start = new Vector3();
  readonly #end = new Vector3();
  readonly #orientation = new Quaternion();
  readonly #endRotation = new Quaternion();
  readonly #local = new Vector3();

  #frame(camera: PerspectiveCamera, center: Vector3, radius: number, out: Vector3) {
    out.copy(center).sub(camera.position).applyQuaternion(this.#orientation.copy(camera.quaternion).invert());
    const depth = -out.z;
    const projection = depth / (depth * depth - radius * radius);
    out.set(out.x * projection, out.y * projection, depth);
  }

  update(camera: PerspectiveCamera, center: Vector3, radius: number, t: number,
         start: Vector3, startAim: Vector3, end: Vector3, endAim: Vector3) {
    camera.position.copy(end);
    camera.lookAt(endAim);
    this.#frame(camera, center, radius, this.#end);
    this.#endRotation.copy(camera.quaternion);
    camera.position.copy(start);
    camera.lookAt(startAim);
    this.#frame(camera, center, radius, this.#start);
    // Interpolate zoom in stops. All projected coordinates share the same ease.
    const depth = this.#start.z * (this.#end.z / this.#start.z) ** t;
    const scale = depth - radius * radius / depth;
    this.#local.set(MathUtils.lerp(this.#start.x, this.#end.x, t) * scale,
      MathUtils.lerp(this.#start.y, this.#end.y, t) * scale, -depth);
    camera.quaternion.slerp(this.#endRotation, t);
    camera.position.copy(center).sub(this.#local.applyQuaternion(camera.quaternion));
  }
}
