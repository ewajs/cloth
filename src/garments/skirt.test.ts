import { validateClothMesh } from 'nedo-web-sim';
import { describe, expect, it } from 'vitest';
import { pantsFrame } from '../scene/dressForm';
import { crossingEdges } from '../../test/selfIntersection';
import { deepestPenetration } from '../../test/geometry';
import type { Body } from './body';
import { SIZES } from './sizes';
import { buildSkirt, DEFAULT_SKIRT, refineSkirt } from './skirt';

const skirt = (girth: number, body?: Body) => {
  const frame = pantsFrame(girth, body);
  return { frame, mesh: buildSkirt(frame) };
};

type Mesh = ReturnType<typeof skirt>['mesh'];

/** Each edge as `[a, b, uses]`, once. */
function edges(mesh: Mesh): [number, number, number][] {
  const uses = new Map<string, number>();
  const t = mesh.triangles;
  for (let f = 0; f < t.length; f += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [t[f + k], t[f + ((k + 1) % 3)]];
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  return [...uses].map(([key, count]) => [...key.split(' ').map(Number), count] as never);
}

const distance = (values: Float32Array, size: number, a: number, b: number) =>
  Math.hypot(
    ...Array.from({ length: size }, (_, k) => values[a * size + k] - values[b * size + k]),
  );

describe('the skirt', () => {
  it.each(SIZES)('is a valid manifold, open only at the waist and the hem, in $label', (size) => {
    const { mesh } = skirt(size.girth);
    expect(validateClothMesh(mesh.positions, mesh.triangles).issues).toEqual([]);
    const all = edges(mesh);
    expect(Math.max(...all.map(([, , uses]) => uses))).toBe(2);
    // The waist's 56 columns and the hem's 112.
    expect(all.filter(([, , uses]) => uses === 1).length).toBe(3 * DEFAULT_SKIRT.columns);
  });

  it.each(SIZES)('winds every triangle the same way, facing out and up, in $label', (size) => {
    const { mesh } = skirt(size.girth);
    const t = mesh.triangles;
    const directed = new Set<string>();
    for (let f = 0; f < t.length; f += 3) {
      const ids = [t[f], t[f + 1], t[f + 2]];
      ids.forEach((a, k) => {
        const key = `${a} ${ids[(k + 1) % 3]}`;
        expect(directed.has(key), `edge ${key} twice in one direction`).toBe(false);
        directed.add(key);
      });
      const [a, b, c] = ids.map((i) => mesh.positions.subarray(3 * i, 3 * i + 3));
      const u = [0, 1, 2].map((k) => b[k] - a[k]);
      const v = [0, 1, 2].map((k) => c[k] - a[k]);
      const [nx, nz] = [u[1] * v[2] - u[2] * v[1], u[0] * v[1] - u[1] * v[0]];
      expect(nx * (a[0] + b[0] + c[0]) + nz * (a[2] + b[2] + c[2])).toBeGreaterThan(0);
    }
  });

  it.each(SIZES)('starts with nothing crossed, and clear of the form, in $label', (size) => {
    const { mesh, frame } = skirt(size.girth);
    expect(crossingEdges(mesh.positions, mesh.triangles)).toBe(0);
    const grown = frame.colliders.map((c) => ({ ...c, radius: c.radius + 0.003 }));
    expect(deepestPenetration(mesh.positions, grown)).toBe(0);
  });

  it('starts clear of a try-on body too', () => {
    const { mesh, frame } = skirt(SIZES[4].girth, { bust: 100, waist: 80, hips: 112 });
    const grown = frame.colliders.map((c) => ({ ...c, radius: c.radius + 0.003 }));
    expect(deepestPenetration(mesh.positions, grown)).toBe(0);
    expect(crossingEdges(mesh.positions, mesh.triangles)).toBe(0);
  });

  it.each(SIZES)(
    'keeps its edges and vertex count within what the engines need, in $label',
    (s) => {
      const { mesh } = skirt(s.girth);
      const lengths = edges(mesh).map(([a, b]) => distance(mesh.positions, 3, a, b));
      // Longer than the contact thickness (3 mm) with room to fold, short enough to fold softly.
      expect(Math.min(...lengths)).toBeGreaterThan(0.009);
      expect(Math.max(...lengths)).toBeLessThan(0.052);
      const count = mesh.positions.length / 3;
      expect(count).toBeGreaterThan(1900);
      expect(count).toBeLessThan(2700);
    },
  );

  it('is valid on a finer mesh too', () => {
    const mesh = buildSkirt(pantsFrame(1), refineSkirt(DEFAULT_SKIRT, 1.35));
    expect(validateClothMesh(mesh.positions, mesh.triangles).issues).toEqual([]);
    expect(crossingEdges(mesh.positions, mesh.triangles)).toBe(0);
    expect(mesh.positions.length / 3).toBeGreaterThan(4000);
  });

  it('is cut from nearly a full circle: the hem grows with the length', () => {
    const { mesh } = skirt(1);
    const ring = (up: number) =>
      edges(mesh)
        .filter(([a, b]) => [a, b].every((i) => Math.abs(mesh.fromHem[i] - up) < 1e-6))
        .reduce((sum, [a, b]) => sum + distance(mesh.positions, 3, a, b), 0);
    const { fullness, length } = DEFAULT_SKIRT;
    const flare = (ring(0) - ring(length)) / (2 * Math.PI * length);
    expect(flare).toBeGreaterThan(fullness - 0.05);
    expect(flare).toBeLessThan(fullness + 0.05);
  });

  it('is held by its whole waistband, at the waist, stiffer to bend', () => {
    const { mesh, frame } = skirt(1);
    expect(mesh.pinned.length).toBe(3 * DEFAULT_SKIRT.columns);
    const pinned = new Set(mesh.pinned);
    mesh.stiffness!.forEach((s, i) =>
      expect(s).toBe(pinned.has(i) ? DEFAULT_SKIRT.bandStiffness : 1),
    );
    const top = Math.max(...Array.from(mesh.pinned, (i) => mesh.positions[3 * i + 1]));
    expect(top).toBeCloseTo(frame.waistY - DEFAULT_SKIRT.rise, 3);
  });

  it('grows with the size', () => {
    const waists = SIZES.map(({ girth }) => {
      const { mesh } = skirt(girth);
      return Math.max(...Array.from(mesh.pinned, (i) => mesh.positions[3 * i]));
    });
    for (let k = 1; k < waists.length; k++) expect(waists[k]).toBeGreaterThan(waists[k - 1]);
  });

  it('lays prints on the flat cut at their true size, with no seam', () => {
    const { mesh } = skirt(1);
    expect(mesh.cut!.length).toBe((mesh.positions.length / 3) * 2);
    // Edges about as long on the print as on the fabric: no stretch, and no jump anywhere. (The cut
    // lays a round waist where the band is a rounded square, so a few edges there differ more.)
    const ratios = edges(mesh).map(
      ([a, b]) => distance(mesh.cut!, 2, a, b) / distance(mesh.positions, 3, a, b),
    );
    expect(Math.min(...ratios)).toBeGreaterThan(0.6);
    expect(Math.max(...ratios)).toBeLessThan(1.4);
    const close = ratios.filter((r) => r > 0.85 && r < 1.15);
    expect(close.length / ratios.length).toBeGreaterThan(0.9);
  });
});
