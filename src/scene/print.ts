import * as THREE from 'three/webgpu';
import {
  abs,
  atan,
  attribute,
  float,
  floor,
  fract,
  fwidth,
  length,
  mix,
  mod,
  smoothstep,
  vec2,
} from 'three/tsl';

/**
 * Prints drawn in the garment's fragment shader (no image textures to license). Like the lace,
 * they follow the `around` and `fromHem` attributes, so a print stays on the fabric as it moves,
 * and every count around is a whole number so the print meets itself at the back.
 */

/** The prints a fabric can carry. */
export type PrintId = 'dots' | 'gingham';

/** Where the print shows its second color (0 the fabric color, 1 the print color). */
export function printMask(print: PrintId) {
  return print === 'dots' ? dotsMask() : ginghamMask();
}

/** The position around the garment, in turns (0 to 1). */
function turnAround() {
  const around = attribute('around', 'vec2');
  return atan(around.y, around.x)
    .div(2 * Math.PI)
    .add(0.5);
}

/**
 * How many turns around one screen pixel spans. Not fwidth of the turn itself: it wraps from 1 to
 * 0 at one side, which would read as a huge derivative there (see lace.ts).
 */
function turnPerPixel() {
  return length(fwidth(attribute('around', 'vec2'))).div(2 * Math.PI);
}

/** Dots per turn around the garment (about 2.9 cm apart on a ~1.6 m circumference). */
const DOTS_PER_TURN = 56;
/** Rows per meter up the garment, keeping the spacing about square. */
const DOTS_PER_METER = 35;
/** Dot radius as a fraction of the spacing. */
const DOT_RADIUS = 0.2;

/** 1 inside a dot, 0 between dots, antialiased; rows are staggered by half a spacing. */
function dotsMask() {
  const turn = turnAround();
  const up = attribute('fromHem', 'float');
  const grid = vec2(turn.mul(DOTS_PER_TURN), up.mul(DOTS_PER_METER));
  const stagger = mod(floor(grid.y), 2).mul(0.5);
  const cell = fract(vec2(grid.x.add(stagger), grid.y)).sub(0.5);
  // Antialiasing width in cell units.
  const aa = fwidth(grid.y).add(turnPerPixel().mul(DOTS_PER_TURN)).mul(0.6);
  return float(1).sub(
    smoothstep(float(DOT_RADIUS).sub(aa), float(DOT_RADIUS).add(aa), length(cell)),
  );
}

/** Gingham checks per turn around the garment (about 2.5 cm on a ~1.6 m circumference). */
const CHECKS_PER_TURN = 64;
/** Checks per meter up the garment, keeping them about square. */
const CHECKS_PER_METER = 40;

/**
 * Gingham: bands of the print color half a check wide, running around and up the garment. Where
 * they cross the fabric shows the full print color, where one band runs alone half of it, the
 * rest the fabric color: the three tones of a woven check. When checks shrink toward a pixel the
 * bands fade to their average, so the print never shimmers in the distance.
 */
function ginghamMask() {
  const across = turnAround().mul(CHECKS_PER_TURN);
  const up = attribute('fromHem', 'float').mul(CHECKS_PER_METER);
  const aaAcross = turnPerPixel().mul(CHECKS_PER_TURN);
  const aaUp = fwidth(up);
  const vertical = band(across, aaAcross);
  const horizontal = band(up, aaUp);
  return vertical.add(horizontal).mul(0.5);
}

/** 1 on the first half of each unit of `x`, 0 on the second, antialiased over `aa` units. */
function band(x: THREE.Node<'float'>, aa: THREE.Node<'float'>) {
  // Distance from the band's center line, 0 to 0.5; inside the band when below 0.25.
  const fromCenter = abs(fract(x).sub(0.25)).min(abs(fract(x).sub(1.25)));
  const w = aa.mul(0.6);
  const sharp = float(1).sub(smoothstep(float(0.25).sub(w), float(0.25).add(w), fromCenter));
  return mix(sharp, float(0.5), smoothstep(0.3, 0.6, aa));
}

/** Relative luminance (0 dark to 1 light) of an sRGB color. */
function luminance(color: THREE.Color): number {
  const c = color.clone().convertLinearToSRGB();
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Above this luminance a fabric gets a darker print; below it, a lighter one. */
const LIGHT_FABRIC = 0.45;

/**
 * The print color for a fabric color: a deeper shade of it on light fabric (taupe dots on ivory),
 * and a near-white tint of it on dark fabric (blush-white on wine), so the print always reads.
 * Gingham is symmetric, so a light check on a dark ground still reads as gingham.
 */
export function printColor(fabric: string): THREE.Color {
  const base = new THREE.Color(fabric);
  return luminance(base) > LIGHT_FABRIC
    ? base.clone().multiplyScalar(0.55)
    : base.clone().lerp(new THREE.Color(0xffffff), 0.78);
}
