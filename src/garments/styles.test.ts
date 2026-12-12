import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { buildSlip } from './slip';
import { STYLES } from './styles';

const ANCHOR = [0, 1.75, 0] as const;

describe.each(STYLES)('style $id', ({ params }) => {
  const mesh = buildSlip(ANCHOR, params);

  it('builds a valid manifold mesh pinned at the anchor', () => {
    expect(validateClothMesh(mesh.positions, mesh.triangles).issues).toEqual([]);
    // 2 straps x one rail per strap column x 3 rows.
    expect(mesh.pinned.length).toBe(2 * (params.strapColumns ?? 2) * 3);
    const ys = [...mesh.pinned].map((i) => mesh.positions[3 * i + 1]);
    expect(Math.max(...ys)).toBeCloseTo(ANCHOR[1], 6);
  });

  it('keeps the hem above the floor', () => {
    let minY = Infinity;
    for (let i = 1; i < mesh.positions.length; i += 3) minY = Math.min(minY, mesh.positions[i]);
    expect(minY).toBeGreaterThan(0.1);
  });

  it('dips the neckline at the front center by neckDepth', () => {
    const n = params.columns;
    const frontCenter = n / 4; // theta = pi / 2
    const back = (3 * n) / 4;
    const dip = mesh.positions[3 * back + 1] - mesh.positions[3 * frontCenter + 1];
    expect(dip).toBeCloseTo(params.neckDepth ?? 0, 5);
  });

  it('dips the top edge under both arms by armholeDepth, and keeps the back straight', () => {
    const n = params.columns;
    const back = (3 * n) / 4;
    const topY = (j: number) => mesh.positions[3 * j + 1];
    expect(topY(back) - topY(0)).toBeCloseTo(params.armholeDepth ?? 0, 5);
    expect(topY(back) - topY(n / 2)).toBeCloseTo(params.armholeDepth ?? 0, 5);
    // The straps start where the top edge is highest, on the front and on the back.
    const strapTops = [...mesh.pinned].map((i) => mesh.positions[3 * i + 1]);
    expect(Math.min(...strapTops)).toBeGreaterThan(topY(back));
  });
});
