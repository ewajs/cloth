import { atan, attribute, cos, float, fwidth, smoothstep } from 'three/tsl';

/**
 * Knitted rib: fine ridges running along the band (up the hem, along the arm at the cuffs),
 * darkening the color between them. Below `height` meters of `fromHem` (see
 * `GarmentMesh.ribHeight`); 1 (no change) elsewhere. The ridges fade out where they would be finer
 * than a pixel or two, so they never shimmer.
 */
export function ribShade(height: number) {
  const around = attribute('around', 'vec2');
  const turns = atan(around.y, around.x)
    .div(2 * Math.PI)
    .mul(attribute('turnScale', 'float'))
    .mul(RIBS_PER_TURN);
  const band = smoothstep(height, height - RIB_EDGE, attribute('fromHem', 'float'));
  const visible = float(1).sub(smoothstep(0.25, 0.5, fwidth(turns)));
  const ridge = cos(turns.mul(2 * Math.PI))
    .mul(0.5)
    .add(0.5);
  return float(1).sub(band.mul(visible).mul(ridge).mul(RIB_DEPTH));
}

/** Ridges once around the body (about 1.2 m): one every 1.2 cm, fewer around a cuff. */
const RIBS_PER_TURN = 100;
/** How much darker the bottom of a ridge is than its top. */
const RIB_DEPTH = 0.22;
/** Meters over which the band's edge fades into the plain cloth. */
const RIB_EDGE = 0.004;
