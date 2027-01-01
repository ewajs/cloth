import type { Vec3 } from '../engines/types';
import { MeshBuilder, aroundAt, lerp, ringPerimeter, smooth } from './meshBuilder';
import type { GarmentMesh, PantsDetails } from './slip';

/**
 * Parametric trousers, cut for jeans: one welded manifold mesh in two parts that share vertices.
 *
 * - **The seat**, a tube of rings from the waistband down to the crotch seam. Column j sits at
 *   angle theta_j around the body (x = a cos, z = b sin, front is z > 0, as on the tops), on a
 *   rounded-square ring (a superellipse) as wide and deep as the form there plus ease, so it clears
 *   the pelvis's corners and, lower down, both thighs.
 * - **Two legs.** The seat's last ring splits at the crotch seam, a row of vertices running under
 *   the crotch from the back center to the front center. Each leg's first ring is half of the
 *   seat's ring (from the front center around its own side to the back center) closed by that seam,
 *   which both legs share, the way a pair of trousers is sewn. From there each leg is lofted down
 *   its leg of the form: every vertex keeps its direction around the leg's axis while its distance
 *   eases from the first ring's D shape to a round tube, which tapers from the thigh to the knee
 *   and runs straight to the hem.
 *
 * The waistband's top ring is pinned, like a belt holding the jeans up, and its rows are stiffer to
 * bend (`ClothSpec.stiffness`), so it stays a band.
 */

type Capsule = { readonly a: Vec3; readonly b: Vec3; readonly radius: number };

/** What trousers are cut around: the legs form (see `pantsFrame` in dressForm.ts). */
export interface PantsFrame {
  /** The form of their size: their shape follows it, plus ease. */
  readonly shape: readonly Capsule[];
  /** The form they are on (a try-on body may differ from their size): they start clear of it. */
  readonly colliders: readonly Capsule[];
  /** The +x leg's axis at height `y`, `[x, z]`; the -x leg mirrors it. */
  readonly legAxis: (y: number) => readonly [x: number, z: number];
  /** The radius of the form's +x leg at height `y`, meters. */
  readonly legRadius: (y: number) => number;
  /** How far forward the form's middle is at height `y`, where it curves (a figure's seat is back). */
  readonly middle?: (y: number) => number;
  /** Heights of the natural waist and of the crotch (the pelvis's lowest point), meters. */
  readonly waistY: number;
  readonly crotchY: number;
}

/** A pair of trousers, in meters (size S unless graded). */
export interface PantsParams {
  /** How far below the natural waist the waistband's top sits (a mid rise). */
  readonly rise: number;
  readonly bandHeight: number;
  /** Ease around the form: at the waistband (snug, it is held there) and from the hips down. */
  readonly bandEase: number;
  readonly seatEase: number;
  /** How far below the crotch the crotch seam runs. */
  readonly crotchDrop: number;
  /** The leg's radius at the crotch seam, at the knee and at the hem: a straight leg. */
  readonly thighRadius: number;
  readonly kneeRadius: number;
  readonly hemRadius: number;
  readonly kneeY: number;
  /** Height of the hem, meters: just above the legs form's base, which it rests on. */
  readonly hemY: number;
  /**
   * The break: how far up from the hem the leg is cut longer than the room it has, and by how much
   * (0.2 is a fifth more cloth than height), so the hem stacks into folds on the base the way jeans
   * break on a shoe. The extra length is built in as a gentle ripple of the rings in and out, uneven
   * around the leg so the folds settle diagonally instead of as a bellows.
   */
  readonly breakLength: number;
  readonly breakSlack: number;
  /** The least ease a leg keeps around the form's leg. */
  readonly legEase: number;
  /** Vertices around the seat (a multiple of 4), and the spacing between rings. */
  readonly columns: number;
  readonly rowSpacing: number;
  /** How much stiffer to bend the waistband is than the fabric (see `ClothSpec.stiffness`). */
  readonly bandStiffness: number;
}

/** Straight-leg jeans with a mid rise, long enough to break on the base below the ankles. */
export const DEFAULT_JEANS: PantsParams = {
  rise: 0.03,
  bandHeight: 0.04,
  bandEase: 0.004,
  seatEase: 0.014,
  crotchDrop: 0.015,
  thighRadius: 0.09,
  kneeRadius: 0.072,
  hemRadius: 0.068,
  kneeY: 0.47,
  hemY: 0.03,
  breakLength: 0.2,
  breakSlack: 0.3,
  legEase: 0.008,
  columns: 40,
  rowSpacing: 0.024,
  bandStiffness: 6,
};

/**
 * The trousers for a size `girth` times size S's around. The seat follows the form of that size by
 * itself; the legs grow like the form's: fully at the thigh, less toward the hem.
 */
export function gradePants(params: PantsParams, girth: number): PantsParams {
  const grow = (share: number) => 1 + (girth - 1) * share;
  return {
    ...params,
    thighRadius: params.thighRadius * grow(1),
    kneeRadius: params.kneeRadius * grow(0.75),
    hemRadius: params.hemRadius * grow(0.5),
  };
}

/** How far the cloth starts from the form, meters (as the tops). */
const CLEARANCE = 0.006;
/** The superellipse exponent of the seat's rings: 2 an ellipse, higher squarer. */
const SQUARENESS = 3;
/** Half the least gap kept between the two legs' tubes, meters. */
const INSEAM_HALF_GAP = 0.005;
/** How far down a leg its first ring's D shape takes to become round, meters. */
const LOFT_LENGTH = 0.06;
/** How far up from the hem the ease ramps from the band's to the seat's, meters (below the band). */
const SEAT_EASE_RAMP = 0.1;

export function buildPants(frame: PantsFrame, params: PantsParams = DEFAULT_JEANS): GarmentMesh {
  const n = params.columns;
  if (n % 4 !== 0) throw new Error('columns must be a multiple of 4');
  const out = new MeshBuilder();
  const bandTop = frame.waistY - params.rise;
  const bandBottom = bandTop - params.bandHeight;
  const seamY = frame.crotchY - params.crotchDrop;
  const hemY = params.hemY;
  const theta = (j: number) => (2 * Math.PI * j) / n;

  // 1. The seat, from the waistband's top (row 0) down to the crotch seam (row `seatRows`).
  const seatRows = Math.max(2, Math.round((bandTop - seamY) / params.rowSpacing));
  const seat: number[][] = [];
  let crotchRing: Vec3[] = [];
  let crotchAround: number[] = [];
  for (let r = 0; r <= seatRows; r++) {
    const y = lerp(bandTop, seamY, r / seatRows);
    const ease = lerp(
      params.bandEase,
      params.seatEase,
      smooth(Math.min(1, Math.max(0, (bandBottom - y) / SEAT_EASE_RAMP))),
    );
    const middle = frame.middle?.(y) ?? 0;
    const { halfWidth, halfDepth } = formSection(frame.shape, y, middle);
    const [a, b] = [halfWidth + ease, halfDepth + ease];
    const points = Array.from({ length: n }, (_, j): Vec3 => {
      const [c, s] = [Math.cos(theta(j)), Math.sin(theta(j))];
      const power = 2 / SQUARENESS;
      return [
        a * Math.sign(c) * Math.abs(c) ** power,
        y,
        middle + b * Math.sign(s) * Math.abs(s) ** power,
      ];
    });
    const arc = arcFractions(points);
    seat.push(points.map((p, j) => out.add(p, aroundAt(arc[j]), [arc[j], y - hemY])));
    if (r === seatRows) [crotchRing, crotchAround] = [points, arc];
  }
  const seatAt = (r: number, j: number) => seat[r][((j % n) + n) % n];
  for (let r = 0; r < seatRows; r++) {
    for (let j = 0; j < n; j++) {
      out.quad(seatAt(r, j), seatAt(r, j + 1), seatAt(r + 1, j + 1), seatAt(r + 1, j), r + j);
    }
  }

  // 2. The crotch seam: from the back center to the front center, under the crotch. Around, it
  // spans the half turn the +x leg doesn't take from the seat (see below).
  const [front, back] = [crotchRing[n / 4], crotchRing[(3 * n) / 4]];
  const seatPerimeter = ringPerimeter(crotchRing);
  const gaps = Math.max(2, Math.round((front[2] - back[2]) / (seatPerimeter / n)));
  const seam = range(1, gaps).map((k) => {
    const turn = 0.75 - (0.5 * k) / gaps;
    return out.add([0, seamY, lerp(back[2], front[2], k / gaps)], aroundAt(turn), [
      turn,
      seamY - hemY,
    ]);
  });

  // 3. The legs. Each first ring runs counterclockwise around its leg (seen from above, as the
  // seat's rings do), so all the triangles face out: the +x leg from the back center around the
  // +x side to the front center, then along the seam back; the -x leg from the front center
  // around the -x side to the back center, then along the seam to the front.
  const last = seatRows;
  const quarter = n / 4;
  const legs = [
    { side: 1, ring: [...range(3 * quarter, n), ...range(0, quarter + 1)] },
    { side: -1, ring: range(quarter, 3 * quarter + 1) },
  ].map(({ side, ring }) => ({
    side,
    // The +x leg crosses the seam front to back, the -x leg back to front.
    first: [...ring.map((j) => seatAt(last, j)), ...(side > 0 ? [...seam].reverse() : seam)],
    // Around each leg, in the seat's turns: its outer columns keep the seat's own, so prints run
    // on down the leg (narrowing with it, as on a gore), and the seam's columns span the other half
    // turn, from the front center to the back center (+x) or back to front (-x). The seam's own
    // vertices take the +x leg's values: the -x leg's first row jumps from them only near the
    // middle of the seam, between the legs. These are the first ring's turns: down the leg they
    // ease into turns spaced evenly around it (`evenAroundLeg`).
    around: [
      ...ring.map((j) => crotchAround[j]),
      ...range(1, gaps).map((t) => (side > 0 ? 0.25 : 0.75) + (0.5 * t) / gaps),
    ],
  }));
  const legRows = Math.max(2, Math.round((seamY - hemY) / params.rowSpacing));
  for (const { side, first, around } of legs) {
    const points = first.map((i) => out.position(i));
    const [ax0, az0] = frame.legAxis(seamY);
    const axis0: [number, number] = [side * ax0, az0];
    const offsets = points.map(([x, , z]) => [x - axis0[0], z - axis0[1]]);
    const even = evenAroundLeg(offsets, around, quarter * 2);
    let previous = first;
    for (let k = 1; k <= legRows; k++) {
      const y = lerp(seamY, hemY, k / legRows);
      const [ax, az] = frame.legAxis(y);
      const radius = legRadius(frame, params, y, seamY);
      const loft = smooth(Math.min(1, (seamY - y) / LOFT_LENGTH));
      const ripple = breakRipple(params, y, k, legRows);
      const ring = offsets.map(([dx, dz], i) => {
        const d = Math.hypot(dx, dz);
        const r =
          lerp(d, radius, loft) +
          ripple * (1 - RIPPLE_EVENNESS * Math.cos(Math.atan2(dz, dx) + RIPPLE_TWIST * k));
        const [ox, oz] = [(r * dx) / d, (r * dz) / d];
        // Eased in from the first ring's turns, the short way round.
        const turn = around[i] + loft * (even[i] - around[i] - Math.round(even[i] - around[i]));
        return out.add([side * ax + ox, y, az + oz], aroundAt(turn), [turn, y - hemY]);
      });
      const count = ring.length;
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        out.quad(previous[i], previous[next], ring[next], ring[i], k + i);
      }
      previous = ring;
    }
  }

  // The waistband: its top ring pinned, its rows stiffer.
  const pinned = seat[0];
  for (let r = 0; r <= seatRows; r++) {
    if (lerp(bandTop, seamY, r / seatRows) < bandBottom - 1e-6) break;
    for (const i of seat[r]) out.setStiffness(i, params.bandStiffness);
  }
  // Wherever the shape comes closer to the form than the clearance (the pelvis's corners, the
  // thighs), push it out, the pinned ring too: it is pinned where it ends up.
  out.pushOut(frame.colliders, CLEARANCE, new Set());
  out.finishHeights(hemY, seatPerimeter);
  const details: PantsDetails = { bandTop, bandBottom, seamY, hemY };
  return { ...out.build(pinned), pants: details };
}

/**
 * A leg's turns around, evenly spaced by direction around its axis, for prints that keep their
 * spacing all around the leg. `offsets` are the leg's first ring from its axis and `around` the
 * turns it starts with: the outer columns (up to `outerEnd`, from one center around the leg's own
 * side to the other) keep the seat's half turn, so prints run on down from the seat. The seam's
 * columns, on the inner side, take the same turns per radian. That adds up to less than a whole
 * turn, so the print jumps at the middle of the inseam, where a pair of trousers is sewn; spaced by
 * the seat's half turn, as they were, the seam's few columns squeezed a whole half turn of stripes
 * into the inner leg's narrow side.
 */
function evenAroundLeg(
  offsets: readonly number[][],
  around: readonly number[],
  outerEnd: number,
): number[] {
  // Directions around the axis, unwrapped along the ring and counted the way the ring runs.
  const angles = [0];
  for (let i = 1; i < offsets.length; i++) {
    const [[x0, z0], [x1, z1]] = [offsets[i - 1], offsets[i]];
    angles.push(angles[i - 1] + Math.atan2(x0 * z1 - z0 * x1, x0 * x1 + z0 * z1));
  }
  const way = Math.sign(angles[outerEnd]);
  const outer = way * angles[outerEnd];
  const inner = 2 * Math.PI - outer;
  // The seat's turns, unwrapped so they climb along the ring (they cross from 1 to 0 on the +x leg).
  const start = around[0];
  const climb = (t: number) => start + ((((t - start) % 1) + 1) % 1);
  const perRadian = (climb(around[outerEnd]) - start) / outer;
  return offsets.map((_, i) => {
    const angle = way * angles[i];
    if (i <= outerEnd) return start + perRadian * angle;
    const along = angle - outer;
    return along < inner / 2 ? start + perRadian * angle : start + 1 - perRadian * (inner - along);
  });
}

/** How uneven the break's ripple is around the leg (0 a bellows), and how it turns ring to ring. */
const RIPPLE_EVENNESS = 0.6;
const RIPPLE_TWIST = 1.3;

/**
 * The break's ripple at ring `k` of `rows` (height `y`): an outward offset that alternates sign ring
 * to ring, sized so the cloth between two rings is `breakSlack` longer than their height apart, and
 * easing in from the top of the break so the leg above stays straight.
 */
function breakRipple(params: PantsParams, y: number, k: number, rows: number): number {
  const into = (params.hemY + params.breakLength - y) / params.breakLength;
  if (into <= 0 || k === rows) return 0;
  const spacing = params.rowSpacing;
  const amplitude = (spacing * Math.sqrt((1 + params.breakSlack) ** 2 - 1)) / 2;
  return (k % 2 === 0 ? 1 : -1) * amplitude * smooth(Math.min(1, into));
}

/**
 * The leg's radius at height `y`: a straight leg (tapering from the thigh to the knee, then
 * straight to the hem), never closer to the form's leg than `legEase`, and never past the middle,
 * so the two legs' tubes start apart.
 */
function legRadius(frame: PantsFrame, params: PantsParams, y: number, seamY: number): number {
  const straight =
    y >= params.kneeY
      ? lerp(params.kneeRadius, params.thighRadius, (y - params.kneeY) / (seamY - params.kneeY))
      : lerp(params.hemRadius, params.kneeRadius, (y - params.hemY) / (params.kneeY - params.hemY));
  const roomy = Math.max(straight, frame.legRadius(y) + params.legEase);
  return Math.min(roomy, frame.legAxis(y)[0] - INSEAM_HALF_GAP);
}

/**
 * How wide and deep the form is at height `y`, from its middle (`middle` in front of the vertical
 * axis): rays out from there every few degrees, each marched in from far outside until it meets a
 * capsule.
 */
export function formSection(
  capsules: readonly Capsule[],
  y: number,
  middle = 0,
): { halfWidth: number; halfDepth: number } {
  let [halfWidth, halfDepth] = [0, 0];
  for (let k = 0; k < SECTION_RAYS; k++) {
    const angle = (2 * Math.PI * k) / SECTION_RAYS;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    let [inside, outside] = [0, SECTION_REACH];
    let t = SECTION_REACH;
    while (t > 0 && !isInside([t * c, y, middle + t * s], capsules)) t -= SECTION_STEP;
    if (t <= 0) continue;
    [inside, outside] = [t, t + SECTION_STEP];
    for (let i = 0; i < SECTION_REFINE; i++) {
      const mid = (inside + outside) / 2;
      if (isInside([mid * c, y, middle + mid * s], capsules)) inside = mid;
      else outside = mid;
    }
    halfWidth = Math.max(halfWidth, Math.abs(inside * c));
    halfDepth = Math.max(halfDepth, Math.abs(inside * s));
  }
  return { halfWidth, halfDepth };
}

/** Rays around a section, how far out they start and their step and refinement, meters. */
const SECTION_RAYS = 72;
const SECTION_REACH = 0.4;
const SECTION_STEP = 0.004;
const SECTION_REFINE = 4;

function isInside(p: Vec3, capsules: readonly Capsule[]): boolean {
  return capsules.some((c) => {
    const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
    const ap = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
    const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
    const t =
      len2 === 0
        ? 0
        : Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
    const d = [ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]];
    return d[0] ** 2 + d[1] ** 2 + d[2] ** 2 <= c.radius ** 2;
  });
}

/** Arc length along a closed ring from its first point to each point, meters. */
function cumulativeArc(points: readonly Vec3[]): number[] {
  const arc = [0];
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    arc.push(arc[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]));
  }
  return arc;
}

/** Each point's arc length from the first, as a fraction of the closed ring's length. */
function arcFractions(points: readonly Vec3[]): number[] {
  const total = ringPerimeter([...points]);
  return cumulativeArc(points).map((s) => s / total);
}

/** [from, from + 1, ..., to - 1]. */
function range(from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, k) => from + k);
}
