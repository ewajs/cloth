/**
 * How many of a mesh's edges pass through one of its own triangles (a triangle that shares no vertex
 * with the edge). Zero for cloth that never crosses itself; each place where one layer goes through
 * another shows up as a handful of crossing edges. Uses a uniform grid over triangle bounds, so it
 * stays fast on garment-sized meshes.
 */
export function crossingEdges(positions: Float32Array, triangles: Uint32Array): number {
  return crossings(positions, triangles).length;
}

/**
 * Each crossing as an edge `[a, b]` and the first index `t` (into `triangles`, a multiple of 3) of
 * a triangle it passes through, for naming which parts of a garment cross.
 */
export function crossingPairs(
  positions: Float32Array,
  triangles: Uint32Array,
): { a: number; b: number; t: number }[] {
  return crossings(positions, triangles);
}

function crossings(
  positions: Float32Array,
  triangles: Uint32Array,
): { a: number; b: number; t: number }[] {
  const cell = meanEdgeLength(positions, triangles);
  const grid = new Map<string, number[]>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const cellOf = (v: number) => Math.floor(v / cell);
  for (let t = 0; t < triangles.length; t += 3) {
    const [lo, hi] = bounds(positions, [triangles[t], triangles[t + 1], triangles[t + 2]]);
    for (let x = cellOf(lo[0]); x <= cellOf(hi[0]); x++)
      for (let y = cellOf(lo[1]); y <= cellOf(hi[1]); y++)
        for (let z = cellOf(lo[2]); z <= cellOf(hi[2]); z++) {
          const k = key(x, y, z);
          const list = grid.get(k);
          if (list) list.push(t);
          else grid.set(k, [t]);
        }
  }
  const out: { a: number; b: number; t: number }[] = [];
  for (const [a, b] of edges(triangles)) {
    const [lo, hi] = bounds(positions, [a, b]);
    const seen = new Set<number>();
    let hit = false;
    for (let x = cellOf(lo[0]); x <= cellOf(hi[0]) && !hit; x++)
      for (let y = cellOf(lo[1]); y <= cellOf(hi[1]) && !hit; y++)
        for (let z = cellOf(lo[2]); z <= cellOf(hi[2]) && !hit; z++) {
          for (const t of grid.get(key(x, y, z)) ?? []) {
            if (seen.has(t)) continue;
            seen.add(t);
            const i = triangles[t];
            const j = triangles[t + 1];
            const k = triangles[t + 2];
            if (i === a || i === b || j === a || j === b || k === a || k === b) continue;
            if (segmentHitsTriangle(positions, a, b, i, j, k)) {
              out.push({ a, b, t });
              hit = true;
              break;
            }
          }
        }
  }
  return out;
}

/** Mean length of the mesh's edges. */
export function meanEdgeLength(positions: Float32Array, triangles: Uint32Array): number {
  let sum = 0;
  let count = 0;
  for (const [a, b] of edges(triangles)) {
    sum += Math.hypot(
      positions[3 * a] - positions[3 * b],
      positions[3 * a + 1] - positions[3 * b + 1],
      positions[3 * a + 2] - positions[3 * b + 2],
    );
    count++;
  }
  return sum / count;
}

function edges(triangles: Uint32Array): [number, number][] {
  const seen = new Set<number>();
  const out: [number, number][] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = triangles[t + e];
      const b = triangles[t + ((e + 1) % 3)];
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const k = lo * 1_000_003 + hi;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([lo, hi]);
    }
  }
  return out;
}

function bounds(positions: Float32Array, vertices: number[]): [number[], number[]] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const v of vertices)
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], positions[3 * v + c]);
      hi[c] = Math.max(hi[c], positions[3 * v + c]);
    }
  return [lo, hi];
}

/** Möller–Trumbore, restricted to the segment a-b (strictly inside, so touching doesn't count). */
function segmentHitsTriangle(
  p: Float32Array,
  a: number,
  b: number,
  i: number,
  j: number,
  k: number,
): boolean {
  const o = [p[3 * a], p[3 * a + 1], p[3 * a + 2]];
  const d = [p[3 * b] - o[0], p[3 * b + 1] - o[1], p[3 * b + 2] - o[2]];
  const v0 = [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
  const e1 = [p[3 * j] - v0[0], p[3 * j + 1] - v0[1], p[3 * j + 2] - v0[2]];
  const e2 = [p[3 * k] - v0[0], p[3 * k + 1] - v0[1], p[3 * k + 2] - v0[2]];
  const h = cross(d, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-12) return false;
  const s = [o[0] - v0[0], o[1] - v0[1], o[2] - v0[2]];
  const u = dot(s, h) / det;
  if (u <= 0 || u >= 1) return false;
  const q = cross(s, e1);
  const v = dot(d, q) / det;
  if (v <= 0 || u + v >= 1) return false;
  const t = dot(e2, q) / det;
  return t > 0 && t < 1;
}

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: number[], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
