import { describe, expect, it } from 'vitest';
import { pickVertex } from './pick';

describe('pickVertex', () => {
  // Three vertices on the z axis line of sight, one off to the side.
  const positions = new Float32Array([
    0,
    0,
    -2, // 0: far
    0.01,
    0,
    -1, // 1: near, slightly off axis
    0.5,
    0,
    -0.5, // 2: off the ray
    0,
    0,
    1, // 3: behind the camera
  ]);

  it('picks the nearest vertex within the radius', () => {
    expect(pickVertex(positions, [0, 0, 0], [0, 0, -1], 0.05)).toEqual({ vertex: 1, depth: 1 });
  });

  it('ignores vertices outside the radius', () => {
    expect(pickVertex(positions, [0, 0, 0], [0, 0, -1], 0.005)?.vertex).toBe(0);
  });

  it('ignores vertices behind the origin and accepts unnormalized directions', () => {
    // Looking along +z from z = 2: vertex 3 (z = 1) is behind.
    expect(pickVertex(positions, [0, 0, 2], [0, 0, 5], 0.05)).toBeNull();
    expect(pickVertex(positions, [0, 0, 0], [0, 0, -10], 0.05)?.vertex).toBe(1);
  });
});
