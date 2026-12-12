import { joltFactory } from './jolt';
import { nedoFactory } from './nedo';
import type { EngineContext, EngineFactory } from './types';

/**
 * Every engine the demo offers, in order of preference: the first supported one is the default.
 * Adding an engine means adding a folder under `engines/` and one line here.
 */
export const ENGINES: readonly EngineFactory[] = [nedoFactory, joltFactory];

export function defaultEngine(ctx: EngineContext): EngineFactory | null {
  return ENGINES.find((e) => e.isSupported(ctx)) ?? null;
}
