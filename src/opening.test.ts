import { describe, expect, it } from 'vitest';
import {
  DROP_HEIGHT,
  DROP_HOLD_S,
  dropHeightAt,
  dropsIn,
  GUST_DELAY_S,
  playsOpening,
} from './opening';

describe('the drop', () => {
  it('hangs above its place, then falls faster and faster and lands well before the gust', () => {
    expect(dropHeightAt(0)).toBe(DROP_HEIGHT);
    expect(dropHeightAt(DROP_HOLD_S)).toBe(DROP_HEIGHT);
    const [a, b, c] = [0.05, 0.1, 0.15].map((t) => dropHeightAt(DROP_HOLD_S + t));
    expect(b - c).toBeGreaterThan(a - b);
    expect(dropHeightAt(DROP_HOLD_S + 0.5)).toBe(0);
    expect(GUST_DELAY_S).toBeGreaterThan(DROP_HOLD_S + 1);
  });

  it('is for garments that go on from above', () => {
    expect(dropsIn('skirt')).toBe(true);
    expect(dropsIn('jeans')).toBe(false);
  });
});

describe('when the opening plays', () => {
  const plain = { compare: null, fit: false, motion: null } as const;

  it('plays on an ordinary visit or a shared look', () => {
    expect(playsOpening(plain, '', false)).toBe(true);
    expect(playsOpening(plain, '?garment=tee&color=wine', false)).toBe(true);
  });

  it('stays away with reduced motion, comparisons, the fit map and a moving form', () => {
    expect(playsOpening(plain, '', true)).toBe(false);
    expect(playsOpening({ ...plain, compare: 'engines' }, '?compare', false)).toBe(false);
    expect(playsOpening({ ...plain, fit: true }, '?fit', false)).toBe(false);
    expect(playsOpening({ ...plain, motion: 'turn' }, '?motion=turn', false)).toBe(false);
  });

  it('stays out of tests that measure the garment at rest, unless asked for', () => {
    expect(playsOpening(plain, '?debug', false)).toBe(false);
    expect(playsOpening(plain, '?debug&opening', false)).toBe(true);
  });
});
