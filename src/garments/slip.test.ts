import { describe, expect, it } from 'vitest';
import { validateClothMesh } from 'nedo-web-sim';
import { buildSlip, DEFAULT_SLIP } from './slip';

describe('buildSlip', () => {
  const anchor = [0, 1.7, 0] as const;
  const mesh = buildSlip(anchor);

  it('produces a valid manifold cloth mesh', () => {
    const report = validateClothMesh(mesh.positions, mesh.triangles);
    expect(report.issues).toEqual([]);
    expect(report.valid).toBe(true);
  });

  it('has one uv per vertex', () => {
    expect(mesh.uvs.length / 2).toBe(mesh.positions.length / 3);
    expect(mesh.around.length / 2).toBe(mesh.positions.length / 3);
  });

  it('pins each strap along the apex and the row on each side of it', () => {
    // 2 straps x 2 rails x 3 rows.
    expect(mesh.pinned.length).toBe(12);
    const ys = [...mesh.pinned].map((i) => mesh.positions[i * 3 + 1]);
    expect(Math.max(...ys)).toBeCloseTo(anchor[1], 6);
    for (const y of ys) expect(anchor[1] - y).toBeLessThan(DEFAULT_SLIP.strapHeight * 0.2);
  });

  it('is symmetric left to right', () => {
    const xs = [...mesh.pinned].map((i) => mesh.positions[i * 3]).sort((a, b) => a - b);
    for (let i = 0; i < xs.length / 2; i++) expect(xs[i]).toBeCloseTo(-xs[xs.length - 1 - i], 6);
  });

  it('hangs the hem the expected length below the neckline', () => {
    let minY = Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) minY = Math.min(minY, mesh.positions[i]);
    expect(anchor[1] - minY).toBeCloseTo(DEFAULT_SLIP.strapHeight + DEFAULT_SLIP.length, 5);
  });
});

describe('around', () => {
  it('is a unit vector per vertex, spread evenly by arc length on the hem ring', () => {
    const params = { ...DEFAULT_SLIP };
    const mesh = buildSlip([0, 1.75, 0], params);
    const n = params.columns;
    const hem = params.rows * n;
    const angles: number[] = [];
    for (let j = 0; j < n; j++) {
      const [c, s] = [mesh.around[(hem + j) * 2], mesh.around[(hem + j) * 2 + 1]];
      expect(Math.hypot(c, s)).toBeCloseTo(1, 6);
      angles.push((Math.atan2(s, c) + 2 * Math.PI) % (2 * Math.PI));
    }
    // Evenly spread by arc length: neighbouring ring vertices are equally far apart in space, so
    // their arc-length angles differ in proportion to that distance (a flat ellipse would bunch up
    // parametric angles at the sides).
    const point = (j: number) => [mesh.positions[(hem + j) * 3], mesh.positions[(hem + j) * 3 + 2]];
    const perimeter = Array.from({ length: n }, (_, j) => {
      const [x0, z0] = point(j);
      const [x1, z1] = point((j + 1) % n);
      return Math.hypot(x1 - x0, z1 - z0);
    }).reduce((a, b) => a + b, 0);
    const [x0, z0] = point(1);
    const [x1, z1] = point(2);
    expect(angles[2] - angles[1]).toBeCloseTo(
      (2 * Math.PI * Math.hypot(x1 - x0, z1 - z0)) / perimeter,
      4,
    );
  });

  it('changes smoothly along every edge, straps included (no squeezed segment)', () => {
    const params = { ...DEFAULT_SLIP };
    const mesh = buildSlip([0, 1.75, 0], params);
    const angle = (v: number) => Math.atan2(mesh.around[v * 2 + 1], mesh.around[v * 2]);
    const column = (2 * Math.PI) / params.columns;
    let largest = 0;
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const d = Math.abs(angle(mesh.triangles[t + e]) - angle(mesh.triangles[t + ((e + 1) % 3)]));
        largest = Math.max(largest, Math.min(d, 2 * Math.PI - d));
      }
    }
    expect(largest).toBeLessThan(3 * column);
  });
});
