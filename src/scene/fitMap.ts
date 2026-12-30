import type { Node } from 'three/webgpu';
import {
  clamp,
  color,
  dot,
  float,
  length,
  max,
  min,
  mix,
  positionLocal,
  smoothstep,
  vec3,
} from 'three/tsl';
import type { ColliderSpec } from '../engines/types';

/**
 * The fit map: the garment colored by how far each point of the cloth is from the body under it,
 * like the fit maps of garment design tools. Snug where it rests on the form (the straps on the
 * shoulders, the bust, the hips), fitted a little off it, and pale where it hangs free.
 *
 * Colors match `--fit-snug`, `--fit-fitted` and `--fit-loose` in tokens.css (the panel's legend).
 */
export const FIT_COLORS = { snug: 0xc4455f, fitted: 0xf0b27e, loose: 0xe6ecf1 } as const;

/**
 * Gaps between the cloth and the body, meters. Engines keep the cloth a few millimeters off a
 * collider (its thickness), so up to `SNUG` it is resting on the body; from `FITTED` on it is close
 * but free, and from `LOOSE` on it hangs away.
 */
const SNUG = 0.008;
const FITTED = 0.025;
const LOOSE = 0.07;

/** Farther than any garment hangs from its display, meters (the gap when nothing is near). */
const FAR = 10;

/**
 * The fit map's color node for a garment simulated around `colliders` (the display's, in the
 * garment's own space). The gap is measured per vertex, where the engines write the cloth, and
 * interpolated across each triangle. Planes (the floor) and the stand are left out: only the body
 * counts.
 */
export function fitColor(colliders: readonly ColliderSpec[]) {
  const p = positionLocal;
  let gap: Node<'float'> = float(FAR);
  for (const c of colliders.filter(isBody)) {
    if (c.type === 'sphere') {
      gap = min(gap, length(p.sub(vec3(...c.center))).sub(c.radius));
    } else if (c.type === 'capsule') {
      const a = vec3(...c.a);
      const axis: [number, number, number] = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
      const ba = vec3(...axis);
      const lengthSq = Math.max(axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2, 1e-9);
      const pa = p.sub(a);
      const along = clamp(dot(pa, ba).div(lengthSq), 0, 1);
      gap = min(gap, length(pa.sub(ba.mul(along))).sub(c.radius));
    }
  }
  const atVertex = max(gap, 0).toVarying('fitGap');
  const fitted = mix(
    color(FIT_COLORS.snug),
    color(FIT_COLORS.fitted),
    smoothstep(SNUG, FITTED, atVertex),
  );
  return mix(fitted, color(FIT_COLORS.loose), smoothstep(FITTED, LOOSE, atVertex));
}

/** Whether `collider` is part of a body: not the floor or a base (planes), nor a form's stand. */
export function isBody(collider: ColliderSpec): boolean {
  return collider.type !== 'plane' && !(collider.type === 'capsule' && collider.stand);
}

/** Whether `colliders` has a body to measure the fit against (the hanger has none). */
export function hasBody(colliders: readonly ColliderSpec[]): boolean {
  return colliders.some(isBody);
}
