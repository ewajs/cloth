import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { deepestPenetration } from '../../test/geometry';
import { pantsFrame } from '../scene/dressForm';
import type { Body } from './body';
import { DEFAULT_JEANS, buildPants, gradePants } from './pants';
import { SIZES } from './sizes';

function jeans(girth: number, body?: Body) {
  const frame = pantsFrame(girth, body);
  return { mesh: buildPants(frame, gradePants(DEFAULT_JEANS, girth)), frame };
}

/** How many triangles use each edge, by its two vertices. */
function edgeUses(triangles: Uint32Array): Map<string, number> {
  const uses = new Map<string, number>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[t + k], triangles[t + ((k + 1) % 3)]];
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  return uses;
}

describe('the jeans', () => {
  it.each(SIZES)('are one welded manifold mesh in size $label', ({ girth }) => {
    const { mesh } = jeans(girth);
    expect(validateClothMesh(mesh.positions, mesh.triangles).issues).toEqual([]);
    // Every edge is shared by one triangle (the waist and the two hems) or two (the crotch seam
    // too, where the legs meet).
    const uses = edgeUses(mesh.triangles);
    expect(Math.max(...uses.values())).toBe(2);
    // Open only at the waist and the two hems: three loops of edges used once.
    const open = [...uses].filter(([, count]) => count === 1).map(([key]) => key.split(' '));
    const ends = new Set(open.flat());
    expect(ends.size).toBe(open.length);
    const heights = [...ends].map((i) => mesh.positions[Number(i) * 3 + 1]);
    for (const y of heights) {
      expect(y < 0.12 || y > mesh.pants!.bandTop - 0.02, `an open edge at ${y.toFixed(3)} m`).toBe(
        true,
      );
    }
  });

  it.each(SIZES)('wind every triangle the same way, facing out, in size $label', ({ girth }) => {
    const { mesh } = jeans(girth);
    const directed = new Set<string>();
    const t = mesh.triangles;
    const p = (i: number) => [0, 1, 2].map((k) => mesh.positions[i * 3 + k]);
    let outward = 0;
    for (let f = 0; f < t.length; f += 3) {
      for (let k = 0; k < 3; k++) {
        const key = `${t[f + k]} ${t[f + ((k + 1) % 3)]}`;
        // An edge run twice in the same direction means two neighbors face opposite ways.
        expect(directed.has(key), `edge ${key} twice in one direction`).toBe(false);
        directed.add(key);
      }
      const [a, b, c] = [p(t[f]), p(t[f + 1]), p(t[f + 2])];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const normal = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ];
      const centroid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      // Away from the leg's axis below the crotch, from the middle above it.
      const below = centroid[1] < mesh.pants!.seamY;
      const axisX = below ? Math.sign(centroid[0]) * 0.1 : 0;
      const away = [centroid[0] - axisX, 0, centroid[2]];
      if (normal[0] * away[0] + normal[2] * away[2] > 0) outward++;
    }
    expect(outward / (t.length / 3)).toBeGreaterThan(0.97);
  });

  it.each(SIZES)('have no sliver triangles in size $label', ({ girth }) => {
    const { mesh } = jeans(girth);
    const t = mesh.triangles;
    const p = (i: number) => [0, 1, 2].map((k) => mesh.positions[i * 3 + k]);
    const length = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let worst = 0;
    for (let f = 0; f < t.length; f += 3) {
      const [a, b, c] = [p(t[f]), p(t[f + 1]), p(t[f + 2])];
      const sides = [length(a, b), length(b, c), length(c, a)];
      const s = (sides[0] + sides[1] + sides[2]) / 2;
      const area = Math.sqrt(Math.max(0, s * (s - sides[0]) * (s - sides[1]) * (s - sides[2])));
      // Longest side over the height onto it: 1.15 for an equilateral triangle.
      const longest = Math.max(...sides);
      worst = Math.max(worst, longest / ((2 * area) / longest));
    }
    expect(worst).toBeLessThan(6);
  });

  it.each(SIZES)('keep to the vertex budget in size $label', ({ girth }) => {
    const count = jeans(girth).mesh.positions.length / 3;
    expect(count).toBeGreaterThan(1800);
    expect(count).toBeLessThan(2700);
  });

  it.each(SIZES)('start clear of the legs form in size $label', ({ girth }) => {
    const { mesh, frame } = jeans(girth);
    const grown = frame.colliders.map((c) => ({ ...c, radius: c.radius + 0.003 }));
    expect(deepestPenetration(mesh.positions, grown)).toBe(0);
  });

  it('start clear of a try-on body too', () => {
    const { mesh, frame } = jeans(SIZES[4].girth, { bust: 100, waist: 80, hips: 112 });
    const grown = frame.colliders.map((c) => ({ ...c, radius: c.radius + 0.003 }));
    expect(deepestPenetration(mesh.positions, grown)).toBe(0);
  });

  it('hang from the waistband, pinned all around just below the waist, stiffer to bend', () => {
    const { mesh, frame } = jeans(1);
    expect(mesh.pinned.length).toBe(DEFAULT_JEANS.columns);
    for (const i of mesh.pinned) {
      expect(mesh.positions[i * 3 + 1]).toBeCloseTo(frame.waistY - DEFAULT_JEANS.rise, 3);
      expect(mesh.stiffness![i]).toBe(DEFAULT_JEANS.bandStiffness);
    }
    const xs = Array.from(mesh.pinned, (i) => mesh.positions[i * 3]);
    const zs = Array.from(mesh.pinned, (i) => mesh.positions[i * 3 + 2]);
    expect(Math.min(...xs)).toBeLessThan(-0.1);
    expect(Math.max(...xs)).toBeGreaterThan(0.1);
    expect(Math.min(...zs)).toBeLessThan(-0.05);
    expect(Math.max(...zs)).toBeGreaterThan(0.05);
    // Below the band, the fabric's own stiffness.
    const legs = Array.from(mesh.stiffness!).filter((_, i) => mesh.positions[i * 3 + 1] < 0.9);
    expect(new Set(legs)).toEqual(new Set([1]));
  });

  it('reach from the waist to just above the ankles, with two legs apart', () => {
    const { mesh } = jeans(1);
    const ys = Array.from(mesh.positions).filter((_, i) => i % 3 === 1);
    expect(Math.min(...ys)).toBeCloseTo(DEFAULT_JEANS.hemY, 2);
    // At the knee, two separate tubes: nothing near the middle.
    const knee = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i).filter(
      (i) => Math.abs(mesh.positions[i * 3 + 1] - DEFAULT_JEANS.kneeY) < 0.015,
    );
    expect(Math.min(...knee.map((i) => Math.abs(mesh.positions[i * 3])))).toBeGreaterThan(0.02);
  });

  it('grow with the size', () => {
    const width = (girth: number) => {
      const { mesh } = jeans(girth);
      return Math.max(...Array.from(mesh.positions).filter((_, i) => i % 3 === 0));
    };
    for (let k = 1; k < SIZES.length; k++) {
      expect(width(SIZES[k].girth)).toBeGreaterThan(width(SIZES[k - 1].girth));
    }
  });

  it('give every vertex its print attributes, continuous around from the seat down the legs', () => {
    const { mesh, frame } = jeans(1);
    const count = mesh.positions.length / 3;
    expect(mesh.around.length).toBe(count * 2);
    expect(mesh.upTurns.length).toBe(count);
    // Prints count the seat's turns all the way down (they narrow with the legs, as on gores).
    expect(new Set(mesh.turnScale)).toEqual(new Set([1]));
    expect(Math.min(...Array.from(mesh.upTurns))).toBeGreaterThanOrEqual(0);
    // Around changes little across any triangle (a jump would fade a print to grey there), but
    // between the legs at the middle of the crotch seam, where the two legs meet, and down each
    // inseam, the middle of the leg's inner side, where the print meets itself (see below).
    const turn = (i: number) =>
      Math.atan2(mesh.around[i * 2 + 1], mesh.around[i * 2]) / (2 * Math.PI);
    const inseam = (i: number) => {
      const [x, y, z] = [0, 1, 2].map((k) => mesh.positions[i * 3 + k]);
      const [ax, az] = frame.legAxis(Math.min(y, mesh.pants!.seamY));
      const [dx, dz] = [x - Math.sign(x) * ax, z - az];
      return (
        y < mesh.pants!.seamY + 0.01 && dx * Math.sign(x) < 0 && Math.abs(dz) < -dx * Math.sign(x)
      );
    };
    let worst = 0;
    for (let f = 0; f < mesh.triangles.length; f += 3) {
      const ids = [0, 1, 2].map((k) => mesh.triangles[f + k]);
      const middle = ids.every((i) => Math.abs(mesh.positions[i * 3]) < 0.03);
      if (middle && mesh.positions[ids[0] * 3 + 1] < mesh.pants!.seamY + 0.01) continue;
      if (ids.every(inseam)) continue;
      for (const [a, b] of [
        [ids[0], ids[1]],
        [ids[1], ids[2]],
        [ids[2], ids[0]],
      ]) {
        const d = Math.abs(turn(a) - turn(b));
        worst = Math.max(worst, Math.min(d, 1 - d));
      }
    }
    expect(worst).toBeLessThan(0.08);
  });

  it('space prints evenly around each leg', () => {
    const { mesh, frame } = jeans(1);
    const at = (i: number, k: number) => mesh.positions[i * 3 + k];
    const turn = (i: number) =>
      Math.atan2(mesh.around[i * 2 + 1], mesh.around[i * 2]) / (2 * Math.PI);
    // A ring of the +x leg halfway down: its turns per radian around the leg's axis, edge by edge,
    // but for the jump at the inseam (the largest). Spaced as the seat's, the inner side's took
    // about two and a half times the outer side's.
    const y0 = (mesh.pants!.seamY + mesh.pants!.hemY) / 2;
    const nearest = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)
      .filter((i) => at(i, 0) > 0)
      .sort((a, b) => Math.abs(at(a, 1) - y0) - Math.abs(at(b, 1) - y0))[0];
    const y = at(nearest, 1);
    const [ax, az] = frame.legAxis(y);
    const ring = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)
      .filter((i) => at(i, 0) > 0 && Math.abs(at(i, 1) - y) < 1e-4)
      .map((i) => ({ angle: Math.atan2(at(i, 2) - az, at(i, 0) - ax), turn: turn(i) }))
      .sort((a, b) => a.angle - b.angle);
    expect(ring.length).toBeGreaterThan(16);
    const rates = ring
      .map((p, k) => {
        const q = ring[(k + 1) % ring.length];
        const dAngle = (q.angle - p.angle + 2 * Math.PI) % (2 * Math.PI);
        const dTurn = q.turn - p.turn - Math.round(q.turn - p.turn);
        return Math.abs(dTurn) / dAngle;
      })
      .sort((a, b) => a - b)
      .slice(0, -1);
    expect(rates[rates.length - 1] / rates[0]).toBeLessThan(1.3);
  });
});
