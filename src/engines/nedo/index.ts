import type { EngineFactory } from '../types';
import { NEDO_INFO } from './info';

/**
 * NeDO entry point. Kept tiny on purpose: the solver, its Three.js bindings and the weights are only
 * downloaded when `create` runs.
 */
export const nedoFactory: EngineFactory = {
  info: NEDO_INFO,
  isSupported: ({ renderer }) =>
    (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true,
  create: async (ctx) => (await import('./NedoEngine')).createNedoEngine(ctx),
};
