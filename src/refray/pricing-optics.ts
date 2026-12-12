import { AdditiveBlending, CatmullRomCurve3, Color, MathUtils, Mesh, MeshBasicMaterial, Scene, TubeGeometry, Vector3 } from 'three';

interface Trail { halo: MeshBasicMaterial; core: MeshBasicMaterial }

/** World-space floor ribbons: their screen perspective changes only with the shared camera. */
export class PricingOptics {
  readonly #trails: Trail[] = [];
  readonly #meshes: Mesh[] = [];

  constructor(scene: Scene, floorY: number) {
    const ellipse = (rx: number, rz: number, start: number, end: number, count: number) => {
      const points: number[][] = [];
      for (let index = 0; index <= count; index += 1) {
        const angle = start + (end - start) * index / count;
        points.push([1.34 + Math.cos(angle) * rx, 7.5 + Math.sin(angle) * rz]);
      }
      return points;
    };
    const paths = [
      { color: '#ffc99a', points: ellipse(9.5, 4.8, 0, Math.PI * 2, 24), closed: true },
      { color: '#9dcaff', points: ellipse(9.9, 5.1, 0, Math.PI * 2, 24), closed: true },
    ];
    paths.forEach(({ color, points }, index) => {
      const closed = paths[index].closed;
      const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, floorY + 0.018 + index * 0.002, z)), closed, 'centripetal');
      const tint = new Color(color);
      const halo = new MeshBasicMaterial({ color: tint, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
      const core = new MeshBasicMaterial({ color: index === 1 ? '#cce6ff' : '#fff5e9', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
      const haloMesh = new Mesh(new TubeGeometry(curve, 200, 0.065, 8, closed), halo);
      const coreMesh = new Mesh(new TubeGeometry(curve, 200, 0.0045, 6, closed), core);
      haloMesh.renderOrder = 1;
      coreMesh.renderOrder = 2;
      scene.add(haloMesh, coreMesh);
      this.#meshes.push(haloMesh, coreMesh);
      this.#trails.push({ halo, core });
    });
  }

  update(progress: number) {
    const reveal = MathUtils.smoothstep(progress, 5.28, 5.84);
    const fade = 1 - MathUtils.smoothstep(progress, 6.78, 7);
    const strength = reveal * fade;
    for (const mesh of this.#meshes) mesh.visible = strength > 0.001;
    this.#trails.forEach(({ halo, core }, index) => {
      halo.opacity = strength * (index === 1 ? 0.05 : 0.07);
      core.opacity = strength * (index === 1 ? 0.52 : 0.8);
    });
  }

  dispose(_scene: Scene) {
    this.#meshes.forEach((mesh) => {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
    });
    this.#meshes.length = 0;
    this.#trails.length = 0;
  }
}
