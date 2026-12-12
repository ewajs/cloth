import initJolt from 'jolt-physics/wasm';
import wasmUrl from 'jolt-physics/jolt-physics.wasm.wasm?url';
import type { JoltModule } from './JoltEngine';

let loading: Promise<JoltModule> | null = null;

/**
 * Loads the single-threaded WASM build once. The .wasm file is a separate Vite asset (not inlined
 * as base64), and single-threaded means no cross-origin isolation headers, which GitHub Pages lacks.
 */
export function loadJolt(): Promise<JoltModule> {
  loading ??= initJolt({ locateFile: () => wasmUrl }).catch((error: unknown) => {
    loading = null; // let a later engine switch retry
    throw error;
  });
  return loading;
}
