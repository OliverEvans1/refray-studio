import * as THREE from 'three';

/**
 * Commercial Leica/Hasselblad-grade studio softbox reflection environment
 * generated via PMREMGenerator. Pairs crisp high-luminance strip softboxes
 * with dark negative-fill flags so beveled anodized aluminum, brushed titanium,
 * and multi-coated optical glass show deep realistic contrast.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0d0f13);

  const addPanel = (
    w: number,
    h: number,
    color: [number, number, number],
    pos: [number, number, number],
    lookOrigin = true,
    rot?: [number, number, number]
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color[0], color[1], color[2]),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) {
      mesh.rotation.set(rot[0], rot[1], rot[2]);
    } else if (lookOrigin) {
      mesh.lookAt(0, 0, 0);
    }
    envScene.add(mesh);
  };

  // Primary overhead long strip cyclorama softbox (creates crisp longitudinal sheen on barrels)
  addPanel(16, 3.6, [5.6, 5.7, 6.0], [0, 8.5, 1.5], false, [Math.PI / 2, 0, 0]);
  // Secondary offset overhead catch-strip for double-bevel highlights
  addPanel(12, 1.4, [3.2, 3.4, 3.9], [0, 7.6, -4.2], true);

  // Dark negative-fill flags adjacent to overhead softbox for razor-sharp metallic edge contrast
  addPanel(14, 5.0, [0.02, 0.02, 0.03], [-7.5, 4.5, 4.5], true);
  addPanel(14, 5.0, [0.02, 0.02, 0.03], [7.8, 3.8, 5.2], true);

  // Left cool architectural fill softbox
  addPanel(9.5, 6.5, [2.7, 3.1, 3.8], [-10, 1.5, 1.8], true);

  // Right crisp warm-white rim light strip (defines titanium body chamfers)
  addPanel(2.8, 12.5, [4.8, 4.5, 4.2], [9.5, 1.2, -3.2], true);

  // Subtle top-back crown kicker for silhouette separation
  addPanel(10, 2.2, [4.0, 4.3, 4.9], [0, 5.5, -8.5], true);

  // Subtle warm-amber lower optical reflection accent card (gives glass depth)
  addPanel(5.2, 2.0, [1.8, 0.62, 0.28], [-3.8, -3.8, -6.5], true);

  // Soft neutral studio floor bounce card
  addPanel(18, 18, [0.42, 0.45, 0.5], [0, -7.5, 0], false, [-Math.PI / 2, 0, 0]);

  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });

  return envRT.texture;
}
