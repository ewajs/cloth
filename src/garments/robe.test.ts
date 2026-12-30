import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { crossingEdges } from '../../test/selfIntersection';
import { VEIL_INFO } from '../engines/veil/info';
import type { Vec3 } from '../engines/types';
import { createDisplays } from '../scene/displays';
import { topFrame } from '../scene/dressForm';
import { recommendSize, type Body } from './body';
import { closestOnSegment, closestOnTriangle, length, sub } from './meshBuilder';
import { COLORS, contrast } from '../fabrics';
import { DEFAULT_ROBE, robeColor, takesRobe } from './robe';
import { SIZES, sizeById } from './sizes';
import type { GarmentMesh } from './slip';
import { STYLES, styleById, type StyleId } from './styles';
import { buildTop, DEFAULT_HOODIE } from './top';

/** The least distance two layers may start at, meters: the thinnest fabrics' contact thickness. */
const LAYER_GAP = 0.003;

/** The robe, and what is under it on the dress form with arms: the slips it goes over, the form. */
function layersOn(girth: number, body?: Body) {
  const form = createDisplays(girth, body, 'robe').find((d) => d.id === 'form')!;
  return {
    robe: form.buildRobe!(),
    slipOf: (style: StyleId, detail?: number) =>
      form.buildGarment('nightgown', styleById(style).params, { detail }),
    capsules: form.colliders.flatMap((c) => (c.type === 'capsule' ? [c] : [])),
  };
}

const at = (p: Float32Array, v: number): Vec3 => [p[3 * v], p[3 * v + 1], p[3 * v + 2]];

/** The least distance from a vertex of `a` to a triangle of `b`, felt up to `reach`, meters. */
function leastGap(a: GarmentMesh, b: GarmentMesh, reach = 0.02): number {
  // Each triangle with its bounds grown by `reach`, once: most pairs are ruled out by them.
  const panels = [];
  for (let t = 0; t < b.triangles.length; t += 3) {
    const corners = [0, 1, 2].map((k) => at(b.positions, b.triangles[t + k]));
    const [xs, ys, zs] = [0, 1, 2].map((k) => corners.map((c) => c[k]));
    panels.push({
      corners,
      lo: [Math.min(...xs) - reach, Math.min(...ys) - reach, Math.min(...zs) - reach],
      hi: [Math.max(...xs) + reach, Math.max(...ys) + reach, Math.max(...zs) + reach],
    });
  }
  let least = reach;
  for (let v = 0; v < a.positions.length / 3; v++) {
    const p = at(a.positions, v);
    for (const { corners, lo, hi } of panels) {
      if (p[0] < lo[0] || p[1] < lo[1] || p[2] < lo[2]) continue;
      if (p[0] > hi[0] || p[1] > hi[1] || p[2] > hi[2]) continue;
      const [x, y, z] = corners;
      least = Math.min(least, length(sub(p, closestOnTriangle(p, x, y, z))));
    }
  }
  return least;
}

/** Each edge as `[a, b]`, with how many triangles use it. */
function edgesOf(triangles: Uint32Array): { a: number; b: number; uses: number }[] {
  const edges = new Map<string, { a: number; b: number; uses: number }>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [x, y] = [triangles[t + k], triangles[t + ((k + 1) % 3)]];
      const [a, b] = x < y ? [x, y] : [y, x];
      const edge = edges.get(`${a} ${b}`) ?? { a, b, uses: 0 };
      edge.uses++;
      edges.set(`${a} ${b}`, edge);
    }
  }
  return [...edges.values()];
}

/** The styles it is offered over. */
const OVER = STYLES.map((s) => s.id).filter((id) => takesRobe('nightgown', id));

/** Checks that two garments start a layer apart and that no edge of either crosses anything. */
function expectApart(robe: GarmentMesh, slip: GarmentMesh): void {
  expect(leastGap(robe, slip)).toBeGreaterThan(LAYER_GAP);
  expect(leastGap(slip, robe)).toBeGreaterThan(LAYER_GAP);
  const vertices = robe.positions.length / 3;
  const positions = new Float32Array([...robe.positions, ...slip.positions]);
  const triangles = new Uint32Array([
    ...robe.triangles,
    ...[...slip.triangles].map((v) => v + vertices),
  ]);
  // Counts the robe with itself, the slip with itself, and each with the other.
  expect(crossingEdges(positions, triangles)).toBe(0);
}

describe.each(SIZES)('the robe over the slip in size $label', ({ girth }) => {
  const { robe, slipOf, capsules } = layersOn(girth);
  const vertices = robe.positions.length / 3;

  it('is one welded manifold mesh, without long or sliver edges', () => {
    expect(validateClothMesh(robe.positions, robe.triangles).issues).toEqual([]);
    const edges = edgesOf(robe.triangles);
    expect(Math.max(...edges.map((e) => e.uses))).toBe(2);
    const lengths = edges.map((e) => length(sub(at(robe.positions, e.a), at(robe.positions, e.b))));
    // The shortest are the two at the shoulders' ends, beside the pins.
    expect(Math.min(...lengths)).toBeGreaterThan(0.006);
    expect(Math.max(...lengths)).toBeLessThan(0.08);
    expect(vertices).toBeLessThan(3400);
  });

  it('starts clear of the form and its arms', () => {
    let least = Infinity;
    for (let v = 0; v < vertices; v++) {
      const p = at(robe.positions, v);
      for (const c of capsules)
        least = Math.min(least, length(sub(p, closestOnSegment(p, c.a, c.b))) - c.radius);
    }
    expect(least).toBeGreaterThan(0.01);
  });

  it.each(OVER)('starts a layer outside the %s, crossing nothing', (style) => {
    // On the usual mesh, and on the finer one chiffon gets.
    for (const detail of [undefined, VEIL_INFO.capabilities.meshDetail?.chiffon])
      expectApart(robe, slipOf(style, detail));
  });

  it('is open down the front, from the shoulders to the hem', () => {
    // No robe over the front middle: every vertex there is behind the form's middle plane.
    for (let v = 0; v < vertices; v++) {
      const [x, , z] = at(robe.positions, v);
      if (Math.abs(x) < 0.04) expect(z).toBeLessThan(0);
    }
    // One border runs all the way around: hem, front edges and back neckline; and one per cuff.
    const next = new Map<number, number[]>();
    for (const { a, b } of edgesOf(robe.triangles).filter((e) => e.uses === 1)) {
      next.set(a, [...(next.get(a) ?? []), b]);
      next.set(b, [...(next.get(b) ?? []), a]);
    }
    let borders = 0;
    const seen = new Set<number>();
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      borders++;
      const queue = [start];
      while (queue.length > 0) {
        const v = queue.pop()!;
        if (seen.has(v)) continue;
        seen.add(v);
        queue.push(...next.get(v)!);
      }
    }
    expect(borders).toBe(3);
  });

  it('hangs from both shoulders', () => {
    const xs = [...robe.pinned].map((v) => robe.positions[3 * v]);
    expect(xs.filter((x) => x > 0)).toHaveLength(xs.length / 2);
    expect(xs.length).toBeGreaterThanOrEqual(4);
  });

  it('gives every vertex its print attributes', () => {
    expect(robe.upTurns).toHaveLength(vertices);
    expect([...robe.fromHem, ...robe.upTurns, ...robe.turnScale].every(Number.isFinite)).toBe(true);
    expect(Math.min(...robe.fromHem)).toBeGreaterThanOrEqual(0);
  });
});

it('contrasts with the nightgown: deep over a light one, light over a dark one', () => {
  const [ivory, indigo] = ['#efe7dc', '#2f3e5c'];
  expect(robeColor(ivory)).toBe(indigo);
  for (const dark of ['#000000', '#25242b', '#6e2a3a', indigo]) expect(robeColor(dark)).toBe(ivory);
  for (const { hex } of COLORS) expect(contrast(robeColor(hex), hex), hex).toBeGreaterThan(4);
  // A custom color about halfway between the two is the hardest.
  expect(contrast(robeColor('#808080'), '#808080')).toBeGreaterThan(2.9);
});

it('goes over the slip and the long V-neck only', () => {
  expect(OVER).toEqual(['slip', 'long-v']);
  expect(takesRobe('tee', 'slip')).toBe(false);
});

it.each([
  { bust: 84, waist: 64, hips: 90 },
  { bust: 92, waist: 78, hips: 98 },
  { bust: 104, waist: 84, hips: 106 },
])('starts apart on a try-on body of $bust, $waist and $hips cm', (body) => {
  const { robe, slipOf } = layersOn(sizeById(recommendSize(body)).girth, body);
  for (const style of OVER) expectApart(robe, slipOf(style));
});

it('refuses a hood or a collar on an open front', () => {
  const hooded = { ...DEFAULT_ROBE, hood: DEFAULT_HOODIE.hood };
  expect(() => buildTop(topFrame(), hooded)).toThrow(/open front/);
});
