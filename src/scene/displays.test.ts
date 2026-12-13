import { validateClothMesh } from 'nedo-web-sim';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { deepestPenetration, distanceToSegment } from '../../test/geometry';
import type { Vec3 } from '../engines/types';
import { SIZES } from '../garments/sizes';
import { STYLES } from '../garments/styles';
import { createDisplays } from './displays';
import { armColliders, createDressForm, dressForm, formArms, SHOULDER_Y } from './dressForm';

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

describe('the form with arms (for tops)', () => {
  const plain = createDisplays().find((d) => d.id === 'form')!;
  const armed = createDisplays(1, undefined, 'arms').find((d) => d.id === 'form')!;
  const arms = formArms();

  it('adds the two arms to the colliders and leaves the armless form as it was', () => {
    expect(plain.colliders).toEqual(dressForm());
    expect(armed.colliders).toEqual([...dressForm(), ...arms.flatMap(armColliders)]);
  });

  it('holds the arms out, mirrored, clear of the bust for a sleeve to pass under', () => {
    const [right, left] = arms;
    expect(left.wrist).toEqual([-right.wrist[0], right.wrist[1], right.wrist[2]]);
    // Where the arm passes the bust (18 cm below the shoulder line), its underside is 4 cm or
    // more from the side of the body.
    const bustY = SHOULDER_Y - 0.18;
    const t = (right.shoulder[1] - bustY) / (right.shoulder[1] - right.wrist[1]);
    const x = right.shoulder[0] + t * (right.wrist[0] - right.shoulder[0]);
    const [upper] = armColliders(right);
    const bust = dressForm().find((c) => Math.abs(c.a[1] - bustY) < 1e-9)!;
    const bodySide = bust.b[0] + bust.radius;
    expect(x - upper.radius - bodySide).toBeGreaterThan(0.04);
  });

  it('follows the shoulders when the form is graded', () => {
    expect(formArms(1.24)[0].shoulder[0]).toBeGreaterThan(arms[0].shoulder[0]);
    expect(formArms(1.24)[0].shoulder[1]).toBe(arms[0].shoulder[1]);
  });

  it('draws each arm inside its capsules, so a sleeve never looks sunk into it', () => {
    const group = createDressForm(dressForm(), arms);
    group.updateMatrixWorld(true);
    const capsules = arms.flatMap(armColliders);
    let worst = -Infinity;
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o.name !== 'arm') return;
      const position = (o.geometry as THREE.BufferGeometry).getAttribute('position');
      const v = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
        const p: Vec3 = [v.x, v.y, v.z];
        // How far outside the nearest capsule (negative: inside).
        const outside = Math.min(...capsules.map((c) => distanceToSegment(p, c.a, c.b) - c.radius));
        worst = Math.max(worst, outside);
      }
    });
    expect(worst).toBeLessThan(-0.001);
  });
});

describe('tops on the hanger', () => {
  const tops = ['tee', 'hoodie', 'shirt'] as const;
  const cases = SIZES.flatMap((size) => tops.map((garment) => ({ size, garment })));
  it.each(cases)(
    'hangs the $garment in size $size.label by its whole shoulder seams, laid on the bar',
    ({ size, garment }) => {
      const hanger = createDisplays(size.girth, undefined, 'arms').find((d) => d.id === 'hanger')!;
      expect(hanger.colliders).toEqual([]);
      const top = hanger.buildGarment(garment, STYLES[0].params);
      expect(validateClothMesh(top.positions, top.triangles).issues).toEqual([]);
      const pins = [...top.pinned].map((i) => [0, 1, 2].map((k) => top.positions[3 * i + k]));
      // Both seams, from the neckline out past where the shoulder capsule ends (on the form only
      // that far is pinned), within the bar's 0.22 m.
      const xs = pins.map(([x]) => Math.abs(x));
      expect(Math.min(...pins.map(([x]) => x))).toBeLessThan(0);
      expect(Math.max(...xs)).toBeGreaterThan(0.16);
      expect(Math.max(...xs)).toBeLessThan(0.22);
      for (const [, y, z] of pins) {
        // On the bar: its top runs from 1.775 m in the middle to about 1.71 m at the ends.
        expect(y).toBeGreaterThan(1.7);
        expect(y).toBeLessThan(1.785);
        expect(Math.abs(z)).toBeLessThan(0.02);
      }
      // Nothing starts far above the seams (the hood and the collar rise a little over the bar).
      const highest = Math.max(...pins.map(([, y]) => y));
      const heights = Array.from(top.positions).filter((_, i) => i % 3 === 1);
      expect(Math.max(...heights)).toBeLessThan(highest + 0.12);
    },
  );

  it('frames a top closer than a nightgown, and keeps the nightgown framing without tops', () => {
    const forTops = createDisplays(1, undefined, 'arms').find((d) => d.id === 'hanger')!;
    const plain = createDisplays().find((d) => d.id === 'hanger')!;
    expect(forTops.distance).toBeLessThan(plain.distance);
    expect(forTops.focus[1]).toBeGreaterThan(plain.focus[1]);
  });
});
