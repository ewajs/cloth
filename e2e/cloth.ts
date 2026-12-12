import type { Page } from '@playwright/test';
import type { ColliderSpec } from '../src/engines/types';

/** What browser tests read from the `?debug` API (`window.cloth`) in one go. */
export interface ClothReading {
  readonly engineId: string | null;
  readonly positions: number[] | null;
  readonly rest: number[] | null;
  readonly triangles: number[] | null;
  readonly colliders: readonly ColliderSpec[];
}

/** Reads the cloth's latest positions, rest shape and colliders from `window.cloth`. */
export function readCloth(page: Page): Promise<ClothReading> {
  return page.evaluate(() => {
    const api = window.cloth!;
    return {
      engineId: api.engineId(),
      positions: api.positions(),
      rest: api.restPositions(),
      triangles: api.triangles(),
      colliders: api.colliders(),
    };
  });
}

type Vec = readonly [number, number, number];

const at = (p: readonly number[], i: number): Vec => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];

/** Distance from point `p` to segment `a`-`b`. */
function segmentDistance(p: Vec, a: Vec, b: Vec): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t =
    len2 === 0
      ? 0
      : Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
  return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]);
}

/** How deep (meters) the deepest vertex sits inside any capsule or sphere collider; 0 if none. */
export function maxPenetration(
  positions: readonly number[],
  colliders: readonly ColliderSpec[],
): number {
  let deepest = 0;
  for (let i = 0; i < positions.length / 3; i++) {
    const p = at(positions, i);
    for (const c of colliders) {
      let depth = 0;
      if (c.type === 'capsule') depth = c.radius - segmentDistance(p, c.a, c.b);
      else if (c.type === 'sphere') depth = c.radius - segmentDistance(p, c.center, c.center);
      else depth = c.offset - (c.normal[0] * p[0] + c.normal[1] * p[1] + c.normal[2] * p[2]);
      deepest = Math.max(deepest, depth);
    }
  }
  return deepest;
}

/** Edge length now over edge length at rest: the mean and the worst over every triangle edge. */
export function stretch(
  positions: readonly number[],
  rest: readonly number[],
  triangles: readonly number[],
): { mean: number; max: number } {
  let sum = 0;
  let max = 0;
  let count = 0;
  const len = (p: readonly number[], i: number, j: number) => {
    const a = at(p, i);
    const b = at(p, j);
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  for (let t = 0; t < triangles.length; t += 3) {
    for (const [i, j] of [
      [triangles[t], triangles[t + 1]],
      [triangles[t + 1], triangles[t + 2]],
      [triangles[t + 2], triangles[t]],
    ]) {
      const ratio = len(positions, i, j) / len(rest, i, j);
      sum += ratio;
      max = Math.max(max, ratio);
      count++;
    }
  }
  return { mean: sum / count, max };
}
