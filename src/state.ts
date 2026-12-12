import type { FabricId } from './engines/types';
import { parseCustomColor, type ColorChoice, type ColorId } from './fabrics';
import type { SizeId } from './garments/sizes';
import type { StyleId } from './garments/styles';
import type { DisplayId } from './scene/displays';

/**
 * Everything the visitor picked, as plain readonly data. The URL mirrors it, so any setup can be
 * shared (`?engine=jolt&display=form&style=long-v&size=m&fabric=lace&color=blush&compare`) and
 * browser tests can open it directly. `main.ts` is the one place that applies a new state to the panel, the stage and the URL.
 */
export interface AppState {
  /** Engine id, or `null` for the best one this browser supports. */
  readonly engine: string | null;
  readonly display: DisplayId;
  readonly style: StyleId;
  /** Size the dress form and the garment are graded to. */
  readonly size: SizeId;
  readonly fabric: FabricId;
  /** A swatch id, or a custom `#rrggbb` (written in the URL without `#`: `?color=c45a3b`). */
  readonly color: ColorChoice;
  /** Two engines side by side: `engine` on the left, the other one on the right. */
  readonly compare: boolean;
}

/** The ids each field accepts; the first one is the default. */
export interface StateOptions {
  readonly engines: readonly string[];
  readonly displays: readonly DisplayId[];
  readonly styles: readonly StyleId[];
  readonly sizes: readonly SizeId[];
  readonly fabrics: readonly FabricId[];
  readonly colors: readonly ColorId[];
}

/** URL parameter that turns on the diagnostics overlay and debug logs. */
const DEBUG_PARAM = 'debug';
/** URL switch for comparing two engines side by side. */
const COMPARE_PARAM = 'compare';

/** The state before the visitor picks anything: the best engine and the first of everything else. */
export function defaultState(options: StateOptions): AppState {
  return {
    engine: null,
    display: options.displays[0],
    style: options.styles[0],
    size: options.sizes[0],
    fabric: options.fabrics[0],
    color: options.colors[0],
    compare: false,
  };
}

/**
 * Reads the state from a URL query string (`location.search`). Unknown or missing values fall back
 * to the defaults, so an old or mistyped link still opens the demo.
 */
export function readState(search: string, options: StateOptions): AppState {
  const params = new URLSearchParams(search);
  const defaults = defaultState(options);
  const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
    const value = params.get(key);
    return allowed.find((id) => id === value) ?? fallback;
  };
  const engine = params.get('engine');
  const color = params.get('color') ?? '';
  return {
    engine: options.engines.find((id) => id === engine) ?? null,
    display: pick('display', options.displays, defaults.display),
    style: pick('style', options.styles, defaults.style),
    size: pick('size', options.sizes, defaults.size),
    fabric: pick('fabric', options.fabrics, defaults.fabric),
    color: options.colors.find((id) => id === color) ?? parseCustomColor(color) ?? defaults.color,
    compare: params.has(COMPARE_PARAM),
  };
}

/**
 * Writes the state as a query string, leaving out defaults so links stay short. Returns `''` when
 * everything is default. `debug` keeps the `?debug` switch in the URL.
 */
export function stateToSearch(state: AppState, options: StateOptions, debug = false): string {
  const defaults = defaultState(options);
  const parts: string[] = [];
  if (state.engine !== null) parts.push(`engine=${state.engine}`);
  for (const key of ['display', 'style', 'size', 'fabric', 'color'] as const) {
    if (state[key] !== defaults[key]) parts.push(`${key}=${state[key].replace('#', '')}`);
  }
  if (state.compare) parts.push(COMPARE_PARAM);
  if (debug) parts.push(DEBUG_PARAM);
  return parts.length === 0 ? '' : `?${parts.join('&')}`;
}

/** Whether the URL asks for the diagnostics overlay and debug logs (`?debug`). */
export function isDebug(search: string): boolean {
  return new URLSearchParams(search).has(DEBUG_PARAM);
}
