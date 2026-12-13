import { describe, expect, it } from 'vitest';
import {
  SELF_COLLISION_DEFAULTS,
  SelfCollision,
  meanEdgeLength,
  type VertexView,
} from './selfCollision';

/** A square grid of `n` × `n` vertices, `spacing` apart, in the plane y = `y`. */
function sheet(n: number, spacing: number, y: number) {
  const positions: number[] = [];
  const triangles: number[] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) positions.push(c * spacing, y, r * spacing);
  for (let r = 0; r < n - 1; r++)
    for (let c = 0; c < n - 1; c++) {
      const a = r * n + c;
      triangles.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  return { positions, triangles };
}

/** Solver-like layout: position, velocity, inverse mass, one float of padding. */
const VIEW: VertexView = { base: 0, stride: 8, position: 0, velocity: 3, invMass: 6 };

/** Two sheets of one cloth, `gap` apart and moving into each other, as the halves of a fold. */
function twoLayers(gap: number) {
  const n = 6;
  const spacing = 0.03;
  const bottom = sheet(n, spacing, 0);
  const top = sheet(n, spacing, gap);
  // In the rest shape the top layer is far away: only the fold brought it close.
  const rest = new Float32Array([...bottom.positions, ...sheet(n, spacing, 1).positions]);
  const triangles = new Uint32Array([...bottom.triangles, ...top.triangles.map((v) => v + n * n)]);
  const count = 2 * n * n;
  const data = new Float32Array(count * VIEW.stride);
  const current = [...bottom.positions, ...top.positions];
  for (let i = 0; i < count; i++) {
    data.set(current.slice(3 * i, 3 * i + 3), i * VIEW.stride);
    data[i * VIEW.stride + 4] = i < n * n ? 0.5 : -0.5;
    data[i * VIEW.stride + 6] = 1;
  }
  return { rest, triangles, data, count };
}

function closestBetweenLayers(data: Float32Array, count: number): number {
  let closest = Infinity;
  for (let i = 0; i < count / 2; i++)
    for (let j = count / 2; j < count; j++) {
      const a = i * VIEW.stride;
      const b = j * VIEW.stride;
      closest = Math.min(
        closest,
        Math.hypot(data[a] - data[b], data[a + 1] - data[b + 1], data[a + 2] - data[b + 2]),
      );
    }
  return closest;
}

describe('SelfCollision', () => {
  it('pushes two layers of the same cloth apart to the thickness', () => {
    const { rest, triangles, data, count } = twoLayers(0.01);
    const pass = new SelfCollision(rest, triangles, {
      thickness: 1,
      restExclusion: 1.8,
      friction: 0,
      iterations: 4,
      maxPush: 1,
    });
    expect(pass.thickness).toBeCloseTo(meanEdgeLength(rest, triangles), 6);
    pass.apply(data, VIEW);
    expect(pass.contacts).toBeGreaterThan(0);
    expect(closestBetweenLayers(data, count)).toBeGreaterThan(pass.thickness * 0.95);
    // The layers stop closing in on each other (they met at 1 m/s), give or take what one pair's
    // correction undoes of another's.
    let closing = 0;
    for (let i = 0; i < count; i++) closing += (i < count / 2 ? 1 : -1) * data[i * VIEW.stride + 4];
    expect(closing / (count / 2)).toBeLessThan(0.05);
  });

  it('closes only part of the gap per pass when the push is capped', () => {
    const { rest, triangles, data, count } = twoLayers(0.01);
    const pass = new SelfCollision(rest, triangles, { ...SELF_COLLISION_DEFAULTS, maxPush: 0.1 });
    pass.apply(data, VIEW);
    const gap = closestBetweenLayers(data, count);
    expect(gap).toBeGreaterThan(0.01);
    expect(gap).toBeLessThan(pass.thickness * 0.5);
  });

  it('leaves neighbors on the cloth alone', () => {
    // One flat sheet at rest: every vertex is within an edge of its neighbors, and none is pushed.
    const { positions, triangles } = sheet(6, 0.03, 0);
    const data = new Float32Array(36 * VIEW.stride);
    for (let i = 0; i < 36; i++) {
      data.set(positions.slice(3 * i, 3 * i + 3), i * VIEW.stride);
      data[i * VIEW.stride + 6] = 1;
    }
    const before = data.slice();
    const pass = new SelfCollision(new Float32Array(positions), new Uint32Array(triangles));
    pass.apply(data, VIEW);
    expect(pass.contacts).toBe(0);
    expect(data).toEqual(before);
  });

  it('never moves a pinned vertex', () => {
    const { rest, triangles, data, count } = twoLayers(0.005);
    for (let i = count / 2; i < count; i++) data[i * VIEW.stride + 6] = 0; // the top layer pinned
    const top = data.slice((count / 2) * VIEW.stride);
    new SelfCollision(rest, triangles).apply(data, VIEW);
    expect(data.slice((count / 2) * VIEW.stride)).toEqual(top);
    expect(closestBetweenLayers(data, count)).toBeGreaterThan(0.005);
  });
});
