import { describe, expect, it } from 'vitest';
import type { FormKind, GarmentId } from '../../garments/garments';
import { styleById } from '../../garments/styles';
import { createDisplays } from '../../scene/displays';

/**
 * Signed volume the triangles enclose, m³: positive when they wind counter-clockwise seen from
 * outside (normals out). Open ends (hem, neckline, cuffs) leave holes, but on a tube the sign holds.
 */
function signedVolume(positions: Float32Array, triangles: Uint32Array): number {
  const n = positions.length / 3;
  const c = [0, 1, 2].map((k) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += positions[3 * i + k];
    return sum / n;
  });
  const at = (i: number) => [0, 1, 2].map((k) => positions[3 * i + k] - c[k]);
  let volume = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, e] = [at(triangles[t]), at(triangles[t + 1]), at(triangles[t + 2])];
    volume +=
      (a[0] * (b[1] * e[2] - b[2] * e[1]) -
        a[1] * (b[0] * e[2] - b[2] * e[0]) +
        a[2] * (b[0] * e[1] - b[1] * e[0])) /
      6;
  }
  return volume;
}

// Veil's `innerWind` softens the wind on a triangle's back, which it takes to be the inside of the
// garment: that only works if every garment winds counter-clockwise seen from outside.
describe('garment winding', () => {
  const cases: readonly (readonly [GarmentId, FormKind])[] = [
    ['nightgown', 'torso'],
    ['tee', 'arms'],
    ['hoodie', 'arms'],
    ['shirt', 'arms'],
    ['jeans', 'legs'],
    ['skirt', 'legs'],
  ];
  for (const [garment, form] of cases) {
    for (const display of createDisplays(1, undefined, form)) {
      if (form === 'legs' && display.id !== 'legs') continue;
      it(`${garment} on the ${display.id}: normals point out`, () => {
        const g = display.buildGarment(garment, styleById('slip').params);
        expect(signedVolume(g.positions, g.triangles)).toBeGreaterThan(0.005);
      });
    }
  }
});
