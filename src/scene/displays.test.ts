import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { deepestPenetration } from '../../test/geometry';
import { SIZES } from '../garments/sizes';
import { STYLES } from '../garments/styles';
import { createDisplays } from './displays';
import { dressForm } from './dressForm';

describe('displays', () => {
  const displays = createDisplays();
  const form = displays.find((d) => d.id === 'form')!;

  it('offers the hanger first, then the dress form', () => {
    expect(displays.map((d) => d.id)).toEqual(['hanger', 'form']);
  });

  const cases = SIZES.flatMap((size) => STYLES.map((style) => ({ size, style })));
  it.each(cases)(
    'fits the $style.id style in size $size.label around that size of form without touching it',
    ({ size, style }) => {
      const sized = createDisplays(size.girth).find((d) => d.id === 'form')!;
      const garment = sized.buildGarment('nightgown', style.params);
      expect(validateClothMesh(garment.positions, garment.triangles).issues).toEqual([]);
      // Every vertex starts at least a few millimeters clear of the form.
      expect(
        deepestPenetration(
          garment.positions,
          dressForm(size.girth).map((c) => ({ ...c, radius: c.radius + 0.003 })),
        ),
      ).toBe(0);
    },
  );

  it('grades the garment around the body, not in length', () => {
    const style = STYLES[0].params;
    const extent = (girth: number) => {
      const p = form.buildGarment('nightgown', style).positions;
      const g = createDisplays(girth)
        .find((d) => d.id === 'form')!
        .buildGarment('nightgown', style).positions;
      const span = (a: Float32Array, axis: number) => {
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = axis; i < a.length; i += 3) {
          lo = Math.min(lo, a[i]);
          hi = Math.max(hi, a[i]);
        }
        return hi - lo;
      };
      return { width: span(g, 0) / span(p, 0), height: span(g, 1) / span(p, 1) };
    };
    const xl = extent(1.24);
    expect(xl.width).toBeGreaterThan(1.15);
    expect(xl.height).toBeCloseTo(1, 2);
  });
});
