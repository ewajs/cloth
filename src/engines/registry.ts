import { joltFactory } from './jolt';
import { nedoFactory } from './nedo';
import type { EngineContext, EngineFactory } from './types';
import { veilFactory } from './veil';

/**
 * Every engine the demo offers, in order of preference: the first supported one is the default
 * (Veil on WebGPU, Jolt elsewhere; docs/veil-gate.md is why Veil). The settings list them in this
 * order. Adding an engine means adding a folder under `engines/` and one line here.
 */
export const ENGINES: readonly EngineFactory[] = [veilFactory, nedoFactory, joltFactory];

export function defaultEngine(ctx: EngineContext): EngineFactory | null {
  return ENGINES.find((e) => e.isSupported(ctx)) ?? null;
}
