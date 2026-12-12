import { describe, expect, it } from 'vitest';
import { BREEZE_MAX, BREEZE_STRENGTH, breezeAt } from './breeze';

const samples = Array.from({ length: 2000 }, (_, i) => breezeAt(i * 0.05));
const strength = ([x, , z]: readonly number[]) => Math.hypot(x, z);

describe('breezeAt', () => {
  it('is horizontal', () => {
    for (const s of samples) expect(s[1]).toBe(0);
  });

  it('always blows the same general way, never backwards', () => {
    for (const s of samples) {
      expect(s[0]).toBeGreaterThan(0);
      expect(s[2]).toBeLessThan(0);
    }
  });

  it('gusts between a lull and a bounded peak', () => {
    const all = samples.map(strength);
    expect(Math.min(...all)).toBeGreaterThan(0);
    expect(Math.max(...all)).toBeLessThanOrEqual(BREEZE_MAX + 1e-9);
    expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(BREEZE_STRENGTH);
  });

  it('averages to about the mean strength', () => {
    const mean = samples.map(strength).reduce((a, b) => a + b) / samples.length;
    expect(mean).toBeGreaterThan(BREEZE_STRENGTH * 0.85);
    expect(mean).toBeLessThan(BREEZE_STRENGTH * 1.15);
  });

  it('is deterministic', () => {
    expect(breezeAt(12.3)).toEqual(breezeAt(12.3));
  });
});
