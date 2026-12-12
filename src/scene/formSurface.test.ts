import { describe, expect, it } from 'vitest';
import { SIZES } from '../garments/sizes';
import { DRESS_FORM, SHOULDER_Y, TORSO, dressForm } from './dressForm';
import { formRings } from './formSurface';

describe('formRings', () => {
  const rings = formRings(DRESS_FORM, TORSO);

  /** Distance from a point to the union of `form`'s capsules; negative inside. */
  function signedDistance(p: readonly [number, number, number], form = DRESS_FORM): number {
    return Math.min(
      ...form.map((c) => {
        const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
        const ap = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
        const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
        const t = Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
        return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]) - c.radius;
      }),
    );
  }

  it.each(SIZES)(
    'stays inside the colliders in size $label, so cloth on them never looks sunk in',
    ({ girth }) => {
      const form = dressForm(girth);
      const rings = formRings(form, TORSO);
      let worst = -Infinity;
      rings.heights.forEach((y, r) => {
        rings.radii[r].forEach((radius, s) => {
          // A zero radius is where the surface closes onto its axis at the very bottom (between the
          // hips' round ends), hidden by the stand; it has no area to show.
          if (radius === 0) return;
          const angle = (2 * Math.PI * s) / rings.segments;
          worst = Math.max(
            worst,
            signedDistance([radius * Math.cos(angle), y, radius * Math.sin(angle)], form),
          );
        });
      });
      expect(worst).toBeLessThan(0);
    },
  );

  it('is wider across the shoulders than front to back', () => {
    const shoulder = rings.heights.findIndex((y) => y >= SHOULDER_Y);
    const ring = rings.radii[shoulder];
    expect(ring[0]).toBeGreaterThan(ring[rings.segments / 4] * 2);
  });
});
