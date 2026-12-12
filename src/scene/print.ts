import * as THREE from 'three/webgpu';
import {
  atan,
  attribute,
  float,
  floor,
  fract,
  fwidth,
  length,
  mod,
  smoothstep,
  vec2,
} from 'three/tsl';

/**
 * A polka-dot print, drawn in the garment's fragment shader (no image textures to license). Like
 * the lace, it follows the `around` and `fromHem` attributes, so the dots stay on the fabric as it
 * moves, and the count around is a whole number so the print meets itself at the back.
 */

/** Dots per turn around the garment (about 2.9 cm apart on a ~1.6 m circumference). */
const DOTS_PER_TURN = 56;
/** Rows per meter up the garment, keeping the spacing about square. */
const DOTS_PER_METER = 35;
/** Dot radius as a fraction of the spacing. */
const DOT_RADIUS = 0.2;

/** 1 inside a dot, 0 between dots, antialiased; rows are staggered by half a spacing. */
export function dotsMask() {
  const around = attribute('around', 'vec2');
  const turn = atan(around.y, around.x)
    .div(2 * Math.PI)
    .add(0.5);
  const up = attribute('fromHem', 'float');
  const grid = vec2(turn.mul(DOTS_PER_TURN), up.mul(DOTS_PER_METER));
  const stagger = mod(floor(grid.y), 2).mul(0.5);
  const cell = fract(vec2(grid.x.add(stagger), grid.y)).sub(0.5);
  // Antialiasing width in cell units. Not fwidth(grid.x): turn wraps at one side (see lace.ts).
  const turnPerPixel = length(fwidth(around)).div(2 * Math.PI);
  const aa = fwidth(grid.y).add(turnPerPixel.mul(DOTS_PER_TURN)).mul(0.6);
  return float(1).sub(
    smoothstep(float(DOT_RADIUS).sub(aa), float(DOT_RADIUS).add(aa), length(cell)),
  );
}

/** Relative luminance (0 dark to 1 light) of an sRGB color. */
function luminance(color: THREE.Color): number {
  const c = color.clone().convertLinearToSRGB();
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Above this luminance a fabric gets darker dots; below it, lighter ones. */
const LIGHT_FABRIC = 0.45;

/**
 * The dot color for a fabric color: a deeper shade of it on light fabric (taupe on ivory), and a
 * near-white tint of it on dark fabric (blush-white on wine), so the print always reads.
 */
export function dotColor(fabric: string): THREE.Color {
  const base = new THREE.Color(fabric);
  return luminance(base) > LIGHT_FABRIC
    ? base.clone().multiplyScalar(0.55)
    : base.clone().lerp(new THREE.Color(0xffffff), 0.78);
}
