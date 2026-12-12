import { describe, expect, it } from 'vitest';
import { BREEZE_MAX, BREEZE_STRENGTH, Breeze, breezeAt } from './breeze';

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

describe('Breeze', () => {
  const strength = ([x, y, z]: readonly number[]) => Math.hypot(x, y, z);
  const run = (breeze: Breeze, seconds: number) => {
    let wind: readonly number[] = [0, 0, 0];
    for (let i = 0; i < seconds * 60; i++) wind = breeze.advance(1 / 60);
    return wind;
  };

  it('is calm until turned on', () => {
    expect(run(new Breeze(), 2)).toEqual([0, 0, 0]);
  });

  it('rises over its ramp, then blows as breezeAt does', () => {
    const breeze = new Breeze();
    breeze.on = true;
    const early = strength(breeze.advance(1 / 60));
    expect(early).toBeGreaterThan(0);
    const full = run(breeze, 2);
    expect(strength(full)).toBeGreaterThan(early * 10);
    expect(strength(full)).toBeCloseTo(strength(breezeAt(2 + 1 / 60)), 6);
  });

  it('dies down to calm when turned off', () => {
    const breeze = new Breeze();
    breeze.on = true;
    run(breeze, 2);
    breeze.on = false;
    expect(strength(breeze.advance(1 / 60))).toBeGreaterThan(0); // eases out, no jerk
    expect(run(breeze, 2)).toEqual([0, 0, 0]);
  });
});
