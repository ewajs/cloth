import { validateClothMesh } from 'nedo-web-sim';
import type { Vec3 } from '../engines/types';
import { describe, expect, it } from 'vitest';
import { deepestPenetration } from '../../test/geometry';
import { crossingPairs } from '../../test/selfIntersection';
import { createDisplays } from '../scene/displays';
import { SHOULDER_Y, topFrame } from '../scene/dressForm';
import { flatLayerGap, garmentContactThickness, type GarmentId } from './garments';
import { closestOnSegment, closestOnTriangle, evenArcAngles, length, sub } from './meshBuilder';
import { SIZES } from './sizes';
import { armholeSpan, buildTop, DEFAULT_TEE, FITTED_TEE, type TopParams } from './top';

/**
 * Each top's vertex budget: detailed enough to fold, cheap enough for NeDO on a phone. The hoodie
 * has long sleeves and a hood, so more.
 */
const TOPS = [
  { name: 'tee', garment: 'tee', top: undefined, minVertices: 1400, maxVertices: 2200 },
  { name: 'fitted tee', garment: 'tee', top: FITTED_TEE, minVertices: 1400, maxVertices: 2200 },
  { name: 'hoodie', garment: 'hoodie', top: undefined, minVertices: 2200, maxVertices: 3600 },
  { name: 'shirt', garment: 'shirt', top: undefined, minVertices: 1800, maxVertices: 3200 },
] as const;

/** A top as the dress form with arms builds it (in `top`'s style, if given), and that form's colliders. */
function topOn(garment: GarmentId, girth: number, top?: TopParams) {
  const form = createDisplays(girth, undefined, 'arms').find((d) => d.id === 'form')!;
  return {
    tee: form.buildGarment(garment, undefined as never, { top }),
    colliders: form.colliders,
  };
}

/** A top as the hanger builds it for Jolt (columns spaced evenly), in `top`'s style if given. */
function topOnHanger(garment: GarmentId, top?: TopParams) {
  const hanger = createDisplays(1, undefined, 'arms').find((d) => d.id === 'hanger')!;
  return hanger.buildGarment(garment, undefined as never, { top });
}

describe.each(TOPS)('the $name', ({ garment, top, minVertices, maxVertices }) => {
  const teeOn = (girth: number) => topOn(garment, girth, top);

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

  it.each(SIZES)(
    'starts with its sleeves outside its body, on the form and the hanger, in size $label',
    ({ girth }) => {
      for (const display of createDisplays(girth, undefined, 'arms')) {
        for (const evenEdges of [true, false]) {
          const mesh = display.buildGarment(garment, undefined as never, { top, evenEdges });
          const { parts, positions, triangles } = mesh;
          // The body, the panels and the sleeves: a hood has its own test, below.
          const end =
            parts!.find((p) => p.name === 'hood' || p.name === 'collar')?.start ?? Infinity;
          const crossings = crossingPairs(positions, triangles).filter(({ a, b, t }) =>
            [a, b, ...triangles.subarray(t, t + 3)].every((v) => v < end),
          );
          expect(crossings, `${display.id}, even edges: ${evenEdges}`).toEqual([]);
        }
      }
    },
  );

  it.each(SIZES)('keeps about as many vertices as the nightgown in size $label', ({ girth }) => {
    const count = teeOn(girth).tee.positions.length / 3;
    expect(count).toBeGreaterThan(minVertices);
    expect(count).toBeLessThan(maxVertices);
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
    // Sleeves are a quarter (a hoodie's cuff) to a half of the body's circumference.
    expect(Math.min(...scales)).toBeGreaterThan(0.2);
    expect(Math.min(...scales)).toBeLessThan(0.6);
    expect(Math.max(...scales)).toBe(1);
    expect(Math.min(...Array.from(tee.upTurns))).toBeGreaterThanOrEqual(0);
  });
});

describe.each(TOPS)("the $name's shoulders", ({ garment, top }) => {
  it.each(
    SIZES.flatMap(({ label, girth }) =>
      (['form', 'mannequin'] as const).map((on) => ({ label, girth, on })),
    ),
  )('run in one smooth line, and the neckline around, on the $on in size $label', (at) => {
    const kind = at.on === 'mannequin' ? 'mannequin' : 'arms';
    const display = createDisplays(at.girth, undefined, kind).find((d) => d.id === at.on)!;
    const mesh = display.buildGarment(garment, undefined as never, { top });
    const sleeves = mesh.parts!.find((part) => part.name === 'sleeve')!.start;
    // The panels' top row (their pattern's v is 2 there): the seams lie at z = 0, the necklines off it.
    const row = Array.from({ length: sleeves }, (_, i) => i)
      .filter((i) => Math.abs(mesh.uvs[2 * i + 1] - 2) < 1e-6)
      .map((i) => Array.from(mesh.positions.subarray(3 * i, 3 * i + 3)) as unknown as Vec3);
    const seam = row.filter((p) => p[0] > 0 && Math.abs(p[2]) < 1e-6).sort((a, b) => a[0] - b[0]);
    expect(seam.length).toBeGreaterThanOrEqual(4);
    // No dip: every vertex is on or above the line between its neighbors.
    for (let i = 1; i + 1 < seam.length; i++) {
      const [a, p, b] = [seam[i - 1], seam[i], seam[i + 1]];
      const chord = a[1] + ((b[1] - a[1]) * (p[0] - a[0])) / (b[0] - a[0]);
      expect(p[1], `seam vertex at ${p[0]}`).toBeGreaterThan(chord - 0.001);
    }
    // Around the neck, from the front center (and the back) to the seam's inner end.
    for (const side of [1, -1]) {
      const line = row
        .filter((p) => p[0] > -1e-6 && p[2] * side > 1e-6)
        .sort((a, b) => a[0] - b[0]);
      line.push(seam[0]);
      const steps = line.slice(1).map((p, i) => length(sub(p, line[i])));
      expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.5);
    }
    // The form doesn't show through the faces over the shoulders, between their vertices either.
    // (The form is drawn a few millimeters inside its capsules.)
    const points: number[] = [];
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = 3 * mesh.triangles[t + k];
        return mesh.positions.subarray(v, v + 3);
      });
      if (Math.max(mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]) >= sleeves)
        continue;
      for (const [u, v] of [
        [1 / 3, 1 / 3],
        [1 / 2, 1 / 2],
        [1 / 2, 0],
        [0, 1 / 2],
      ])
        for (let k = 0; k < 3; k++) points.push(u * a[k] + v * b[k] + (1 - u - v) * c[k]);
    }
    const capsules = display.colliders.filter((c) => c.type === 'capsule');
    expect(deepestPenetration(new Float32Array(points), capsules)).toBeLessThan(0.0025);
  });
});

describe('the shirt', () => {
  it.each(
    SIZES.flatMap(({ label, girth }) =>
      (['form', 'hanger'] as const).map((on) => ({ label, girth, on })),
    ),
  )('has a collar that starts through nothing on the $on in size $label', ({ girth, on }) => {
    const display = createDisplays(girth, undefined, 'arms').find((d) => d.id === on)!;
    const mesh = display.buildGarment('shirt', undefined as never);
    expect(crossingPairs(mesh.positions, mesh.triangles)).toEqual([]);
  });

  it.each(SIZES)(
    'lays its collar on the shirt, points on the chest, in size $label',
    ({ girth }) => {
      const { tee: shirt, colliders } = topOn('shirt', girth);
      const capsules = colliders.flatMap((c) => (c.type === 'capsule' ? [c] : []));
      // The collar's edge (its pattern's v runs from 2 at the neckline to 3 there) lies on the
      // shirt around it: no more than 1 cm farther from the form than that shirt's farthest
      // vertex within 5 cm. Cut in the air, the points stood 3.5 cm or more off the form, where
      // the shirt beneath sat within 1.5 cm of it.
      const vertices = Array.from({ length: shirt.positions.length / 3 }, (_, i) => i);
      const at = (i: number): Vec3 => [
        shirt.positions[i * 3],
        shirt.positions[i * 3 + 1],
        shirt.positions[i * 3 + 2],
      ];
      const fromForm = (p: Vec3) =>
        Math.min(...capsules.map((c) => length(sub(p, closestOnSegment(p, c.a, c.b))) - c.radius));
      const edge = vertices.filter((i) => shirt.uvs[2 * i + 1] > 2.999);
      const body = vertices.filter((i) => shirt.uvs[2 * i + 1] < 2);
      expect(edge.length).toBeGreaterThan(8);
      for (const i of edge) {
        const p = at(i);
        const around = body.filter((j) => length(sub(at(j), p)) < 0.05).map((j) => fromForm(at(j)));
        expect(around.length, `shirt around collar edge vertex ${i}`).toBeGreaterThan(0);
        expect(fromForm(p), `collar edge vertex ${i} over the shirt (m)`).toBeLessThan(
          Math.max(...around) + 0.01,
        );
      }
    },
  );
});

describe('the hoodie', () => {
  it.each(
    SIZES.flatMap(({ label, girth }) =>
      (['form', 'hanger', 'mannequin'] as const).flatMap((on) =>
        [true, false].map((evenEdges) => ({ label, girth, on, evenEdges })),
      ),
    ),
  )(
    'has a hood that passes through nothing, seam included, on the $on in size $label (even edges: $evenEdges)',
    ({ girth, on, evenEdges }) => {
      const kind = on === 'mannequin' ? 'mannequin' : 'arms';
      const display = createDisplays(girth, undefined, kind).find((d) => d.id === on)!;
      const mesh = display.buildGarment('hoodie', undefined as never, { evenEdges });
      const hood = mesh.parts!.find((part) => part.name === 'hood')!.start;
      const t = mesh.triangles;
      const crossings = crossingPairs(mesh.positions, t).filter(({ a, b, t: i }) =>
        [a, b, t[i], t[i + 1], t[i + 2]].some((v) => v >= hood),
      );
      expect(crossings).toEqual([]);
    },
  );

  it.each(
    SIZES.flatMap(({ label, girth }) =>
      (['form', 'hanger', 'mannequin'] as const).map((on) => ({ label, girth, on })),
    ),
  )(
    'shows the outside of its hood from behind, not the lining, on the $on in size $label',
    ({ girth, on }) => {
      const kind = on === 'mannequin' ? 'mannequin' : 'arms';
      const display = createDisplays(girth, undefined, kind).find((d) => d.id === on)!;
      const mesh = display.buildGarment('hoodie', undefined as never);
      const { positions: p, triangles: t } = mesh;
      const hood = mesh.parts!.find((part) => part.name === 'hood')!.start;
      /** The rearmost cloth at (x, y): whether it is the hood, and whether its outside faces back. */
      const behind = (x: number, y: number) => {
        let found = { z: Infinity, hood: false, outside: false };
        for (let i = 0; i < t.length; i += 3) {
          const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((v) => p.subarray(3 * v, 3 * v + 3));
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
          const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
          if (!(u >= 0 && v >= 0 && u + v <= 1)) continue;
          const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
          // Triangles wind counterclockwise seen from outside: clockwise in (x, y) from behind.
          if (z < found.z)
            found = {
              z,
              hood: [t[i], t[i + 1], t[i + 2]].some((k) => k >= hood),
              outside: area < 0,
            };
        }
        return found;
      };
      const seam = Math.max(...Array.from(mesh.pinned, (i) => p[3 * i + 1]));
      // The hanger's hood is cut smaller (`hangingHood`): it ends higher up the back.
      const depths = on === 'hanger' ? [0.03, 0.06, 0.09, 0.12] : [0.03, 0.07, 0.11, 0.15];
      for (const x of [-0.06, -0.03, 0.001, 0.03, 0.06])
        for (const down of depths) {
          const seen = behind(x, seam - down);
          expect(seen, `at ${x}, ${down} m down`).toMatchObject({ hood: true, outside: true });
        }
    },
  );

  it('has its hood leaning back from the neck, clear of the back', () => {
    const { tee: hoodie } = topOn('hoodie', 1);
    const { tee } = topOn('tee', 1);
    const count = (m: typeof tee) => m.positions.length / 3;
    // The hood's vertices (its pattern's v runs from 2 at the neckline to 3 at the crown) rise a
    // little above the shoulders...
    const hood = Array.from({ length: count(hoodie) }, (_, i) => i).filter(
      (i) => hoodie.uvs[2 * i + 1] > 2,
    );
    const ys = hood.map((i) => hoodie.positions[i * 3 + 1]);
    expect(Math.max(...ys)).toBeGreaterThan(SHOULDER_Y + 0.05);
    // ...and reaches well behind the body.
    const zs = hood.map((i) => hoodie.positions[i * 3 + 2]);
    expect(Math.min(...zs)).toBeLessThan(-0.15);
    expect(count(hoodie)).toBeGreaterThan(count(tee));
  });

  it('marks its hood stiffer than the rest, so engines can keep its shell', () => {
    const { tee: hoodie } = topOn('hoodie', 1);
    const { tee } = topOn('tee', 1);
    expect(tee.stiffness).toBeUndefined();
    const stiffness = hoodie.stiffness!;
    expect(stiffness).toHaveLength(hoodie.positions.length / 3);
    const inHood = (i: number) => hoodie.uvs[2 * i + 1] > 2;
    const hood = Array.from(stiffness).filter((_, i) => inHood(i));
    const rest = Array.from(stiffness).filter((_, i) => !inHood(i));
    // Up to its full stiffness towards the crown; 1 (the fabric's own) everywhere else.
    expect(Math.max(...hood)).toBeGreaterThan(4);
    expect(Math.min(...hood)).toBeGreaterThanOrEqual(1);
    expect(new Set(rest)).toEqual(new Set([1]));
  });
});

describe('the tee', () => {
  /** The length of the tee's hem: its edges used by one triangle, near its lowest point. */
  function hemLength(params: TopParams): number {
    const tee = buildTop(topFrame(), params);
    const p = tee.positions;
    const lowest = Math.min(...p.filter((_, i) => i % 3 === 1));
    const uses = new Map<string, number>();
    for (let t = 0; t < tee.triangles.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [tee.triangles[t + k], tee.triangles[t + ((k + 1) % 3)]];
        const key = a < b ? `${a} ${b}` : `${b} ${a}`;
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }
    let length = 0;
    for (const [key, count] of uses) {
      const [a, b] = key.split(' ').map(Number);
      if (count !== 1 || p[a * 3 + 1] > lowest + 0.05 || p[b * 3 + 1] > lowest + 0.05) continue;
      length += Math.hypot(
        p[a * 3] - p[b * 3],
        p[a * 3 + 1] - p[b * 3 + 1],
        p[a * 3 + 2] - p[b * 3 + 2],
      );
    }
    return length;
  }

  it('comes fitted too: set-in shoulders, higher armholes, a body closer at the waist', () => {
    const oversized = topOn('tee', 1).tee.positions;
    const fitted = topOn('tee', 1, FITTED_TEE).tee.positions;
    /** The widest |x| of the vertices within 2 cm of height `y`. */
    const widthAt = (p: Float32Array, y: number) =>
      Math.max(
        ...Array.from({ length: p.length / 3 }, (_, i) => i)
          .filter((i) => Math.abs(p[3 * i + 1] - y) < 0.02)
          .map((i) => Math.abs(p[3 * i])),
      );
    // At the waist, the fitted body sits 2 cm or more closer in than the oversized one.
    expect(widthAt(fitted, SHOULDER_Y - 0.4)).toBeLessThan(
      widthAt(oversized, SHOULDER_Y - 0.4) - 0.02,
    );
    // And narrower there than at its own chest and hem: it tapers to the waist.
    expect(widthAt(fitted, SHOULDER_Y - 0.4)).toBeLessThan(widthAt(fitted, SHOULDER_Y - 0.25));
    expect(widthAt(fitted, SHOULDER_Y - 0.4)).toBeLessThan(widthAt(fitted, SHOULDER_Y - 0.65));
    expect(FITTED_TEE.shoulderPointOut).toBeLessThan(DEFAULT_TEE.shoulderPointOut);
    expect(FITTED_TEE.armpitDepth).toBeLessThan(DEFAULT_TEE.armpitDepth);
  });

  it('cuts its body longer around than its silhouette below the bust, for soft folds', () => {
    const slack = DEFAULT_TEE.drape!.slack;
    const ratio = hemLength(DEFAULT_TEE) / hemLength({ ...DEFAULT_TEE, drape: undefined });
    expect(ratio).toBeGreaterThan(1 + slack * 0.8);
    expect(ratio).toBeLessThan(1 + slack * 1.2);
  });
});

describe('a top cut flat, as for the hanger', () => {
  /**
   * How many edges are under 6 mm on a slim tee (19 by 3.7 cm across the chest, as the tee was
   * before its relaxed cut), cut flat as on the hanger.
   */
  function shortEdges(evenColumns: boolean): number {
    const flat: TopParams = {
      ...DEFAULT_TEE,
      chestHalfWidth: 0.19,
      chestHalfDepth: 0.112 / 3,
      hemHalfWidth: 0.22,
      hemHalfDepth: 0.145 / 3,
      waistShaping: 0.05,
      armpitDepth: 0.21,
      shoulderPointOut: 0.025,
      sleeveRadius: 0.07,
      drape: { waves: 6, slack: 0.25, from: 0.1 },
      evenColumns,
    };
    const { positions: p, triangles } = buildTop(topFrame(), flat);
    const short = new Set<string>();
    for (let t = 0; t < triangles.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [triangles[t + k], triangles[t + ((k + 1) % 3)]];
        const d = Math.hypot(
          p[a * 3] - p[b * 3],
          p[a * 3 + 1] - p[b * 3 + 1],
          p[a * 3 + 2] - p[b * 3 + 2],
        );
        if (d < 0.006) short.add(a < b ? `${a} ${b}` : `${b} ${a}`);
      }
    }
    return short.size;
  }

  it.each(TOPS)(
    'keeps the front and back of the $name sleeves a layer gap apart, round at the fold',
    ({ garment, top }) => {
      const { positions: p, parts } = topOnHanger(garment, top);
      const gap = flatLayerGap(garment);
      // Out along the sleeves, a centimeter past the body's sides: each vertex is on the fold, or
      // on the front or the back at least half the gap from it (the arm's axis lies in z = 0).
      const first = parts!.find((part) => part.name === 'sleeve')!.start;
      let sides = 0;
      for (let i = 0; i < first; i++) sides = Math.max(sides, Math.abs(p[3 * i]));
      const across: number[] = [];
      for (let i = 0; i < p.length / 3; i++) {
        if (Math.abs(p[3 * i]) > sides + 0.01) across.push(Math.abs(p[3 * i + 2]));
      }
      expect(across.length).toBeGreaterThan(50);
      for (const z of across) {
        if (z > 1e-6) expect(z).toBeGreaterThan(gap / 2 - 1e-6);
      }
    },
  );

  it.each(TOPS)(
    'spaces the $name evenly along its outline, with no short edges at the folds',
    ({ garment, top }) => {
      const { positions: p, triangles: t } = topOnHanger(garment, top);
      const lengths: number[] = [];
      for (let i = 0; i < t.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const [a, b] = [t[i + k], t[i + ((k + 1) % 3)]];
          lengths.push(
            length(
              sub([p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]]),
            ),
          );
        }
      }
      const mean = lengths.reduce((s, l) => s + l, 0) / lengths.length;
      const shortest = Math.min(...lengths);
      // Spaced evenly by angle, a flat sleeve's rings crowded to 2 mm at the fold (a tenth of the
      // mean). The shortest left: the hood's seam at the back of the neck (5 mm), and the tee's
      // underarm (4 mm), where its sleeve is moved clear of the body.
      expect(shortest).toBeGreaterThan(mean / 6);
      // No edge shorter than the contact thickness, so a solver that keeps the cloth that far from
      // itself never starts with a fold tighter than that.
      expect(shortest).toBeGreaterThan(garmentContactThickness(garment));
    },
  );

  it.each(TOPS)(
    'starts the $name sleeves, hood and collar a layer gap clear of the body and the panels',
    ({ garment, top }) => {
      const { positions: p, triangles: t, parts } = topOnHanger(garment, top);
      const at = (i: number): Vec3 => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
      const first = parts!.find((part) => part.name === 'sleeve')!.start;
      const neighbors = Array.from({ length: p.length / 3 }, () => new Set<number>());
      for (let i = 0; i < t.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          neighbors[t[i + k]].add(t[i + ((k + 1) % 3)]);
          neighbors[t[i + ((k + 1) % 3)]].add(t[i + k]);
        }
      }
      // Every vertex of a later part against every body or panel triangle, apart from those on its
      // own seam (touching one of its neighbors): a solver exempts the cloth's own pairs that start
      // within its contact thickness, so they must start twice that apart.
      let closest = Infinity;
      for (let v = first; v < p.length / 3; v++) {
        for (let i = 0; i < t.length; i += 3) {
          const corners = [t[i], t[i + 1], t[i + 2]];
          if (corners.some((c) => c >= first || c === v || neighbors[v].has(c))) continue;
          const q = closestOnTriangle(at(v), at(corners[0]), at(corners[1]), at(corners[2]));
          closest = Math.min(closest, length(sub(at(v), q)));
        }
      }
      expect(closest).toBeGreaterThanOrEqual(2 * garmentContactThickness(garment));
    },
  );

  it.each(
    TOPS.flatMap((tops) =>
      SIZES.flatMap(({ label, girth }) =>
        [true, false].map((evenEdges) => ({ ...tops, label, girth, evenEdges })),
      ),
    ),
  )(
    'builds the $name on the hanger in size $label (even edges: $evenEdges) without crossing itself',
    ({ garment, top, girth, evenEdges }) => {
      const hanger = createDisplays(girth, undefined, 'arms').find((d) => d.id === 'hanger')!;
      const mesh = hanger.buildGarment(garment, undefined as never, { top, evenEdges });
      const parts = mesh.parts!;
      const partOf = (v: number) => parts.filter((part) => v >= part.start).at(-1)!.name;
      // Neighbors of each vertex, to tell a seam junction from a real crossing.
      const t = mesh.triangles;
      const neighbors = Array.from({ length: mesh.positions.length / 3 }, () => new Set<number>());
      for (let i = 0; i < t.length; i += 3)
        for (let k = 0; k < 3; k++) {
          neighbors[t[i + k]].add(t[i + ((k + 1) % 3)]);
          neighbors[t[i + ((k + 1) % 3)]].add(t[i + k]);
        }
      const withinTwoEdges = (a: number, b: number, corners: number[]) => {
        const near = new Set([a, b]);
        for (let step = 0; step < 2; step++)
          for (const v of [...near]) for (const n of neighbors[v]) near.add(n);
        return corners.some((c) => near.has(c));
      };
      // An edge through a triangle of the same cloth, far from it along the cloth: a solver that
      // exempts the cloth's own pairs that start close can't push those layers back apart. Pairs
      // within two edges of each other are left out: they are where seams meet (the hood, the
      // collar and the panels at the shoulder seams), where the panels fold tightly over a few
      // millimeters and a solver treats the pair as neighbors anyway.
      const far = crossingPairs(mesh.positions, t)
        .filter(({ a, b, t: i }) => !withinTwoEdges(a, b, [t[i], t[i + 1], t[i + 2]]))
        .map(({ a, t: i }) => `${partOf(a)} through ${partOf(t[i])}`);
      expect(far).toEqual([]);
    },
  );

  it('parts the collar ends up the stand, instead of building them on top of each other', () => {
    for (const display of createDisplays(1, undefined, 'arms')) {
      const { positions: p } = display.buildGarment('shirt', undefined as never);
      const seen = new Set<string>();
      for (let i = 0; i < p.length / 3; i++) {
        const key = [0, 1, 2].map((k) => Math.round(p[3 * i + k] * 1e4)).join(' ');
        expect(seen.has(key), `vertex ${i} on the ${display.id}`).toBe(false);
        seen.add(key);
      }
    }
  });

  it('spaces its columns along the outline, without slivers at the side seams', () => {
    expect(shortEdges(false)).toBeGreaterThan(30); // by angle: slivers down both side seams
    // A few remain where the sleeve's first rows turn the armpit's corners (4-6 mm), harmless.
    expect(shortEdges(true)).toBeLessThan(10);
  });

  it('cuts its armholes as far into the front and back with the columns spaced along the outline', () => {
    const [a, b, n, h] = [0.19, 0.037, 48, 4];
    const angles = evenArcAngles(a, b, n);
    const span = armholeSpan(angles, h, n);
    // By angle the armhole reaches in to x = a cos(30 deg); along the outline, 4 columns would
    // reach 3 cm further in; the same width takes 2.
    expect(a * Math.cos(angles[h])).toBeLessThan(a * Math.cos((2 * Math.PI * h) / n) - 0.02);
    expect(span).toBe(2);
    expect(Math.abs(Math.cos(angles[span]) - Math.cos((2 * Math.PI * h) / n))).toBeLessThan(0.02);
  });
});
