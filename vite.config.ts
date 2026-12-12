import { defineConfig } from 'vite';

// The demo is served from GitHub Pages as a project site, i.e. under `/cloth/`.
// Override with BASE_PATH (e.g. `BASE_PATH=/ npm run build`) for other hosts.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/cloth/',
  build: {
    target: 'es2022',
    // three/webgpu alone is ~700 KB minified; that is expected for this demo.
    chunkSizeWarningLimit: 1500,
  },
});
