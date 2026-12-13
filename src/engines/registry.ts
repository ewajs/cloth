import { joltFactory } from './jolt';
import { nedoFactory } from './nedo';
import type { EngineContext, EngineFactory } from './types';
import { veilFactory } from './veil';

/**
 * Every engine the demo offers, in order of preference: the first supported one is the default.
 * Adding an engine means adding a folder under `engines/` and one line here. Veil is last: on the
 * decision-gate branch it is picked by hand (`?engine=veil`) and compared with `?vs=`.
 */
export const ENGINES: readonly EngineFactory[] = [nedoFactory, joltFactory, veilFactory];

export function defaultEngine(ctx: EngineContext): EngineFactory | null {
  return ENGINES.find((e) => e.isSupported(ctx)) ?? null;
}
