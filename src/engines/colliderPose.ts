import type { ColliderSpec, Vec3 } from './types';

/** A rotation as a unit quaternion (x, y, z, w). */
export type Quat = readonly [number, number, number, number];

/** Where a collider's body goes: its center, and the unit direction its capsule runs along. */
export function colliderPose(spec: ColliderSpec): { center: Vec3; direction: Vec3 } {
  switch (spec.type) {
    case 'plane':
      return { center: [0, 0, 0], direction: [0, 1, 0] }; // the shape itself holds the plane
    case 'sphere':
      return { center: spec.center, direction: [0, 1, 0] };
    case 'capsule': {
      const [a, b] = [spec.a, spec.b];
      const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = Math.hypot(...d);
      return {
        center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
        direction: len > 0 ? [d[0] / len, d[1] / len, d[2] / len] : [0, 1, 0],
      };
    }
  }
}

/** Shortest rotation (x, y, z, w) taking the unit vector `from` onto the unit vector `to`. */
export function rotationBetween(from: Vec3, to: Vec3): Quat {
  const w = 1 + from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
  if (w < 1e-6) {
    // Opposite: half a turn about any axis square to `from`.
    const axis: Vec3 = Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const x = from[1] * axis[2] - from[2] * axis[1];
    const y = from[2] * axis[0] - from[0] * axis[2];
    const z = from[0] * axis[1] - from[1] * axis[0];
    const n = Math.hypot(x, y, z);
    return [x / n, y / n, z / n, 0];
  }
  // q = (cross(from, to), 1 + dot(from, to)), normalized.
  const x = from[1] * to[2] - from[2] * to[1];
  const y = from[2] * to[0] - from[0] * to[2];
  const z = from[0] * to[1] - from[1] * to[0];
  const n = Math.hypot(x, y, z, w);
  return [x / n, y / n, z / n, w / n];
}

/** The rotation `b` followed by `a` (x, y, z, w), normalized so many of them don't drift. */
export function multiply(a: Quat, b: Quat): Quat {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1];
  const y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
  const z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3];
  const w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
  const n = Math.hypot(x, y, z, w);
  return [x / n, y / n, z / n, w / n];
}
