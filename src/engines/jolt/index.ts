import type { EngineFactory } from '../types';
import { JOLT_INFO } from './info';

/**
 * Jolt entry point. Runs everywhere WebAssembly does, so it is the fallback when WebGPU is missing.
 * The WASM module is only downloaded when `create` runs.
 */
export const joltFactory: EngineFactory = {
  info: JOLT_INFO,
  isSupported: () => typeof WebAssembly === 'object',
  create: async () => {
    const [{ loadJolt }, { createJoltEngine }] = await Promise.all([
      import('./loadJolt'),
      import('./JoltEngine'),
    ]);
    return createJoltEngine(await loadJolt());
  },
};
