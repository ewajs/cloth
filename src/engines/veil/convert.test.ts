import { describe, expect, it } from 'vitest';
import {
  bendComplianceFloor,
  cornerUvs,
  medianEdgeLength,
  restBendingMask,
  toVeilCollider,
} from './convert';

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

describe('a capsule that turned about its own axis', () => {
  it('tells Veil how far', () => {
    const capsule = { type: 'capsule', a: [0, 1, 0], b: [0, 2, 0], radius: 0.1 } as const;
    expect(toVeilCollider(capsule, 0.5, 7)).toMatchObject({ spin: 7, friction: 0.5 });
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

describe('the bending floor', () => {
  it('is 1 / (density g h³): about 7e4 for satin on 2.5 cm edges', () => {
    expect(bendComplianceFloor(0.09, 0.025)).toBeCloseTo(1 / (0.09 * 9.81 * 0.025 ** 3), 6);
    expect(bendComplianceFloor(0.09, 0.025)).toBeGreaterThan(7e4);
    expect(bendComplianceFloor(0.09, 0.025)).toBeLessThan(7.5e4);
  });

  it('leaves a stiffer fabric as it is and softens no fabric', () => {
    const floor = bendComplianceFloor(0.2, 0.025);
    expect(Math.min(1 / 5e-5, floor)).toBe(1 / 5e-5); // denim, already stiffer
    expect(Math.min(1 / 1e-6, bendComplianceFloor(0.09, 0.025))).toBeLessThan(1 / 1e-6); // satin
  });

  it("takes the median edge, so a few long or short edges don't move it", () => {
    // Two triangles: edges of 1, 1, 1, 1 and a diagonal of √2.
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
    expect(medianEdgeLength(positions, new Uint32Array([0, 1, 2, 0, 2, 3]))).toBe(1);
  });
});
