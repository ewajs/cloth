/** A solid as a field: about how far a point is outside it, meters (negative inside). */
export type Field = (x: number, y: number, z: number) => number;

/** A closed surface as a mesh: three numbers per vertex, three vertices per triangle. */
export interface Surface {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

/** A box to look for a surface in, meters. */
export interface Bounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/** Cells per side of the blocks that are skipped whole when the surface is too far to cross them. */
const BLOCK = 4;
/** Step the field's slope is measured with, meters. */
const SLOPE_STEP = 5e-4;
/** A field flatter than this (squared) has no surface to speak of there. */
const MIN_STEEP = 0.05;

/**
 * The surface of `field` inside `bounds`, as a mesh of about `cell`-sized quads ("surface nets"):
 * one vertex in each cell of a grid the surface passes through, joined to its neighbours'. Each
 * vertex is then moved onto the surface itself, so the grid doesn't show. `field` must not grow
 * faster than distance does, or parts of the surface could be skipped.
 */
export function surfaceOf(field: Field, { min, max }: Bounds, cell: number): Surface {
  const blocks = min.map((v, k) => Math.ceil((max[k] - v) / (cell * BLOCK)) + 1);
  const [nx, ny, nz] = blocks.map((b) => b * BLOCK + 1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const values = new Float32Array(nx * ny * nz).fill(1);
  const live: [number, number, number][] = [];
  // Farther than this from a block's middle, the surface can't reach any cell of it or beside it.
  const reach = (Math.sqrt(3) * cell * (BLOCK + 2)) / 2;
  for (let k = 0; k < blocks[2]; k++)
    for (let j = 0; j < blocks[1]; j++)
      for (let i = 0; i < blocks[0]; i++) {
        const mid = (b: number, axis: number) => min[axis] + cell * BLOCK * (b + 0.5);
        if (Math.abs(field(mid(i, 0), mid(j, 1), mid(k, 2))) > reach) continue;
        live.push([i * BLOCK, j * BLOCK, k * BLOCK]);
        for (let c = k * BLOCK; c <= (k + 1) * BLOCK; c++)
          for (let b = j * BLOCK; b <= (j + 1) * BLOCK; b++)
            for (let a = i * BLOCK; a <= (i + 1) * BLOCK; a++)
              values[at(a, b, c)] = field(min[0] + a * cell, min[1] + b * cell, min[2] + c * cell);
      }

  const vertexOf = new Map<number, number>();
  const points: number[] = [];
  const corner = [0, 0, 0, 0, 0, 0, 0, 0];
  const cells: [number, number, number][] = [];
  for (const [bi, bj, bk] of live)
    for (let k = bk; k < bk + BLOCK; k++)
      for (let j = bj; j < bj + BLOCK; j++)
        for (let i = bi; i < bi + BLOCK; i++) {
          let inside = 0;
          for (let c = 0; c < 8; c++) {
            corner[c] = values[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
            if (corner[c] < 0) inside++;
          }
          if (inside === 0 || inside === 8) continue;
          const mean = [0, 0, 0];
          let crossings = 0;
          for (let c = 0; c < 8; c++)
            for (let axis = 0; axis < 3; axis++) {
              const d = c | (1 << axis);
              if (d === c || corner[c] < 0 === corner[d] < 0) continue;
              const t = corner[c] / (corner[c] - corner[d]);
              for (let a = 0; a < 3; a++) mean[a] += ((c >> a) & 1) + (a === axis ? t : 0);
              crossings++;
            }
          vertexOf.set(at(i, j, k), points.length / 3);
          cells.push([i, j, k]);
          points.push(
            min[0] + (i + mean[0] / crossings) * cell,
            min[1] + (j + mean[1] / crossings) * cell,
            min[2] + (k + mean[2] / crossings) * cell,
          );
        }

  const indices: number[] = [];
  const step = [1, nx, nx * ny];
  for (const [i, j, k] of cells) {
    const here = at(i, j, k);
    const ijk = [i, j, k];
    for (let axis = 0; axis < 3; axis++) {
      // The grid edge from this cell's first corner along `axis`: a quad around it if it crosses.
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      if (ijk[u] === 0 || ijk[v] === 0) continue;
      const [from, to] = [values[here] < 0, values[here + step[axis]] < 0];
      if (from === to) continue;
      const quad = [here, here - step[u], here - step[u] - step[v], here - step[v]].map((c) =>
        vertexOf.get(c)!,
      );
      const [a, b, c, d] = from ? quad : [quad[3], quad[2], quad[1], quad[0]];
      indices.push(a, b, c, a, c, d);
    }
  }

  const positions = Float32Array.from(points);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
    const gx = (field(x + SLOPE_STEP, y, z) - field(x - SLOPE_STEP, y, z)) / (2 * SLOPE_STEP);
    const gy = (field(x, y + SLOPE_STEP, z) - field(x, y - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
    const gz = (field(x, y, z + SLOPE_STEP) - field(x, y, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
    const steep = gx * gx + gy * gy + gz * gz;
    if (steep < MIN_STEEP) continue;
    const off = field(x, y, z) / steep;
    positions[i] = x - gx * off;
    positions[i + 1] = y - gy * off;
    positions[i + 2] = z - gz * off;
  }
  return { positions, indices: Uint32Array.from(indices) };
}

/** The union of two solids, `a` and `b` being their fields at a point, filleted over `k` meters. */
export function blend(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

/** A smooth curve through `values` at the rising heights `at`, level beyond its ends. */
export function smoothCurve(at: readonly number[], values: readonly number[]) {
  const last = at.length - 1;
  const slopes = at.map((_, i) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(last, i + 1)];
    return (values[b] - values[a]) / (at[b] - at[a]);
  });
  return (y: number): number => {
    if (y <= at[0]) return values[0];
    if (y >= at[last]) return values[last];
    let i = 0;
    while (at[i + 1] < y) i++;
    const h = at[i + 1] - at[i];
    const t = (y - at[i]) / h;
    const [t2, t3] = [t * t, t * t * t];
    return (
      (2 * t3 - 3 * t2 + 1) * values[i] +
      (t3 - 2 * t2 + t) * h * slopes[i] +
      (3 * t2 - 2 * t3) * values[i + 1] +
      (t3 - t2) * h * slopes[i + 1]
    );
  };
}
