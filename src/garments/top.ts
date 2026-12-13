import type { Vec3 } from '../engines/types';
import type { GarmentMesh } from './slip';

/**
 * Parametric top with set-in sleeves: the template for the tee (and later the hoodie and the shirt).
 *
 * Three parts share vertices, so the mesh is one welded manifold:
 *
 * - **The body**, a straight tube of elliptical rings (as on the slip: column j sits at angle
 *   theta_j around the body, x = a cos theta, z = b sin theta, front is z > 0) from the hem up to the
 *   armpits.
 * - **Front and back panels** above the armpits: the body's columns away from the side seams carry
 *   on up to the shoulders, narrowing to the shoulder points and curving in over the shoulders,
 *   where front and back share their top vertices (the shoulder seams). Between the seams the top
 *   rows dip into a crew neckline, low in front and high at the back.
 * - **Two sleeves**: the side columns the panels leave out open an armhole on each side; its loop
 *   of vertices (along the armpit, up the front panel's edge, down the back's) is the first ring of
 *   a sleeve tube, which bends from the armhole onto the arm and ends in a round hem around it.
 *
 * The shoulder seams are pinned: the top hangs from the shoulders, as on a person.
 */
export interface TopParams {
  /** Shoulder line to hem at the side seams, meters. */
  readonly length: number;
  /** Body half-width and half-depth at the armpits and at the hem, meters. */
  readonly chestHalfWidth: number;
  readonly chestHalfDepth: number;
  readonly hemHalfWidth: number;
  readonly hemHalfDepth: number;
  /** How far below the shoulder line the armpits are, meters. */
  readonly armpitDepth: number;
  /** How far past the arm's joint (along x) the shoulder seam ends, meters. */
  readonly shoulderPointOut: number;
  /** Neckline half-width at the shoulder seams, meters. */
  readonly neckHalfWidth: number;
  /** How far the neckline dips below the shoulder seams, in front and at the back, meters. */
  readonly neckDropFront: number;
  readonly neckDropBack: number;
  /** How far forward (and back) of the neck's middle the neckline runs, meters. */
  readonly neckReachFront: number;
  readonly neckReachBack: number;
  /** Sleeve length along the arm from the armhole, and its hem's radius around the arm, meters. */
  readonly sleeveLength: number;
  readonly sleeveRadius: number;
  /** Vertices around the body (a multiple of 4). */
  readonly columns: number;
  /** Columns each armhole spans on either side of its side seam. */
  readonly armholeColumns: number;
  /** About how far apart rows are, meters (body, panels and sleeves). */
  readonly rowSpacing: number;
}

/** A tee at size S, for the dress form with arms. */
export const DEFAULT_TEE: TopParams = {
  length: 0.68,
  chestHalfWidth: 0.195,
  chestHalfDepth: 0.13,
  hemHalfWidth: 0.2,
  hemHalfDepth: 0.135,
  armpitDepth: 0.255,
  shoulderPointOut: 0.025,
  neckHalfWidth: 0.075,
  neckDropFront: 0.07,
  neckDropBack: 0.02,
  neckReachFront: 0.085,
  neckReachBack: 0.065,
  sleeveLength: 0.15,
  sleeveRadius: 0.068,
  columns: 48,
  armholeColumns: 4,
  rowSpacing: 0.025,
};

/**
 * What the top is built around, meters: the shoulders (a capsule along x at `shoulderY`) and the
 * arm on the +x side (the -x one mirrors it), from its joint along `armDirection`.
 */
export interface TopFrame {
  readonly shoulderY: number;
  readonly shoulderRadius: number;
  readonly shoulderHalfSpan: number;
  readonly armJoint: Vec3;
  /** Unit vector down the arm, from the joint. */
  readonly armDirection: Vec3;
  readonly armRadius: number;
  /**
   * Everything the top must start clear of (the form's capsules, arms included): wherever the
   * shape above comes closer than `CLEARANCE`, it is pushed out.
   */
  readonly colliders: readonly { readonly a: Vec3; readonly b: Vec3; readonly radius: number }[];
}

/** How far the cloth starts above the shoulders and arms, meters. */
const CLEARANCE = 0.006;
/**
 * How fast the panels curve in over the shoulders: their depth eases from the body's to the seam's
 * as `t^PANEL_CURVE` (t = 0 at the armpits, 1 at the seam), so they stay upright, then turn in.
 */
const PANEL_CURVE = 2.5;

export function buildTop(frame: TopFrame, params: TopParams = DEFAULT_TEE): GarmentMesh {
  const n = params.columns;
  const h = params.armholeColumns;
  if (n % 4 !== 0) throw new Error('columns must be a multiple of 4');
  const out = new MeshBuilder();

  const shoulderLine = frame.shoulderY + frame.shoulderRadius;
  const armpitY = shoulderLine - params.armpitDepth;
  const hemY = shoulderLine - params.length;
  const shoulderPointX = frame.armJoint[0] + params.shoulderPointOut;
  /** The highest the cloth can rest at this |x| on the shoulders or the arm, plus clearance. */
  const seamY = (x: number): number => {
    const ax = Math.abs(x);
    const past = Math.max(0, ax - frame.shoulderHalfSpan);
    const onShoulder =
      past < frame.shoulderRadius
        ? frame.shoulderY + Math.sqrt(frame.shoulderRadius ** 2 - past ** 2)
        : -Infinity;
    const [dx, dy] = [frame.armDirection[0], frame.armDirection[1]];
    const along = (ax - frame.armJoint[0]) / dx;
    const onArm = along >= 0 ? frame.armJoint[1] + dy * along + frame.armRadius / dx : -Infinity;
    return Math.max(onShoulder, onArm, frame.shoulderY) + CLEARANCE;
  };

  // 1. Body rings, from the armpits (row 0) down to the hem.
  const bodyRows = Math.max(2, Math.round((armpitY - hemY) / params.rowSpacing));
  const theta = (j: number) => (2 * Math.PI * j) / n;
  const ringAt = (v: number) => {
    const a = lerp(params.chestHalfWidth, params.hemHalfWidth, v);
    const b = lerp(params.chestHalfDepth, params.hemHalfDepth, v);
    return { a, b };
  };
  const reference = ellipsePerimeter(params.chestHalfWidth, params.chestHalfDepth);
  const chestArc = ringArcFractions(params.chestHalfWidth, params.chestHalfDepth, n);
  const body: number[][] = [];
  for (let r = 0; r <= bodyRows; r++) {
    const v = r / bodyRows;
    const { a, b } = ringAt(v);
    const arc = ringArcFractions(a, b, n);
    const y = lerp(armpitY, hemY, v);
    body.push(
      Array.from({ length: n }, (_, j) =>
        out.add([a * Math.cos(theta(j)), y, b * Math.sin(theta(j))], aroundAt(arc[j]), [
          j / n,
          1 - v,
        ]),
      ),
    );
  }
  const bodyIndex = (r: number, j: number) => body[r][((j % n) + n) % n];
  for (let r = 0; r < bodyRows; r++) {
    for (let j = 0; j < n; j++) {
      out.quad(
        bodyIndex(r, j),
        bodyIndex(r, j + 1),
        bodyIndex(r + 1, j + 1),
        bodyIndex(r + 1, j),
        r + j,
      );
    }
  }

  // 2. Panels, from the armpit ring (row 0) up to the shoulder seams (row `rows`).
  const panelRows = Math.max(2, Math.round((shoulderLine - armpitY) / params.rowSpacing));
  const front = range(h, n / 2 - h);
  const back = range(n / 2 + h, n - h);
  const edgeX = params.chestHalfWidth * Math.cos(theta(h));
  /** Where column j's panel ends at the top: on the shoulder seam, or on the neckline. */
  const topOf = (j: number): { point: Vec3; seam: boolean } => {
    const x = params.chestHalfWidth * Math.cos(theta(j)) * (shoulderPointX / edgeX);
    const isFront = Math.sin(theta(j)) > 0;
    const neck = params.neckHalfWidth;
    if (Math.abs(x) >= neck) return { point: [x, seamY(x), 0], seam: true };
    const u = Math.sqrt(1 - (x / neck) ** 2); // 0 at the seam, 1 in the middle
    const drop = isFront ? params.neckDropFront : params.neckDropBack;
    const reach = isFront ? params.neckReachFront : -params.neckReachBack;
    return { point: [x, seamY(neck) - drop * u, reach * u], seam: false };
  };
  const panel = new Map<number, number[]>(); // column -> vertex per row
  for (const j of [...front, ...back]) {
    const base = out.position(bodyIndex(0, j));
    const { point: top, seam } = topOf(j);
    const isFront = Math.sin(theta(j)) > 0;
    const rows = [bodyIndex(0, j)];
    for (let p = 1; p <= panelRows; p++) {
      if (p === panelRows && seam && !isFront) {
        rows.push(panel.get(n - j)![p]); // the shoulder seam: the front's vertex
        continue;
      }
      const t = p / panelRows;
      const z = lerp(base[2], top[2], t ** PANEL_CURVE);
      rows.push(
        out.add([lerp(base[0], top[0], t), lerp(base[1], top[1], t), z], aroundAt(chestArc[j]), [
          j / n,
          1 + t,
        ]),
      );
    }
    panel.set(j, rows);
  }
  for (const columns of [front, back]) {
    for (let c = 0; c + 1 < columns.length; c++) {
      const [left, right] = [panel.get(columns[c])!, panel.get(columns[c + 1])!];
      for (let p = 0; p < panelRows; p++) {
        // Upward rows: the body's order (row index grows downward) runs top to bottom here.
        out.quad(left[p + 1], right[p + 1], right[p], left[p], p + c);
      }
    }
  }

  // 3. Sleeves, one per armhole.
  const sides = [
    {
      sign: 1,
      // Along the armpit from the back corner to the front one, up the front edge, down the back.
      loop: [
        ...range(n - h, n + h).map((j) => bodyIndex(0, j)),
        ...panel.get(h)!.slice(1),
        ...panel
          .get(n - h)!
          .slice(1, -1)
          .reverse(),
      ],
    },
    {
      sign: -1,
      loop: [
        ...range(n / 2 - h, n / 2 + h).map((j) => bodyIndex(0, j)),
        ...panel.get(n / 2 + h)!.slice(1),
        ...panel
          .get(n / 2 - h)!
          .slice(1, -1)
          .reverse(),
      ],
    },
  ];
  const pinned: number[] = [];
  for (const { sign, loop } of sides) {
    buildSleeve(out, loop, sign, frame, params, reference);
  }
  // The shoulder seams, where they rest on the shoulder capsule.
  for (const j of front) {
    const top = panel.get(j)![panelRows];
    const [x] = out.position(top);
    if (topOf(j).seam && Math.abs(x) <= frame.shoulderHalfSpan + frame.shoulderRadius / 2)
      pinned.push(top);
  }

  // Wherever the shape comes closer to the form than the clearance (over the rounded shoulders,
  // under the arms), push it out; the pinned seam rests where it is.
  out.pushOut(frame.colliders, CLEARANCE, new Set(pinned));
  // Heights for prints and trims: turns and meters up from the hem, the sleeves from their own.
  out.finishHeights(hemY, reference);
  return out.build(pinned);
}

/**
 * The sleeve on the side of `sign` (+1 for +x): rings from the armhole `loop` (its first ring)
 * along a curve that leaves the armhole square to it and arrives along the arm, ending in a round
 * hem `params.sleeveRadius` around the arm.
 */
function buildSleeve(
  out: MeshBuilder,
  loop: number[],
  sign: number,
  frame: TopFrame,
  params: TopParams,
  reference: number,
): void {
  const L = loop.length;
  const points = loop.map((i) => out.position(i));
  const center = average(points);
  // The loop's normal (Newell's method), pointing out of the body.
  let normal: Vec3 = [0, 0, 0];
  for (let i = 0; i < L; i++) {
    const [p, q] = [points[i], points[(i + 1) % L]];
    normal = add(normal, [
      (p[1] - q[1]) * (p[2] + q[2]),
      (p[2] - q[2]) * (p[0] + q[0]),
      (p[0] - q[0]) * (p[1] + q[1]),
    ]);
  }
  normal = normalize(normal);
  if (normal[0] * sign < 0) normal = scale(normal, -1);

  // The arm, on this side.
  const joint: Vec3 = [sign * frame.armJoint[0], frame.armJoint[1], frame.armJoint[2]];
  const direction: Vec3 = [
    sign * frame.armDirection[0],
    frame.armDirection[1],
    frame.armDirection[2],
  ];
  const startAlong = dot(sub(center, joint), direction);
  const end = add(joint, scale(direction, startAlong + params.sleeveLength));
  const reach = length(sub(end, center)) / 3;
  const curve = (u: number): Vec3 =>
    bezier(center, add(center, scale(normal, reach)), sub(end, scale(direction, reach)), end, u);

  // A frame on the loop's plane, carried along the curve without twisting.
  const down = normalize(sub([0, -1, 0], scale(normal, -normal[1])));
  let e1 = down;
  let tangent = normal;
  const local = points.map((p) => {
    const d = sub(p, center);
    const e2 = cross(tangent, e1);
    return {
      angle: Math.atan2(dot(d, e2), dot(d, e1)),
      radius: Math.hypot(dot(d, e1), dot(d, e2)),
    };
  });

  const rows = Math.max(2, Math.round(params.sleeveLength / params.rowSpacing) + 1);
  const ringLength: number[] = [0];
  let previous = center;
  const rings: number[][] = [loop];
  for (let k = 1; k <= rows; k++) {
    const u = k / rows;
    const c = curve(u);
    const nextTangent = normalize(sub(curve(Math.min(1, u + 1e-3)), curve(Math.max(0, u - 1e-3))));
    e1 = normalize(sub(e1, scale(nextTangent, dot(e1, nextTangent))));
    tangent = nextTangent;
    const e2 = cross(tangent, e1);
    ringLength.push(ringLength[k - 1] + length(sub(c, previous)));
    previous = c;
    const blend = smooth(u);
    const ring = local.map(({ angle, radius }) => {
      const r = lerp(radius, params.sleeveRadius, blend);
      // The wrap of the print's turn sits under the arm (angle pi from `down`), out of sight.
      const around: [number, number] = [-Math.cos(angle), -Math.sin(angle)];
      const p = add(c, add(scale(e1, r * Math.cos(angle)), scale(e2, r * Math.sin(angle))));
      return out.add(p, around, [i0(angle), u]);
    });
    rings.push(ring);
  }
  // Sleeve heights: meters from its hem, and the ring's size relative to the body for the print.
  const total = ringLength[rows];
  for (let k = 1; k <= rows; k++) {
    const perimeter = ringPerimeter(rings[k].map((i) => out.position(i)));
    for (const i of rings[k]) {
      out.setSleeveHeight(i, total - ringLength[k], perimeter / reference);
    }
  }
  // Winding: the loop's edges must run the other way from the body's and panels'.
  const flip = out.hasEdge(loop[0], loop[1]);
  for (let k = 0; k < rows; k++) {
    for (let i = 0; i < L; i++) {
      const [a, b] = [rings[k][i], rings[k][(i + 1) % L]];
      const [c, d] = [rings[k + 1][(i + 1) % L], rings[k + 1][i]];
      if (flip) out.quad(b, a, d, c, k + i);
      else out.quad(a, b, c, d, k + i);
    }
  }
}

/** Accumulates vertices, their pattern attributes and triangles. */
class MeshBuilder {
  readonly #positions: number[] = [];
  readonly #around: number[] = [];
  readonly #uvs: number[] = [];
  readonly #triangles: number[] = [];
  /** Sleeve vertices: meters up from their hem, and their ring's size over the body's. */
  readonly #sleeve = new Map<number, { up: number; turnScale: number }>();
  #fromHem: number[] = [];
  #upTurns: number[] = [];
  #turnScale: number[] = [];
  readonly #edges = new Set<string>();

  add(p: Vec3, around: [number, number], uv: [number, number]): number {
    this.#positions.push(...p);
    this.#around.push(...around);
    this.#uvs.push(...uv);
    return this.#positions.length / 3 - 1;
  }

  position(i: number): Vec3 {
    return [this.#positions[i * 3], this.#positions[i * 3 + 1], this.#positions[i * 3 + 2]];
  }

  /** Two triangles over the quad a-b-c-d, alternating the diagonal by `parity`. */
  quad(a: number, b: number, c: number, d: number, parity: number): void {
    if (parity % 2 === 0) {
      this.#triangle(a, b, c);
      this.#triangle(a, c, d);
    } else {
      this.#triangle(a, b, d);
      this.#triangle(b, c, d);
    }
  }

  /** Whether some triangle already runs along a to b, in that direction. */
  hasEdge(a: number, b: number): boolean {
    return this.#edges.has(`${a} ${b}`);
  }

  /**
   * Moves every vertex but `keep` out of each capsule to `clearance` from its surface, along the
   * line from the capsule's axis (a few passes, for vertices near two capsules).
   */
  pushOut(
    capsules: readonly { readonly a: Vec3; readonly b: Vec3; readonly radius: number }[],
    clearance: number,
    keep: ReadonlySet<number>,
  ): void {
    const count = this.#positions.length / 3;
    for (let pass = 0; pass < PUSH_PASSES; pass++) {
      for (let i = 0; i < count; i++) {
        if (keep.has(i)) continue;
        let p = this.position(i);
        for (const c of capsules) {
          const axis = closestOnSegment(p, c.a, c.b);
          const away = sub(p, axis);
          const distance = length(away);
          const wanted = c.radius + clearance;
          if (distance >= wanted || distance === 0) continue;
          p = add(axis, scale(away, wanted / distance));
        }
        this.#positions.splice(i * 3, 3, ...p);
      }
    }
  }

  setSleeveHeight(i: number, up: number, turnScale: number): void {
    this.#sleeve.set(i, { up, turnScale });
  }

  /**
   * Fills the heights: body and panel vertices measure from the hem (`hemY`) in meters and in
   * turns of the body (`reference` meters around); sleeve vertices from their own hem, also in
   * turns of the body, so a print keeps its size from the body onto the sleeves.
   */
  finishHeights(hemY: number, reference: number): void {
    const count = this.#positions.length / 3;
    this.#fromHem = [];
    this.#upTurns = [];
    this.#turnScale = [];
    for (let i = 0; i < count; i++) {
      const sleeve = this.#sleeve.get(i);
      const up = sleeve ? sleeve.up : this.#positions[i * 3 + 1] - hemY;
      this.#fromHem.push(up);
      this.#upTurns.push(up / reference);
      this.#turnScale.push(sleeve ? sleeve.turnScale : 1);
    }
  }

  build(pinned: number[]): GarmentMesh {
    return {
      positions: new Float32Array(this.#positions),
      triangles: new Uint32Array(this.#triangles),
      uvs: new Float32Array(this.#uvs),
      around: new Float32Array(this.#around),
      fromHem: new Float32Array(this.#fromHem),
      upTurns: new Float32Array(this.#upTurns),
      turnScale: new Float32Array(this.#turnScale),
      pinned: new Uint32Array(pinned),
    };
  }

  #triangle(a: number, b: number, c: number): void {
    this.#triangles.push(a, b, c);
    this.#edges.add(`${a} ${b}`).add(`${b} ${c}`).add(`${c} ${a}`);
  }
}

/** Passes of `pushOut`: a vertex pushed out of one capsule may land in its neighbor. */
const PUSH_PASSES = 3;

/** The point of segment a-b closest to p. */
function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2));
  return add(a, scale(ab, t));
}

/** [from, from + 1, ..., to], inclusive. */
function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

function aroundAt(fraction: number): [number, number] {
  return [Math.cos(2 * Math.PI * fraction), Math.sin(2 * Math.PI * fraction)];
}

/** Arc-length fractions of `n` evenly spaced parametric angles on an ellipse (as in slip.ts). */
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
  return cumulative.slice(0, n).map((l) => l / cumulative[n]);
}

function ellipsePerimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

function ringPerimeter(points: Vec3[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++)
    total += length(sub(points[(i + 1) % points.length], points[i]));
  return total;
}

function bezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
  const v = 1 - u;
  return add(
    add(scale(p0, v * v * v), scale(p1, 3 * v * v * u)),
    add(scale(p2, 3 * v * u * u), scale(p3, u * u * u)),
  );
}

/** A sleeve vertex's u: its place around the sleeve, 0 to 1. */
function i0(angle: number): number {
  return angle / (2 * Math.PI) + 0.5;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function length(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function normalize(a: Vec3): Vec3 {
  return scale(a, 1 / length(a));
}

function average(points: Vec3[]): Vec3 {
  return scale(points.reduce(add, [0, 0, 0] as Vec3), 1 / points.length);
}
