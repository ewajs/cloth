import type { Vec3 } from '../engines/types';
import {
  MeshBuilder,
  wrapAngle,
  range,
  aroundAt,
  ringArcFractions,
  arcFractionsAt,
  evenArcAngles,
  ellipsePerimeter,
  ringPerimeter,
  smooth,
  lerp,
  add,
  sub,
  scale,
  dot,
  cross,
  length,
  normalize,
  closestOnSegment,
} from './meshBuilder';
import type { GarmentMesh, GarmentPart } from './slip';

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
  /** Whether the shoulders are dropped (an oversized tee): larger sizes then get deeper armholes. */
  readonly dropped?: boolean;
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
  /**
   * Space the body's columns evenly along the chest's outline instead of by angle around it. A
   * flat cut (the hanger's) needs it: by angle, its side seams get 5 mm slivers between columns,
   * whose edges a solver error of a few millimeters doubles in length.
   */
  readonly evenColumns?: boolean;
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
  /** Soft folds built into the body below the bust (a tee); none keeps the body's rings smooth. */
  readonly drape?: DrapeParams;
  /**
   * How deep (front to back) the sleeves are cut at the hem, as a fraction of their width: 1 is
   * round around the arm. A top cut flat for the hanger needs flat sleeves too, or they stand off
   * its flat body like cones. None is 1.
   */
  readonly sleeveDepth?: number;
  /**
   * The least distance between two layers of cloth built against each other, meters (see
   * `flatLayerGap`): the body and the sleeves, where the arm leaves no room for both; where a flat
   * cut (`sleeveDepth` under 1) folds round at its sides, the vertices next to the fold keep half of
   * it on either side, so the fold ends round instead of in a knife edge; and the collar's two front
   * ends part by it up the stand. None (0) if unset.
   */
  readonly layerGap?: number;
  /**
   * Open down the front (a robe): the columns that would end on the front neckline are left out,
   * from the shoulders to the hem, so each front edge falls from the side of the neck. Not with a
   * hood or a collar, which close the neckline.
   */
  readonly openFront?: boolean;
  /**
   * How far the cloth starts above the shoulders and arms, meters: more leaves room for a garment
   * worn underneath. None is `CLEARANCE`.
   */
  readonly clearance?: number;
  /**
   * How square the panels turn over the shoulders: their depth follows a superellipse of this
   * exponent (2 is a quarter ellipse, more is squarer), which bulges over a layer underneath. None
   * eases in as `PANEL_CURVE` does, closer to the form.
   */
  readonly panelRound?: number;
}

/**
 * Soft vertical folds below the bust. Width alone doesn't make them: wider rings fall as a trapeze,
 * and a finer mesh drapes smooth too. So the body's rings are cut with gentle waves around them,
 * longer than their silhouette by `slack`: the extra cloth has nowhere to go but into folds, the
 * way a tee's body falls in soft folds from the bust.
 */
export interface DrapeParams {
  /** Waves around the body (folds; a multiple of 2 keeps them symmetric). */
  readonly waves: number;
  /** How much longer than the plain ring a fully waved ring is (0.1 is a tenth). */
  readonly slack: number;
  /**
   * Where the waves start, as a fraction of the way from the armpits to the hem. They reach full
   * depth `DRAPE_EASE` below it and keep it to the hem, so the extra cloth hangs from the bust in
   * folds; easing in all the way to the hem cuts a flared trapeze instead.
   */
  readonly from: number;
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
   * arch starts part way round, so the hood rises less around the neck before lying back. With
   * `rise` it carries the hood's front edges over the shoulder seams' high points: lower or leaning
   * further, they pass through them (with an 8 cm arch, rise 4.5-5 cm and tilt 0-0.2 clear them in
   * every size).
   */
  readonly tilt: number;
}

/**
 * The oversized tee at size S (the tee's default style), for the dress form with arms: a relaxed,
 * boxy cut with dropped shoulders. The
 * shoulder seams end on the upper arm and the armholes sit low, so the roomy body falls from under
 * the arms in deep folds at the sides; its waves add soft ones in front, and the straight sides
 * keep it from swinging out at the hem.
 */
export const DEFAULT_TEE: TopParams = {
  length: 0.68,
  chestHalfWidth: 0.215,
  chestHalfDepth: 0.135,
  hemHalfWidth: 0.215,
  hemHalfDepth: 0.145,
  waistShaping: 0,
  armpitDepth: 0.26,
  shoulderPointOut: 0.045,
  dropped: true,
  neckHalfWidth: 0.075,
  neckDropFront: 0.07,
  neckDropBack: 0.02,
  neckReachFront: 0.085,
  neckReachBack: 0.065,
  sleeveLength: 0.07,
  sleeveRadius: 0.08,
  columns: 48,
  armholeColumns: 4,
  rowSpacing: 0.025,
  drape: { waves: 6, slack: 0.2, from: 0.1 },
};

/**
 * A fitted tee at size S, the other tee style: set-in shoulders (the seams end at the shoulder
 * point, the armholes sit close under the arm) and a body that follows the form, a little narrower
 * at the waist, with a hem about as wide as the chest so it doesn't swing out. Fewer, shallower
 * waves than the oversized tee's: a fitted tee falls in a few soft folds below the bust.
 */
export const FITTED_TEE: TopParams = {
  ...DEFAULT_TEE,
  chestHalfWidth: 0.188,
  chestHalfDepth: 0.11,
  hemHalfWidth: 0.182,
  hemHalfDepth: 0.122,
  waistShaping: 0.12,
  armpitDepth: 0.21,
  shoulderPointOut: 0.025,
  dropped: false,
  sleeveRadius: 0.065,
  drape: { waves: 6, slack: 0.1, from: 0.1 },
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
  shoulderPointOut: 0.025, // set in, not dropped like the tee's
  dropped: false,
  neckHalfWidth: 0.056,
  neckDropFront: 0.07,
  sleeveLength: 0.33,
  sleeveRadius: 0.05,
  hood: {
    halfWidth: 0.125,
    halfDepth: 0.05,
    length: 0.41,
    rise: 0.045,
    bendRadius: 0.08,
    tilt: 0.1,
  },
  rib: { height: 0.06, gather: 0.85, cuffRadius: 0.04 },
  drape: undefined, // the rib waistband gathers it instead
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
  armpitDepth: 0.21,
  shoulderPointOut: 0.025, // set in, not dropped like the tee's
  dropped: false,
  neckHalfWidth: 0.06,
  neckDropFront: 0.04,
  neckDropBack: 0.015,
  neckReachFront: 0.075,
  neckReachBack: 0.06,
  sleeveLength: 0.34,
  sleeveRadius: 0.055,
  rib: { height: 0.055, gather: 0.85, cuffRadius: 0.042, hem: false, ribbed: false },
  hemCurve: 0.08,
  collar: { stand: 0.028, fallOut: 0.03, fallDown: 0.035, point: 1.3 },
  placket: { halfWidth: 0.016, spacing: 0.085, lowest: 0.12 },
  drape: undefined, // woven, crisper: it keeps the shirt's smooth front for the placket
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
   * shape above comes closer than the clearance, it is pushed out.
   */
  readonly colliders: readonly { readonly a: Vec3; readonly b: Vec3; readonly radius: number }[];
  /**
   * The form the collar's fall is laid over (`lieOnShirt`): the colliders when none is given. The
   * hanger has no colliders but passes the dress form's here, so the collar keeps its shape from the
   * form instead of dropping straight down over its stand like a band.
   */
  readonly collarForm?: TopFrame['colliders'];
}

/** How far below `DrapeParams.from` the drape's waves reach full depth (armpits 0, hem 1). */
const DRAPE_EASE = 0.25;
/**
 * How much lower the waves start at the sides, in the same units, and from where on they do: how far
 * towards the side a column is (0 at the front and back centers, 1 at the side seams). The fold on
 * the side seam swells outwards, and higher up it passed through the sleeve hanging in front of it.
 */
const DRAPE_SIDE_DELAY = 0.1;
const DRAPE_SIDE_FROM = 0.6;
const DRAPE_SIDE_TO = 0.9;

/**
 * The drape's wave at `v` (0 at the armpits, 1 at the hem) and `side` (0 at the front and back
 * centers, 1 at the side seams), as a fraction of the ring's radius: sized so the full rings are
 * `slack` longer (a ring with k waves of relative amplitude w is about 1 + (k w)^2 / 4 times as
 * long), easing in over `DRAPE_EASE` from `from`.
 */
function drapeWave(drape: DrapeParams | undefined, v: number, side: number): number {
  if (!drape) return 0;
  const sideways = (side - DRAPE_SIDE_FROM) / (DRAPE_SIDE_TO - DRAPE_SIDE_FROM);
  const from = drape.from + DRAPE_SIDE_DELAY * smooth(Math.min(1, Math.max(0, sideways)));
  if (v <= from) return 0;
  const full = (2 * Math.sqrt(drape.slack)) / drape.waves;
  return full * smooth(Math.min(1, (v - from) / DRAPE_EASE));
}

/** How far the cloth starts above the shoulders and arms by default, meters. */
const CLEARANCE = 0.006;
/**
 * How fast the panels curve in over the shoulders: their depth eases from the body's to the seam's
 * as `t^PANEL_CURVE` (t = 0 at the armpits, 1 at the seam), so they stay upright, then turn in.
 */
const PANEL_CURVE = 2.5;

/**
 * Where a panel's rows go, from the armpits (row 0) to the seam: `up` is how far up the panel, and
 * `inward` how far its depth has come in from the body's to the seam's, both 0 to 1.
 */
type PanelProfile = readonly { readonly up: number; readonly inward: number }[];

/** Rows evenly spaced in height, turning in as `PANEL_CURVE` says. */
function easedProfile(rows: number): PanelProfile {
  return range(0, rows).map((p) => ({ up: p / rows, inward: (p / rows) ** PANEL_CURVE }));
}

/**
 * Rows along a superellipse of exponent `round`, about `spacing` apart on a panel `rise` high and
 * `depth` deep (meters). They are spaced along the curve: evenly in height, the last row would span
 * the whole top of the shoulder, 8-11 cm of the robe.
 */
function squareProfile(round: number, rise: number, depth: number, spacing: number): PanelProfile {
  const at = (s: number) => ({
    up: Math.sin((Math.PI / 2) * s) ** (2 / round),
    inward: 1 - Math.max(0, Math.cos((Math.PI / 2) * s)) ** (2 / round),
  });
  const samples = range(0, PROFILE_SAMPLES).map((i) => at(i / PROFILE_SAMPLES));
  const along = [0];
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]];
    along.push(along[i - 1] + Math.hypot((b.up - a.up) * rise, (b.inward - a.inward) * depth));
  }
  const total = along[PROFILE_SAMPLES];
  const rows = Math.max(2, Math.round(total / spacing));
  return range(0, rows).map((p) => {
    if (p === rows) return { up: 1, inward: 1 };
    let i = 0;
    while (along[i + 1] < (total * p) / rows) i++;
    const f = ((total * p) / rows - along[i]) / (along[i + 1] - along[i]);
    const [a, b] = [samples[i], samples[i + 1]];
    return { up: lerp(a.up, b.up, f), inward: lerp(a.inward, b.inward, f) };
  });
}

/** Points `squareProfile` measures its curve with. */
const PROFILE_SAMPLES = 512;

/**
 * Builds a top around `frame`. `pinReach` is how far out (|x|, meters) the shoulder seams are
 * pinned: by default only where they rest on the shoulder capsule (the form and its arms hold the
 * rest); on the hanger, which holds nothing else, the whole seam out to the shoulder point.
 */
export function buildTop(
  frame: TopFrame,
  params: TopParams = DEFAULT_TEE,
  pinReach = frame.shoulderHalfSpan + frame.shoulderRadius / 2,
): GarmentMesh {
  const n = params.columns;
  if (n % 4 !== 0) throw new Error('columns must be a multiple of 4');
  if (params.openFront && (params.hood || params.collar))
    throw new Error('an open front has no neckline to sew a hood or a collar to');
  const out = new MeshBuilder();
  const parts: GarmentPart[] = [{ name: 'body', start: 0 }];
  const clearance = params.clearance ?? CLEARANCE;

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
    return Math.max(onShoulder, onArm, frame.shoulderY) + clearance;
  };

  // Only a flat cut folds at its sides; a round one has no layers to keep apart.
  const foldGap = (params.sleeveDepth ?? 1) < 1 ? (params.layerGap ?? 0) : 0;

  // 1. Body rings, from the armpits (row 0) down to the hem.
  const bodyRows = Math.max(2, Math.round((armpitY - hemY) / params.rowSpacing));
  const angles = params.evenColumns
    ? evenArcAngles(params.chestHalfWidth, params.chestHalfDepth, n)
    : null;
  const theta = (j: number) => (angles ? angles[j] : (2 * Math.PI * j) / n);
  const h = angles ? armholeSpan(angles, params.armholeColumns, n) : params.armholeColumns;
  const arcFractions = (a: number, b: number) =>
    angles ? arcFractionsAt(a, b, angles) : ringArcFractions(a, b, n);
  const edgeX = params.chestHalfWidth * Math.cos(theta(h));
  /** Where column j's panel meets the shoulder line, along x. */
  const topX = (j: number) => params.chestHalfWidth * Math.cos(theta(j)) * (shoulderPointX / edgeX);
  /** Whether column j is left out: the opening of an open front. */
  const isOpen = (j: number) =>
    params.openFront === true && Math.sin(theta(j)) > 0 && Math.abs(topX(j)) < params.neckHalfWidth;
  const ringAt = (v: number) => {
    const shaping = params.waistShaping * Math.sin(Math.PI * v);
    const a = lerp(params.chestHalfWidth, params.hemHalfWidth, v) * (1 - shaping);
    const b = lerp(params.chestHalfDepth, params.hemHalfDepth, v) * (1 - shaping / 2);
    return { a, b };
  };
  const reference = ellipsePerimeter(params.chestHalfWidth, params.chestHalfDepth);
  const chestArc = arcFractions(params.chestHalfWidth, params.chestHalfDepth);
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
    const arc = arcFractions(a, b);
    body.push(
      Array.from({ length: n }, (_, j) => {
        if (isOpen(j)) return NO_VERTEX;
        const wave = drapeWave(params.drape, v, Math.abs(Math.cos(theta(j))));
        const swell = 1 + wave * Math.cos((params.drape?.waves ?? 0) * theta(j));
        return out.add(
          [
            a * swell * Math.cos(theta(j)),
            lerp(armpitY, hemAt(j), v),
            apart(b * swell * Math.sin(theta(j)), foldGap),
          ],
          aroundAt(arc[j]),
          [j / n, 1 - v],
        );
      }),
    );
  }
  const bodyIndex = (r: number, j: number) => body[r][((j % n) + n) % n];
  for (let r = 0; r < bodyRows; r++) {
    for (let j = 0; j < n; j++) {
      if (isOpen(j) || isOpen((j + 1) % n)) continue;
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
  parts.push({ name: 'panels', start: out.vertexCount });
  const rise = shoulderLine - armpitY;
  const profile = params.panelRound
    ? squareProfile(params.panelRound, rise, params.chestHalfDepth, params.rowSpacing)
    : easedProfile(Math.max(2, Math.round(rise / params.rowSpacing)));
  const panelRows = profile.length - 1;
  const front = range(h, n / 2 - h);
  const back = range(n / 2 + h, n - h);
  /** Where column j's panel ends at the top: on the shoulder seam, or on the neckline. */
  const topOf = (j: number): { point: Vec3; seam: boolean } => {
    const x = topX(j);
    const isFront = Math.sin(theta(j)) > 0;
    const neck = params.neckHalfWidth;
    if (Math.abs(x) >= neck) return { point: [x, seamY(x), 0], seam: true };
    const u = Math.sqrt(1 - (x / neck) ** 2); // 0 at the seam, 1 in the middle
    const drop = isFront ? params.neckDropFront : params.neckDropBack;
    const reach = isFront ? params.neckReachFront : -params.neckReachBack;
    return { point: [x, seamY(neck) - drop * u, reach * u], seam: false };
  };
  const panel = new Map<number, number[]>(); // column -> vertex per row
  const cutColumns = [...front, ...back].filter((j) => !isOpen(j));
  for (const j of cutColumns) {
    const base = out.position(bodyIndex(0, j));
    const { point: top, seam } = topOf(j);
    const isFront = Math.sin(theta(j)) > 0;
    const rows = [bodyIndex(0, j)];
    for (let p = 1; p <= panelRows; p++) {
      if (p === panelRows && seam && !isFront) {
        rows.push(panel.get(n - j)![p]); // the shoulder seam: the front's vertex
        continue;
      }
      const { up: t, inward } = profile[p];
      const z = lerp(base[2], top[2], inward);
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
      if (isOpen(columns[c]) || isOpen(columns[c + 1])) continue;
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
  const sleeveRings: number[][][] = [];
  for (const { sign, loop } of sides) {
    parts.push({ name: 'sleeve', start: out.vertexCount });
    sleeveRings.push(
      buildSleeve(out, loop, sign, frame, { ...params, layerGap: foldGap }, reference),
    );
  }
  // The shoulder seams, where they rest on the shoulder capsule.
  for (const j of front) {
    if (isOpen(j)) continue;
    const top = panel.get(j)![panelRows];
    const [x] = out.position(top);
    if (topOf(j).seam && Math.abs(x) <= pinReach) pinned.push(top);
  }

  // 4. The hood, sewn to the neckline: the front panel's top from the seam on one side of the neck
  // to the other, then the back's (whose ends are the front's seam vertices).
  let hoodRow = 0; // vertices in one row of the hood: the neckline's, the front one twice
  if (params.hood) {
    const neckFront = front.filter((j) => !topOf(j).seam);
    const [a, b] = [neckFront[0] - 1, neckFront[neckFront.length - 1] + 1];
    const tops = (columns: number[]) => columns.map((j) => panel.get(j)![panelRows]);
    const neck = [...tops(range(a, b)), ...tops(range(n - b + 1, n - a - 1))];
    // Start at the front center, heading towards -x along the front.
    const start = n / 4 - a;
    parts.push({ name: 'hood', start: out.vertexCount });
    buildHood(out, [...neck.slice(start), ...neck.slice(0, start)], params.hood, params.rowSpacing);
    hoodRow = neck.length + 1;
  }
  // 5. The collar, sewn to the same neckline.
  if (params.collar) {
    const neckFront = front.filter((j) => !topOf(j).seam);
    const [a, b] = [neckFront[0] - 1, neckFront[neckFront.length - 1] + 1];
    const tops = (columns: number[]) => columns.map((j) => panel.get(j)![panelRows]);
    const neck = [...tops(range(a, b)), ...tops(range(n - b + 1, n - a - 1))];
    const start = n / 4 - a;
    parts.push({ name: 'collar', start: out.vertexCount });
    // A flat cut's shoulder seams are sharp ridges, higher and flatter than the form's shoulders
    // the collar is shaped on: the fall over each seam lies on its ridge, instead of dipping under.
    const lift = params.layerGap ?? 0;
    const ridge =
      lift > 0
        ? {
            seams: new Set([a, b].map((j) => panel.get(j)![panelRows])),
            height: (x: number) => seamY(x) + lift * HANGER_LIFT_MARGIN,
          }
        : undefined;
    buildCollar(
      out,
      [...neck.slice(start), ...neck.slice(0, start)],
      params.collar,
      frame,
      params.layerGap ?? 0,
      ridge,
    );
  }

  // Wherever the shape comes closer to the form than the clearance (over the rounded shoulders,
  // under the arms), push it out; the pinned seam rests where it is. A body as wide as the room
  // beside the arm gets pushed off it, and so does the sleeve's underside: to one same distance,
  // they would land on one surface and pass through each other, so the body goes a layer further in.
  const bodyEnd = parts[1].start;
  const layer = params.layerGap ?? 0;
  out.pushOut(frame.colliders, clearance, new Set(pinned), (i) => (i < bodyEnd ? layer : 0));
  // The hood lies on the outside of the back, from its second row on: the first leaves the neckline,
  // whose seam it shares. Built inside the back panel, as its plain shape is, it stayed there: a
  // solver can't tell which side of the panel it belongs on.
  const hoodPart = parts.find((part) => part.name === 'hood');
  if (hoodPart)
    out.layBehind(hoodPart.start, hoodPart.start + hoodRow, params.layerGap ?? 0, HOOD_LAY_REACH);
  // A flat cut's sleeves, hood and collar start a layer gap clear of the body and the panels (the
  // underarm, the hood on the back, the collar on the shoulders): a solver exempts the cloth's own
  // pairs that start within its contact thickness, and those could pass through each other.
  // A little more than the gap: the hanger lifts the top onto its bar afterwards, by an amount
  // that varies with x, which closes a few of these gaps by a fraction of a millimetre.
  if (foldGap > 0) {
    const gap = foldGap * HANGER_LIFT_MARGIN;
    keepSleevesOutside(out, body, sleeveRings, gap);
    out.clearOf(parts[2].start, gap);
  }
  // Heights for prints and trims: turns and meters up from the hem, the sleeves from their own.
  out.finishHeights(hemY, reference);
  const ribbed = params.rib && params.rib.ribbed !== false;
  return {
    ...out.build(pinned),
    parts,
    ribHeight: ribbed ? params.rib?.height : undefined,
    placket: params.placket && {
      ...params.placket,
      perimeter: reference,
      highest: shoulderLine - params.neckDropFront - hemY - params.placket.spacing / 2,
    },
  };
}

/**
 * Columns an armhole spans on either side of its side seam when the columns are spaced evenly
 * along the outline (`angles`): as many as reach as far in from the side as `columns` spaced by
 * angle do. Counting `columns` along the outline instead would cut a flat top's armhole twice as
 * far into its front and back, and the sleeve hanging from that long underarm pinches the body's
 * sides in below it.
 */
export function armholeSpan(angles: number[], columns: number, n: number): number {
  const reach = Math.cos((2 * Math.PI * columns) / n);
  let best = 1;
  for (let j = 1; j <= columns; j++)
    if (Math.abs(Math.cos(angles[j]) - reach) < Math.abs(Math.cos(angles[best]) - reach)) best = j;
  return best;
}

/**
 * An offset across a flattened layer (front positive, back negative), at least half of `gap` either
 * side of the fold; a vertex on the fold itself (offset about 0) stays on it.
 */
function apart(across: number, gap = 0): number {
  if (Math.abs(across) < ON_FOLD) return across;
  return Math.sign(across) * Math.max(Math.abs(across), gap / 2);
}

/**
 * A flat cut's sleeves hang outside the body: below the armpit, no sleeve vertex comes closer to the
 * middle than the body's side (its widest point at that height, on the sleeve's side) plus
 * `clearance`. Otherwise a drooping sleeve's underside passes through the body's side fold, the more
 * so the larger the size, since the body widens faster than the shoulders. Each ring of the sleeve
 * moves out as a whole, so the sleeve keeps its cross-section instead of folding into itself.
 */
function keepSleevesOutside(
  out: MeshBuilder,
  body: readonly (readonly number[])[],
  sleeves: readonly (readonly (readonly number[])[])[],
  clearance: number,
): void {
  // The body's half-width on each side, row by row from the armpit down.
  const rows = body.map((row) => {
    const points = row.filter((i) => i !== NO_VERTEX).map((i) => out.position(i));
    return {
      y: points[0][1],
      right: Math.max(...points.map((p) => p[0])),
      left: Math.max(...points.map((p) => -p[0])),
    };
  });
  const sideAt = (y: number, sign: number): number | null => {
    const pick = (row: (typeof rows)[number]) => (sign > 0 ? row.right : row.left);
    for (let r = 1; r < rows.length; r++) {
      if (y > rows[r - 1].y) return null;
      if (y < rows[r].y) continue;
      const t = (rows[r - 1].y - y) / (rows[r - 1].y - rows[r].y);
      return pick(rows[r - 1]) + (pick(rows[r]) - pick(rows[r - 1])) * t;
    }
    return null;
  };
  for (const rings of sleeves) {
    const sign = Math.sign(out.position(rings[0][0])[0]);
    // At least as far as the ring before it: rings that moved by different amounts would overtake
    // each other in the flat layer.
    let shift = 0;
    for (const ring of rings) {
      for (const v of ring) {
        const p = out.position(v);
        const side = sideAt(p[1], sign);
        if (side !== null) shift = Math.max(shift, side + clearance - sign * p[0]);
      }
      if (shift === 0) continue;
      for (const v of ring) {
        const p = out.position(v);
        out.setPosition(v, [p[0] + sign * shift, p[1], p[2]]);
      }
    }
  }
}

/** Stands for the vertices an open front leaves out of the body's rings. */
const NO_VERTEX = -1;

/** How much more than the layer gap the parts after the panels are cleared by (see `clearOf`). */
const HANGER_LIFT_MARGIN = 1.2;

/** An offset this small (meters) is a vertex on the fold, not beside it. */
const ON_FOLD = 1e-9;

/** Steps per sleeve column in the tables that space a flat sleeve's rings along its outline. */
const OUTLINE_STEPS = 16;

/**
 * The parametric angle at a fraction `s` of the way around an ellipse `flatness` times as deep as
 * it is wide, from angle 0 (whole turns add 2 pi), measured along its outline; `steps` sets the
 * table's resolution.
 */
function alongOutline(flatness: number, steps: number): (s: number) => number {
  const table = evenArcAngles(1, flatness, steps);
  return (s: number) => {
    const turns = Math.floor(s);
    const f = (s - turns) * steps;
    const j = Math.min(steps - 1, Math.floor(f));
    return 2 * Math.PI * turns + lerp(table[j], table[j + 1], f - j);
  };
}

/** The inverse of `alongOutline`: how far around the outline (in turns) parametric angle `angle` is. */
function outlineFraction(flatness: number, angle: number, steps: number): number {
  const table = evenArcAngles(1, flatness, steps);
  const turns = Math.floor(angle / (2 * Math.PI));
  const a = angle - 2 * Math.PI * turns;
  let j = 0;
  while (j < steps - 1 && table[j + 1] < a) j++;
  return turns + (j + (a - table[j]) / (table[j + 1] - table[j])) / steps;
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
): number[][] {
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
  // it somehow doesn't circle the arm, then keep them). A sleeve cut flat spaces them evenly
  // along its flattened outline, as the flat body does: evenly by angle, they would crowd at the
  // fold (2 mm apart on the hoodie's sleeves, against 23 mm on average).
  for (let i = 1; i < L; i++)
    start[i].angle +=
      wrapAngle(start[i].angle - start[i - 1].angle) - (start[i].angle - start[i - 1].angle);
  const turn = start[L - 1].angle - start[0].angle + wrapAngle(start[0].angle - start[L - 1].angle);
  const circles = Math.abs(Math.abs(turn) - 2 * Math.PI) < 0.1;
  const flatness = params.sleeveDepth ?? 1;
  const around =
    flatness < 1 ? alongOutline(flatness, L * OUTLINE_STEPS) : (s: number) => 2 * Math.PI * s;
  const first = flatness < 1 ? outlineFraction(flatness, start[0].angle, L * OUTLINE_STEPS) : 0;
  const even = (i: number): number => {
    if (!circles) return start[i].angle;
    if (flatness >= 1) return start[0].angle + (turn * i) / L;
    return around(first + (Math.sign(turn) * i) / L);
  };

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
      // e2 is front to back: the depth eases from the armhole's to the cut's.
      const depth = lerp(1, params.sleeveDepth ?? 1, blend);
      const p = add(
        add(joint, scale(direction, along)),
        add(
          scale(e1, r * Math.cos(angle)),
          scale(e2, apart(r * depth * Math.sin(angle), params.layerGap)),
        ),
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
  return rings.slice(1);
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
    // Spaced by angle at first; towards the crown, evenly along the outline (see `HOOD_EVEN`).
    const flattened = smooth(Math.max(0, (t - HOOD_EVEN) / (1 - HOOD_EVEN)));
    const outline = alongOutline(Math.max(depth / width, HOOD_FLATTEST), L * OUTLINE_STEPS);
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
      const byAngle = Math.PI / 2 + gap + ((2 * Math.PI - 2 * gap) * u) / L;
      const phi = lerp(byAngle, outline(byAngle / (2 * Math.PI)), flattened);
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
 * which lies over the shirt on the shoulders, the back and the chest: its edge is cut in the air,
 * then slid back to rest on the shirt (`lieOnShirt`), so the back lies flat and the points rest on
 * the chest instead of standing off it. Columns 0 and L are the collar's two front ends: they share
 * the neckline vertex and part above it, so the collar opens at the front center; up the stand
 * they stand `gap` apart (sideways), not on top of each other. Given a `ridge`, the fall of each
 * column that rises from one of its `seams` (the shoulder seams) is kept up at its `height` (a
 * layer gap over the seam), so it lies on the seam instead of passing through it.
 */
function buildCollar(
  out: MeshBuilder,
  loop: number[],
  collar: CollarParams,
  frame: TopFrame,
  gap: number,
  ridge?: { seams: ReadonlySet<number>; height: (x: number) => number },
): void {
  const L = loop.length;
  const neck = loop.map((i) => out.position(i));
  const center = scale(
    neck.reduce((sum, p) => add(sum, p), [0, 0, 0] as Vec3),
    1 / L,
  );
  // The shirt's cloth around the neck, which the fall lies on.
  const shirt = Array.from({ length: out.vertexCount }, (_, i) => out.position(i)).filter(
    (p) => length(sub(p, center)) < COLLAR_NEAR,
  );
  // Each column's shape: where it rises from, which way its fall reaches, and where its edge lies.
  const columns = Array.from({ length: L + 1 }, (_, u) => {
    const base = neck[u % L];
    // The front ends reach farther, ending in points that turn apart (outward from the neck and
    // to their own side), so the two points frame the top button instead of meeting below it.
    const front = Math.max(0, 1 - Math.min(u, L - u) / (L * COLLAR_POINT_SPAN));
    const side = (u < L / 2 ? -1 : 1) * front;
    const flat = sub(base, center);
    const outward = normalize([flat[0] + side * COLLAR_SPREAD * length(flat), 0, flat[2]]);
    const radial = normalize([flat[0], 0, flat[2]]);
    const reach = 1 + collar.point * front * front;
    const top = add(base, [0, collar.stand, 0]);
    // The edge: out and down from the roll, then slid back towards the neck (keeping its
    // sideways spread) until it rests on the shirt.
    const reachOut = 2 * COLLAR_ROLL + collar.fallOut * reach;
    const cut = add(top, add(scale(outward, reachOut), [0, -collar.fallDown * reach, 0]));
    const edge = lieOnShirt(cut, radial, reachOut, shirt, frame.collarForm ?? frame.colliders);
    return { base, outward, radial, top, edge };
  });
  const rows = COLLAR_STAND_ROWS + 1 + COLLAR_FALL_ROWS;
  const grid: number[][] = [[...loop, loop[0]]];
  for (let v = 1; v <= rows; v++) {
    const row: number[] = [];
    for (let u = 0; u <= L; u++) {
      const { base, outward, radial, top, edge } = columns[u];
      let p: Vec3;
      if (v <= COLLAR_STAND_ROWS) {
        const end = u === 0 ? -1 : u === L ? 1 : 0;
        p = add(base, [(end * gap) / 2, (collar.stand * v) / COLLAR_STAND_ROWS, 0]);
      } else if (v === COLLAR_STAND_ROWS + 1) {
        p = add(top, add(scale(outward, COLLAR_ROLL), [0, COLLAR_ROLL, 0]));
      } else {
        // From just outside the roll, over the stand's top, straight to the edge; wherever that
        // line is level with the stand, kept outside it (the fall covers the stand).
        const f = (v - COLLAR_STAND_ROWS - 1) / COLLAR_FALL_ROWS;
        const start = add(top, scale(outward, 2 * COLLAR_ROLL));
        p = add(start, scale(sub(edge, start), f));
        const inside = dot(sub(base, p), radial) + 2 * COLLAR_ROLL;
        if (p[1] > base[1] - COLLAR_ROLL && inside > 0) p = add(p, scale(radial, inside));
        if (ridge?.seams.has(loop[u % L])) p = [p[0], Math.max(p[1], ridge.height(p[0])), p[2]];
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

/**
 * `p` slid back along `outward` (level, so it keeps its height), at most `limit`, until it lies
 * `COLLAR_LIE` over the `shirt` beneath it: measured from the form, it stops that much farther out
 * than the nearest shirt vertex. A point already that close stays.
 */
function lieOnShirt(
  p: Vec3,
  outward: Vec3,
  limit: number,
  shirt: readonly Vec3[],
  capsules: TopFrame['colliders'],
): Vec3 {
  const gap = (q: Vec3) =>
    Math.min(...capsules.map((c) => length(sub(q, closestOnSegment(q, c.a, c.b))) - c.radius));
  const above = (q: Vec3) => {
    let nearest = shirt[0];
    for (const s of shirt) if (length(sub(s, q)) < length(sub(nearest, q))) nearest = s;
    return gap(q) - Math.max(0, Math.min(gap(nearest), COLLAR_SETTLED));
  };
  let q = p;
  for (let moved = 0; moved <= limit && above(q) > COLLAR_LIE; moved += COLLAR_LIE_STEP)
    q = add(p, scale(outward, -moved));
  return q;
}

/** Step of `lieOnShirt`'s slide, meters. */
const COLLAR_LIE_STEP = 0.001;
/** How far the collar's edge lies over the shirt beneath it, meters (about its own thickness). */
const COLLAR_LIE = 0.005;
/** Shirt vertices within this distance of the neck's center are the ones the collar can lie on. */
const COLLAR_NEAR = 0.2;
/**
 * The farthest the shirt is taken to sit from the form under the collar, meters: built looser, it
 * settles closer as it hangs, so the collar edge follows it there. Below the front of the neck it
 * stays about this far out, hanging from the neckline: any closer and the points start inside the
 * shirt, and the solvers push them out to stand off the chest.
 */
const COLLAR_SETTLED = 0.03;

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
/**
 * Share of the hood's length after which its columns ease from even angles to even spacing along the
 * outline. By angle, flattening crowds them beside the crown's two folds, 5 mm apart: edges about as
 * short as fleece is thick, that a solver error of a few millimeters stretches several times over.
 */
const HOOD_EVEN = 0.75;
/** The flattest outline the columns are spaced along (depth over width): the crown's is a line. */
const HOOD_FLATTEST = 0.02;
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
/** How far to the sides a hood lying on the back feels for it, meters (see `layBehind`). */
const HOOD_LAY_REACH = 0.02;

/** A sleeve vertex's u: its place around the sleeve, 0 to 1. */
function i0(angle: number): number {
  return angle / (2 * Math.PI) + 0.5;
}
