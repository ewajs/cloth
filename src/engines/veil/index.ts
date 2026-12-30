import type { EngineFactory } from '../types';
import { VEIL_INFO } from './info';

/**
 * Veil entry point: our own XPBD solver on WebGPU. Kept tiny on purpose: the solver and its shaders
 * are only downloaded when `create` runs.
 */
export const veilFactory: EngineFactory = {
  info: VEIL_INFO,
  isSupported: ({ renderer }) =>
    (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true,
  create: async (ctx) => (await import('./VeilEngine')).createVeilEngine(ctx),
};
