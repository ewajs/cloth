import type { Vec3 } from '../engines/types';

/**
 * How high `capsules` (whose ends are at different x) reach over `x` in the plane from side to side,
 * meters: what a strap or a shoulder seam there rests on. -Infinity where none is under it.
 */
export function heightOver(
  capsules: readonly { readonly a: Vec3; readonly b: Vec3; readonly radius: number }[],
  x: number,
): number {
  return Math.max(
    ...capsules.map(({ a, b, radius }) => {
      // The highest point over x of the disc of this radius sliding along the capsule's line.
      const slope = (b[1] - a[1]) / (b[0] - a[0]);
      const highest = x + (radius * slope) / Math.hypot(1, slope);
      const t = Math.min(1, Math.max(0, (highest - a[0]) / (b[0] - a[0])));
      const [cx, cy, cz] = a.map((v, k) => v + (b[k] - v) * t);
      const rise2 = radius * radius - (x - cx) ** 2 - cz * cz;
      return rise2 < 0 ? -Infinity : cy + Math.sqrt(rise2);
    }),
  );
}
