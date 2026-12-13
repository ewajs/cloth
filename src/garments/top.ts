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
  /**
   * Waist shaping: how much narrower the body is halfway down than a straight line from the chest
   * to the hem, as a fraction of its width (half that of its depth). 0 is a straight boxy tube.
   */
  readonly waistShaping: number;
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
  /** Underarm seam (armpit to hem, along the arm), and the hem's radius around the arm, meters. */
  readonly sleeveLength: number;
  readonly sleeveRadius: number;
  /** Vertices around the body (a multiple of 4). */
  readonly columns: number;
  /** Columns each armhole spans on either side of its side seam. */
  readonly armholeColumns: number;
  /** About how far apart rows are, meters (body, panels and sleeves). */
  readonly rowSpacing: number;
  /** A hood sewn to the neckline, lying on the back (a hoodie); none for a tee. */
  readonly hood?: HoodParams;
  /** Rib bands at the hem and the cuffs, gathering the cloth (a hoodie); none for a tee. */
  readonly rib?: RibParams;
  /**
   * A shirttail hem: how much higher the hem is at the side seams than at the front and back
   * centers, meters (it curves between them). None is a straight hem.
   */
  readonly hemCurve?: number;
  /** A turned-down shirt collar on the neckline (a shirt); none for a tee. */
  readonly collar?: CollarParams;
  /** A button placket down the front, drawn by the shader (`GarmentMesh.placket`). */
  readonly placket?: PlacketParams;
}

/**
 * A turned-down collar: a stand rising from the neckline, then the fall, folded down and out over
 * it, longer at the front where it ends in points. The two front ends part a little at the center.
 */
export interface CollarParams {
  /** The stand's height, meters. */
  readonly stand: number;
  /** How far the fall reaches out from the stand, and down from its top, meters. */
  readonly fallOut: number;
  readonly fallDown: number;
  /** How much longer the fall is at the front ends (the points), over its length at the back. */
  readonly point: number;
}

/** A button placket down the front center, from the hem to the neckline. */
export interface PlacketParams {
  /** Half its width, meters (a stitch line runs down each edge). */
  readonly halfWidth: number;
  /** Distance between buttons, and the lowest button's height above the hem, meters. */
  readonly spacing: number;
  readonly lowest: number;
}

/**
 * Knitted rib bands at the hem and the cuffs: their rest size is smaller than the cloth above, so
 * they gather it (the body blouses over the waistband, the sleeves over the cuffs), and they are
 * shaded with fine ridges (`GarmentMesh.ribHeight`).
 */
export interface RibParams {
  /** Band height, meters. */
  readonly height: number;
  /** The band's size over the cloth's above it (the body's width and depth). */
  readonly gather: number;
  /** The cuff's radius around the arm, meters (pushed out to clear the arm if smaller). */
  readonly cuffRadius: number;
  /** Whether there is a band at the hem too (true), or only at the cuffs (a shirt's). */
  readonly hem?: boolean;
  /** Whether the bands are knitted rib, shaded with ridges (true), or plain woven cuffs. */
  readonly ribbed?: boolean;
}

/**
 * A hood: a bag sewn to the neckline, open along the face, closed at the crown. It starts arched
 * over the back of the neck (up `rise`, over a half turn of `bendRadius`) and lets gravity lay it
 * on the back, so it never starts inside the body or the back panel.
 */
export interface HoodParams {
  /** Half its width when flat, and half its depth (from the face opening to the back), meters. */
  readonly halfWidth: number;
  readonly halfDepth: number;
  /** Neckline to crown along the hood, meters. */
  readonly length: number;
  /** How far it rises from the neckline before arching back, and the arch's radius, meters. */
  readonly rise: number;
  readonly bendRadius: number;
  /**
   * How far the hood already leans back where it leaves the neckline, radians from upright: the
   * arch starts part way round, so the hood rises less around the neck before lying back.
   */
  readonly tilt: number;
}

/** A tee at size S, for the dress form with arms. */
export const DEFAULT_TEE: TopParams = {
  length: 0.68,
  chestHalfWidth: 0.19,
  chestHalfDepth: 0.112,
  hemHalfWidth: 0.22,
  hemHalfDepth: 0.145,
  waistShaping: 0.05,
  armpitDepth: 0.21,
  shoulderPointOut: 0.025,
  neckHalfWidth: 0.075,
  neckDropFront: 0.07,
  neckDropBack: 0.02,
  neckReachFront: 0.085,
  neckReachBack: 0.065,
  sleeveLength: 0.07,
  sleeveRadius: 0.07,
  columns: 48,
  armholeColumns: 4,
  rowSpacing: 0.025,
};

/**
 * A hoodie at size S: longer and roomier than the tee, straight (a rib waistband keeps it from
 * flaring), long sleeves narrowing to the cuff, and a hood.
 */
export const DEFAULT_HOODIE: TopParams = {
  ...DEFAULT_TEE,
  length: 0.64,
  chestHalfWidth: 0.2,
  chestHalfDepth: 0.125,
  hemHalfWidth: 0.2,
  hemHalfDepth: 0.13,
  waistShaping: 0.03,
  armpitDepth: 0.22,
  neckHalfWidth: 0.056,
  neckDropFront: 0.07,
  sleeveLength: 0.33,
  sleeveRadius: 0.05,
  hood: { halfWidth: 0.125, halfDepth: 0.05, length: 0.36, rise: 0, bendRadius: 0.095, tilt: 0.9 },
  rib: { height: 0.06, gather: 0.85, cuffRadius: 0.04 },
};

/**
 * A button-up shirt at size S: a little longer than the tee with a shirttail hem, long sleeves
 * ending in plain cuffs, a turned-down collar and a button placket.
 */
export const DEFAULT_SHIRT: TopParams = {
  ...DEFAULT_TEE,
  length: 0.74,
  chestHalfWidth: 0.195,
  chestHalfDepth: 0.118,
  hemHalfWidth: 0.2,
  hemHalfDepth: 0.13,
  waistShaping: 0.06,
  neckHalfWidth: 0.06,
  neckDropFront: 0.04,
  neckDropBack: 0.015,
  neckReachFront: 0.075,
  neckReachBack: 0.06,
  sleeveLength: 0.34,
  sleeveRadius: 0.055,
  rib: { height: 0.055, gather: 0.85, cuffRadius: 0.042, hem: false, ribbed: false },
  hemCurve: 0.08,
  collar: { stand: 0.028, fallOut: 0.03, fallDown: 0.035, point: 0.7 },
  placket: { halfWidth: 0.016, spacing: 0.085, lowest: 0.12 },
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
    const shaping = params.waistShaping * Math.sin(Math.PI * v);
    const a = lerp(params.chestHalfWidth, params.hemHalfWidth, v) * (1 - shaping);
    const b = lerp(params.chestHalfDepth, params.hemHalfDepth, v) * (1 - shaping / 2);
    return { a, b };
  };
  const reference = ellipsePerimeter(params.chestHalfWidth, params.chestHalfDepth);
  const chestArc = ringArcFractions(params.chestHalfWidth, params.chestHalfDepth, n);
  // A shirttail hem rises towards the side seams (cos^2 is 1 there, 0 at the front and back).
  const hemAt = (j: number) => hemY + (params.hemCurve ?? 0) * Math.cos(theta(j)) ** 2;
  const hemBand = params.rib?.hem !== false;
  const body: number[][] = [];
  for (let r = 0; r <= bodyRows; r++) {
    const v = r / bodyRows;
    const y = lerp(armpitY, hemY, v);
    const gather = hemBand ? lerp(1, params.rib?.gather ?? 1, ribBand(y - hemY, params)) : 1;
    const { a: width, b: depth } = ringAt(v);
    const [a, b] = [width * gather, depth * gather];
    const arc = ringArcFractions(a, b, n);
    body.push(
      Array.from({ length: n }, (_, j) =>
        out.add(
          [a * Math.cos(theta(j)), lerp(armpitY, hemAt(j), v), b * Math.sin(theta(j))],
          aroundAt(arc[j]),
          [j / n, 1 - v],
        ),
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

  // 4. The hood, sewn to the neckline: the front panel's top from the seam on one side of the neck
  // to the other, then the back's (whose ends are the front's seam vertices).
  if (params.hood) {
    const neckFront = front.filter((j) => !topOf(j).seam);
    const [a, b] = [neckFront[0] - 1, neckFront[neckFront.length - 1] + 1];
    const tops = (columns: number[]) => columns.map((j) => panel.get(j)![panelRows]);
    const neck = [...tops(range(a, b)), ...tops(range(n - b + 1, n - a - 1))];
    // Start at the front center, heading towards -x along the front.
    const start = n / 4 - a;
    buildHood(out, [...neck.slice(start), ...neck.slice(0, start)], params.hood, params.rowSpacing);
  }
  // 5. The collar, sewn to the same neckline.
  if (params.collar) {
    const neckFront = front.filter((j) => !topOf(j).seam);
    const [a, b] = [neckFront[0] - 1, neckFront[neckFront.length - 1] + 1];
    const tops = (columns: number[]) => columns.map((j) => panel.get(j)![panelRows]);
    const neck = [...tops(range(a, b)), ...tops(range(n - b + 1, n - a - 1))];
    const start = n / 4 - a;
    buildCollar(out, [...neck.slice(start), ...neck.slice(0, start)], params.collar);
  }

  // Wherever the shape comes closer to the form than the clearance (over the rounded shoulders,
  // under the arms), push it out; the pinned seam rests where it is.
  out.pushOut(frame.colliders, CLEARANCE, new Set(pinned));
  // Heights for prints and trims: turns and meters up from the hem, the sleeves from their own.
  out.finishHeights(hemY, reference);
  const ribbed = params.rib && params.rib.ribbed !== false;
  return {
    ...out.build(pinned),
    ribHeight: ribbed ? params.rib?.height : undefined,
    placket: params.placket && {
      ...params.placket,
      perimeter: reference,
      highest: shoulderLine - params.neckDropFront - hemY - params.placket.spacing / 2,
    },
  };
}

/**
 * The sleeve on the side of `sign` (+1 for +x), lofted around the arm: every vertex of the armhole
 * `loop` (its first ring) slides along the arm's axis to the hem, keeping its direction around
 * the axis while its distance eases to `params.sleeveRadius`. So the sleeve follows the arm from
 * the start (no puff where the armhole faces sideways) and ends in a round hem square to it.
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
  // The arm on this side, and directions around it: angle 0 faces the body and the ground (the
  // underarm), where the print's turn wraps out of sight.
  const joint: Vec3 = [sign * frame.armJoint[0], frame.armJoint[1], frame.armJoint[2]];
  const direction: Vec3 = [
    sign * frame.armDirection[0],
    frame.armDirection[1],
    frame.armDirection[2],
  ];
  const e1 = normalize([sign * direction[1], -sign * direction[0], 0]);
  const e2 = cross(direction, e1);

  // Where each armhole vertex sits relative to the arm: how far along, how far out, at what angle.
  const start = loop.map((i) => {
    const d = sub(out.position(i), joint);
    const along = dot(d, direction);
    const radial = sub(d, scale(direction, along));
    return { along, distance: length(radial), angle: Math.atan2(dot(radial, e2), dot(radial, e1)) };
  });
  // The loop goes once around the arm: unwrap its angles, then ease them to even spacing (unless
  // it somehow doesn't circle the arm, then keep them).
  for (let i = 1; i < L; i++)
    start[i].angle +=
      wrapAngle(start[i].angle - start[i - 1].angle) - (start[i].angle - start[i - 1].angle);
  const turn = start[L - 1].angle - start[0].angle + wrapAngle(start[0].angle - start[L - 1].angle);
  const circles = Math.abs(Math.abs(turn) - 2 * Math.PI) < 0.1;
  const even = (i: number): number => (circles ? start[0].angle + (turn * i) / L : start[i].angle);

  const hemAlong = Math.max(...start.map((v) => v.along)) + params.sleeveLength;
  const longest = hemAlong - Math.min(...start.map((v) => v.along));
  const rows = Math.max(2, Math.round(longest / params.rowSpacing));
  const rings: number[][] = [loop];
  for (let k = 1; k <= rows; k++) {
    const t = k / rows;
    const blend = smooth(t);
    const ring = start.map((v, i) => {
      const along = lerp(v.along, hemAlong, t);
      const open = lerp(v.distance, params.sleeveRadius, blend);
      const r = lerp(open, params.rib?.cuffRadius ?? open, ribBand(hemAlong - along, params));
      const angle = lerp(v.angle, even(i), blend);
      const p = add(
        add(joint, scale(direction, along)),
        add(scale(e1, r * Math.cos(angle)), scale(e2, r * Math.sin(angle))),
      );
      return out.add(p, [-Math.cos(angle), -Math.sin(angle)], [i0(angle), t]);
    });
    rings.push(ring);
  }
  // Sleeve heights: meters along the arm from its hem, and the ring's size over the body's.
  for (let k = 1; k <= rows; k++) {
    const perimeter = ringPerimeter(rings[k].map((i) => out.position(i)));
    rings[k].forEach((i, j) => {
      const up = (hemAlong - start[j].along) * (1 - k / rows);
      out.setSleeveHeight(i, up, perimeter / reference);
    });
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

/**
 * The hood on the neckline `loop` (closed, starting at the front center and heading towards -x).
 * Column u of the loop rises into the hood at angle phi = pi/2 + 2 pi u / L around its axis, on an
 * ellipse `halfWidth` across and `halfDepth` deep that flattens to a line at the crown, where each
 * column is welded to its mirror across the axis (u and L/2 - u): the crown seam. Columns 0 and L
 * are the two edges of the face opening, which meet at the neckline and at the crown and part in
 * between.
 */
function buildHood(out: MeshBuilder, loop: number[], hood: HoodParams, rowSpacing: number): void {
  const L = loop.length;
  if (L % 4 !== 0) throw new Error(`hood: the neckline has ${L} vertices, not a multiple of 4`);
  const neck = loop.map((i) => out.position(i));
  const center = scale(
    neck.reduce((sum, p) => add(sum, p), [0, 0, 0] as Vec3),
    1 / L,
  );
  const neckWidth = Math.max(...neck.map((p) => Math.abs(p[0] - center[0])));
  const neckDepth = Math.max(...neck.map((p) => Math.abs(p[2] - center[2])));
  const { rise, bendRadius: R, tilt } = hood;
  // The hood's axis: up `rise`, a half turn back over the neck, then down the back. `front` is
  // where the face opening faces: forward at the neck, away from the back once laid back.
  const axis = (s: number): { point: Vec3; front: Vec3 } => {
    if (s <= rise) return { point: add(center, [0, s, 0]), front: [0, 0, 1] };
    const angle = Math.min(Math.PI, tilt + (s - rise) / R);
    const arcPoint = add(center, [
      0,
      rise + R * (Math.sin(angle) - Math.sin(tilt)),
      R * (Math.cos(angle) - Math.cos(tilt)),
    ]);
    const front: Vec3 = [0, Math.sin(angle), Math.cos(angle)];
    const past = s - rise - (Math.PI - tilt) * R;
    return { point: past > 0 ? add(arcPoint, [0, -past, 0]) : arcPoint, front };
  };
  const rows = Math.max(4, Math.round(hood.length / rowSpacing));
  const crown = (u: number) => (((L / 2 - u) % L) + L) % L;
  const grid: number[][] = [[...loop, loop[0]]];
  for (let v = 1; v <= rows; v++) {
    const t = v / rows;
    const { point, front } = axis(t * hood.length);
    // Full width once open, narrowing again towards the crown so its corners are round.
    const width =
      lerp(neckWidth, hood.halfWidth, smooth(Math.min(1, t / HOOD_OPEN))) *
      lerp(1, HOOD_CROWN_WIDTH, smooth(Math.max(0, (t - HOOD_CLOSE) / (1 - HOOD_CLOSE))));
    const depth =
      t < HOOD_OPEN
        ? lerp(neckDepth, hood.halfDepth, smooth(t / HOOD_OPEN))
        : hood.halfDepth *
          Math.cos((Math.PI / 2) * smooth(Math.max(0, (t - HOOD_CLOSE) / (1 - HOOD_CLOSE))));
    // The first rows keep the neckline's own shape, moved along the axis.
    const keep = 1 - smooth(Math.min(1, v / HOOD_BLEND_ROWS));
    const row: number[] = [];
    for (let u = 0; u <= L; u++) {
      // At the crown's two folds (the hood's sides) no vertex: the neighbors meet there.
      if (v === rows && (u === L / 4 || u === (3 * L) / 4)) {
        row.push(row[u - 1]);
        continue;
      }
      if (v === rows && u > 0 && crown(u) < u) {
        row.push(row[crown(u)] ?? row[0]);
        continue;
      }
      if (v === rows && u === L) {
        row.push(row[0]);
        continue;
      }
      // The face opening parts right above the chin (a V around the neck), and closes again
      // towards the crown (`HOOD_FACE`).
      // Wide around the neck, narrower where the hood lies on the back: there its two side panels
      // fold over the opening and show only a slit of the lining, as a hood pushed back does.
      const gap =
        lerp(
          HOOD_FACE,
          HOOD_FACE_LYING,
          smooth(Math.min(1, Math.max(0, (t - HOOD_FACE_PART) / HOOD_FACE_NARROW))),
        ) *
        smooth(Math.min(1, t / HOOD_FACE_PART)) *
        smooth(Math.min(1, (1 - t) / HOOD_FACE_CLOSE));
      const phi = Math.PI / 2 + gap + ((2 * Math.PI - 2 * gap) * u) / L;
      const shaped = add(
        point,
        add(scale([1, 0, 0], width * Math.cos(phi)), scale(front, depth * Math.sin(phi))),
      );
      const moved = add(neck[u % L], sub(point, center));
      const p: Vec3 = v === rows ? shaped : add(scale(moved, keep), scale(shaped, 1 - keep));
      const vertex = out.add(p, [-Math.cos(phi), -Math.sin(phi)], [u / L, 2 + t]);
      out.setStiffness(vertex, lerp(1, HOOD_STIFFNESS, smooth(Math.min(1, t / HOOD_STIFF_RAMP))));
      row.push(vertex);
    }
    grid.push(row);
  }
  const flip = out.hasEdge(loop[0], loop[1]);
  for (let v = 0; v < rows; v++) {
    for (let u = 0; u < L; u++) {
      const [a, b] = [grid[v][u], grid[v][u + 1]];
      const [c, d] = [grid[v + 1][u + 1], grid[v + 1][u]];
      if (c === d && flip) out.triangle(b, a, c);
      else if (c === d) out.triangle(a, b, c);
      else if (flip) out.quad(b, a, d, c, v + u);
      else out.quad(a, b, c, d, v + u);
    }
  }
}

/**
 * The collar on the neckline `loop` (closed, starting at the front center and heading towards -x).
 * Each neckline vertex rises into a column: up the stand, over a roll, then out and down the fall,
 * which lies on the shoulders. Columns 0 and L are the collar's two front ends: they share the
 * neckline vertex and part above it, so the collar opens at the front center.
 */
function buildCollar(out: MeshBuilder, loop: number[], collar: CollarParams): void {
  const L = loop.length;
  const neck = loop.map((i) => out.position(i));
  const center = scale(
    neck.reduce((sum, p) => add(sum, p), [0, 0, 0] as Vec3),
    1 / L,
  );
  const rows = COLLAR_STAND_ROWS + 1 + COLLAR_FALL_ROWS;
  const grid: number[][] = [[...loop, loop[0]]];
  for (let v = 1; v <= rows; v++) {
    const row: number[] = [];
    for (let u = 0; u <= L; u++) {
      const base = neck[u % L];
      // The front ends reach farther, ending in points that turn apart (outward from the neck and
      // to their own side), so the two points frame the top button instead of meeting below it.
      const front = Math.max(0, 1 - Math.min(u, L - u) / (L * COLLAR_POINT_SPAN));
      const side = (u < L / 2 ? -1 : 1) * front;
      const flat = sub(base, center);
      const outward = normalize([flat[0] + side * COLLAR_SPREAD * length(flat), 0, flat[2]]);
      const reach = 1 + collar.point * front * front;
      const top = add(base, [0, collar.stand, 0]);
      let p: Vec3;
      if (v <= COLLAR_STAND_ROWS) {
        p = add(base, [0, (collar.stand * v) / COLLAR_STAND_ROWS, 0]);
      } else if (v === COLLAR_STAND_ROWS + 1) {
        p = add(top, add(scale(outward, COLLAR_ROLL), [0, COLLAR_ROLL, 0]));
      } else {
        const f = (v - COLLAR_STAND_ROWS - 1) / COLLAR_FALL_ROWS;
        p = add(
          top,
          add(scale(outward, 2 * COLLAR_ROLL + collar.fallOut * f * reach), [
            0,
            -collar.fallDown * f * reach,
            0,
          ]),
        );
      }
      const angle = Math.atan2(outward[2], outward[0]);
      const vertex = out.add(p, [Math.cos(angle), Math.sin(angle)], [u / L, 2 + v / rows]);
      out.setStiffness(vertex, COLLAR_STIFFNESS);
      row.push(vertex);
    }
    grid.push(row);
  }
  const flip = out.hasEdge(loop[0], loop[1]);
  for (let v = 0; v < rows; v++) {
    for (let u = 0; u < L; u++) {
      const [a, b] = [grid[v][u], grid[v][u + 1]];
      const [c, d] = [grid[v + 1][u + 1], grid[v + 1][u]];
      if (flip) out.quad(b, a, d, c, v + u);
      else out.quad(a, b, c, d, v + u);
    }
  }
}

/** Rows up the collar's stand, and down its fall (after the roll's row). */
const COLLAR_STAND_ROWS = 2;
const COLLAR_FALL_ROWS = 3;
/** Radius of the roll where the fall folds over the stand, meters (the fall starts outside it). */
const COLLAR_ROLL = 0.006;
/** How far the two front ends turn apart (a share of their outward direction, sideways). */
const COLLAR_SPREAD = 1.2;
/** Share of the neckline, from each front end, over which the fall lengthens into the point. */
const COLLAR_POINT_SPAN = 0.22;
/**
 * The collar's bending stiffness over the fabric's (`ClothSpec.stiffness`): interfaced, so it
 * keeps its roll and lies flat on the shoulders instead of standing up or crumpling.
 */
const COLLAR_STIFFNESS = 8;

/**
 * How far into a rib band a point `fromHem` meters above the hem (or the cuff) is: 1 inside the
 * band, 0 a row or more above it, eased in between.
 */
function ribBand(fromHem: number, params: TopParams): number {
  if (!params.rib) return 0;
  return smooth(
    Math.min(1, Math.max(0, (params.rib.height + params.rowSpacing - fromHem) / params.rowSpacing)),
  );
}

/** Share of the hood's length over which it opens from the neckline to its full size. */
const HOOD_OPEN = 0.3;
/** Share of the hood's length after which it flattens towards the crown seam. */
const HOOD_CLOSE = 0.6;
/** The crown seam's width over the hood's: under 1 rounds the hood's far corners. */
const HOOD_CROWN_WIDTH = 0.45;
/**
 * How far the face opening's two edges part, as an angle around the hood's axis. Without it they
 * rose together from the chin, and the hood stood around the neck as a funnel; parted from just
 * above the chin, they frame the neck in a V and the hood lies back (with `HoodParams.tilt`).
 */
const HOOD_FACE = 0.8;
/**
 * The face opening's part where the hood lies on the back, and the share of its length over which
 * it narrows to that from `HOOD_FACE`. Opened as wide all along, the hood showed its whole lining
 * from behind, as a flat loop.
 */
const HOOD_FACE_LYING = 0.3;
const HOOD_FACE_NARROW = 0.25;
/** Shares of the hood's length over which the face opening parts, and closes at the crown. */
const HOOD_FACE_PART = 0.12;
const HOOD_FACE_CLOSE = 0.4;
/**
 * The hood's bending stiffness over the fabric's (`ClothSpec.stiffness`): a hood is a lined,
 * double-layered shell that holds its round shape. Without it, Jolt laid it flat on the back as an
 * open loop, like a cape collar. It ramps up over `HOOD_STIFF_RAMP` of the hood's length, so the
 * hood still folds back where it leaves the neckline.
 */
const HOOD_STIFFNESS = 8;
const HOOD_STIFF_RAMP = 0.25;
/** Rows over which the hood leaves the neckline's own shape for its ellipse. */
const HOOD_BLEND_ROWS = 3;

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
  /** Vertices with a bending stiffness hint other than 1 (see `ClothSpec.stiffness`). */
  readonly #stiffness = new Map<number, number>();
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

  /** One triangle a-b-c. */
  triangle(a: number, b: number, c: number): void {
    this.#triangle(a, b, c);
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

  setStiffness(i: number, stiffness: number): void {
    this.#stiffness.set(i, stiffness);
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
      // At least 0: pushing the hem out of the form can lower it a little.
      const up = sleeve ? sleeve.up : Math.max(0, this.#positions[i * 3 + 1] - hemY);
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
      stiffness: this.#stiffness.size > 0 ? this.#stiffnessArray() : undefined,
    };
  }

  #stiffnessArray(): Float32Array {
    const out = new Float32Array(this.#positions.length / 3).fill(1);
    for (const [i, s] of this.#stiffness) out[i] = s;
    return out;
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

/** An angle brought into (-pi, pi]. */
function wrapAngle(a: number): number {
  return a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));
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
