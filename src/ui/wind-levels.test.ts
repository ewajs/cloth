import { describe, expect, it } from 'vitest';
import { DEFAULT_WIND, WIND_LIMITS } from '../scene/breeze';
import {
  WIND_LEVELS,
  WIND_SIDES,
  atLevel,
  fromSide,
  windLevel,
  windSide,
  type WindChoice,
} from './wind-levels';

const blowing = (strength: number, heading = 0): WindChoice => ({
  on: true,
  wind: { strength, heading },
});

describe('wind levels', () => {
  it('shows the default breeze as Light, from the left', () => {
    const choice = { on: true, wind: DEFAULT_WIND };
    expect(windLevel(choice)).toBe('light');
    expect(windSide(choice.wind)).toBe('left');
  });

  it('shows any strength a link may name as the nearest level', () => {
    expect(windLevel(blowing(WIND_LIMITS.min))).toBe('light');
    expect(windLevel(blowing(1.2))).toBe('light');
    expect(windLevel(blowing(1.3))).toBe('strong');
    expect(windLevel(blowing(WIND_LIMITS.max))).toBe('strong');
    expect(windLevel({ ...blowing(1.5), on: false })).toBe('off');
  });

  it('reads back every level and side it sets, within the limits', () => {
    for (const level of WIND_LEVELS) {
      const set = atLevel(blowing(0.7, 123), level);
      expect(windLevel(set)).toBe(level);
      expect(set.wind.heading).toBe(123);
      expect(set.wind.strength).toBeGreaterThanOrEqual(WIND_LIMITS.min);
      expect(set.wind.strength).toBeLessThanOrEqual(WIND_LIMITS.max);
    }
    for (const side of WIND_SIDES) expect(windSide(fromSide(DEFAULT_WIND, side))).toBe(side);
  });

  it('puts any heading on its nearest side, around the circle', () => {
    expect(
      [0, 44, 46, 180, 226, 314, 316, 359].map((heading) => windSide({ strength: 1, heading })),
    ).toEqual(['left', 'left', 'front', 'right', 'back', 'back', 'left', 'left']);
  });
});
