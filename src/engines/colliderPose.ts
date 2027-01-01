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

/** A capsule's spec. */
export type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

/**
 * The point `capsule` carries on its surface (`ColliderSpec`'s `mark`), or the one it starts with:
 * beside `a`, level with it, so where a form twists along its height the two turn alike.
 */
export function markOf(capsule: Capsule): Vec3 {
  if (capsule.mark) return capsule.mark;
  const { a, radius } = capsule;
  const [x, , z] = colliderPose(capsule).direction;
  const level = Math.hypot(x, z);
  return level < 1e-6
    ? [a[0] + radius, a[1], a[2]]
    : [a[0] - (z / level) * radius, a[1], a[2] + (x / level) * radius];
}

/**
 * How far a capsule turned about its own axis on its way from `from` to `to`, radians,
 * right-handed about `a` to `b`: what is left of its turn after the smallest rotation that takes its
 * axis from the old direction to the new one. Within half a turn, so call it every frame and add up.
 */
export function twistBetween(from: Capsule, to: Capsule): number {
  const axis = colliderPose(to).direction;
  const swing = rotationBetween(colliderPose(from).direction, axis);
  const before = rotate(swing, minus(markOf(from), from.a));
  const after = minus(markOf(to), to.a);
  // The angle between them seen along the axis: what they have along it drops out.
  const square = (v: Vec3) => dot(v, axis);
  return Math.atan2(
    dot(cross(before, after), axis),
    dot(before, after) - square(before) * square(after),
  );
}

/** `v` turned by the unit quaternion `q`. */
function rotate(q: Quat, v: Vec3): Vec3 {
  const axis: Vec3 = [q[0], q[1], q[2]];
  const t = cross(axis, v);
  const u = cross(axis, t);
  return [
    v[0] + 2 * (q[3] * t[0] + u[0]),
    v[1] + 2 * (q[3] * t[1] + u[1]),
    v[2] + 2 * (q[3] * t[2] + u[2]),
  ];
}

function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
