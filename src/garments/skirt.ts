import type { Vec3 } from '../engines/types';
import { MeshBuilder, aroundAt, lerp, smooth } from './meshBuilder';
import { formSection, type PantsFrame } from './pants';
import type { GarmentMesh } from './slip';

/**
 * A flared (near-circle) skirt: one welded tube, a pinned waistband and a skirt cut as a ring of
 * fabric.
 *
 * - **The waistband** is a few rings around the form's waist, rounded squares as on the jeans' seat,
 *   pinned whole, so it stays a clean band whatever the skirt below does.
 * - **The skirt** starts as it is cut: straight lines run out from the band's bottom ring, spread
 *   evenly around, down a wide cone. A full circle's cone is flat (its hem grows 2 pi per meter of
 *   length); a cut `fullness` of a circle makes a cone that slopes by asin(fullness) from the
 *   vertical. So every edge starts at its cut length, nothing starts crossed or folded, and the
 *   folds are the engine's own: the skirt falls from the cone and gathers.
 *
 * Columns that are close enough together at the waist would be far apart at the hem, so partway
 * down every gap between two columns gets one more (`doubleAt`).
 */
export interface SkirtParams {
  /** How far below the natural waist the band's top sits, meters. */
  readonly rise: number;
  readonly bandHeight: number;
  /** Ease between the band and the form, meters. */
  readonly bandEase: number;
  /** From the band's bottom to the hem, along the fabric, meters. */
  readonly length: number;
  /** How much of a full circle it is cut from, over 0 and under 1. */
  readonly fullness: number;
  /** Vertices around the waist; twice as many from `doubleAt` meters down the skirt. */
  readonly columns: number;
  readonly doubleAt: number;
  /** Spacing between rings down the skirt, meters. */
  readonly rowSpacing: number;
  /** How much stiffer to bend the band is than the fabric (see `ClothSpec.stiffness`). */
  readonly bandStiffness: number;
}

/** A near-circle skirt to just below the knee, worn at the natural waist. */
export const DEFAULT_SKIRT: SkirtParams = {
  rise: 0.012,
  bandHeight: 0.036,
  bandEase: 0.004,
  length: 0.62,
  fullness: 0.9,
  columns: 56,
  doubleAt: 0.14,
  rowSpacing: 0.027,
  bandStiffness: 6,
};

/** The same skirt on a mesh `detail` times finer along each side. */
export function refineSkirt(params: SkirtParams, detail = 1): SkirtParams {
  return {
    ...params,
    columns: Math.round(params.columns * detail),
    rowSpacing: params.rowSpacing / detail,
  };
}

/** How far the cloth starts from the form, meters (as the jeans). */
const CLEARANCE = 0.006;
/** The superellipse exponent of the band's rings, as the jeans' seat. */
const SQUARENESS = 3;
/** Rings the band has below its top one. */
const BAND_ROWS = 2;
/**
 * A slight wave in the cone, so it gathers into broad, uneven folds rather than whatever a perfectly
 * even cone buckles into: `[waves around, height at the hem in meters, phase]`. Too shallow to
 * change the cut's lengths by more than about 2%.
 */
const FOLD_SEEDS: readonly (readonly [number, number, number])[] = [
  [9, 0.014, 0.4],
  [5, 0.01, 1.9],
];

/** Builds the skirt around the legs form (`pantsFrame`, for its waist and hips). */
export function buildSkirt(frame: PantsFrame, params: SkirtParams = DEFAULT_SKIRT): GarmentMesh {
  const n = params.columns;
  const out = new MeshBuilder();
  const bandTop = frame.waistY - params.rise;
  const bandBottom = bandTop - params.bandHeight;

  // The band's rings, evenly spaced around, each following the form at its height.
  const band = range(0, BAND_ROWS + 1).map((r) => {
    const y = lerp(bandTop, bandBottom, r / BAND_ROWS);
    const middle = frame.middle?.(y) ?? 0;
    const { halfWidth, halfDepth } = formSection(frame.shape, y, middle);
    return evenRing(halfWidth + params.bandEase, halfDepth + params.bandEase, y, n).map(
      ([x, , z]): Vec3 => [x, y, middle + z],
    );
  });
  const waist = band[BAND_ROWS];
  const waistLength = closedLength(waist);

  // Where a point of the flat cut lies, meters: `up` from the hem along the fabric, `turn` around.
  const waistRadius = waistLength / (2 * Math.PI);
  const cut: number[] = [];
  const add = (p: Vec3, turn: number, up: number): number => {
    const radius = waistRadius + params.length - up;
    cut.push(radius * Math.cos(2 * Math.PI * turn), radius * Math.sin(2 * Math.PI * turn));
    return out.add(p, aroundAt(turn), [turn, up]);
  };

  const rows: number[][] = [];
  /** Each row's distance up from the hem along the fabric, meters. */
  const ups: number[] = [];
  band.forEach((ring, r) => {
    const up = params.length + (params.bandHeight * (BAND_ROWS - r)) / BAND_ROWS;
    rows.push(ring.map((p, j) => add(p, j / n, up)));
    ups.push(up);
  });

  // The skirt: from the band's bottom ring, straight out and down the cone.
  const out1 = params.fullness;
  const down1 = Math.sqrt(1 - params.fullness ** 2);
  const skirtRows = Math.max(2, Math.round(params.length / params.rowSpacing));
  const doubleRow = Math.round((params.doubleAt / params.length) * skirtRows);
  for (let r = 1; r <= skirtRows; r++) {
    const along = (params.length * r) / skirtRows;
    const count = r >= doubleRow ? 2 * n : n;
    const ring = range(0, count).map((k) => {
      const turn = k / count;
      const angle = 2 * Math.PI * turn;
      const j = (k * n) / count;
      const [p, q] = [waist[Math.floor(j) % n], waist[Math.ceil(j) % n]];
      const x = (p[0] + q[0]) / 2 + along * out1 * Math.cos(angle);
      const z = (p[2] + q[2]) / 2 + along * out1 * Math.sin(angle);
      const wave = FOLD_SEEDS.reduce((s, [w, h, phase]) => s + h * Math.cos(w * angle + phase), 0);
      const y = bandBottom - along * down1 + wave * smooth(along / params.length);
      return add([x, y, z], turn, params.length - along);
    });
    rows.push(ring);
    ups.push(params.length - along);
  }

  for (let r = 1; r < rows.length; r++) {
    const [upper, lower] = [rows[r - 1], rows[r]];
    if (lower.length === upper.length) {
      const c = upper.length;
      for (let j = 0; j < c; j++)
        out.quad(upper[j], upper[(j + 1) % c], lower[(j + 1) % c], lower[j], r + j);
    } else {
      // Twice the columns below: three triangles under each gap, meeting at the new column.
      for (let j = 0; j < n; j++) {
        const [a, b] = [upper[j], upper[(j + 1) % n]];
        const [l, m, k] = [lower[2 * j], lower[2 * j + 1], lower[(2 * j + 2) % (2 * n)]];
        out.triangle(a, m, l);
        out.triangle(a, b, m);
        out.triangle(b, k, m);
      }
    }
  }

  const pinned = rows.slice(0, BAND_ROWS + 1).flat();
  for (const i of pinned) out.setStiffness(i, params.bandStiffness);
  out.pushOut(frame.colliders, CLEARANCE, new Set());
  out.finishHeights(0, 1);

  // Heights along the fabric, not by how high the cone starts; and in turns summed up the column,
  // as each ring is shorter than the one below it (see `GarmentMesh.upTurns`).
  const fromHem = new Float32Array(out.vertexCount);
  const upTurns = new Float32Array(out.vertexCount);
  const around = (up: number) =>
    waistLength + 2 * Math.PI * params.fullness * Math.max(0, params.length - up);
  let turns = 0;
  for (let r = rows.length - 1; r >= 0; r--) {
    if (r < rows.length - 1)
      turns += (ups[r] - ups[r + 1]) / ((around(ups[r]) + around(ups[r + 1])) / 2);
    for (const i of rows[r]) [fromHem[i], upTurns[i]] = [ups[r], turns];
  }
  return { ...out.build(pinned), fromHem, upTurns, cut: new Float32Array(cut) };
}

/**
 * `n` points evenly spaced along a rounded square (a superellipse) with half-axes `a` (x) and `b`
 * (z) at height `y`, counterclockwise from the +x side towards the front, as the jeans' seat.
 */
function evenRing(a: number, b: number, y: number, n: number): Vec3[] {
  const fine = range(0, n * RING_SAMPLES).map((k): Vec3 => {
    const angle = (2 * Math.PI * k) / (n * RING_SAMPLES);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const power = 2 / SQUARENESS;
    return [a * Math.sign(c) * Math.abs(c) ** power, y, b * Math.sign(s) * Math.abs(s) ** power];
  });
  const step = closedLength(fine) / n;
  const ring: Vec3[] = [];
  let walked = 0;
  for (let k = 0; k < fine.length && ring.length < n; k++) {
    const [p, q] = [fine[k], fine[(k + 1) % fine.length]];
    const gap = Math.hypot(q[0] - p[0], q[2] - p[2]);
    while (ring.length < n && ring.length * step <= walked + gap) {
      const t = gap === 0 ? 0 : (ring.length * step - walked) / gap;
      ring.push([lerp(p[0], q[0], t), y, lerp(p[2], q[2], t)]);
    }
    walked += gap;
  }
  return ring;
}

/** Samples per vertex in `evenRing`. */
const RING_SAMPLES = 32;

/** The length of a closed, level ring of points, meters. */
function closedLength(points: readonly Vec3[]): number {
  return points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + Math.hypot(q[0] - p[0], q[2] - p[2]);
  }, 0);
}

/** [from, from + 1, ..., to - 1]. */
function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, k) => from + k);
}
