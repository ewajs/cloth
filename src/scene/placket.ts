import {
  abs,
  atan,
  attribute,
  clamp,
  color as colorNode,
  float,
  fwidth,
  mix,
  round,
  smoothstep,
  step,
  vec2,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Placket } from '../garments/slip';

/**
 * A shirt's button placket, drawn on the cloth: a stitch line down each edge of a band at the front
 * center, and round buttons spaced up it (see `GarmentMesh.placket`). Measured in meters on the
 * pattern (`around` across the front, `fromHem` up it), so it stays glued to the fabric as it moves.
 * Only on the body and panels: sleeves (`turnScale` under 1) and the collar (uv v over 2) keep
 * their plain cloth.
 */
export function placketShade(placket: Placket, base: Node<'vec3'> | Node<'color'>) {
  const around = attribute('around', 'vec2');
  // Meters from the front center, across the body (the front center is at angle pi/2).
  const across = atan(around.y, around.x)
    .sub(Math.PI / 2)
    .div(2 * Math.PI)
    .mul(placket.perimeter);
  const up = attribute('fromHem', 'float');
  const onBody = step(0.99, attribute('turnScale', 'float')).mul(
    step(attribute('uv', 'vec2').y, 1.999),
  );
  const inRange = smoothstep(
    placket.lowest - placket.spacing,
    placket.lowest - placket.spacing / 2,
    up,
  ).mul(
    float(1).sub(
      smoothstep(placket.highest + placket.spacing / 2, placket.highest + placket.spacing, up),
    ),
  );
  // The stitch lines, a little darker, down both edges.
  const edge = abs(abs(across).sub(placket.halfWidth));
  const fade = fwidth(across).max(1e-5);
  const stitch = float(1).sub(smoothstep(STITCH_HALF_WIDTH, fade.add(STITCH_HALF_WIDTH), edge));
  // The nearest button up the placket, and how far this point is from its center.
  const count = Math.max(1, Math.round((placket.highest - placket.lowest) / placket.spacing) + 1);
  const k = clamp(round(up.sub(placket.lowest).div(placket.spacing)), 0, count - 1);
  const center = k.mul(placket.spacing).add(placket.lowest);
  const distance = vec2(across, up.sub(center)).length();
  const blur = fwidth(distance).max(1e-5);
  const button = float(1).sub(
    smoothstep(BUTTON_RADIUS.sub(blur), BUTTON_RADIUS.add(blur), distance),
  );
  const rim = float(1).sub(
    smoothstep(blur, blur.mul(2), abs(distance.sub(BUTTON_RADIUS.mul(0.75)))),
  );
  const stitched = mix(base, base.mul(1 - STITCH_DARKEN), stitch.mul(onBody).mul(inRange));
  const buttonColor = mix(colorNode(BUTTON_COLOR), colorNode(BUTTON_COLOR).mul(0.7), rim);
  return mix(stitched, buttonColor, button.mul(onBody));
}

/** Half the width of a stitch line, meters. */
const STITCH_HALF_WIDTH = 0.0009;
/** How much darker a stitch line is than the cloth. */
const STITCH_DARKEN = 0.3;
/** A button's radius, meters. */
const BUTTON_RADIUS = float(0.0055);
/** A pearly off-white, the commonest shirt button. */
const BUTTON_COLOR = 0xf2efe6;
