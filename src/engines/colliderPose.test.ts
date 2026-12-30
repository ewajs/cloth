import { describe, expect, it } from 'vitest';
import { colliderPose, multiply, rotationBetween, type Quat } from './colliderPose';
import type { Vec3 } from './types';

function rotate(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  // v + 2w(q × v) + 2 q × (q × v)
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ];
}

function expectClose(a: Vec3, b: Vec3): void {
  for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 6);
}

describe('colliderPose', () => {
  it("gives a capsule's midpoint and unit direction", () => {
    const pose = colliderPose({ type: 'capsule', a: [1, 0, 0], b: [1, 0, 4], radius: 0.1 });
    expect(pose.center).toEqual([1, 0, 2]);
    expect(pose.direction).toEqual([0, 0, 1]);
  });

  it('gives a capsule with no length the +Y direction', () => {
    const pose = colliderPose({ type: 'capsule', a: [1, 2, 3], b: [1, 2, 3], radius: 0.1 });
    expect(pose.direction).toEqual([0, 1, 0]);
  });

  it("gives a sphere's center", () => {
    expect(colliderPose({ type: 'sphere', center: [1, 2, 3], radius: 1 }).center).toEqual([
      1, 2, 3,
    ]);
  });
});

describe('rotationBetween', () => {
  it('takes one direction onto the other', () => {
    const from: Vec3 = [0, 1, 0];
    const to: Vec3 = [0.6, 0, 0.8];
    expectClose(rotate(rotationBetween(from, to), from), to);
  });

  it('is the identity between equal directions', () => {
    expect(rotationBetween([1, 0, 0], [1, 0, 0])).toEqual([0, 0, 0, 1]);
  });

  it('turns half way round between opposite directions', () => {
    expectClose(rotate(rotationBetween([1, 0, 0], [-1, 0, 0]), [1, 0, 0]), [-1, 0, 0]);
    expectClose(rotate(rotationBetween([0, 1, 0], [0, -1, 0]), [0, 1, 0]), [0, -1, 0]);
  });
});

describe('multiply', () => {
  it('applies the second rotation first', () => {
    const quarterY = rotationBetween([1, 0, 0], [0, 0, -1]);
    const quarterZ = rotationBetween([1, 0, 0], [0, 1, 0]);
    // x → (about Z) y → (about Y) y
    expectClose(rotate(multiply(quarterY, quarterZ), [1, 0, 0]), [0, 1, 0]);
  });

  it('follows a horizontal capsule all the way round in small steps, about the vertical only', () => {
    // A capsule along X turned about Y in 5-degree steps, past where it points the other way.
    let direction: Vec3 = [1, 0, 0];
    let rotation: Quat = [0, 0, 0, 1];
    for (let degrees = 5; degrees <= 270; degrees += 5) {
      const angle = (degrees * Math.PI) / 180;
      const next: Vec3 = [Math.cos(angle), 0, -Math.sin(angle)];
      rotation = multiply(rotationBetween(direction, next), rotation);
      direction = next;
    }
    expectClose(rotate(rotation, [1, 0, 0]), [0, 0, 1]);
    // No tilt crept in: what pointed up still does.
    expectClose(rotate(rotation, [0, 1, 0]), [0, 1, 0]);
  });
});
