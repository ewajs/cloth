import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';

const weightsStub = fileURLToPath(
  new URL('./src/engines/nedo/weightsModuleStub.ts', import.meta.url),
);

/**
 * nedo-web-sim inlines all its pretrained checkpoints as base64 into `dist/weights/index.js`
 * (~5 MB of JS). Redirect that module to our stub, which loads only the FP16 deformable checkpoint
 * as a separate asset (see weightsSource.ts).
 */
function nedoWeightsAsAsset(): Plugin {
  return {
    name: 'nedo-weights-as-asset',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './weights/index.js' && importer?.includes('nedo-web-sim')) return weightsStub;
      return null;
    },
  };
}

// The demo is served from GitHub Pages as a project site, i.e. under `/cloth/`.
// Override with BASE_PATH (e.g. `BASE_PATH=/ npm run build`) for other hosts.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/cloth/',
  plugins: [nedoWeightsAsAsset()],
  resolve: {
    // nedo-web-sim and three/addons import bare `three`; point it at the WebGPU build so the app
    // ships a single copy of three's core (and `instanceof` checks keep working).
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  optimizeDeps: {
    // Keep nedo-web-sim out of dev pre-bundling so the weights redirect above applies in `vite dev` too.
    exclude: ['nedo-web-sim'],
  },
  test: {
    // Agent worktrees live under .claude/worktrees/ inside the checkout; their copies of the tests
    // are not this checkout's.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
  build: {
    target: 'es2022',
    // three/webgpu alone is ~700 KB minified; that is expected for this demo.
    chunkSizeWarningLimit: 1500,
  },
});
