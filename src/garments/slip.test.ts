import { describe, expect, it } from 'vitest';
import { validateClothMesh } from 'nedo-web-sim';
import { buildSlip, DEFAULT_SLIP, refineSlip } from './slip';
import { STYLES } from './styles';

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

/** Edges used by only one triangle: the garment's open borders. */
function borderEdges(triangles: Uint32Array): number {
  const count = new Map<string, number>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = triangles[t + e];
      const j = triangles[t + ((e + 1) % 3)];
      const key = i < j ? `${i},${j}` : `${j},${i}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  return [...count.values()].filter((c) => c === 1).length;
}

describe('hem and slits', () => {
  it('drops the back of a high-low hem below the front', () => {
    const params = { ...DEFAULT_SLIP, hemDrop: 0.06 };
    const mesh = buildSlip([0, 1.75, 0], params);
    const hem = params.rows * params.columns;
    const y = (j: number) => mesh.positions[(hem + j) * 3 + 1];
    const front = y(params.columns / 4); // theta = pi / 2, z > 0
    const back = y((3 * params.columns) / 4);
    expect(front - back).toBeCloseTo(0.06, 5);
    expect(y(0)).toBeCloseTo(front - 0.03, 5); // the sides are halfway
  });

  it('opens both side seams from the hem up, and stays one valid mesh', () => {
    const closed = buildSlip([0, 1.75, 0], DEFAULT_SLIP);
    const params = { ...DEFAULT_SLIP, slitHeight: 0.25 };
    const slit = buildSlip([0, 1.75, 0], params);
    expect(validateClothMesh(slit.positions, slit.triangles).issues).toEqual([]);
    const slitRows = Math.round((0.25 / params.length) * params.rows);
    // Each slit row adds a copy of each seam vertex, and each slit adds two border edges per row.
    expect(slit.positions.length - closed.positions.length).toBe(slitRows * 2 * 3);
    expect(borderEdges(slit.triangles) - borderEdges(closed.triangles)).toBe(slitRows * 2 * 2);
  });
});

describe('upTurns', () => {
  /** A ring's circumference, measured from its vertices. */
  const ringLength = (mesh: ReturnType<typeof buildSlip>, r: number, n: number): number => {
    let total = 0;
    for (let j = 0; j < n; j++) {
      const a = (r * n + j) * 3;
      const b = (r * n + ((j + 1) % n)) * 3;
      total += Math.hypot(
        mesh.positions[b] - mesh.positions[a],
        mesh.positions[b + 2] - mesh.positions[a + 2],
      );
    }
    return total;
  };

  for (const style of STYLES) {
    it(`keeps pattern cells square on the ${style.id}`, () => {
      const { params } = style;
      const mesh = buildSlip([0, 1.75, 0], params);
      const n = params.columns;
      expect(mesh.upTurns.length).toBe(mesh.positions.length / 3);
      for (let j = 0; j < n; j++) expect(mesh.upTurns[params.rows * n + j]).toBe(0);
      // A step up of du turns covers du times the local circumference in meters: as much as the
      // same du around. Checked on a few rings, against circumferences measured from the vertices.
      for (const r of [1, Math.round(params.rows / 2), params.rows - 1]) {
        const j = n / 4; // the front centre
        const du = mesh.upTurns[(r - 1) * n + j] - mesh.upTurns[(r + 1) * n + j];
        const dy =
          mesh.positions[((r - 1) * n + j) * 3 + 1] - mesh.positions[((r + 1) * n + j) * 3 + 1];
        expect(dy / du / ringLength(mesh, r, n)).toBeCloseTo(1, 1);
      }
    });
  }

  it('rises over the straps and comes back down to the back', () => {
    const mesh = buildSlip([0, 1.75, 0]);
    const body = (DEFAULT_SLIP.rows + 1) * DEFAULT_SLIP.columns;
    const top = Math.max(...mesh.upTurns.subarray(0, body));
    expect(Math.max(...mesh.upTurns)).toBeGreaterThan(top);
  });
});

describe('refineSlip', () => {
  it.each(STYLES)('builds a valid, finer $id of the same size', ({ params }) => {
    const usual = buildSlip([0, 1.75, 0], params);
    const fine = buildSlip([0, 1.75, 0], refineSlip(params, 1.35));
    expect(validateClothMesh(fine.positions, fine.triangles).issues).toEqual([]);
    const ratio = fine.positions.length / usual.positions.length;
    expect(ratio).toBeGreaterThan(1.6);
    expect(ratio).toBeLessThan(2);
    const reach = (p: Float32Array, k: number) => Math.max(...p.filter((_, i) => i % 3 === k));
    for (const k of [0, 1, 2]) {
      expect(reach(fine.positions, k)).toBeCloseTo(reach(usual.positions, k), 2);
    }
    expect(fine.pinned.length).toBeGreaterThanOrEqual(usual.pinned.length);
  });
});
