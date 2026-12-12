import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Build separately after build:pages so the control website keeps its original chunks.
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  publicDir: false,
  plugins: [{
    name: 'refray-lab-isolation',
    enforce: 'pre',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename.endsWith('/stage.html')) return html;
        return readFileSync('refray-hero.html', 'utf8')
          .replace('/src/refray-hero.ts', '/glass-research/stage.ts')
          .replace('</head>', '<meta name="robots" content="noindex"><style>html{scrollbar-width:none}::-webkit-scrollbar{display:none}</style></head>');
      },
    },
    transform(code, id) {
      if (!id.endsWith('/src/refray/scene.ts')) return;
      // Keep production sources untouched. Fail closed if a hook changes upstream.
      const hook = (anchor: string, value: string) => {
        if (code.split(anchor).length !== 2) throw Error('Review lab adapter for ' + anchor);
        code = code.replace(anchor, () => value);
      };
      hook('gltfLoader.loadAsync(assetURL(`refray/models/${MODEL_FILE}`))',
        'labModel(() => gltfLoader.loadAsync(assetURL(`refray/models/${MODEL_FILE}`)))');
      hook('node.material = optical;',
        'node.material = labMaterial(optical, this.scene, this.#surface, this.#opticalCursor);');
      hook('    this.#section06Camera?.update(progress);', `
        this.#section06Camera?.update(progress);
        if (this.camera.userData.dolly) {
          this.camera.position.z /= this.camera.userData.dolly;
          this.camera.lookAt(0,0,0);
        }`);
      // Transfer the exact integrator state when another viewport joins mid-motion.
      const scalars = ['targetProgress','currentProgress','focus','focusTarget','lastFrame','turnTime','heroPointerPressure'];
      const vectors = ['pointerTarget','pointerCurrent','pointerClient','heroPointerDirection','opticalCursor'];
      hook('  inspect() {', `
        labMotion(state) {
          if (state) {
            ${scalars.map(k => 'this.#'+k+' = state.'+k+';').join('\n')}
            ${vectors.map(k => 'this.#'+k+'.fromArray(state.'+k+');').join('\n')}
          }
          return {
            ${scalars.map(k => k+': this.#'+k+',').join('\n')}
            ${vectors.map(k => k+': this.#'+k+'.toArray(),').join('\n')}
          };
        }
        inspect() {`);
      return "import { labModel, labMaterial } from '/glass-research/glass.ts';\n" + code;
    },
  }],
  build: {
    target: 'esnext', emptyOutDir: false, assetsDir: 'glass-research/assets',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: ['glass-research/index.html', 'glass-research/stage.html'] },
  },
});
