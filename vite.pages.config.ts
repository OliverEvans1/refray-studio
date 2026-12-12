import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  build: {
    target: 'esnext',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: { refrayHero: 'refray-hero.html' },
      output: { manualChunks: { three: ['three'] } },
    },
  },
});
