import { DEFAULT_WIND, WIND_LIMITS, type Wind } from '../scene/breeze';

/** What the Wind row offers. */
export type WindLevel = 'off' | 'light' | 'strong';
export const WIND_LEVELS: readonly WindLevel[] = ['off', 'light', 'strong'];

/** How hard each level blows: the breeze the demo was tuned with, and the most the garments take. */
const STRENGTHS = { light: DEFAULT_WIND.strength, strong: WIND_LIMITS.max } as const;

/** Where the wind comes from, facing the garment. */
export type WindSide = 'left' | 'right' | 'front' | 'back';
export const WIND_SIDES: readonly WindSide[] = ['left', 'right', 'front', 'back'];

/** Where the wind goes (`Wind.heading`) when it comes from each side, degrees. */
const HEADINGS: Readonly<Record<WindSide, number>> = { left: 0, front: 90, right: 180, back: 270 };

/** The wind as the visitor set it: whether it blows, how hard and which way. */
export interface WindChoice {
  readonly on: boolean;
  readonly wind: Wind;
}

/** The level nearest to a wind: a link may name any strength within `WIND_LIMITS`. */
export function windLevel({ on, wind }: WindChoice): WindLevel {
  if (!on) return 'off';
  const toLight = Math.abs(wind.strength - STRENGTHS.light);
  return toLight <= Math.abs(wind.strength - STRENGTHS.strong) ? 'light' : 'strong';
}

/** The side a wind comes from, the nearest of the four: a link may name any heading. */
export function windSide({ heading }: Wind): WindSide {
  const quarter = ((Math.round(heading / 90) % 4) + 4) % 4;
  return (['left', 'front', 'right', 'back'] as const)[quarter];
}

/** The wind at a level, still from the side it had. Off keeps the strength too, for a next time. */
export function atLevel({ wind }: WindChoice, level: WindLevel): WindChoice {
  return level === 'off'
    ? { on: false, wind }
    : { on: true, wind: { ...wind, strength: STRENGTHS[level] } };
}

/** The wind from a side, as hard as it was. */
export function fromSide(wind: Wind, side: WindSide): Wind {
  return { ...wind, heading: HEADINGS[side] };
}
