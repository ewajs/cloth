import { GRAVITY } from './engines/types';
import type { GarmentId } from './garments/garments';
import type { AppState } from './state';

/*
 * The first seconds of a visit: the garment weaves in a little above its place, falls onto the
 * hanger or the form, settles, and catches one light gust.
 *
 * The fall is drawn, not simulated: the whole mesh moves while the engine waits. That is also what
 * physics says, since cloth in free fall is weightless and keeps its shape, and it works the same on
 * every engine (their pins can't move). The engine takes over from its rest pose at the landing.
 */

/** How far above its place the garment starts, meters. */
export const DROP_HEIGHT = 0.3;
/** How long it hangs there weaving in before it falls, seconds. */
export const DROP_HOLD_S = 0.45;
/** How long after the garment appears the gust comes, seconds: time to fall and settle. */
export const GUST_DELAY_S = 2;
/** How long after it appears the drag hint may show, ms: once the gust has died down. */
export const HINT_DELAY_MS = 5000;

/** URL switch that plays the opening under `?debug`, for browser tests and tuning. */
const OPENING_PARAM = 'opening';

/** How high above its place the garment is `t` seconds after it appears: held, then free fall. */
export function dropHeightAt(t: number): number {
  const falling = Math.max(0, t - DROP_HOLD_S);
  return Math.max(0, DROP_HEIGHT - 0.5 * GRAVITY * falling ** 2);
}

/**
 * Whether a garment drops in from above. Trousers don't: raised, their crotch would sit inside the
 * form's hips. They weave in where they belong and still catch the gust.
 */
export function dropsIn(garment: GarmentId): boolean {
  return garment !== 'jeans';
}

/**
 * Whether this visit starts with the opening. Not with reduced motion; not under `?debug`, whose
 * browser tests measure the garment at rest (`?debug&opening` plays it); and not on a link that asks
 * to look at something else first: a comparison, the fit map or a
 * moving form.
 */
export function playsOpening(
  state: Pick<AppState, 'compare' | 'fit' | 'motion'>,
  search: string,
  reducedMotion: boolean,
): boolean {
  if (reducedMotion || state.compare !== null || state.fit || state.motion !== null) return false;
  const params = new URLSearchParams(search);
  return !params.has('debug') || params.has(OPENING_PARAM);
}
