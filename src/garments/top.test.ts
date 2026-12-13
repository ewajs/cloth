import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { deepestPenetration } from '../../test/geometry';
import { createDisplays } from '../scene/displays';
import { SHOULDER_Y } from '../scene/dressForm';
import { SIZES } from './sizes';

/** The tee's vertex budget: detailed enough to fold, cheap enough for NeDO on a phone. */
const MIN_VERTICES = 1400;
const MAX_VERTICES = 2200;

/** The tee as the dress form with arms builds it, and that form's colliders. */
function teeOn(girth: number) {
  const form = createDisplays(girth, undefined, true).find((d) => d.id === 'form')!;
  return { tee: form.buildGarment('tee', undefined as never), colliders: form.colliders };
}

describe('the tee', () => {
  it.each(SIZES)('is one welded manifold mesh in size $label', ({ girth }) => {
    const { tee } = teeOn(girth);
    expect(validateClothMesh(tee.positions, tee.triangles).issues).toEqual([]);
    // Every edge is shared by one triangle (a hem, neckline or sleeve edge) or two.
    const uses = new Map<string, number>();
    for (let t = 0; t < tee.triangles.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [tee.triangles[t + k], tee.triangles[t + ((k + 1) % 3)]];
        const key = a < b ? `${a} ${b}` : `${b} ${a}`;
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }
    expect(Math.max(...uses.values())).toBe(2);
  });

  it.each(SIZES)('starts clear of the form and its arms in size $label', ({ girth }) => {
    const { tee, colliders } = teeOn(girth);
    const capsules = colliders.flatMap((c) =>
      c.type === 'capsule' ? [{ ...c, radius: c.radius + 0.003 }] : [],
    );
    expect(deepestPenetration(tee.positions, capsules)).toBe(0);
  });

  it('keeps about as many vertices as the nightgown, in every size', () => {
    for (const { girth } of SIZES) {
      const count = teeOn(girth).tee.positions.length / 3;
      expect(count).toBeGreaterThan(MIN_VERTICES);
      expect(count).toBeLessThan(MAX_VERTICES);
    }
  });

  it('hangs from both shoulders', () => {
    const { tee } = teeOn(1);
    const xs = Array.from(tee.pinned, (i) => tee.positions[i * 3]);
    expect(xs.filter((x) => x > 0).length).toBeGreaterThan(1);
    expect(xs.filter((x) => x < 0).length).toBe(xs.filter((x) => x > 0).length);
    for (const i of tee.pinned) expect(tee.positions[i * 3 + 1]).toBeGreaterThan(SHOULDER_Y);
  });

  it('gives every vertex its print attributes, at the body scale on the sleeves', () => {
    const { tee } = teeOn(1);
    const count = tee.positions.length / 3;
    expect(tee.around.length).toBe(count * 2);
    expect(tee.upTurns.length).toBe(count);
    expect(tee.turnScale.length).toBe(count);
    const scales = Array.from(tee.turnScale);
    // Sleeves are about a third of the body's circumference.
    expect(Math.min(...scales)).toBeGreaterThan(0.25);
    expect(Math.min(...scales)).toBeLessThan(0.6);
    expect(Math.max(...scales)).toBe(1);
    expect(Math.min(...Array.from(tee.upTurns))).toBeGreaterThanOrEqual(0);
  });
});
