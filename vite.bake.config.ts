import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// A one-off config to build the bake page on its own.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist_bake',
    emptyOutDir: true,
    rollupOptions: {
      input: { bake: resolve(__dirname, 'bake.html') },
    },
  },
});
