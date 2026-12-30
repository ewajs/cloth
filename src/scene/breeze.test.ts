import { describe, expect, it } from 'vitest';
import { BREEZE_AIR_SPEED, BREEZE_MAX, BREEZE_STRENGTH, Breeze, airAt, breezeAt } from './breeze';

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

  it('gives the same breeze as moving air: still when calm, the mean speed when full', () => {
    const breeze = new Breeze();
    expect(strength(breeze.air.velocity)).toBe(0);
    breeze.on = true;
    run(breeze, 2);
    expect(strength(breeze.air.velocity)).toBeCloseTo(BREEZE_AIR_SPEED, 6);
    expect(breeze.air.gustiness).toBeGreaterThan(0);
    // Same heading as the push.
    const [px, , pz] = breezeAt(2);
    const [ax, , az] = airAt(2).velocity;
    expect(Math.atan2(az, ax)).toBeCloseTo(Math.atan2(pz, px), 6);
  });

  it('blows one gust after its delay, then is calm again', () => {
    const breeze = new Breeze();
    breeze.gust(1);
    expect(run(breeze, 0.9)).toEqual([0, 0, 0]);
    expect(strength(run(breeze, 1.5))).toBeGreaterThan(0.5);
    expect(run(breeze, 3)).toEqual([0, 0, 0]);
  });

  it('calls a gust off, before it comes or while it blows', () => {
    const breeze = new Breeze();
    breeze.gust(1);
    breeze.calmGust();
    expect(run(breeze, 2)).toEqual([0, 0, 0]);
    breeze.gust();
    const blowing = strength(run(breeze, 1));
    breeze.calmGust();
    const dying = strength(breeze.advance(1 / 60));
    expect(dying).toBeGreaterThan(blowing * 0.8); // no jerk
    expect(run(breeze, 2)).toEqual([0, 0, 0]);
  });
});
