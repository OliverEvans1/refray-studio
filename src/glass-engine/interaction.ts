import { Raycaster, Spherical, Vector2, Vector3 } from 'three';
import type { Camera, Mesh, PerspectiveCamera } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class GlassInteraction {
  readonly orbit: OrbitControls;
  readonly pointer = new Vector2();
  hovered = false;
  enabled = true;
  #position = new Vector2();
  #inside = false;
  #dragging = false;
  #abort = new AbortController();
  #ray = new Raycaster();
  #orbitOffset = new Vector3();
  #spherical = new Spherical();

  constructor(canvas: HTMLCanvasElement, camera: PerspectiveCamera, invalidate: () => void) {
    const opts = { signal: this.#abort.signal };
    // Shells are in the presentation layer. The supplied hit list already
    // restricts selection to shells, independently of render-pass layers.
    this.#ray.layers.enableAll();
    this.orbit = new OrbitControls(camera, canvas);
    this.orbit.enablePan = false;
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.105;
    this.orbit.rotateSpeed = 0.65;
    this.orbit.zoomSpeed = 0.68;
    this.orbit.minDistance = 3.65;
    this.orbit.maxDistance = 10.2;
    this.orbit.minPolarAngle = Math.PI * 0.19;
    this.orbit.maxPolarAngle = Math.PI * 0.54;
    this.orbit.saveState();
    this.orbit.addEventListener('change', invalidate);
    this.orbit.addEventListener('start', () => { this.#dragging = true; canvas.classList.add('orbiting'); });
    const endDrag = () => {
      this.#dragging = false;
      canvas.classList.remove('orbiting');
      invalidate();
    };
    this.orbit.addEventListener('end', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag, opts);
    canvas.addEventListener('pointercancel', endDrag, opts);
    window.addEventListener('blur', () => {
      this.#inside = false;
      endDrag();
    }, opts);
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      if (this.#dragging && event.buttons === 0) endDrag();
      const bounds = canvas.getBoundingClientRect();
      this.#position.set(
        (event.clientX - bounds.left) / bounds.width * 2 - 1,
        1 - (event.clientY - bounds.top) / bounds.height * 2,
      );
      this.#inside = true;
      invalidate();
    }, opts);
    canvas.addEventListener('pointerleave', () => {
      this.#inside = false;
      invalidate();
    }, opts);
    canvas.addEventListener('keydown', (event) => {
      if (!this.orbit.enabled) return;
      const rotation: Record<string, [number, number]> = {
        ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12],
      };
      const shift = rotation[event.key];
      if (!shift) return;
      event.preventDefault();
      this.#spherical.setFromVector3(this.#orbitOffset.copy(camera.position).sub(this.orbit.target));
      this.#spherical.theta += shift[0];
      this.#spherical.phi += shift[1];
      camera.position.copy(this.#orbitOffset.setFromSpherical(this.#spherical).add(this.orbit.target));
      this.orbit.update();
      invalidate();
    }, opts);
  }

  update(camera: Camera, shells: Mesh[]) {
    this.hovered = false;
    this.pointer.set(0, 0);
    if (!this.enabled || !this.#inside || this.#dragging) return;
    this.#ray.setFromCamera(this.#position, camera);
    // Use the nearest visible shell if objects overlap on screen.
    const hit = this.#ray.intersectObjects(shells, false)[0];
    this.hovered = Boolean(hit);
    if (hit) this.pointer.copy(this.#position);
    return hit?.object;
  }

  reset() {
    this.orbit.reset();
    this.#inside = false;
    this.pointer.set(0, 0);
  }

  dispose() {
    this.#abort.abort();
    this.orbit.dispose();
  }
}
