import { describe, expect, it } from 'vitest';
import { ClothPresets, createWorld } from 'nedo-web-sim';
import { localNedoWeights } from '../../test/nedoPackage';
import { buildSlip } from './slip';

/**
 * Smoke test on NeDO's CPU reference backend: the slip hangs from its pinned straps, falls a
 * little under gravity and stays finite. Slow-ish (the CPU backend runs the GNN on the CPU), so it
 * uses a coarse slip and few steps.
 */
describe('slip on NeDO (cpu-ref)', () => {
  it('hangs from the pins without blowing up', async () => {
    const world = await createWorld({ backend: 'cpu-ref', weights: await localNedoWeights() });
    const anchor = [0, 1.7, 0] as const;
    const mesh = buildSlip(anchor, {
      length: 0.6,
      topHalfWidth: 0.2,
      hemHalfWidth: 0.28,
      topHalfDepth: 0.055,
      hemHalfDepth: 0.07,
      strapOffsetX: 0.115,
      strapHeight: 0.15,
      columns: 16,
      rows: 8,
      strapSegments: 4,
    });
    const body = world.addCloth({
      positions: mesh.positions,
      triangles: mesh.triangles,
      pinnedVertices: mesh.pinned,
      material: ClothPresets.silk,
    });
    world.step(10);
    const pos = await body.readPositions();
    world.dispose();

    expect(pos.every(Number.isFinite)).toBe(true);
    for (const i of mesh.pinned) {
      expect(pos[i * 3 + 1]).toBeCloseTo(mesh.positions[i * 3 + 1], 3);
    }
    // The hem should have started to fall.
    let restMin = Infinity;
    let simMin = Infinity;
    for (let i = 1; i < pos.length; i += 3) {
      restMin = Math.min(restMin, mesh.positions[i]);
      simMin = Math.min(simMin, pos[i]);
    }
    expect(simMin).toBeLessThan(restMin);
  }, 60_000);
});
