import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { deepestPenetration } from '../../test/geometry';
import { STYLES } from '../garments/styles';
import { createDisplays } from './displays';
import { DRESS_FORM } from './dressForm';

describe('displays', () => {
  const displays = createDisplays();
  const form = displays.find((d) => d.id === 'form')!;

  it('offers the hanger first, then the dress form', () => {
    expect(displays.map((d) => d.id)).toEqual(['hanger', 'form']);
  });

  it.each(STYLES)('fits the $id style around the dress form without touching it', ({ params }) => {
    const garment = form.buildGarment(params);
    expect(validateClothMesh(garment.positions, garment.triangles).issues).toEqual([]);
    // Every vertex starts at least a few millimeters clear of the form.
    expect(
      deepestPenetration(
        garment.positions,
        DRESS_FORM.map((c) => ({ ...c, radius: c.radius + 0.003 })),
      ),
    ).toBe(0);
  });
});
