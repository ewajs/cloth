import { describe, expect, it } from 'vitest';
import { blend, surfaceOf, type Field } from './skinSurface';

const RADIUS = 0.1;
const sphere: Field = (x, y, z) => Math.sqrt(x * x + y * y + z * z) - RADIUS;
const AROUND = { min: [-0.15, -0.15, -0.15], max: [0.15, 0.15, 0.15] } as const;

describe('surfaceOf', () => {
  const { positions, indices } = surfaceOf(sphere, AROUND, 0.01);
  const at = (i: number) => positions.slice(3 * i, 3 * i + 3);

  it('puts every vertex on the surface, not on its grid', () => {
    for (let i = 0; i < positions.length / 3; i++) {
      const [x, y, z] = at(i);
      expect(Math.abs(sphere(x, y, z))).toBeLessThan(1e-4);
    }
  });

  it('is closed: every edge is shared by two triangles, once each way', () => {
    const edges = new Set<string>();
    for (let t = 0; t < indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const edge = `${indices[t + k]}-${indices[t + ((k + 1) % 3)]}`;
        expect(edges.has(edge)).toBe(false);
        edges.add(edge);
      }
    for (const edge of edges) expect(edges.has(edge.split('-').reverse().join('-'))).toBe(true);
  });

  it('faces outwards and is as large as the solid', () => {
    let volume = 0;
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [at(indices[t]), at(indices[t + 1]), at(indices[t + 2])];
      volume +=
        (a[0] * (b[1] * c[2] - b[2] * c[1]) +
          a[1] * (b[2] * c[0] - b[0] * c[2]) +
          a[2] * (b[0] * c[1] - b[1] * c[0])) /
        6;
    }
    expect(volume / ((4 / 3) * Math.PI * RADIUS ** 3)).toBeCloseTo(1, 1);
    expect(volume).toBeGreaterThan(0);
  });
});

describe('blend', () => {
  it('is the nearer solid where they are far apart, and fills the corner between them', () => {
    expect(blend(0.1, 0.3, 0.05)).toBe(0.1);
    expect(blend(0.3, 0.1, 0.05)).toBe(0.1);
    expect(blend(0.01, 0.01, 0.04)).toBeCloseTo(0, 12);
    expect(blend(0.02, 0.01, 0.04)).toBeLessThan(0.01);
  });
});
