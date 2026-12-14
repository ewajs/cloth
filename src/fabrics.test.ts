import { describe, expect, it } from 'vitest';
import { contactThickness, fabricById, MIN_CONTACT_THICKNESS } from './fabrics';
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
