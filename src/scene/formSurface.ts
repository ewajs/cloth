import type { ColliderSpec, Vec3 } from '../engines/types';

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

/** The rings of a smooth surface around a vertical axis: radius per height and angle. */
export interface FormRings {
  /** Height of each ring, meters, bottom to top. */
  readonly heights: readonly number[];
  /** `radii[ring][segment]`: distance from the axis at angle `2 pi segment / segments`. */
  readonly radii: readonly (readonly number[])[];
  readonly segments: number;
  /** Where each ring's center is, `[x, z]` (see `FormRingOptions.axis`). */
  readonly centers: readonly (readonly [x: number, z: number])[];
}

/** Options for `formRings`. Distances in meters. */
export interface FormRingOptions {
  readonly bottom: number;
  readonly top: number;
  readonly rings: number;
  readonly segments: number;
  /** How far inside the capsules the surface sits, so cloth resting on them never looks sunk in. */
  readonly inset: number;
  /** Half-width of the vertical smoothing window, in rings. */
  readonly smoothRings: number;
  /**
   * Passes of smoothing around each ring. Each one rounds off bumps where capsules meet; anything
   * that would end up outside the capsules is clamped back to their edge.
   */
  readonly smoothAroundPasses: number;
  /** Ray-march step when searching for the edge. */
  readonly step: number;
  /** Furthest distance from the axis to search. */
  readonly reach: number;
  /**
   * Where the axis passes at each height, `[x, z]`: the rings are centered there. Default: the
   * vertical axis through the origin (the torso). A leg's axis leans a little outwards.
   */
  readonly axis?: (y: number) => readonly [x: number, z: number];
}

/** The vertical axis through the origin. */
const ORIGIN_AXIS = (): readonly [number, number] => [0, 0];

/**
 * A smooth, star-shaped surface that follows a union of capsules from the inside: for each height
 * and angle it finds how far from the vertical axis the capsules reach, smooths that over
 * neighbouring heights and angles, pulls it in by `inset` and clamps it to the capsules. The dress
 * form's capsules collide; this surface is what is drawn, so the cloth can never look like it
 * passes through the form.
 */
export function formRings(capsules: readonly Capsule[], options: FormRingOptions): FormRings {
  const { bottom, top, rings, segments, inset, step, reach } = options;
  const axis = options.axis ?? ORIGIN_AXIS;
  const heights = Array.from(
    { length: rings },
    (_, i) => bottom + ((top - bottom) * i) / (rings - 1),
  );
  const raw = heights.map((y) => {
    const [cx, cz] = axis(y);
    return Array.from({ length: segments }, (_, s) => {
      const angle = (2 * Math.PI * s) / segments;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      // March inwards from the outside: the first point inside any capsule is the edge.
      for (let t = reach; t > 0; t -= step) {
        if (capsules.some((c) => insideCapsule([cx + t * dx, y, cz + t * dz], c))) return t;
      }
      return 0;
    });
  });
  let smoothed = smoothUp(raw, options.smoothRings);
  for (let pass = 0; pass < options.smoothAroundPasses; pass++) smoothed = smoothAround(smoothed);
  // Pull in by the inset, then never go past the capsules themselves. Clamping after the inset
  // (not before) irons out every dip shallower than the inset, such as the shallow valleys between
  // stacked capsules, while sharp convex corners still stay inside.
  return {
    heights,
    radii: smoothed.map((ring, r) =>
      ring.map((radius, s) => Math.max(0, Math.min(radius - inset, raw[r][s]))),
    ),
    segments,
    centers: heights.map((y) => axis(y)),
  };
}

function insideCapsule(p: Vec3, c: Capsule): boolean {
  const ab = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
  const ap = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
  const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const t =
    len2 === 0
      ? 0
      : Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2));
  const d = Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]);
  return d <= c.radius;
}

/** Moving average over neighbouring rings, to round off where capsules meet vertically. */
function smoothUp(radii: number[][], half: number): number[][] {
  const n = radii.length;
  return radii.map((ring, i) =>
    ring.map((_, s) => {
      let sum = 0;
      let count = 0;
      for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) {
        sum += radii[k][s];
        count++;
      }
      return sum / count;
    }),
  );
}

/** Average of each radius with its two neighbours around the ring (one smoothing pass). */
function smoothAround(radii: number[][]): number[][] {
  return radii.map((ring) =>
    ring.map((r, s) => {
      const n = ring.length;
      return (ring[(s - 1 + n) % n] + 2 * r + ring[(s + 1) % n]) / 4;
    }),
  );
}
