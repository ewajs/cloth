import type { Vec3 } from '../engines/types';
import type { GarmentMesh } from './slip';

/*
 * Building blocks for the garment builders (tops, pants): a mesh accumulator that keeps the pattern
 * attributes the shader reads, and small vector and ring helpers.
 */

/** Accumulates vertices, their pattern attributes and triangles. */
export class MeshBuilder {
  readonly #positions: number[] = [];
  readonly #around: number[] = [];
  readonly #uvs: number[] = [];
  readonly #triangles: number[] = [];
  /** Sleeve vertices: meters up from their hem, and their ring's size over the body's. */
  readonly #sleeve = new Map<number, { up: number; turnScale: number }>();
  #fromHem: number[] = [];
  #upTurns: number[] = [];
  #turnScale: number[] = [];
  /** Vertices with a bending stiffness hint other than 1 (see `ClothSpec.stiffness`). */
  readonly #stiffness = new Map<number, number>();
  readonly #edges = new Set<string>();
  /** Each quad's diagonal, as vertex pairs (see `GarmentMesh.shearEdges`). */
  readonly #shearEdges: number[] = [];

  add(p: Vec3, around: [number, number], uv: [number, number]): number {
    this.#positions.push(...p);
    this.#around.push(...around);
    this.#uvs.push(...uv);
    return this.#positions.length / 3 - 1;
  }

  /** How many vertices have been added so far. */
  get vertexCount(): number {
    return this.#positions.length / 3;
  }

  position(i: number): Vec3 {
    return [this.#positions[i * 3], this.#positions[i * 3 + 1], this.#positions[i * 3 + 2]];
  }

  /** Moves vertex `i` to `p`. */
  setPosition(i: number, p: Vec3): void {
    this.#positions.splice(i * 3, 3, ...p);
  }

  /** One triangle a-b-c. */
  triangle(a: number, b: number, c: number): void {
    this.#triangle(a, b, c);
  }

  /** Two triangles over the quad a-b-c-d, alternating the diagonal by `parity`. */
  quad(a: number, b: number, c: number, d: number, parity: number): void {
    if (parity % 2 === 0) {
      this.#triangle(a, b, c);
      this.#triangle(a, c, d);
      this.#shearEdges.push(a, c);
    } else {
      this.#triangle(a, b, d);
      this.#triangle(b, c, d);
      this.#shearEdges.push(b, d);
    }
  }

  /** Whether some triangle already runs along a to b, in that direction. */
  hasEdge(a: number, b: number): boolean {
    return this.#edges.has(`${a} ${b}`);
  }

  /**
   * Moves every vertex but `keep` out of each capsule to `clearance` from its surface, along the
   * line from the capsule's axis (a few passes, for vertices near two capsules). `extra` adds
   * to each vertex's clearance, for a layer that must start inside another.
   */
  pushOut(
    capsules: readonly { readonly a: Vec3; readonly b: Vec3; readonly radius: number }[],
    clearance: number,
    keep: ReadonlySet<number>,
    extra: (vertex: number) => number = () => 0,
  ): void {
    const count = this.#positions.length / 3;
    for (let pass = 0; pass < PUSH_PASSES; pass++) {
      for (let i = 0; i < count; i++) {
        if (keep.has(i)) continue;
        let p = this.position(i);
        for (const c of capsules) {
          const axis = closestOnSegment(p, c.a, c.b);
          const away = sub(p, axis);
          const distance = length(away);
          const wanted = c.radius + clearance + extra(i);
          if (distance >= wanted || distance === 0) continue;
          p = add(axis, scale(away, wanted / distance));
        }
        this.#positions.splice(i * 3, 3, ...p);
      }
    }
  }

  /**
   * Lays every vertex from `from` on over the back of the parts before `first` (`from` ≥ `first`):
   * one in front of their rearmost surface, looking along z, moves back to `clearance` behind it.
   * The surface is felt `reach` to the sides too, so an edge between two vertices clears it as
   * well. `clearOf` can't do this: it only finds vertices near the surface, not ones deep inside.
   */
  layBehind(first: number, from: number, clearance: number, reach: number): void {
    const count = this.#positions.length / 3;
    const t = this.#triangles;
    const earlier: [Vec3, Vec3, Vec3][] = [];
    for (let i = 0; i < t.length; i += 3) {
      if (t[i] >= first || t[i + 1] >= first || t[i + 2] >= first) continue;
      earlier.push([this.position(t[i]), this.position(t[i + 1]), this.position(t[i + 2])]);
    }
    /** The rearmost z of the earlier parts at (x, y), or infinity where there is none. */
    const rearmost = (x: number, y: number): number => {
      let z = Infinity;
      for (const [a, b, c] of earlier) {
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(area) < 1e-12) continue;
        const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
        const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        z = Math.min(z, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]));
      }
      return z;
    };
    for (let v = from; v < count; v++) {
      const [x, y, z] = this.position(v);
      if (rearmost(x, y) === Infinity) continue;
      let limit = Infinity;
      for (const dx of [-reach, 0, reach])
        for (const dy of [-reach, 0, reach]) limit = Math.min(limit, rearmost(x + dx, y + dy));
      if (z > limit - clearance) this.#positions[3 * v + 2] = limit - clearance;
    }
  }

  /**
   * Moves every vertex from `first` on (the parts built after the body and the panels) at least
   * `clearance` from the triangles made of earlier vertices only, along the line from the closest
   * point (or the triangle's normal, where it lies on it). A triangle touching one of the vertex's
   * own neighbors is skipped: it shares the vertex's seam. A few passes, for vertices near several.
   */
  clearOf(first: number, clearance: number): void {
    const count = this.#positions.length / 3;
    const t = this.#triangles;
    const neighbors = Array.from({ length: count }, () => new Set<number>());
    for (let i = 0; i < t.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        const [a, b] = [t[i + e], t[i + ((e + 1) % 3)]];
        neighbors[a].add(b);
        neighbors[b].add(a);
      }
    }
    // The earlier parts' triangles, which don't move: corners and bounds, grown by the clearance.
    const panels: { corners: [number, number, number]; lo: Vec3; hi: Vec3 }[] = [];
    for (let i = 0; i < t.length; i += 3) {
      const corners: [number, number, number] = [t[i], t[i + 1], t[i + 2]];
      if (corners.some((c) => c >= first)) continue;
      const points = corners.map((c) => this.position(c));
      const bound = (k: number, pick: (...xs: number[]) => number, grow: number) =>
        pick(...points.map((q) => q[k])) + grow;
      const lo: Vec3 = [0, 1, 2].map((k) => bound(k, Math.min, -clearance)) as unknown as Vec3;
      const hi: Vec3 = [0, 1, 2].map((k) => bound(k, Math.max, clearance)) as unknown as Vec3;
      panels.push({ corners, lo, hi });
    }
    for (let pass = 0; pass < PUSH_PASSES; pass++) {
      for (let v = first; v < count; v++) {
        let p = this.position(v);
        for (const { corners, lo, hi } of panels) {
          if (p[0] < lo[0] || p[1] < lo[1] || p[2] < lo[2]) continue;
          if (p[0] > hi[0] || p[1] > hi[1] || p[2] > hi[2]) continue;
          if (corners.some((c) => c === v || neighbors[v].has(c))) continue;
          const [a, b, c] = corners.map((i) => this.position(i));
          const q = closestOnTriangle(p, a, b, c);
          const away = sub(p, q);
          const distance = length(away);
          if (distance >= clearance) continue;
          // Later parts lie outside the earlier ones: one that starts inside goes out through the
          // triangle (whose winding faces out), not further in.
          const outward = normalize(cross(sub(b, a), sub(c, a)));
          const outside = distance > 1e-9 && dot(away, outward) > 0;
          p = add(q, scale(outside ? scale(away, 1 / distance) : outward, clearance));
        }
        this.#positions.splice(v * 3, 3, ...p);
      }
    }
  }

  setStiffness(i: number, stiffness: number): void {
    this.#stiffness.set(i, stiffness);
  }

  setSleeveHeight(i: number, up: number, turnScale: number): void {
    this.#sleeve.set(i, { up, turnScale });
  }

  /**
   * Fills the heights: body and panel vertices measure from the hem (`hemY`) in meters and in
   * turns of the body (`reference` meters around); sleeve vertices from their own hem, also in
   * turns of the body, so a print keeps its size from the body onto the sleeves.
   */
  finishHeights(hemY: number, reference: number): void {
    const count = this.#positions.length / 3;
    this.#fromHem = [];
    this.#upTurns = [];
    this.#turnScale = [];
    for (let i = 0; i < count; i++) {
      const sleeve = this.#sleeve.get(i);
      // At least 0: pushing the hem out of the form can lower it a little.
      const up = sleeve ? sleeve.up : Math.max(0, this.#positions[i * 3 + 1] - hemY);
      this.#fromHem.push(up);
      this.#upTurns.push(up / reference);
      this.#turnScale.push(sleeve ? sleeve.turnScale : 1);
    }
  }

  build(pinned: number[]): GarmentMesh {
    return {
      positions: new Float32Array(this.#positions),
      triangles: new Uint32Array(this.#triangles),
      uvs: new Float32Array(this.#uvs),
      around: new Float32Array(this.#around),
      fromHem: new Float32Array(this.#fromHem),
      upTurns: new Float32Array(this.#upTurns),
      turnScale: new Float32Array(this.#turnScale),
      pinned: new Uint32Array(pinned),
      stiffness: this.#stiffness.size > 0 ? this.#stiffnessArray() : undefined,
      shearEdges: new Uint32Array(this.#shearEdges),
    };
  }

  #stiffnessArray(): Float32Array {
    const out = new Float32Array(this.#positions.length / 3).fill(1);
    for (const [i, s] of this.#stiffness) out[i] = s;
    return out;
  }

  #triangle(a: number, b: number, c: number): void {
    this.#triangles.push(a, b, c);
    this.#edges.add(`${a} ${b}`).add(`${b} ${c}`).add(`${c} ${a}`);
  }
}

/** Passes of `pushOut`: a vertex pushed out of one capsule may land in its neighbor. */
const PUSH_PASSES = 3;

/** The point of segment a-b closest to p. */
export function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2));
  return add(a, scale(ab, t));
}

/** The point of triangle abc closest to p (Ericson, Real-Time Collision Detection, 5.1.5). */
export function closestOnTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, scale(ab, d1 / (d1 - d3)));
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, scale(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return add(b, scale(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  }
  const denom = 1 / (va + vb + vc);
  return add(a, add(scale(ab, vb * denom), scale(ac, vc * denom)));
}

/** An angle brought into (-pi, pi]. */
export function wrapAngle(a: number): number {
  return a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));
}

/** [from, from + 1, ..., to], inclusive. */
export function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export function aroundAt(fraction: number): [number, number] {
  return [Math.cos(2 * Math.PI * fraction), Math.sin(2 * Math.PI * fraction)];
}

/** Arc-length fractions of `n` evenly spaced parametric angles on an ellipse (as in slip.ts). */
export function ringArcFractions(a: number, b: number, n: number): number[] {
  return arcFractionsAt(a, b, evenAngles(n));
}

/** `n + 1` parametric angles from 0 to 2 pi, evenly spaced. */
function evenAngles(n: number): number[] {
  return Array.from({ length: n + 1 }, (_, j) => (2 * Math.PI * j) / n);
}

/**
 * Arc-length fractions, from the +x side, of the first `angles.length - 1` parametric angles on an
 * ellipse with half-axes `a` (x) and `b` (z); `angles` runs from 0 to 2 pi.
 */
export function arcFractionsAt(a: number, b: number, angles: readonly number[]): number[] {
  const n = angles.length - 1;
  const cumulative = [0];
  for (let j = 1; j <= n; j++) {
    const [t0, t1] = [angles[j - 1], angles[j]];
    const step = Math.hypot(a * (Math.cos(t1) - Math.cos(t0)), b * (Math.sin(t1) - Math.sin(t0)));
    cumulative.push(cumulative[j - 1] + step);
  }
  return cumulative.slice(0, n).map((l) => l / cumulative[n]);
}

/**
 * `n + 1` parametric angles from 0 to 2 pi that split an ellipse with half-axes `a` (x) and `b`
 * (z) into `n` arcs of equal length. On a flat ellipse, evenly spaced angles crowd at the ends of
 * the long axis (on a top cut for the hanger, 5 mm apart at the sides and 25 mm at the front);
 * these don't.
 */
export function evenArcAngles(a: number, b: number, n: number): number[] {
  const fine = evenAngles(n * ARC_SAMPLES);
  const cumulative = [0, ...arcFractionsAt(a, b, fine).slice(1), 1];
  const angles = [0];
  let i = 0;
  for (let j = 1; j < n; j++) {
    const target = j / n;
    while (cumulative[i + 1] < target) i++;
    const f = (target - cumulative[i]) / (cumulative[i + 1] - cumulative[i]);
    angles.push(lerp(fine[i], fine[i + 1], f));
  }
  angles.push(2 * Math.PI);
  return angles;
}

/** Samples per arc in `evenArcAngles`, to measure the ellipse's length finely enough. */
const ARC_SAMPLES = 64;

export function ellipsePerimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

export function ringPerimeter(points: Vec3[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++)
    total += length(sub(points[(i + 1) % points.length], points[i]));
  return total;
}

export function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function length(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function normalize(a: Vec3): Vec3 {
  return scale(a, 1 / length(a));
}
