import type { Vec3 } from '../src/engines/types';

/** Distance from point p to the segment a-b. */
export function distanceToSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t =
    len2 === 0
      ? 0
      : Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
  return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]);
}

/** How deep the deepest vertex sits inside any of the capsules (0 if none is inside). */
export function deepestPenetration(
  positions: Float32Array,
  capsules: readonly { a: Vec3; b: Vec3; radius: number }[],
): number {
  let deepest = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const p: Vec3 = [positions[i], positions[i + 1], positions[i + 2]];
    for (const c of capsules)
      deepest = Math.max(deepest, c.radius - distanceToSegment(p, c.a, c.b));
  }
  return deepest;
}
