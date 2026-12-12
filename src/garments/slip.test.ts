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
  });

  it('pins two vertices per strap at the anchor height', () => {
    expect(mesh.pinned.length).toBe(4);
    for (const i of mesh.pinned) {
      expect(mesh.positions[i * 3 + 1]).toBeCloseTo(anchor[1], 6);
    }
  });

  it('is symmetric left to right', () => {
    const xs = [...mesh.pinned].map((i) => mesh.positions[i * 3]).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-xs[3], 6);
    expect(xs[1]).toBeCloseTo(-xs[2], 6);
  });

  it('hangs the hem the expected length below the neckline', () => {
    let minY = Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) minY = Math.min(minY, mesh.positions[i]);
    expect(anchor[1] - minY).toBeCloseTo(DEFAULT_SLIP.strapHeight + DEFAULT_SLIP.length, 5);
  });
});
