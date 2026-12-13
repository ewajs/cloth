import { describe, expect, it } from 'vitest';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { dressForm } from '../scene/dressForm';
import { createDisplays } from '../scene/displays';
import {
  BODY_LIMITS,
  SIZE_S_BODY,
  bodyToParam,
  comparedSize,
  parseBody,
  recommendSize,
  wornSize,
  type Body,
} from './body';
import { sizeById } from './sizes';
import { STYLES } from './styles';

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

/** Distance from a point to the union of the capsules; negative inside. */
function signedDistance(p: Vec3, form: readonly Capsule[]): number {
  return Math.min(
    ...form.map((c) => {
      const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
      const ap = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
      const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1;
      const t = Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
      return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]) - c.radius;
    }),
  );
}

/** The form's circumference at height `y`, m: its outline found by marching out from the middle. */
function circumference(form: readonly Capsule[], y: number): number {
  const steps = 180;
  const points: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (2 * Math.PI * i) / steps;
    let r = 0;
    while (signedDistance([r * Math.cos(angle), y, r * Math.sin(angle)], form) < 0) r += 0.0005;
    points.push([r * Math.cos(angle), r * Math.sin(angle)]);
  }
  return points.reduce((sum, [x, z], i) => {
    const [nx, nz] = points[(i + 1) % steps];
    return sum + Math.hypot(nx - x, nz - z);
  }, 0);
}

describe('parseBody', () => {
  it('reads bust-waist-hips in cm and writes it back the same way', () => {
    const body = parseBody('92-74-100');
    expect(body).toEqual({ bust: 92, waist: 74, hips: 100 });
    expect(bodyToParam(body!)).toBe('92-74-100');
  });

  it('clamps each measurement into the accepted range', () => {
    expect(parseBody('60-200-150')).toEqual({
      bust: BODY_LIMITS.bust[0],
      waist: BODY_LIMITS.waist[1],
      hips: BODY_LIMITS.hips[1],
    });
  });

  it('ignores anything that is not three numbers', () => {
    for (const text of [null, '', '92-74', 'a-b-c', '92-74-100-1', '92.5-74-100']) {
      expect(parseBody(text)).toBeNull();
    }
  });
});

describe('recommendSize', () => {
  it('picks the smallest size whose bust and hips cover the body', () => {
    expect(recommendSize(SIZE_S_BODY)).toBe('s');
    expect(recommendSize({ bust: 79, waist: 60, hips: 85 })).toBe('xs');
    expect(recommendSize({ bust: 90, waist: 70, hips: 96 })).toBe('m');
    // Hips decide when they are the larger measure.
    expect(recommendSize({ bust: 84, waist: 66, hips: 104 })).toBe('l');
    expect(recommendSize({ bust: 107, waist: 98, hips: 114 })).toBe('xl');
  });

  it('goes up a size when the waist would reach past its hip line', () => {
    expect(recommendSize({ bust: 74, waist: 98, hips: 80 })).toBe('l');
    expect(recommendSize({ bust: 90, waist: 72, hips: 96 })).toBe('m');
  });

  it("puts a chart's own measurements in that size, not the next one up", () => {
    expect(recommendSize({ bust: 80, waist: 60, hips: 85 })).toBe('xs');
    expect(recommendSize({ bust: 99, waist: 70, hips: 100 })).toBe('l');
    expect(recommendSize({ bust: BODY_LIMITS.bust[1], waist: 70, hips: 100 })).toBe('xl');
  });
});

describe('recommendSize for a bottom', () => {
  it('picks the smallest size whose waist and hips cover the body, whatever the bust', () => {
    expect(recommendSize(SIZE_S_BODY, 'bottom')).toBe('s');
    expect(recommendSize({ bust: 107, waist: 66, hips: 92 }, 'bottom')).toBe('s');
    // The waist decides when it is the larger measure, the hips otherwise.
    expect(recommendSize({ bust: 86, waist: 80, hips: 92 }, 'bottom')).toBe('xl');
    expect(recommendSize({ bust: 86, waist: 70, hips: 100 }, 'bottom')).toBe('l');
  });
});

describe('wornSize', () => {
  it('never shows a size smaller than the recommended one', () => {
    const body: Body = { bust: 95, waist: 76, hips: 100 }; // L
    expect(wornSize('s', body)).toBe('l');
    expect(wornSize('xl', body)).toBe('xl');
    expect(wornSize('xs', null)).toBe('xs');
  });
});

describe('the try-on dress form', () => {
  const S = dressForm();
  // Heights of the bust, waist and hips levels (shoulder line 1.5 m).
  const levels = { bust: 1.5 - 0.18, waist: 1.5 - 0.38, hips: 1.5 - 0.58 } as const;

  it('measures what the visitor entered, relative to the size S form', () => {
    const body: Body = { bust: 100, waist: 70, hips: 108 };
    const form = dressForm(1, body);
    for (const key of ['bust', 'waist', 'hips'] as const) {
      const ratio = circumference(form, levels[key]) / circumference(S, levels[key]);
      expect(ratio).toBeCloseTo(body[key] / SIZE_S_BODY[key], 1);
    }
  });

  it('is the size S form for the size S body', () => {
    expect(dressForm(1, SIZE_S_BODY)).toEqual(S);
  });

  // Corners of the accepted range, plus typical shapes; the recommended size must clear the form
  // for every style, or the slip would start out inside it.
  const [bMin, bMax] = BODY_LIMITS.bust;
  const [wMin, wMax] = BODY_LIMITS.waist;
  const [hMin, hMax] = BODY_LIMITS.hips;
  const bodies: Body[] = [
    { bust: bMin, waist: wMin, hips: hMin },
    { bust: bMax, waist: wMax, hips: hMax },
    { bust: bMax, waist: wMin, hips: hMin }, // full bust, narrow below
    { bust: bMin, waist: wMin, hips: hMax }, // pear
    { bust: 96, waist: wMax, hips: 100 }, // apple: the waist as wide as anything
    { bust: bMin, waist: wMax, hips: hMin }, // a wide waist on a narrow frame
    { bust: 91, waist: wMax, hips: hMin },
    { bust: 90, waist: 72, hips: 98 },
  ];
  it.each(bodies)(
    'the recommended size clears a $bust-$waist-$hips body in every style',
    (body) => {
      const size = sizeById(recommendSize(body));
      const form = createDisplays(size.girth, body).find((d) => d.id === 'form')!;
      const capsules = form.colliders.filter((c): c is Capsule => c.type === 'capsule');
      for (const style of STYLES) {
        const garment = form.buildGarment('nightgown', style.params);
        let closest = Infinity;
        for (let i = 0; i < garment.positions.length; i += 3) {
          const p: Vec3 = [
            garment.positions[i],
            garment.positions[i + 1],
            garment.positions[i + 2],
          ];
          closest = Math.min(closest, signedDistance(p, capsules));
        }
        expect(closest, style.id).toBeGreaterThan(0);
      }
    },
  );
});

describe('comparedSize', () => {
  it('compares with the next size up', () => {
    expect(comparedSize('s', null)).toBe('m');
    expect(comparedSize('l', { bust: 95, waist: 76, hips: 100 })).toBe('xl');
  });

  it('compares the largest size with the one below, if it still fits', () => {
    expect(comparedSize('xl', null)).toBe('l');
    expect(comparedSize('xl', { bust: 95, waist: 76, hips: 100 })).toBe('l');
    expect(comparedSize('xl', { bust: 105, waist: 90, hips: 110 })).toBeNull();
  });
});
