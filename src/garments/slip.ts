import type { Vec3 } from '../engines/types';

/**
 * Parametric slip nightgown: an A-line tube (elliptical cross-section that widens towards the hem)
 * with two shoulder straps that loop over the hanger bar.
 *
 * The tube is built in cylindrical coordinates: column j sits at angle theta_j around the body
 * (x = a cos theta, z = b sin theta, front is z > 0) and row r goes from the neckline (r = 0) to the
 * hem. Each strap is a strip two vertices wide that arches from the front neckline over the hanger
 * to the back neckline; its apex vertices are the ones pinned to the hanger. A V or scoop neckline
 * lowers the first ring between the straps; the rows below it spread evenly down to the hem.
 *
 * A high-low hem lengthens the back columns; side slits leave the two side seams (the +x and -x
 * columns) open from the hem up, by giving the quads on one side of each seam their own copy of the
 * seam's vertices.
 *
 * The mesh is a single welded manifold with consistent winding, ready for any cloth engine.
 */
export interface SlipParams {
  /** Neckline to hem, meters. */
  readonly length: number;
  readonly topHalfWidth: number;
  readonly hemHalfWidth: number;
  readonly topHalfDepth: number;
  readonly hemHalfDepth: number;
  /** Strap center distance from the middle, meters. */
  readonly strapOffsetX: number;
  /** Height of the strap apex above the neckline, meters. */
  readonly strapHeight: number;
  /** How much higher than that a strap reaches `x` to the side, over shoulders that slope, meters. */
  readonly strapRise?: (x: number) => number;
  /** Vertices around the tube (even). */
  readonly columns: number;
  /** Rings from neckline to hem. */
  readonly rows: number;
  /** Segments along each strap (even, so there is an apex vertex). */
  readonly strapSegments: number;
  /**
   * Tube columns each strap spans: 2 is a spaghetti strap (one column gap, about 2 cm), more make
   * a wider strap. Default: 2.
   */
  readonly strapColumns?: number;
  /** Front neckline between the straps. Default: straight. */
  readonly neckline?: 'straight' | 'v' | 'scoop';
  /** How far the front neckline dips at the center, meters. */
  readonly neckDepth?: number;
  /**
   * How far the top edge dips under each arm, at the side seam, below the strap tops, meters: the
   * armhole between a strap's front and back. Without it the sides stand as high as the straps,
   * and from the front they show above the neckline like the corners of a box. Default: 0.
   */
  readonly armholeDepth?: number;
  /** How much longer the back is than the front (a high-low hem), meters. Default: 0. */
  readonly hemDrop?: number;
  /** Side slits: how far up from the hem both side seams stay open, meters. Default: none. */
  readonly slitHeight?: number;
}

/**
 * Strap rows pinned on each side of the apex: the strap rests on the hanger bar or the shoulder
 * along a short stretch, not at a single row, which spreads the garment's weight.
 */
const STRAP_PINNED_HALF_SPAN = 1;

export const DEFAULT_SLIP: SlipParams = {
  length: 0.95,
  topHalfWidth: 0.2,
  hemHalfWidth: 0.31,
  topHalfDepth: 0.055,
  hemHalfDepth: 0.075,
  strapOffsetX: 0.115,
  strapHeight: 0.15,
  columns: 48,
  rows: 38,
  strapSegments: 8,
  armholeDepth: 0.05,
};

export interface GarmentMesh {
  readonly positions: Float32Array;
  readonly triangles: Uint32Array;
  readonly uvs: Float32Array;
  /**
   * Where each vertex sits around the garment, as a point on the unit circle `[cos, sin]` of
   * `2 pi s`, with `s` the fraction of its ring's arc length from the +x side. Interpolated across a
   * triangle it stays continuous at the back (unlike uvs, which jump from 1 to 0), so patterns such
   * as lace can tile around the garment evenly.
   */
  readonly around: Float32Array;
  /**
   * Each vertex's rest height above its own column's hem, meters (along the strap, blended from
   * the front column's to the back column's). Hem trims and scallops follow it, so they stay at the
   * edge of a high-low hem too.
   */
  readonly fromHem: Float32Array;
  /**
   * Each vertex's height above its column's hem in turns: meters divided by the circumference of
   * the ring it passes through, summed up the column. A pattern cell `1/N` turn wide and `1/N` up is
   * square wherever it sits (rings run from about 0.9 m around at the top to over 2 m at a maxi's
   * hem), so prints and lace keep their shape, at sizes that grow a little with the girth, as on a
   * real bias-cut print.
   */
  readonly upTurns: Float32Array;
  /**
   * How many of the body's turns one turn around this vertex's own tube is: 1 on the body, less on
   * a sleeve (its ring over the body's). Prints and lace multiply the turn around by it, so a print
   * keeps its size from the body onto the sleeves, and `upTurns` counts the body's turns too.
   */
  readonly turnScale: Float32Array;
  /**
   * Where each vertex lies in the flat piece of fabric the garment is cut from, `[x, y]` in meters,
   * for a garment that opens flat (a circle skirt). Prints then lie on the fabric as it is printed,
   * the same size everywhere, instead of following the turns around, which would stretch them three
   * or four times from the waist to the hem. None on the rest.
   */
  readonly cut?: Float32Array;
  readonly pinned: Uint32Array;
  /** How far solvers should keep it from other garments (see `ClothSpec.contact`); the robe's. */
  readonly contact?: number;
  /**
   * Height of the rib bands at the hem and the cuffs, meters (`fromHem` below it is rib), shaded
   * with fine ridges; none on most garments.
   */
  readonly ribHeight?: number;
  /** Per-vertex bending stiffness hint for the engines (see `ClothSpec.stiffness`); none is 1. */
  readonly stiffness?: Float32Array;
  /** The quads' diagonals, for the engines (see `ClothSpec.shearEdges`); none on the slip. */
  readonly shearEdges?: Uint32Array;
  /** A button placket down the front center, drawn by the shader (a shirt); none on most. */
  readonly placket?: Placket;
  /** Where a pair of trousers has its waistband, crotch and hem, for the shader's seams. */
  readonly pants?: PantsDetails;
  /**
   * The garment's parts in the order they were built, each with its first vertex: a part runs to
   * the next one's start (a top: body, panels, sleeves, then a hood or a collar). None on the slip.
   */
  readonly parts?: readonly GarmentPart[];
}

/** A part of a garment's mesh (see `GarmentMesh.parts`). */
export interface GarmentPart {
  readonly name: 'body' | 'panels' | 'sleeve' | 'hood' | 'collar';
  /** Its first vertex; seam vertices it shares with an earlier part belong to that one. */
  readonly start: number;
}

/**
 * Heights of a pair of trousers' parts, meters above the floor, for the seams, pockets and rivets
 * the shader draws (see `jeansShade`): the waistband's top and bottom, the crotch seam and the hem.
 */
export interface PantsDetails {
  readonly bandTop: number;
  readonly bandBottom: number;
  readonly seamY: number;
  readonly hemY: number;
}

/** A button placket for the shader: where its stitch lines and buttons go, meters. */
export interface Placket {
  /** Half its width along the body (a stitch line down each edge). */
  readonly halfWidth: number;
  /** Distance between buttons, and the lowest and highest button's height above the hem. */
  readonly spacing: number;
  readonly lowest: number;
  readonly highest: number;
  /** Meters one full turn of `around` spans on the body (to measure across the front). */
  readonly perimeter: number;
}

/**
 * The same slip on a mesh `detail` times finer along each side: more columns, rings and strap
 * segments, and straps as near their width as whole columns allow.
 */
export function refineSlip(params: SlipParams, detail = 1): SlipParams {
  if (detail === 1) return params;
  const even = (count: number) => 2 * Math.round((count * detail) / 2);
  return {
    ...params,
    columns: even(params.columns),
    rows: Math.round(params.rows * detail),
    strapSegments: even(params.strapSegments),
    strapColumns: 1 + Math.round(((params.strapColumns ?? 2) - 1) * detail),
  };
}

/**
 * Builds the slip so that the strap apexes sit at `anchor` height, centered on `anchor` in x/z.
 */
export function buildSlip(anchor: Vec3, params: SlipParams = DEFAULT_SLIP): GarmentMesh {
  const { columns: n, rows, strapSegments: k } = params;
  if (n % 2 !== 0 || k % 2 !== 0) throw new Error('columns and strapSegments must be even');

  const necklineY = anchor[1] - params.strapHeight;
  const positions: number[] = [];
  const uvs: number[] = [];
  const around: number[] = [];
  const fromHem: number[] = [];
  const upTurns: number[] = [];
  /** Circumference of each body ring, meters. */
  const perimeters: number[] = [];
  const hemY = necklineY - params.length;
  /** Rest height of column j's hem: the back hangs lower on a high-low hem. */
  const hemOf = (j: number): number =>
    hemY - ((params.hemDrop ?? 0) * (1 - Math.sin((2 * Math.PI * j) / n))) / 2;

  // Strap columns on the front: `width` columns centered on each strap's angle, in increasing
  // order. Side 1 is +x, so its last column is the inner one and side -1's first is.
  const width = params.strapColumns ?? 2;
  const thetaStrap = Math.acos(clamp(params.strapOffsetX / params.topHalfWidth, -1, 1));
  const strapColumns = ([1, -1] as const).map((side) => {
    const theta = side === 1 ? thetaStrap : Math.PI - thetaStrap;
    const first = Math.floor((theta / (2 * Math.PI)) * n - (width - 2) / 2);
    return Array.from({ length: width }, (_, c) => first + c);
  });
  const neckDip = topEdgeDip(
    params,
    strapColumns[0][0],
    strapColumns[0][width - 1],
    strapColumns[1][0],
    n,
  );

  // Tube body.
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    // Ease the flare so the bodice stays narrow and the skirt opens up.
    const flare = v * v * (3 - 2 * v);
    const a = lerp(params.topHalfWidth, params.hemHalfWidth, flare);
    const b = lerp(params.topHalfDepth, params.hemHalfDepth, flare);
    const arc = ringArcFractions(a, b, n);
    perimeters.push(ellipsePerimeter(a, b));
    for (let j = 0; j < n; j++) {
      const theta = (2 * Math.PI * j) / n;
      // The back (sin theta < 0) hangs lower on a high-low hem, easing in around the sides.
      const y = lerp(necklineY - neckDip(j), hemOf(j), v);
      fromHem.push(y - hemOf(j));
      positions.push(anchor[0] + a * Math.cos(theta), y, anchor[2] + b * Math.sin(theta));
      uvs.push(j / n, 1 - v);
      around.push(Math.cos(2 * Math.PI * arc[j]), Math.sin(2 * Math.PI * arc[j]));
    }
  }
  const bodyIndex = (r: number, j: number): number => r * n + (((j % n) + n) % n);

  // Turns up from the hem: each row step's height over the mean circumference of its two rings.
  upTurns.length = positions.length / 3;
  for (let j = 0; j < n; j++) upTurns[bodyIndex(rows, j)] = 0;
  for (let r = rows - 1; r >= 0; r--) {
    for (let j = 0; j < n; j++) {
      const step = positions[bodyIndex(r, j) * 3 + 1] - positions[bodyIndex(r + 1, j) * 3 + 1];
      upTurns[bodyIndex(r, j)] =
        upTurns[bodyIndex(r + 1, j)] + (2 * step) / (perimeters[r] + perimeters[r + 1]);
    }
  }

  // Side slits: rows from `slitRow` down get a second copy of the two side-seam vertices, used by
  // the quads on the seam's +theta side, so the seam is open there.
  const slitRows = Math.round(((params.slitHeight ?? 0) / params.length) * rows);
  const slitRow = rows + 1 - slitRows;
  const seams = [0, n / 2];
  const seamCopy = new Map<number, number>();
  for (let r = slitRow; r <= rows; r++) {
    for (const j of seams) {
      const original = bodyIndex(r, j);
      seamCopy.set(original, positions.length / 3);
      positions.push(...positions.slice(original * 3, original * 3 + 3));
      uvs.push(...uvs.slice(original * 2, original * 2 + 2));
      around.push(...around.slice(original * 2, original * 2 + 2));
      fromHem.push(fromHem[original]);
      upTurns.push(upTurns[original]);
    }
  }
  /** A quad's vertex on its low-theta edge: the seam copy where a slit opens that seam. */
  const leftIndex = (r: number, j: number): number => {
    const original = bodyIndex(r, j);
    return seamCopy.get(original) ?? original;
  };

  const triangles: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let j = 0; j < n; j++) {
      const a = leftIndex(r, j);
      const b = bodyIndex(r, j + 1);
      const c = bodyIndex(r + 1, j + 1);
      const d = leftIndex(r + 1, j);
      // Alternate the diagonal so the mesh has no directional bias.
      if ((r + j) % 2 === 0) triangles.push(a, b, c, a, c, d);
      else triangles.push(a, b, d, b, c, d);
    }
  }

  // Straps.
  const pinned: number[] = [];
  for (const frontCols of strapColumns) {
    const rails = frontCols.map((jf) => {
      const jb = (n - jf) % n; // mirror column on the back, same x
      const front = bodyIndex(0, jf);
      const back = bodyIndex(0, jb);
      const fx = positions[front * 3];
      const fz = positions[front * 3 + 2] - anchor[2];
      // The strap's place around the garment goes from its front column's to its back column's
      // (the short way, over the side), so patterns keep an even density along it.
      const frontAngle = Math.atan2(around[front * 2 + 1], around[front * 2]);
      const backAngle = Math.atan2(around[back * 2 + 1], around[back * 2]);
      const sweep = wrapAngle(backAngle - frontAngle);
      const rail = [front];
      for (let s = 1; s < k; s++) {
        const phi = (Math.PI * s) / k;
        const idx = positions.length / 3;
        const height = params.strapHeight + (params.strapRise?.(Math.abs(fx)) ?? 0);
        const y = necklineY + height * Math.sin(phi);
        positions.push(fx, y, anchor[2] + fz * Math.cos(phi));
        fromHem.push(y - lerp(hemOf(jf), hemOf(jb), s / k));
        // Strap columns sit where the neckline doesn't dip, so the straps start at `necklineY`.
        upTurns.push(lerp(upTurns[front], upTurns[back], s / k) + (y - necklineY) / perimeters[0]);
        uvs.push(jf / n, 1 + s / k);
        const angle = frontAngle + (sweep * s) / k;
        around.push(Math.cos(angle), Math.sin(angle));
        rail.push(idx);
        if (Math.abs(s - k / 2) <= STRAP_PINNED_HALF_SPAN) pinned.push(idx);
      }
      rail.push(back);
      return rail;
    });
    for (let c = 0; c + 1 < rails.length; c++) {
      const [r0, r1] = [rails[c], rails[c + 1]];
      for (let s = 0; s < k; s++) {
        // Winding matches the body so the shared neckline edges are traversed in opposite
        // directions.
        triangles.push(r0[s], r0[s + 1], r1[s + 1], r0[s], r1[s + 1], r1[s]);
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    triangles: new Uint32Array(triangles),
    uvs: new Float32Array(uvs),
    around: new Float32Array(around),
    fromHem: new Float32Array(fromHem),
    upTurns: new Float32Array(upTurns),
    turnScale: new Float32Array(positions.length / 3).fill(1),
    pinned: new Uint32Array(pinned),
  };
}

/**
 * Arc length from angle 0 to each of `n` evenly spaced parametric angles on the ellipse with
 * half-axes `a` and `b`, as a fraction of the whole perimeter (sums of chords, which is plenty).
 */
function ringArcFractions(a: number, b: number, n: number): number[] {
  const point = (j: number) => {
    const t = (2 * Math.PI * j) / n;
    return [a * Math.cos(t), b * Math.sin(t)];
  };
  const cumulative = [0];
  for (let j = 1; j <= n; j++) {
    const [x0, z0] = point(j - 1);
    const [x1, z1] = point(j);
    cumulative.push(cumulative[j - 1] + Math.hypot(x1 - x0, z1 - z0));
  }
  return cumulative.slice(0, n).map((length) => length / cumulative[n]);
}

/** Circumference of the ellipse with half-axes `a` and `b` (Ramanujan's approximation). */
function ellipsePerimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/**
 * How far the top edge sits below the strap tops, per column: the front neckline between the inner
 * strap columns (`left` < `right`, both on the front), and the armholes from each strap's outer
 * column (`outer`, on the +x side) around the side seam to its mirror column on the back. Zero at
 * the strap columns, so the straps attach at the same height; the back between them stays straight.
 */
function topEdgeDip(
  params: SlipParams,
  outer: number,
  left: number,
  right: number,
  n: number,
): (column: number) => number {
  const depth = params.neckDepth ?? 0;
  const shape = params.neckline ?? 'straight';
  const armhole = params.armholeDepth ?? 0;
  const center = (left + right) / 2;
  const halfSpan = (right - left) / 2;
  // Columns from a side seam (0 or n/2) to the outer strap column on the front.
  const armholeSpan = outer;
  return (j) => {
    if (j > left && j < right && shape !== 'straight') {
      const u = Math.abs(j - center) / halfSpan; // 0 at the center, 1 at the straps
      return depth * (shape === 'v' ? 1 - u : Math.sqrt(1 - u * u));
    }
    // Distance in columns to the nearest side seam, either way around.
    const k = ((j % n) + n) % n;
    const fromSeam = Math.min(k, n - k, Math.abs(k - n / 2));
    if (armhole === 0 || fromSeam >= armholeSpan) return 0;
    const u = fromSeam / armholeSpan; // 0 at the seam, 1 at the strap
    // A rounded armhole: steep at the strap, flat under the arm.
    return armhole * Math.sqrt(1 - u * u);
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** An angle difference wrapped into (-pi, pi]. */
function wrapAngle(angle: number): number {
  return angle - 2 * Math.PI * Math.ceil((angle - Math.PI) / (2 * Math.PI));
}
