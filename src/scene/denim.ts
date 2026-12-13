import {
  abs,
  attribute,
  clamp,
  color as colorNode,
  float,
  fwidth,
  max,
  min,
  mix,
  normalView,
  positionView,
  positionViewDirection,
  select,
  sin,
  smoothstep,
  step,
  vec2,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { PantsDetails } from '../garments/slip';

/*
 * Denim, drawn on the cloth. Both functions measure in meters on the garment's rest pose (the
 * `rest` attribute, where it was built), so what they draw stays glued to the fabric as it moves.
 */

type Color = Node<'vec3'> | Node<'color'>;

/**
 * Denim's twill: fine diagonal ribs where the white weft shows between the indigo warp threads,
 * and faint slubby streaks running down the cloth, as in a ring-spun yarn. The ribs fade out where
 * they would be finer than a few pixels (zoom in to see them), so they never shimmer.
 */
export function twillShade(base: Color) {
  const rest = attribute('rest', 'vec3');
  // x and z both count, so the ribs run diagonally on the front, the back and the sides alike.
  const across = rest.x.add(rest.z);
  const ribs = rest.y.mul(TWILL_RISE).add(across).div(TWILL_SPACING);
  // Not faded by fwidth: it is constant over a triangle, so neighbors on either side of the fade
  // showed as hard-edged triangles of ribs. Distance and how squarely the cloth faces the eye
  // change smoothly across triangles instead: the ribs show up close, where they are a few pixels
  // apart, and never at grazing angles, where they crowd together.
  const near = float(1).sub(smoothstep(TWILL_NEAR, TWILL_FAR, positionView.z.negate()));
  const facing = smoothstep(0.35, 0.7, normalView.dot(positionViewDirection).abs());
  const ribVisible = near.mul(facing);
  const rib = sin(ribs.mul(2 * Math.PI))
    .mul(0.5)
    .add(0.5);
  const streaks = rest.x.sub(rest.z).mul(SLUB_FREQUENCY);
  // fwidth fade is fine here: the streaks are a centimeter or more apart, so they only reach it
  // far away.
  const slubVisible = float(1).sub(smoothstep(0.3, 0.6, fwidth(streaks)));
  const slub = sin(streaks)
    .mul(0.6)
    .add(sin(streaks.mul(2.7).add(rest.y.mul(4))).mul(0.4));
  const weft = mix(base, colorNode(0xffffff), WEFT_LIGHTEN);
  const twilled = mix(base, weft, rib.mul(ribVisible).mul(TWILL_AMOUNT));
  return twilled.mul(float(1).add(slub.mul(slubVisible).mul(SLUB_AMOUNT)));
}

/** Rib spacing across the cloth, meters, and how steeply they rise (1 is 45 degrees). */
const TWILL_SPACING = 0.003;
const TWILL_RISE = 1.6;
/** Camera distance where the ribs start to fade, and where they are gone, meters. */
const TWILL_NEAR = 1.1;
const TWILL_FAR = 1.6;
/** How far toward white the weft between ribs is, and how much of it shows. */
const WEFT_LIGHTEN = 0.35;
const TWILL_AMOUNT = 0.35;
/** Streaks across the cloth, radians per meter, and how much they lighten or darken it. */
const SLUB_FREQUENCY = 420;
const SLUB_AMOUNT = 0.05;

/**
 * A pair of jeans' construction, drawn subtly: double rows of gold topstitching on the waistband,
 * the hem, the fly, the front pocket openings, the back yoke and the back pockets; single rows
 * down the side seams, the inseams and the center seams; a shank button, belt loops and copper
 * rivets at the front pockets. Front is +z; the side seams and inseams are where the rest pose
 * crosses z = 0, the center seams where it crosses x = 0 above the crotch (see `buildPants`).
 */
export function jeansShade(pants: PantsDetails, base: Color) {
  const rest = attribute('rest', 'vec3');
  const [x, y, z] = [rest.x, rest.y, rest.z];
  const ax = abs(x);
  const front = smoothstep(-0.01, 0.01, z);
  const back = float(1).sub(front);
  const belowBand = step(y, pants.bandBottom);
  const aboveCrotch = step(pants.seamY + 0.01, y);
  const legBand = step(pants.hemY, y);

  // Distances to each line, meters; a stitch is drawn where one is under the thread's width.
  const bandRows = max(
    stitch(y.sub(pants.bandBottom + DOUBLE_ROW / 2)),
    stitch(y.sub(pants.bandTop - DOUBLE_ROW / 2)),
  );
  const hemRows = doubleStitch(y.sub(pants.hemY + HEM_DEPTH));
  const sideSeams = stitch(z).mul(belowBand).mul(legBand);
  const centerSeams = stitch(x).mul(belowBand).mul(aboveCrotch);
  // The fly: a J down the -x side of the front center, curving into the center seam.
  const flyBottom = pants.seamY + FLY_ABOVE_CROTCH;
  const flyCurve = vec2(x, y.sub(flyBottom)).length().sub(FLY_WIDTH);
  // Unsigned, so it is continuous where the straight part meets the curve (a jump there would read
  // as a huge screen derivative, a line drawn across the whole row).
  const flyLine = select(y.greaterThan(flyBottom), abs(x.add(FLY_WIDTH)), abs(flyCurve));
  const fly = stitch(flyLine)
    .mul(step(x, 0.002))
    .mul(belowBand)
    .mul(step(flyBottom - FLY_WIDTH - 0.005, y))
    .mul(front);
  // Front pockets: a curve on each side from the waistband down to the side seam.
  const pocket = vec2(ax.sub(POCKET_CENTER_X), y.sub(pants.bandBottom)).div(vec2(...POCKET_RADII));
  const pocketLine = pocket.length().sub(1).mul(POCKET_RADII[1]);
  const pockets = doubleStitch(pocketLine).mul(step(ax, POCKET_CENTER_X)).mul(belowBand).mul(front);
  // The back yoke: a seam dipping from the sides to the center back.
  const yokeDepth = mix(YOKE_CENTER, YOKE_SIDE, clamp(ax.div(YOKE_SPAN), 0, 1));
  const yoke = doubleStitch(y.sub(pants.bandBottom).add(yokeDepth)).mul(back).mul(aboveCrotch);
  // Back patch pockets, narrowing to a point at the bottom.
  const pocketTop = pants.bandBottom - BACK_POCKET_DROP;
  const pocketY = y.sub(pocketTop - BACK_POCKET_SIZE[1]);
  const narrowing = clamp(pocketY.negate().div(BACK_POCKET_SIZE[1]), 0, 1).mul(BACK_POCKET_POINT);
  const q = vec2(
    abs(ax.sub(BACK_POCKET_X)).sub(float(BACK_POCKET_SIZE[0]).mul(float(1).sub(narrowing))),
    abs(pocketY).sub(BACK_POCKET_SIZE[1]),
  );
  const pocketBox = max(q, 0)
    .length()
    .add(min(max(q.x, q.y), 0));
  const backPockets = doubleStitch(pocketBox).mul(back);

  const thread = max(
    max(max(bandRows, hemRows), max(sideSeams, centerSeams)),
    max(max(fly, pockets), max(yoke, backPockets)),
  );
  // Belt loops: short strips over the waistband, a little lighter, at the front, sides and back.
  const loopX = select(
    z.greaterThan(0),
    abs(ax.sub(LOOP_FRONT_X)),
    min(ax, abs(ax.sub(LOOP_BACK_X))),
  );
  const loopAcross = smoothstep(LOOP_HALF_WIDTH, LOOP_HALF_WIDTH - 0.0015, loopX);
  const loopAlong = smoothstep(pants.bandBottom - 0.008, pants.bandBottom - 0.006, y).mul(
    smoothstep(pants.bandTop + 0.002, pants.bandTop, y),
  );
  const loops = loopAcross.mul(loopAlong).mul(smoothstep(0.015, 0.025, abs(z)));
  const withLoops = mix(base, base.mul(LOOP_LIGHTEN), loops);
  const stitched = mix(withLoops, colorNode(THREAD_COLOR), thread.mul(THREAD_OPACITY));
  // Metal: the button at the front center of the band, and a rivet at each front pocket's corner.
  const button = disc(vec2(x, y.sub((pants.bandTop + pants.bandBottom) / 2)), BUTTON_RADIUS).mul(
    front,
  );
  const rivetAt = vec2(ax.sub(RIVET_X), y.sub(pants.bandBottom - RIVET_DROP));
  const rivets = disc(rivetAt, RIVET_RADIUS).mul(front);
  const withButton = mix(stitched, colorNode(BUTTON_COLOR), button);
  return mix(withButton, colorNode(RIVET_COLOR), rivets);
}

/** 1 on a line of thread where `distance` (meters) is 0, fading over a pixel. */
function stitch(distance: Node<'float'>) {
  const blur = fwidth(distance).max(1e-5);
  return float(1).sub(smoothstep(THREAD_HALF_WIDTH, blur.add(THREAD_HALF_WIDTH), abs(distance)));
}

/** Two rows of thread, `DOUBLE_ROW` apart, one on each side of the line. */
function doubleStitch(distance: Node<'float'>) {
  return max(stitch(distance.sub(DOUBLE_ROW / 2)), stitch(distance.add(DOUBLE_ROW / 2)));
}

/** 1 inside a disc of `radius` around the origin of `offset`, antialiased. */
function disc(offset: Node<'vec2'>, radius: number) {
  const distance = offset.length();
  const blur = fwidth(distance).max(1e-5);
  return float(1).sub(smoothstep(float(radius).sub(blur), float(radius).add(blur), distance));
}

/** Topstitching: gold thread, a little under a millimeter wide, two rows 6 mm apart. */
const THREAD_COLOR = 0xc8963e;
const THREAD_OPACITY = 0.45;
const THREAD_HALF_WIDTH = 0.0005;
const DOUBLE_ROW = 0.006;
/** How far up the hem's stitching runs, meters. */
const HEM_DEPTH = 0.014;
/** The fly: how wide its J is and how far above the crotch it ends, meters. */
const FLY_WIDTH = 0.035;
const FLY_ABOVE_CROTCH = 0.08;
/** Front pocket openings: quarter ellipses centered past the side, meters. */
const POCKET_CENTER_X = 0.19;
const POCKET_RADII: [number, number] = [0.11, 0.08];
/** The back yoke's depth below the band at the center back and at the sides, meters. */
const YOKE_CENTER = 0.085;
const YOKE_SIDE = 0.045;
const YOKE_SPAN = 0.17;
/** Back pockets: center's distance from the middle, top below the band, half size, point. */
const BACK_POCKET_X = 0.085;
const BACK_POCKET_DROP = 0.1;
const BACK_POCKET_SIZE: [number, number] = [0.055, 0.065];
const BACK_POCKET_POINT = 0.2;
/** Belt loops: at the front, beside the center back and at it; half their width; lighter. */
const LOOP_FRONT_X = 0.11;
const LOOP_BACK_X = 0.1;
const LOOP_HALF_WIDTH = 0.006;
const LOOP_LIGHTEN = 1.18;
/** The shank button: brushed steel. Rivets: copper, on each pocket opening, 60 degrees down it. */
const BUTTON_COLOR = 0x9c958a;
const BUTTON_RADIUS = 0.008;
const RIVET_COLOR = 0xb87333;
const RIVET_RADIUS = 0.0035;
const RIVET_ANGLE = Math.PI / 3;
const RIVET_X = POCKET_CENTER_X - POCKET_RADII[0] * Math.cos(RIVET_ANGLE);
const RIVET_DROP = POCKET_RADII[1] * Math.sin(RIVET_ANGLE);
