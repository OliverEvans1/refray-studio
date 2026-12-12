import { Group, Mesh } from 'three';
import type { Material } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadOptics(url: string) {
  const { scene } = await new GLTFLoader().loadAsync(url);
  const parts: Mesh[] = [];
  scene.traverse((object) => { if (object instanceof Mesh) parts.push(object); });
  const shell = parts.find((object) => object.name === 'Shell');
  const lenses = parts.filter((object) => object.name.startsWith('Lens')).sort(
    (a, b) => a.position.z - b.position.z,
  );
  const importedMaterials = new Set(parts.flatMap(
    (part): Material[] => Array.isArray(part.material) ? part.material : [part.material],
  ));
  for (const material of importedMaterials) material.dispose();
  if (!shell || lenses.length !== 3 || parts.length !== 4) {
    for (const part of parts) part.geometry.dispose();
    throw new Error('Optical assembly requires one Shell and three Lens meshes.');
  }

  const root = new Group();
  const interior = new Group();
  root.add(shell, interior);
  interior.add(...lenses);
  const rest = lenses.map((lens) => lens.position.clone());
  return {
    root, shell, interior, lenses,
    pose(time: number, amount: number, x: number, y: number) {
      lenses.forEach((lens, index) => {
        const depth = index - 1;
        const separation = 1 - amount * 0.045;
        lens.position.copy(rest[index]);
        lens.position.x += depth * 0.035 * amount * x;
        lens.position.y += depth * 0.03 * amount * y + Math.sin(time * 0.52 + index) * 0.009;
        lens.position.z *= separation;
        lens.rotation.set(depth * y * amount * 0.06, x * amount * -0.07, depth * amount * 0.095);
      });
    },
    dispose() {
      root.removeFromParent();
      for (const part of parts) part.geometry.dispose();
    },
  };
}

export type OpticalGeometry = Awaited<ReturnType<typeof loadOptics>>;
