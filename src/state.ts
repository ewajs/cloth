import type { FabricId } from './engines/types';
import { parseCustomColor, type ColorChoice, type ColorId } from './fabrics';
import { bodyToParam, comparedSize, parseBody, wornSize, type Body } from './garments/body';
import type { SizeId } from './garments/sizes';
import type { StyleId } from './garments/styles';
import type { DisplayId } from './scene/displays';
import type { PrintId } from './scene/print';

/**
 * What two stages side by side compare: the two engines on the same garment, or the same engine on
 * the picked size and the next one (see `comparedSize`).
 */
export type CompareMode = 'engines' | 'sizes';

/**
 * Everything the visitor picked, as plain readonly data. The URL mirrors it, so any setup can be
 * shared (`?engine=jolt&display=form&style=long-v&size=m&fabric=lace&print=dots&color=blush&compare`) and
 * browser tests can open it directly. `main.ts` is the one place that applies a new state to the panel, the stage and the URL.
 */
export interface AppState {
  /** Engine id, or `null` for the best one this browser supports. */
  readonly engine: string | null;
  readonly display: DisplayId;
  readonly style: StyleId;
  /** Size the garment is graded to, and the dress form too unless `body` shapes it. */
  readonly size: SizeId;
  /**
   * The visitor's measurements for the try-on (`?body=92-74-100`, cm): the dress form takes this
   * shape, and `size` is never smaller than the one recommended for it (see `withBody`).
   */
  readonly body: Body | null;
  readonly fabric: FabricId;
  /** A print on the fabric, or `none`. */
  readonly print: PrintId;
  /** A swatch id, or a custom `#rrggbb` (written in the URL without `#`: `?color=c45a3b`). */
  readonly color: ColorChoice;
  /**
   * Two stages side by side, or `null`. `engines` (`?compare`): `engine` on the left, the other one
   * on the right. `sizes` (`?compare=sizes`): `size` on the left, the next one on the right.
   */
  readonly compare: CompareMode | null;
  /** The fit map on the garment instead of its colors (`?fit`), shown on the dress form only. */
  readonly fit: boolean;
}

/** The ids each field accepts; the first one is the default. */
export interface StateOptions {
  readonly engines: readonly string[];
  readonly displays: readonly DisplayId[];
  readonly styles: readonly StyleId[];
  readonly sizes: readonly SizeId[];
  readonly fabrics: readonly FabricId[];
  readonly prints: readonly PrintId[];
  readonly colors: readonly ColorId[];
}

/** URL parameter that turns on the diagnostics overlay and debug logs. */
const DEBUG_PARAM = 'debug';
/** URL switch for comparing two engines side by side. */
const COMPARE_PARAM = 'compare';
/** URL switch for the fit map. */
const FIT_PARAM = 'fit';

/** Fabrics that were prints before prints had their own row, and what they mean now. */
const LEGACY_PRINT_FABRICS: Partial<Record<string, { fabric: FabricId; print: PrintId }>> = {
  dots: { fabric: 'satin', print: 'dots' },
  gingham: { fabric: 'cotton', print: 'gingham' },
};

/** The state before the visitor picks anything: the best engine and the first of everything else. */
export function defaultState(options: StateOptions): AppState {
  return {
    engine: null,
    display: options.displays[0],
    style: options.styles[0],
    size: options.sizes[0],
    body: null,
    fabric: options.fabrics[0],
    print: options.prints[0],
    color: options.colors[0],
    compare: null,
    fit: false,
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
  // Before prints had their own row they were fabrics: keep those links opening the same look.
  const legacy = LEGACY_PRINT_FABRICS[params.get('fabric') ?? ''];
  return withBody({
    engine: options.engines.find((id) => id === engine) ?? null,
    display: pick('display', options.displays, defaults.display),
    style: pick('style', options.styles, defaults.style),
    size: pick('size', options.sizes, defaults.size),
    fabric: legacy?.fabric ?? pick('fabric', options.fabrics, defaults.fabric),
    print:
      params.has('print') || !legacy ? pick('print', options.prints, defaults.print) : legacy.print,
    color: options.colors.find((id) => id === color) ?? parseCustomColor(color) ?? defaults.color,
    compare: !params.has(COMPARE_PARAM)
      ? null
      : params.get(COMPARE_PARAM) === 'sizes'
        ? 'sizes'
        : 'engines',
    fit: params.has(FIT_PARAM),
    body: parseBody(params.get('body')),
  });
}

/**
 * Keeps a state consistent with its body: the garment never in a size smaller than the one
 * recommended for the body (it would start out inside the form), and sizes compared only while
 * there is a size to compare with. Apply after every change.
 */
export function withBody(state: AppState): AppState {
  const size = wornSize(state.size, state.body);
  const compare =
    state.compare === 'sizes' && comparedSize(size, state.body) === null ? null : state.compare;
  return size === state.size && compare === state.compare ? state : { ...state, size, compare };
}

/**
 * Writes the state as a query string, leaving out defaults so links stay short. Returns `''` when
 * everything is default. `debug` keeps the `?debug` switch in the URL.
 */
export function stateToSearch(state: AppState, options: StateOptions, debug = false): string {
  const defaults = defaultState(options);
  const parts: string[] = [];
  if (state.engine !== null) parts.push(`engine=${state.engine}`);
  for (const key of ['display', 'style', 'size', 'fabric', 'print', 'color'] as const) {
    if (state[key] !== defaults[key]) parts.push(`${key}=${state[key].replace('#', '')}`);
    if (key === 'size' && state.body) parts.push(`body=${bodyToParam(state.body)}`);
  }
  if (state.compare === 'engines') parts.push(COMPARE_PARAM);
  if (state.compare === 'sizes') parts.push(`${COMPARE_PARAM}=sizes`);
  if (state.fit) parts.push(FIT_PARAM);
  if (debug) parts.push(DEBUG_PARAM);
  return parts.length === 0 ? '' : `?${parts.join('&')}`;
}

/** Whether the URL asks for the diagnostics overlay and debug logs (`?debug`). */
export function isDebug(search: string): boolean {
  return new URLSearchParams(search).has(DEBUG_PARAM);
}
