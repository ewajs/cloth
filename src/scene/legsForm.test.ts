import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { SIZE_S_BODY, type Body } from '../garments/body';
import { SIZES } from '../garments/sizes';
import { createDisplays } from './displays';
import { createLegsForm, dressForm, legsForm, LEGS_BASE_TOP } from './dressForm';

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

/** Distance from a point to the union of capsules; negative inside. */
function signedDistance(p: Vec3, capsules: readonly Capsule[]): number {
  return Math.min(
    ...capsules.map((c) => {
      const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
      const ap = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
      const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      const t =
        len2 === 0
          ? 0
          : Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
      return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]) - c.radius;
    }),
  );
}

/** Distance around the capsules' outline at height `y` (a star around the vertical axis), meters. */
function circumference(capsules: readonly Capsule[], y: number): number {
  const steps = 180;
  const edge = (angle: number): Vec3 => {
    for (let t = 0.4; t > 0; t -= 0.0005) {
      const p: Vec3 = [t * Math.cos(angle), y, t * Math.sin(angle)];
      if (signedDistance(p, capsules) <= 0) return p;
    }
    return [0, y, 0];
  };
  let total = 0;
  let prev = edge(0);
  for (let i = 1; i <= steps; i++) {
    const p = edge((2 * Math.PI * i) / steps);
    total += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    prev = p;
  }
  return total;
}

/** The narrowest gap between the legs at height `y`, along x through the middle, meters. */
function gapBetweenLegs(capsules: readonly Capsule[], y: number): number {
  for (let x = 0; x < 0.2; x += 0.0005) {
    if (signedDistance([x, y, 0], capsules) <= 0) return 2 * x;
  }
  return Infinity;
}

const WAIST_Y = 1.5 - 0.38;
const HIPS_Y = 1.5 - 0.58;

/** The crotch: the lowest point of the form on its axis, below which there are two legs. */
function crotch(capsules: readonly Capsule[]): number {
  let y = HIPS_Y;
  while (signedDistance([0, y, 0], capsules) <= 0) y -= 0.0005;
  return y;
}

describe('the legs form', () => {
  it('has the dress form waist and hips, in every size', () => {
    for (const { girth } of SIZES) {
      for (const y of [WAIST_Y, HIPS_Y]) {
        expect(circumference(legsForm(girth), y)).toBeCloseTo(
          circumference(dressForm(girth), y),
          2,
        );
      }
    }
  });

  it('takes the waist and hips of a try-on body', () => {
    const body: Body = { bust: 80, waist: 76, hips: 104 };
    const S = legsForm();
    const form = legsForm(1, body);
    expect(circumference(form, WAIST_Y) / circumference(S, WAIST_Y)).toBeCloseTo(76 / 66, 1);
    expect(circumference(form, HIPS_Y) / circumference(S, HIPS_Y)).toBeCloseTo(104 / 92, 1);
    expect(legsForm(1, SIZE_S_BODY)).toEqual(S);
  });

  it.each(SIZES)('leaves room for two inseams between the thighs in size $label', ({ girth }) => {
    const form = legsForm(girth);
    for (let y = crotch(form) - 0.01; y > 0.1; y -= 0.02) {
      expect(gapBetweenLegs(form, y), `at ${y.toFixed(2)} m`).toBeGreaterThan(0.025);
    }
  });

  it('reaches from the ankles to above the waist', () => {
    const form = legsForm();
    const low = form.flatMap((c) => [c.a[1] - c.radius, c.b[1] - c.radius]);
    const high = form.flatMap((c) => [c.a[1] + c.radius, c.b[1] + c.radius]);
    expect(Math.min(...low)).toBeLessThan(0.07);
    expect(Math.max(...high)).toBeGreaterThan(WAIST_Y + 0.05);
  });

  it.each(SIZES)(
    'is drawn inside its colliders in size $label, so cloth on them never looks sunk in',
    ({ girth }) => {
      const colliders = legsForm(girth);
      const group = createLegsForm(colliders, girth);
      let worst = -Infinity;
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || !['pelvis', 'leg'].includes(o.name)) return;
        const position = (o.geometry as THREE.BufferGeometry).getAttribute('position');
        for (let i = 0; i < position.count; i++) {
          const p: Vec3 = [position.getX(i), position.getY(i), position.getZ(i)];
          worst = Math.max(worst, signedDistance(p, colliders));
        }
      });
      expect(worst).toBeLessThanOrEqual(0);
    },
  );

  it('is its own display, framed whole', () => {
    const displays = createDisplays(1, undefined, 'legs');
    expect(displays.map((d) => d.id)).toEqual(['hanger', 'legs']);
    const legs = displays[1];
    // The form, plus the top of its base, which the jeans' hems rest on.
    expect(legs.colliders).toEqual([
      ...legsForm(),
      { type: 'plane', normal: [0, 1, 0], offset: LEGS_BASE_TOP },
    ]);
    expect(legs.focus[1]).toBeGreaterThan(0.4);
    expect(legs.focus[1]).toBeLessThan(0.8);
  });
});
