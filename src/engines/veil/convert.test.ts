import { describe, expect, it } from 'vitest';
import { cornerUvs, restBendingMask, toVeilCollider } from './convert';

describe('toVeilCollider', () => {
  it('turns a plane offset along its normal into a point on it', () => {
    expect(toVeilCollider({ type: 'plane', normal: [0, 1, 0], offset: 0.022 }, 0.5)).toEqual({
      kind: 'plane',
      point: [0, 0.022, 0],
      normal: [0, 1, 0],
      friction: 0.5,
    });
  });

  it('keeps a capsule as it is, without friction unless given', () => {
    expect(toVeilCollider({ type: 'capsule', a: [0, 1, 0], b: [0, 2, 0], radius: 0.1 })).toEqual({
      kind: 'capsule',
      a: [0, 1, 0],
      b: [0, 2, 0],
      radius: 0.1,
    });
  });
});

describe('cornerUvs', () => {
  it('gives each triangle corner its vertex uv', () => {
    const uvs = new Float32Array([0.1, 0, 0.2, 0, 0.1, 1]);
    expect([...cornerUvs(uvs, new Uint32Array([0, 1, 2]))]).toEqual([...uvs]);
  });

  it('moves the low corners of a triangle across the back seam up by one', () => {
    const uvs = new Float32Array([0.95, 0, 0, 0, 0.95, 1]);
    const out = cornerUvs(uvs, new Uint32Array([0, 1, 2]));
    expect(out[2]).toBeCloseTo(1);
    expect(out[0]).toBeCloseTo(0.95);
    expect(out[4]).toBeCloseTo(0.95);
  });
});

describe('restBendingMask', () => {
  it('marks the structured parts (stiffness over 1) to keep their sewn bend', () => {
    expect([...restBendingMask(new Float32Array([1, 4, 1.5, 0.8]))]).toEqual([0, 1, 1, 0]);
  });
});
