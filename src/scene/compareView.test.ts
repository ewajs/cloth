import { describe, expect, it } from 'vitest';
import { COMPARE_OFFSET, compareView } from './compareView';

describe('compareView', () => {
  it('keeps the display distance when the pair already fits a wide screen', () => {
    expect(compareView(32, 2.5, 3.5).distance).toBe(3.5);
  });

  it('backs off on a narrow screen until the pair fits', () => {
    const { distance } = compareView(32, 0.45, 3.5);
    const halfWidthSeen = distance * Math.tan((16 * Math.PI) / 180) * 0.45;
    expect(distance).toBeGreaterThan(3.5);
    expect(halfWidthSeen).toBeGreaterThan(COMPARE_OFFSET + 0.5);
  });

  it('shifts the image left by half the panel, and fits the pair in what is left', () => {
    const none = compareView(32, 1.55, 3.5);
    const covered = compareView(32, 1.55, 3.5, 0.24);
    expect(none.shift).toBe(0);
    expect(covered.shift).toBeCloseTo(0.12);
    expect(covered.distance).toBeGreaterThanOrEqual(none.distance);
  });
});
