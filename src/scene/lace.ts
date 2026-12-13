import {
  abs,
  atan,
  attribute,
  cos,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mod,
  smoothstep,
  sqrt,
  vec2,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * Lace, drawn in the garment's fragment shader as an opacity mask (no image textures to license).
 *
 * Three layers, from finest to coarsest:
 * 1. **Tulle**: a net of fine threads in three directions (triangular holes, the look of bobbinet).
 *    At a distance its holes are smaller than a pixel, so it fades to its average coverage instead
 *    of shimmering (moiré).
 * 2. **Flowers**: five-petal motifs on a staggered grid, solid with a small open eye, plus a small
 *    leaf between them.
 * 3. **Scalloped hem**: the bottom edge is cut into arcs, as lace trims are.
 *
 * Pattern coordinates come from the `around` and `upTurns` attributes (see `createGarmentMesh`), so
 * the lace stays glued to the fabric while the engine moves `position`; both count turns, so the
 * same count around and up gives square cells on any ring. Each count below is a whole number per
 * turn so the pattern meets itself seamlessly at the back. The scallops and the trim band follow
 * `fromHem` (meters), so they keep their size at any girth.
 */

/** Tulle cells per turn, around and up (2 to 3 mm on the default slip's 0.9 to 1.3 m rings). */
const NET_PER_TURN = 416;
/** Thread half-width as a fraction of a tulle cell. */
const NET_THREAD = 0.12;
/** Flower motifs per turn, around and up (13 tulle cells each). */
const MOTIFS_PER_TURN = 32;
/** Scallops per turn along the hem, and how tall each one is, meters. */
const SCALLOPS_PER_TURN = 52;
const SCALLOP_HEIGHT = 0.012;
/** Opacity of a thread and of a solid motif. */
const THREAD_OPACITY = 0.75;
const MOTIF_OPACITY = 0.96;

/** Height of the soft edge where a lace trim meets the solid fabric above it, meters. */
const TRIM_EDGE = 0.002;

/**
 * Builds the lace opacity node. With `trim` (meters), only a band that tall at the hem is lace and
 * the rest is solid: satin with a lace trim.
 */
export function laceOpacity(trim?: number) {
  const around = attribute('around', 'vec2');
  // 0..1 once around the garment by arc length (so motifs keep their size on the flat sides of an
  // elliptical hem), turns up from the hem for the grids, and meters up for the hem's edge.
  // In the body's turns: less around a sleeve (see `GarmentMesh.turnScale`).
  const turnScale = attribute('turnScale', 'float');
  const turn = atan(around.y, around.x)
    .div(2 * Math.PI)
    .add(0.5)
    .mul(turnScale);
  const up = attribute('fromHem', 'float');
  const upTurns = attribute('upTurns', 'float');
  // How much `turn` changes across a pixel. Not fwidth(turn): turn wraps from 1 to 0 at one side,
  // and the derivative across that wrap would draw a seam. `around` is a point on the unit circle,
  // so the length of its change is the angle swept, and it never jumps.
  const turnPerPixel = length(fwidth(around))
    .div(2 * Math.PI)
    .mul(turnScale);

  // 1. Tulle: distance to the nearest thread in three directions 60 degrees apart.
  const net = vec2(turn, upTurns).mul(NET_PER_TURN);
  const lineDistance = (coordinate: Node<'float'>) => abs(fract(coordinate.add(0.5)).sub(0.5));
  const a = net.y;
  const b = net.x.mul(0.866).add(net.y.mul(0.5));
  const c = net.x.mul(0.866).sub(net.y.mul(0.5));
  const nearest = min(min(lineDistance(a), lineDistance(b)), lineDistance(c));
  // Antialiasing width in cell units: fwidth(a) + fwidth(b), with b's wrapped part taken from
  // turnPerPixel instead of a derivative.
  const upPerPixel = fwidth(a);
  const aa = upPerPixel
    .mul(1.5)
    .add(turnPerPixel.mul(NET_PER_TURN * 0.866))
    .mul(0.5);
  const sharpThread = float(1).sub(
    smoothstep(float(NET_THREAD).sub(aa), float(NET_THREAD).add(aa), nearest),
  );
  // Coverage of a cell by threads, used when cells shrink below a couple of pixels.
  const averageThread = float(Math.min(1, NET_THREAD * 2 * 3 * 0.8));
  const tulle = mix(sharpThread, averageThread, smoothstep(0.2, 0.6, aa)).mul(THREAD_OPACITY);

  // 2. Flowers on a staggered grid, and a small leaf halfway between neighbours.
  const motifGrid = vec2(turn, upTurns).mul(MOTIFS_PER_TURN);
  const stagger = mod(floor(motifGrid.y), 2).mul(0.5);
  const cell = fract(vec2(motifGrid.x.add(stagger), motifGrid.y)).sub(0.5);
  const r = length(cell).mul(2);
  const angle = atan(cell.y, cell.x);
  const petalEdge = cos(angle.mul(5)).mul(0.18).add(0.62);
  const petals = float(1).sub(smoothstep(petalEdge.sub(0.04), petalEdge, r));
  const eye = smoothstep(0.1, 0.14, r);
  const leafCell = fract(vec2(motifGrid.x.add(stagger).add(0.5), motifGrid.y.add(0.5))).sub(0.5);
  const leaf = float(1).sub(smoothstep(0.1, 0.13, length(leafCell.mul(vec2(1, 1.8)))));
  const motif = max(petals.mul(eye), leaf).mul(MOTIF_OPACITY);

  // 3. Scalloped hem: arcs hanging from the hem line; below the arc there is no fabric.
  const scallop = fract(turn.mul(SCALLOPS_PER_TURN)).sub(0.5).mul(2); // -1..1 across one arc
  const arcBottom = float(SCALLOP_HEIGHT).mul(
    float(1).sub(sqrt(max(float(0), float(1).sub(scallop.mul(scallop))))),
  );
  const keep = smoothstep(arcBottom, arcBottom.add(0.0015), up);

  const lace = max(tulle, motif);
  if (trim === undefined) return lace.mul(keep);
  // Above the band the fabric is solid.
  const solid = smoothstep(trim - TRIM_EDGE, trim, up);
  return max(lace, solid).mul(keep);
}
