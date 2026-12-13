/**
 * Self-collision for one cloth, run between solver steps. Jolt's soft bodies collide with other
 * bodies but not with themselves, so a skirt folded over itself or a fold pressed by a drag can pass
 * through its own fabric. This pass keeps vertices of the same cloth at least `thickness` apart
 * (vertex against vertex), the way position-based cloth solvers do it:
 *
 * 1. Hash every vertex into a grid of `thickness`-sized cells (a dense spatial hash: two flat
 *    arrays, no allocation per step).
 * 2. For each pair closer than `thickness` that was further apart than `restExclusion` in the rest
 *    shape (neighbors on the cloth are meant to be close), push both apart along the line between
 *    them, in inverse proportion to their mass (pinned and grabbed vertices don't move).
 * 3. Remove the part of their relative velocity that brings them together, and damp some of the
 *    sliding part (friction), so the next step doesn't drive them back in.
 *
 * Vertex against vertex only, so the thickness has to be about one edge long (see the defaults): the
 * layers of a fold rest that far apart, which at this mesh resolution reads as soft, rounded folds.
 */

/**
 * Whether Jolt cloths run this pass (Jolt's soft bodies don't collide with themselves). It costs
 * about half a millisecond of CPU per frame for a slip of ~2000 vertices (docs/engines.md).
 */
export const SELF_COLLISION = true;

/** Where the vertex data sits in a Float32Array, in floats (Jolt's vertex array, or a test's). */
export interface VertexView {
  /** Index of vertex 0's first float. */
  readonly base: number;
  /** Floats from one vertex to the next. */
  readonly stride: number;
  /** Offsets of the position, velocity and inverse mass within a vertex. */
  readonly position: number;
  readonly velocity: number;
  readonly invMass: number;
}

/** Tuning of the pass, as fractions of the mesh's mean edge length. */
export interface SelfCollisionOptions {
  /** Closest two non-neighboring vertices may come, as a fraction of the mean edge length. */
  readonly thickness: number;
  /** Pairs closer than this in the rest shape (same fraction) are neighbors and never collide. */
  readonly restExclusion: number;
  /** Share of the sliding relative velocity removed on contact, 0 to 1. */
  readonly friction: number;
  /** Passes over the contacts per call. */
  readonly iterations: number;
  /** Farthest one contact pushes its pair apart per pass, as a fraction of the thickness. */
  readonly maxPush: number;
}

/**
 * Defaults chosen in the experiment (docs/engines.md). Vertex against vertex leaves a gap: two edges
 * can cross like an X while their four ends stay about 0.7 edge apart, so below a thickness of about
 * one edge (2.7 to 3.4 cm on these garments) a slip on the hanger still passed through itself
 * hundreds of times (0.6 edge: no better than without the pass; 0.8: half; 1.0: none). Pairs within
 * 1.8 edges at rest are neighbors (the first ring and the diagonals). One pass per rendered frame
 * was enough: running it after every substep or twice per frame didn't remove more crossings.
 *
 * Each contact closes at most a tenth of the thickness per pass. Layers pressed against the dress
 * form (a hood lying on the back) can't move apart; pushed fully apart every frame, they shoved the
 * garment into the form (up to 7 mm deep) and the solver pulled it out again, so edges near the neck
 * flickered to nearly 3 times their length. A tenth: worst edge under 1.9, no penetration, at the
 * cost of some brief crossings in slips falling flat on the hanger (docs/engines.md).
 */
export const SELF_COLLISION_DEFAULTS: SelfCollisionOptions = {
  thickness: 1,
  restExclusion: 1.8,
  friction: 0.2,
  iterations: 1,
  maxPush: 0.1,
};

/** The own grid cell plus the 13 of its 26 neighbors that come after it in grid order. */
const FORWARD_CELLS = 14;

/** Most grid cells allowed; a cloth flung wide gets bigger cells (more candidates, same result). */
const MAX_CELLS = 1 << 21;

export class SelfCollision {
  /** Minimum distance between non-neighbors, meters. */
  readonly thickness: number;
  readonly #restExclusion2: number;
  readonly #friction: number;
  readonly #iterations: number;
  /** Largest push per contact per pass, meters. */
  readonly #maxPush: number;
  readonly #rest: Float32Array;
  readonly #count: number;
  /** First entry of each grid cell in `#cellEntries` (plus one past the end), grown as needed. */
  #cellStart = new Int32Array(1);
  readonly #cellEntries: Int32Array;
  /** Each vertex's grid cell. */
  readonly #cellOf: Int32Array;
  /** Vertex positions copied out of the solver's array (x, y, z per vertex). */
  readonly #scratch: Float32Array;
  /** Index offsets from a cell to its forward neighbors (see `FORWARD_CELLS`). */
  readonly #offsets = new Int32Array(FORWARD_CELLS);
  /** Cells along x and y in the current pass's grid. */
  #nx = 1;
  #ny = 1;
  /** Contacts found on the last call (for diagnostics and tests). */
  contacts = 0;

  constructor(
    rest: Float32Array,
    triangles: Uint32Array,
    options: SelfCollisionOptions = SELF_COLLISION_DEFAULTS,
  ) {
    const edge = meanEdgeLength(rest, triangles);
    this.thickness = options.thickness * edge;
    this.#restExclusion2 = (options.restExclusion * edge) ** 2;
    this.#friction = options.friction;
    this.#iterations = options.iterations;
    this.#maxPush = options.maxPush * this.thickness;
    this.#rest = rest;
    this.#count = rest.length / 3;
    this.#cellEntries = new Int32Array(this.#count);
    this.#cellOf = new Int32Array(this.#count);
    this.#scratch = new Float32Array(rest.length);
  }

  /** Separates vertices of the cloth in `data` that came closer than the thickness. */
  apply(data: Float32Array, view: VertexView): void {
    this.contacts = 0;
    for (let iteration = 0; iteration < this.#iterations; iteration++) {
      this.#grid(data, view);
      this.#solve(data, view);
    }
  }

  /**
   * Sorts the vertices into a dense grid over their bounding box (counting sort), so the vertices
   * near one are those in its own and the 26 surrounding cells, found by index arithmetic.
   */
  #grid(data: Float32Array, view: VertexView): void {
    const p = this.#scratch;
    const n = this.#count;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const at = view.base + i * view.stride + view.position;
      const x = (p[3 * i] = data[at]);
      const y = (p[3 * i + 1] = data[at + 1]);
      const z = (p[3 * i + 2] = data[at + 2]);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    // One empty cell of margin on every side, so neighbor lookups never leave the grid.
    let cell = this.thickness;
    const size = (c: number) =>
      [maxX - minX, maxY - minY, maxZ - minZ].map((extent) => Math.floor(extent / c) + 3);
    let [nx, ny, nz] = size(cell);
    while (nx * ny * nz > MAX_CELLS) {
      cell *= 2;
      [nx, ny, nz] = size(cell);
    }
    this.#nx = nx;
    this.#ny = ny;
    const cells = nx * ny * nz;
    if (this.#cellStart.length < cells + 1) this.#cellStart = new Int32Array(cells + 1);
    const start = this.#cellStart;
    start.fill(0, 0, cells + 1);
    const inv = 1 / cell;
    const [ox, oy, oz] = [minX - cell, minY - cell, minZ - cell];
    for (let i = 0; i < n; i++) {
      const c =
        Math.floor((p[3 * i] - ox) * inv) +
        nx * (Math.floor((p[3 * i + 1] - oy) * inv) + ny * Math.floor((p[3 * i + 2] - oz) * inv));
      this.#cellOf[i] = c;
      start[c]++;
    }
    let sum = 0;
    for (let c = 0; c < cells; c++) {
      sum += start[c];
      start[c] = sum;
    }
    start[cells] = sum;
    for (let i = 0; i < n; i++) this.#cellEntries[--start[this.#cellOf[i]]] = i;
  }

  #solve(data: Float32Array, view: VertexView): void {
    const h = this.thickness;
    const maxPush = this.#maxPush;
    const rest = this.#rest;
    const start = this.#cellStart;
    const entries = this.#cellEntries;
    const p = this.#scratch;
    const nx = this.#nx;
    const nxy = nx * this.#ny;
    // The own cell and the 13 neighbors after it in grid order: every nearby pair is met once, from
    // the vertex in the earlier cell (or, within a cell, from the lower index).
    const offsets = this.#offsets;
    let next = 1;
    offsets[0] = 0;
    for (let z = -1; z <= 1; z++)
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          const offset = x + nx * y + nxy * z;
          if (offset > 0) offsets[next++] = offset;
        }
    const { base, stride, position, velocity, invMass } = view;
    for (let i = 0; i < this.#count; i++) {
      const wi = data[base + i * stride + invMass];
      const home = this.#cellOf[i];
      for (let o = 0; o < FORWARD_CELLS; o++) {
        const c = home + offsets[o];
        for (let e = start[c]; e < start[c + 1]; e++) {
          const j = entries[e];
          if (o === 0 && j <= i) continue; // own cell: each pair once
          const wj = data[base + j * stride + invMass];
          const w = wi + wj;
          if (w === 0) continue;
          let ex = p[3 * i] - p[3 * j];
          let ey = p[3 * i + 1] - p[3 * j + 1];
          let ez = p[3 * i + 2] - p[3 * j + 2];
          const d2 = ex * ex + ey * ey + ez * ez;
          if (d2 >= h * h || d2 === 0) continue;
          const rx = rest[3 * i] - rest[3 * j];
          const ry = rest[3 * i + 1] - rest[3 * j + 1];
          const rz = rest[3 * i + 2] - rest[3 * j + 2];
          if (rx * rx + ry * ry + rz * rz < this.#restExclusion2) continue;
          this.contacts++;
          const d = Math.sqrt(d2);
          ex /= d;
          ey /= d;
          ez /= d;
          // Positions: split the overlap by inverse mass.
          const push = Math.min(h - d, maxPush) / w;
          const pi = base + i * stride + position;
          const pj = base + j * stride + position;
          data[pi] += ex * push * wi;
          data[pi + 1] += ey * push * wi;
          data[pi + 2] += ez * push * wi;
          data[pj] -= ex * push * wj;
          data[pj + 1] -= ey * push * wj;
          data[pj + 2] -= ez * push * wj;
          p[3 * i] = data[pi];
          p[3 * i + 1] = data[pi + 1];
          p[3 * i + 2] = data[pi + 2];
          p[3 * j] = data[pj];
          p[3 * j + 1] = data[pj + 1];
          p[3 * j + 2] = data[pj + 2];
          // Velocities: no approaching along the normal, some sliding removed.
          const vi = base + i * stride + velocity;
          const vj = base + j * stride + velocity;
          const ux = data[vi] - data[vj];
          const uy = data[vi + 1] - data[vj + 1];
          const uz = data[vi + 2] - data[vj + 2];
          const un = ux * ex + uy * ey + uz * ez;
          const nx = un < 0 ? un * ex : 0;
          const ny = un < 0 ? un * ey : 0;
          const nz = un < 0 ? un * ez : 0;
          const f = this.#friction;
          const tx = (ux - un * ex) * f;
          const ty = (uy - un * ey) * f;
          const tz = (uz - un * ez) * f;
          const ki = wi / w;
          const kj = wj / w;
          data[vi] -= (nx + tx) * ki;
          data[vi + 1] -= (ny + ty) * ki;
          data[vi + 2] -= (nz + tz) * ki;
          data[vj] += (nx + tx) * kj;
          data[vj + 1] += (ny + ty) * kj;
          data[vj + 2] += (nz + tz) * kj;
        }
      }
    }
  }
}

/** Mean length of a triangle mesh's edges (interior edges counted twice, which is fine for a mean). */
export function meanEdgeLength(positions: Float32Array, triangles: Uint32Array): number {
  let sum = 0;
  for (let t = 0; t < triangles.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = triangles[t + e];
      const b = triangles[t + ((e + 1) % 3)];
      sum += Math.hypot(
        positions[3 * a] - positions[3 * b],
        positions[3 * a + 1] - positions[3 * b + 1],
        positions[3 * a + 2] - positions[3 * b + 2],
      );
    }
  return sum / triangles.length;
}
