import { attribute, floor, hash, step, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Size of a dissolve cell on the fabric, meters (a few threads across). */
const CELL_SIZE = 0.006;

/** A garment's dissolve: the opacity mask to fold into its material, and the uniform driving it. */
export interface Dissolve {
  /** 1 where the fabric shows, 0 where it is dissolved; multiply it into the material's opacity. */
  readonly mask: Node<'float'>;
  /** 0: fully dissolved, 1: fully there. */
  readonly fade: { value: number };
}

/**
 * How a garment appears and disappears when engines switch or it is rebuilt: small cells of the
 * fabric show up in a random order that is fixed on the cloth (it hashes each cell of the rest
 * position), as if it were being woven in.
 *
 * It is an alpha-tested mask, never blending, so it costs one hash per pixel and no pipeline change:
 * fading only moves a uniform, and at `fade = 1` every cell passes.
 */
export function createDissolve(): Dissolve {
  const fade = uniform(1);
  const rest = attribute('rest', 'vec3');
  const cell = floor(rest.div(CELL_SIZE));
  // A different prime per axis, so cells along x, y and z do not share hashes.
  const order = hash(cell.x.add(cell.y.mul(1553)).add(cell.z.mul(30113)));
  // Visible once fade passes this cell's place in the order; `fade = 1` keeps every cell.
  const mask = step(order, fade.mul(1.0001));
  return { mask, fade };
}
