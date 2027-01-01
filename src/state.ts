import { EMBED_PARAM } from './embed';
import { contrastingFabric } from './contrast';
import type { FabricId } from './engines/types';
import {
  FABRICS,
  isCustomColor,
  parseCustomColor,
  type ColorChoice,
  type ColorId,
} from './fabrics';
import {
  bodyToParam,
  comparedSize,
  parseBody,
  wornSize,
  type Body,
  type SizingRule,
} from './garments/body';
import type { GarmentId } from './garments/garments';
import { ROBE_FABRICS, takesRobe } from './garments/robe';
import type { SizeId } from './garments/sizes';
import type { StyleId, TeeStyleId } from './garments/styles';
import { DEFAULT_WIND, WIND_LIMITS, type Wind } from './scene/breeze';
import type { DisplayId } from './scene/displays';
import { MOTIONS, type MotionId } from './scene/formMotion';
import type { PrintId } from './scene/print';

/**
 * What two garments side by side compare: two engines on the same garment, or one engine on the
 * picked size and the next one (see `comparedSize`), or on two fabrics.
 */
export type CompareMode = 'engines' | 'sizes' | 'fabrics';

/**
 * Everything the visitor picked, as plain readonly data. The URL mirrors it, so any setup can be
 * shared (`?engine=jolt&garment=nightgown&display=form&style=long-v&size=m&fabric=lace&print=dots&color=blush&compare=veil`) and
 * browser tests can open it directly. `main.ts` is the one place that applies a new state to the panel, the stage and the URL.
 */
export interface AppState {
  /** Engine id, or `null` for the best one this browser supports. */
  readonly engine: string | null;
  /** The kind of garment; it decides which displays, fabrics and prints the others may be. */
  readonly garment: GarmentId;
  readonly display: DisplayId;
  /** The nightgown's silhouette; other garments have one and ignore it. */
  readonly style: StyleId;
  /**
   * The tee's style, oversized or fitted (`?garment=tee&style=fitted`); like `style`, other
   * garments have one and ignore it.
   */
  readonly teeStyle: TeeStyleId;
  /** Size the garment is graded to, and the dress form too unless `body` shapes it. */
  readonly size: SizeId;
  /**
   * The visitor's measurements for the try-on (`?body=92-74-100`, cm): the dress form takes this
   * shape, and `size` is never smaller than the one recommended for it (see `withBody`).
   */
  readonly body: Body | null;
  readonly fabric: FabricId;
  /**
   * The fabric of the open robe over the nightgown (`?robe=velvet`), or `null` for none. Only over
   * the styles it fits, on the form, and not while comparing or walking (see `withGarment`). It stays picked on
   * an engine that can't keep two garments apart, which shows the nightgown alone.
   */
  readonly robe: FabricId | null;
  /** A print on the fabric, or `none`. */
  readonly print: PrintId;
  /** A swatch id, or a custom `#rrggbb` (written in the URL without `#`: `?color=c45a3b`). */
  readonly color: ColorChoice;
  /**
   * Two stages side by side, or `null`. `engines` (`?compare`): `engine` on the left, `versus` on
   * the right. `sizes` (`?compare=sizes`): `size` on the left, the next one on the right.
   * `fabrics` (`?fabric=satin&compare=denim`): `fabric` on the left, `versusFabric` on the right.
   */
  readonly compare: CompareMode | null;
  /**
   * The engine on the right when comparing engines (`?compare=jolt`), or `null` for the next one
   * this browser supports, in the engines' order. Kept while comparing is off.
   */
  readonly versus: string | null;
  /**
   * The fabric on the right when comparing fabrics, always another one the garment is offered in;
   * `null` otherwise. `withGarment` fills it in with the one that moves most differently.
   */
  readonly versusFabric: FabricId | null;
  /**
   * Whether the breeze blows (`?breeze`), and how: its strength and heading, kept while it is off.
   * The URL names them only while it blows and only when set: `?breeze=1.5&wind=90`.
   */
  readonly breeze: boolean;
  readonly wind: Wind;
  /** The fit map on the garment instead of its colors (`?fit`), shown on the dress form only. */
  readonly fit: boolean;
  /**
   * How the form moves (`?motion=turn`), or `null` while it stands still. Forms only: it goes off on
   * the hanger. The fit map measures against a form standing still, so a moving form turns it off.
   */
  readonly motion: MotionId | null;
}

/**
 * Which of the state's style fields a garment's styles are picked in: the nightgown's silhouette
 * (`style`) or the tee's style (`teeStyle`). Each is kept while another garment is on, so switching
 * back brings it back as it was; both are `?style=` in the URL, written for the garment on show.
 */
export type StyleKey = 'style' | 'teeStyle';

/**
 * What one kind of garment accepts (see `GarmentKind`): its displays, fabrics and prints, the first
 * of each being its default.
 */
export interface GarmentRules {
  readonly id: GarmentId;
  readonly displays: readonly DisplayId[];
  readonly fabrics: readonly FabricId[];
  readonly prints: readonly PrintId[];
  /** The field its styles are picked in (see `StyleKey`); none for a garment without styles. */
  readonly styleKey?: StyleKey;
  /** How it is sized on a try-on body (see `SizingRule`). Default: `top`. */
  readonly sizing?: SizingRule;
  /** The swatches it is offered in, the first its default. Default: every swatch. */
  readonly colors?: readonly ColorId[];
  /**
   * Whether its own form can walk (`?motion=walk`): there are legs under it. Default: no; the
   * mannequin walks in any garment.
   */
  readonly walks?: boolean;
  /**
   * How far the mannequin's arms come down under it once it has settled, 0 (they stay as the
   * garment was built) to 1 (all the way, see `Joints.armsDown`): less under sleeves, which need
   * room between the arm and the body for two layers of cloth. Default: 1.
   */
  readonly armsDown?: number;
}

/** The ids each field accepts; the first one is the default. */
export interface StateOptions {
  readonly engines: readonly string[];
  /** Kinds of garment, each with the displays, fabrics and prints it accepts. */
  readonly garments: readonly GarmentRules[];
  readonly styles: readonly StyleId[];
  readonly teeStyles: readonly TeeStyleId[];
  readonly sizes: readonly SizeId[];
  readonly colors: readonly ColorId[];
}

/** URL parameter that turns on the diagnostics overlay and debug logs. */
const DEBUG_PARAM = 'debug';
/** URL switch for comparing side by side: alone or an engine id, `sizes`, or a fabric id. */
const COMPARE_PARAM = 'compare';
/** URL switch for the breeze, with its strength when it isn't the default. */
const BREEZE_PARAM = 'breeze';
/** Where the breeze blows toward, whole degrees (see `Wind`). */
const HEADING_PARAM = 'wind';
/** URL switch for the fit map. */
const FIT_PARAM = 'fit';
/** URL parameter for the robe: its fabric, or alone for the default one. */
const ROBE_PARAM = 'robe';
/** URL parameter for the form's motion. */
const MOTION_PARAM = 'motion';

/** Fabrics that were prints before prints had their own row, and what they mean now. */
const LEGACY_PRINT_FABRICS: Partial<Record<string, { fabric: FabricId; print: PrintId }>> = {
  dots: { fabric: 'satin', print: 'dots' },
  gingham: { fabric: 'cotton', print: 'gingham' },
};

/** What `garment` accepts (the first kind's rules for an unknown id). */
function rulesOf(garment: GarmentId, options: StateOptions): GarmentRules {
  return options.garments.find((g) => g.id === garment) ?? options.garments[0];
}

/** The swatches a garment is offered in; the first is its default color. */
function colorsOf(rules: GarmentRules, options: StateOptions): readonly ColorId[] {
  return rules.colors ?? options.colors;
}

/** The state before the visitor picks anything: the best engine and the first of everything else. */
export function defaultState(options: StateOptions): AppState {
  const garment = options.garments[0];
  return {
    engine: null,
    garment: garment.id,
    display: garment.displays[0],
    style: options.styles[0],
    teeStyle: options.teeStyles[0],
    size: options.sizes[0],
    body: null,
    fabric: garment.fabrics[0],
    robe: null,
    print: garment.prints[0],
    color: colorsOf(garment, options)[0],
    compare: null,
    versus: null,
    versusFabric: null,
    breeze: false,
    wind: DEFAULT_WIND,
    fit: false,
    motion: null,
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
  const garment = rulesOf(
    pick(
      'garment',
      options.garments.map((g) => g.id),
      defaults.garment,
    ),
    options,
  );
  const compared = params.get(COMPARE_PARAM);
  // A fabric to compare with, even one this garment isn't offered in (`withGarment` settles that).
  const versusFabric = FABRICS.find((f) => f.id === compared)?.id ?? null;
  // Before prints had their own row they were fabrics: keep those links opening the same look.
  const robeParam = params.get(ROBE_PARAM);
  const robe = robeParam === '' ? ROBE_FABRICS[0] : ROBE_FABRICS.find((id) => id === robeParam);
  const legacy = LEGACY_PRINT_FABRICS[params.get('fabric') ?? ''];
  return withGarment(
    withBody(
      {
        engine: options.engines.find((id) => id === engine) ?? null,
        garment: garment.id,
        // The robe is worn on the form, so a link to it that names no display means that one.
        display:
          robe && !params.has('display') && garment.displays.includes('form')
            ? 'form'
            : pick('display', garment.displays, garment.displays[0]),
        // One `style` parameter for both: their ids differ, so it fills whichever it names.
        style: pick('style', options.styles, defaults.style),
        teeStyle: pick('style', options.teeStyles, defaults.teeStyle),
        size: pick('size', options.sizes, defaults.size),
        fabric: legacy?.fabric ?? pick('fabric', garment.fabrics, garment.fabrics[0]),
        robe: robe ?? null,
        print:
          params.has('print') || !legacy
            ? pick('print', garment.prints, garment.prints[0])
            : legacy.print,
        color:
          colorsOf(garment, options).find((id) => id === color) ??
          parseCustomColor(color) ??
          colorsOf(garment, options)[0],
        compare:
          compared === null
            ? null
            : compared === 'sizes'
              ? 'sizes'
              : versusFabric || compared === 'fabrics'
                ? 'fabrics'
                : 'engines',
        versus: options.engines.find((id) => id === compared) ?? null,
        versusFabric,
        breeze: params.has(BREEZE_PARAM),
        wind: {
          strength: parseStrength(params.get(BREEZE_PARAM)),
          heading: parseHeading(params.get(HEADING_PARAM)),
        },
        fit: params.has(FIT_PARAM),
        motion: MOTIONS.find((id) => id === params.get(MOTION_PARAM)) ?? null,
        body: parseBody(params.get('body')),
      },
      options,
    ),
    options,
  );
}

/**
 * Keeps a state consistent with its garment: a display, fabric, print or swatch the garment isn't
 * offered in becomes the garment's first (switching to jeans brings indigo denim; a custom color
 * stays). The fit map needs the dress
 * form (or the legs form), so it goes off on the hanger (`?fit&display=hanger` opens without it).
 * The robe needs the form too, a style it fits over and a stage to itself, so it comes off without
 * them (comparing would put four garments on one engine). It also comes off to walk: the form that
 * walks has no arms for its sleeves.
 * Comparing fabrics, the right one is always another fabric the garment is offered in: if it isn't
 * (anymore), the one that moves most differently takes its place, and a garment made in a single
 * fabric turns comparing off. Apply after every change.
 */
export function withGarment(state: AppState, options: StateOptions): AppState {
  const rules = rulesOf(state.garment, options);
  const allowed = <T>(value: T, list: readonly T[]): T => (list.includes(value) ? value : list[0]);
  const display = allowed(state.display, rules.displays);
  const fabric = allowed(state.fabric, rules.fabrics);
  const print = allowed(state.print, rules.prints);
  const color = isCustomColor(state.color)
    ? state.color
    : allowed(state.color, colorsOf(rules, options));
  // Only a form moves, and it walks only under a garment with legs beneath it.
  const walks = rules.walks === true || display === 'mannequin';
  const motion = display === 'hanger' || (state.motion === 'walk' && !walks) ? null : state.motion;
  const fit = state.fit && display !== 'hanger' && motion === null;
  const versusFabric = state.compare === 'fabrics' ? comparedFabric(state, fabric, rules) : null;
  // Two garments side by side share one world, and two whole mannequins have more colliders than
  // Veil's world holds (52 each, 64 in all): the mannequin has the stage to itself. Comparing
  // engines is two worlds, and stays.
  const twins = state.compare === 'sizes' || state.compare === 'fabrics';
  const compare =
    (state.compare === 'fabrics' && versusFabric === null) || (twins && display === 'mannequin')
      ? null
      : state.compare;
  const robe =
    takesRobe(rules.id, state.style) &&
    (display === 'form' || display === 'mannequin') &&
    motion !== 'walk' &&
    compare === null
      ? state.robe
      : null;
  return rules.id === state.garment &&
    display === state.display &&
    fabric === state.fabric &&
    robe === state.robe &&
    print === state.print &&
    color === state.color &&
    fit === state.fit &&
    motion === state.motion &&
    compare === state.compare &&
    versusFabric === state.versusFabric
    ? state
    : {
        ...state,
        garment: rules.id,
        display,
        fabric,
        robe,
        print,
        color,
        fit,
        motion,
        compare,
        versusFabric,
      };
}

/** The fabric to stand beside `fabric`: the state's if it can be, else the most different one. */
function comparedFabric(state: AppState, fabric: FabricId, rules: GarmentRules): FabricId | null {
  const asked = state.versusFabric;
  return asked !== null && asked !== fabric && rules.fabrics.includes(asked)
    ? asked
    : contrastingFabric(fabric, rules.fabrics);
}

/**
 * The state after switching to `garment`. Where the garment was shown follows the visitor's choice:
 * on its kind's default display, the new kind's default (a nightgown on the hanger becomes a tee on
 * the form); on another one, that same one if the new kind offers it (`withGarment` settles the
 * rest).
 */
export function switchGarment(
  state: AppState,
  garment: GarmentId,
  options: StateOptions,
): AppState {
  const before = rulesOf(state.garment, options);
  const after = rulesOf(garment, options);
  const display = state.display === before.displays[0] ? after.displays[0] : state.display;
  return { ...state, garment, display };
}

/**
 * Keeps a state consistent with its body: the garment never in a size smaller than the one
 * recommended for the body (it would start out inside the form), and sizes compared only while
 * there is a size to compare with. `options` tells how the garment is sized (its `sizing`; without
 * them, as a top). Apply after every change.
 */
export function withBody(state: AppState, options?: StateOptions): AppState {
  const rule = options ? rulesOf(state.garment, options).sizing : undefined;
  const size = wornSize(state.size, state.body, rule);
  const compare =
    state.compare === 'sizes' && comparedSize(size, state.body, rule) === null
      ? null
      : state.compare;
  return size === state.size && compare === state.compare ? state : { ...state, size, compare };
}

/**
 * The part of `state` an embed shows (see `embed.ts`): the garment and its look, on its display,
 * with its breeze and motion. Left out: the engine (each visitor's device picks the best it can
 * run, and the copied code never puts NeDO's non-commercial weights on someone's page), comparisons (an embed is one
 * garment) and the fit map (a tool of the panel, which an embed doesn't have).
 */
export function embedState(state: AppState): AppState {
  return { ...state, engine: null, compare: null, fit: false };
}

/**
 * Writes the state as a query string, leaving out defaults so links stay short. Returns `''` when
 * everything is default. `debug` and `embed` keep those switches (`?debug`, `?embed`) in the URL.
 */
export function stateToSearch(
  state: AppState,
  options: StateOptions,
  debug = false,
  embed = false,
): string {
  // A garment's own first display, fabric, print and color are its defaults (`?garment=tee` is
  // jersey).
  const rules = rulesOf(state.garment, options);
  const defaults: AppState = {
    ...defaultState(options),
    display: rules.displays[0],
    fabric: rules.fabrics[0],
    print: rules.prints[0],
    color: colorsOf(rules, options)[0],
  };
  const parts: string[] = [];
  if (state.engine !== null) parts.push(`engine=${state.engine}`);
  if (rules !== options.garments[0]) parts.push(`garment=${rules.id}`);
  for (const key of ['display', 'style', 'size', 'fabric', 'print', 'color'] as const) {
    if (key === 'style') {
      // The garment on show's style, if it has styles (see `StyleKey`).
      const field = rules.styleKey;
      if (field && state[field] !== defaults[field]) parts.push(`style=${state[field]}`);
      continue;
    }
    // Comparing fabrics, the link names both, even the garment's default one.
    const named = key === 'fabric' && state.compare === 'fabrics';
    if (named || state[key] !== defaults[key]) parts.push(`${key}=${state[key].replace('#', '')}`);
    if (key === 'fabric' && state.robe) parts.push(`${ROBE_PARAM}=${state.robe}`);
    if (key === 'size' && state.body) parts.push(`body=${bodyToParam(state.body)}`);
  }
  if (state.compare === 'engines')
    parts.push(state.versus ? `${COMPARE_PARAM}=${state.versus}` : COMPARE_PARAM);
  if (state.compare === 'sizes') parts.push(`${COMPARE_PARAM}=sizes`);
  if (state.compare === 'fabrics')
    parts.push(`${COMPARE_PARAM}=${state.versusFabric ?? 'fabrics'}`);
  if (state.breeze) {
    const { strength, heading } = state.wind;
    parts.push(strength === DEFAULT_WIND.strength ? BREEZE_PARAM : `${BREEZE_PARAM}=${strength}`);
    if (heading !== DEFAULT_WIND.heading) parts.push(`${HEADING_PARAM}=${heading}`);
  }
  if (state.fit) parts.push(FIT_PARAM);
  if (state.motion) parts.push(`${MOTION_PARAM}=${state.motion}`);
  if (embed) parts.push(EMBED_PARAM);
  if (debug) parts.push(DEBUG_PARAM);
  return parts.length === 0 ? '' : `?${parts.join('&')}`;
}

/** Whether the URL asks for the diagnostics overlay and debug logs (`?debug`). */
export function isDebug(search: string): boolean {
  return new URLSearchParams(search).has(DEBUG_PARAM);
}

/** A strength from a link, held within what the garments take; the default if it isn't a number. */
function parseStrength(value: string | null): number {
  const strength = Number(value || NaN);
  if (!Number.isFinite(strength)) return DEFAULT_WIND.strength;
  return Math.min(WIND_LIMITS.max, Math.max(WIND_LIMITS.min, strength));
}

/** A heading from a link, 0 to 359 whole degrees; the default if it isn't a number. */
function parseHeading(value: string | null): number {
  const degrees = Math.round(Number(value || NaN));
  return Number.isFinite(degrees) ? ((degrees % 360) + 360) % 360 : DEFAULT_WIND.heading;
}
