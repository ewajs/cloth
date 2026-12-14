import { describe, expect, it } from 'vitest';
import { COLORS, FABRICS } from './fabrics';
import { STYLES } from './garments/styles';
import { PRINTS } from './scene/print';
import { shuffleLook, type Look } from './shuffle';

/** A small seeded generator (mulberry32), so the test is the same every run. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('shuffleLook', () => {
  const start: Look = {
    garment: 'nightgown',
    style: 'slip',
    teeStyle: 'oversized',
    fabric: 'satin',
    print: 'none',
    color: 'ivory',
  };

  it('always changes the style, fabric and color, to ones the panel offers', () => {
    const random = seeded(1);
    let look = start;
    for (let i = 0; i < 500; i++) {
      const next = shuffleLook(look, random);
      expect(next.style).not.toBe(look.style);
      expect(next.fabric).not.toBe(look.fabric);
      expect(next.color).not.toBe(look.color);
      expect(STYLES.map((s) => s.id)).toContain(next.style);
      expect(FABRICS.map((f) => f.id)).toContain(next.fabric);
      expect(PRINTS).toContain(next.print);
      expect(COLORS.map((c) => c.id)).toContain(next.color);
      look = next;
    }
  });

  it('leaves some looks plain and prints the rest, with every print turning up', () => {
    const random = seeded(2);
    const looks = Array.from({ length: 1000 }, () => shuffleLook(start, random));
    const plain = looks.filter((l) => l.print === 'none').length / looks.length;
    expect(plain).toBeGreaterThan(0.3);
    expect(plain).toBeLessThan(0.5);
    expect(new Set(looks.map((l) => l.print)).size).toBe(PRINTS.length);
  });

  it('dresses jeans only in denim, plain or striped, in their own swatches', () => {
    const random = seeded(4);
    const jeans: Look = { ...start, garment: 'jeans', fabric: 'denim', color: 'indigo' };
    const looks = Array.from({ length: 200 }, () => shuffleLook(jeans, random));
    expect(new Set(looks.map((l) => l.garment))).toEqual(new Set(['jeans']));
    expect(new Set(looks.map((l) => l.fabric))).toEqual(new Set(['denim']));
    expect(new Set(looks.map((l) => l.print))).toEqual(new Set(['none', 'stripes']));
    expect(new Set(looks.map((l) => l.color))).toEqual(
      new Set(['midnight', 'dusty-blue', 'ivory']),
    );
  });

  it("changes the tee's style, and leaves the nightgown's for later", () => {
    const random = seeded(5);
    const tee: Look = { ...start, garment: 'tee', style: 'maxi', fabric: 'jersey' };
    const next = shuffleLook(tee, random);
    expect(next.teeStyle).toBe('fitted');
    expect(next.style).toBe('maxi');
    expect(shuffleLook(next, random).teeStyle).toBe('oversized');
  });

  it('also moves away from a custom color', () => {
    const next = shuffleLook({ ...start, color: '#c45a3b' }, seeded(3));
    expect(COLORS.map((c) => c.id)).toContain(next.color);
  });
});
