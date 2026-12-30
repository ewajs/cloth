import { describe, expect, it } from 'vitest';
import { contactThickness, FABRICS, fabricById, MIN_CONTACT_THICKNESS } from './fabrics';
import { flatLayerGap } from './garments/garments';

describe('contact thickness', () => {
  it('is the fabric thickness, but never under the least contact distance', () => {
    expect(contactThickness(fabricById('chiffon'))).toBe(MIN_CONTACT_THICKNESS);
    expect(contactThickness(fabricById('cotton'))).toBe(MIN_CONTACT_THICKNESS);
    expect(contactThickness(fabricById('fleece'))).toBe(0.004);
  });

  it('builds flat layers twice the thickest contact thickness apart', () => {
    expect(flatLayerGap('hoodie')).toBeCloseTo(0.008);
    expect(flatLayerGap('tee')).toBeCloseTo(0.006);
    expect(flatLayerGap('shirt')).toBeCloseTo(0.006);
  });
});

describe('weaves', () => {
  it.each(FABRICS.filter((f) => f.weave))(
    "$id's threads meet at the back: an even whole number per turn",
    ({ weave }) => {
      // Even, because plain weave alternates over and under from one thread to the next.
      expect(weave!.perTurn % 2).toBe(0);
    },
  );
});
