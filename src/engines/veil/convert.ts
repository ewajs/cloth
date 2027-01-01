import type { ColliderSpec as VeilCollider } from '@ewajs/veil';
import type { ColliderSpec } from '../types';

/**
 * Our collider in Veil's terms. A plane's `offset` along its normal becomes a point on it. `spin` is
 * how far a capsule has turned about its own axis so far, radians (see Veil's `ColliderSpec`).
 */
export function toVeilCollider(spec: ColliderSpec, friction?: number, spin?: number): VeilCollider {
  const base = friction === undefined ? {} : { friction };
  switch (spec.type) {
    case 'plane': {
      const [x, y, z] = spec.normal;
      const k = spec.offset;
      return { kind: 'plane', point: [x * k, y * k, z * k], normal: spec.normal, ...base };
    }
    case 'sphere':
      return { kind: 'sphere', center: spec.center, radius: spec.radius, ...base };
    case 'capsule':
      return {
        kind: 'capsule',
        a: spec.a,
        b: spec.b,
        radius: spec.radius,
        ...base,
        ...(spin === undefined ? {} : { spin }),
      };
  }
}

/**
 * Per-corner uvs for Veil, which reads thread directions from them: the garment's per-vertex uvs
 * jump from 1 back to 0 at the back seam, so a triangle that spans the jump gets its low corners
 * moved up by one. Only directions matter to Veil, so the shift is harmless.
 */
export function cornerUvs(uvs: Float32Array, triangles: Uint32Array): Float32Array {
  const out = new Float32Array(triangles.length * 2);
  for (let t = 0; t < triangles.length; t += 3) {
    for (let axis = 0; axis < 2; axis++) {
      const values = [0, 1, 2].map((k) => uvs[2 * triangles[t + k] + axis]);
      // Only u goes around the garment; v runs down it and never wraps.
      const wraps = axis === 0 && Math.max(...values) - Math.min(...values) > 0.5;
      for (let k = 0; k < 3; k++) {
        const v = values[k];
        out[2 * (t + k) + axis] = wraps && v < 0.5 ? v + 1 : v;
      }
    }
  }
  return out;
}

/**
 * Which vertices keep the sewn mesh's bend as their rest shape: the structured parts (stiffness
 * over 1: a collar, cuffs, a placket, a hood's shell). The rest bends back towards flat cloth.
 */
export function restBendingMask(stiffness: Float32Array): Uint8Array {
  return Uint8Array.from(stiffness, (s) => (s > 1 ? 1 : 0));
}

/** Gravity in the bending floor, m/s². */
const GRAVITY = 9.81;

/** The median length of a mesh's edges, m. */
export function medianEdgeLength(positions: Float32Array, triangles: Uint32Array): number {
  const seen = new Set<number>();
  const lengths: number[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = triangles[t + e];
      const b = triangles[t + ((e + 1) % 3)];
      const key = Math.min(a, b) * 1_000_003 + Math.max(a, b);
      if (seen.has(key)) continue;
      seen.add(key);
      lengths.push(
        Math.hypot(
          positions[3 * a] - positions[3 * b],
          positions[3 * a + 1] - positions[3 * b + 1],
          positions[3 * a + 2] - positions[3 * b + 2],
        ),
      );
    }
  }
  lengths.sort((x, y) => x - y);
  return lengths[Math.floor(lengths.length / 2)] ?? 0;
}

/**
 * The softest bending a mesh can show as cloth, as Veil's `bendCompliance` (1 / B, B in N·m):
 * `1 / (density · g · h³)`, with `density` the cloth's areal density (kg/m²) and `h` its median
 * edge length. Cloth softer than that folds in creases narrower than a triangle, which the mesh
 * can only draw as one-triangle creases: crumpled paper where it bunches (the grab lump). From
 * Veil's guide, "The other limit: folds finer than a triangle": B ≥ ρ g h³.
 */
export function bendComplianceFloor(density: number, medianEdge: number): number {
  return 1 / (density * GRAVITY * medianEdge ** 3);
}
