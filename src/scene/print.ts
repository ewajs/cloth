import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  abs,
  atan,
  cos,
  dot,
  attribute,
  float,
  floor,
  fract,
  fwidth,
  length,
  mix,
  mod,
  sin,
  smoothstep,
  vec2,
} from 'three/tsl';

/**
 * Prints drawn in the garment's fragment shader (no image textures to license). Like the lace,
 * they follow the `around` and `upTurns` attributes, so a print stays on the fabric as it moves.
 * Both count turns, so a grid with the same count around and up has square cells on any ring (see
 * `GarmentMesh.upTurns`), and every count is a whole number so the print meets itself at the back.
 * Sizes below are on the default slip, whose rings run from about 0.9 to 1.3 m around.
 */

/** The prints any fabric can carry; `none` is plain (names: src/ui/labels.ts). */
export type PrintId = 'none' | 'dots' | 'stripes' | 'gingham' | 'floral' | 'leopard';

/** Prints offered in the panel, plain first (the default). */
export const PRINTS: readonly PrintId[] = [
  'none',
  'dots',
  'stripes',
  'gingham',
  'floral',
  'leopard',
];

/**
 * Where the print shows its second color (0 the fabric color, 1 the print color). `flatCut` prints
 * on the flat piece the garment is cut from (`GarmentMesh.cut`) instead of around the body.
 */
export function printMask(print: Exclude<PrintId, 'none'>, flatCut = false) {
  const place = flatCut ? onTheCut() : aroundTheBody();
  switch (print) {
    case 'dots':
      return dotsMask(place);
    case 'stripes':
      return stripesMask(place);
    case 'gingham':
      return ginghamMask(place);
    case 'floral':
      return floralMask(place);
    case 'leopard':
      return leopardMask(place);
  }
}

/** Where a pixel lies on the print, in turns of the body (see the top of this file). */
interface PrintPlace {
  /** The position across the print: around the body, or across the flat cut. */
  readonly across: Node<'float'>;
  /** The position up the print. */
  readonly up: Node<'float'>;
  /** How far `across` goes over one screen pixel. */
  readonly acrossPerPixel: Node<'float'>;
}

/**
 * A place around the garment: 0 to 1 around the body, less around a sleeve (see
 * `GarmentMesh.turnScale`), so a print keeps its size on the sleeves; and up from the hem (see
 * `GarmentMesh.upTurns`).
 */
function aroundTheBody(): PrintPlace {
  const around = attribute('around', 'vec2');
  const turnScale = attribute('turnScale', 'float');
  return {
    across: atan(around.y, around.x)
      .div(2 * Math.PI)
      .add(0.5)
      .mul(turnScale),
    up: attribute('upTurns', 'float'),
    // Not fwidth of the turn itself: it wraps from 1 to 0 at one side, which would read as a huge
    // derivative there (see lace.ts).
    acrossPerPixel: length(fwidth(around))
      .div(2 * Math.PI)
      .mul(turnScale),
  };
}

/** Meters of a flat cut one turn of the print takes: about the body's girth, as on the rest. */
const CUT_METERS_PER_TURN = 1.1;

/** A place on the flat piece the garment is cut from (see `GarmentMesh.cut`). */
function onTheCut(): PrintPlace {
  const cut = attribute('cut', 'vec2').div(CUT_METERS_PER_TURN);
  return { across: cut.x, up: cut.y, acrossPerPixel: fwidth(cut.x) };
}

/** Dots per turn, around and up (2 to 3 cm apart). */
const DOTS_PER_TURN = 44;
/** Dot radius as a fraction of the spacing. */
const DOT_RADIUS = 0.2;

/** 1 inside a dot, 0 between dots, antialiased; rows are staggered by half a spacing. */
function dotsMask(place: PrintPlace) {
  const turn = place.across;
  const grid = vec2(turn, place.up).mul(DOTS_PER_TURN);
  const stagger = mod(floor(grid.y), 2).mul(0.5);
  const cell = fract(vec2(grid.x.add(stagger), grid.y)).sub(0.5);
  // Antialiasing width in cell units.
  const aa = fwidth(grid.y).add(place.acrossPerPixel.mul(DOTS_PER_TURN)).mul(0.6);
  return float(1).sub(
    smoothstep(float(DOT_RADIUS).sub(aa), float(DOT_RADIUS).add(aa), length(cell)),
  );
}

/** Stripes per turn around (1.4 to 2 cm apart, wider apart down a flared skirt, as on gores). */
const STRIPES_PER_TURN = 64;
/** Stripe width as a fraction of the spacing: a pyjama stripe, narrower than the ground. */
const STRIPE_WIDTH = 0.32;

/**
 * Vertical stripes running down the garment, the classic sleepwear stripe. A whole number per turn,
 * so they meet at the back; when they shrink toward a pixel they fade to their average.
 */
function stripesMask(place: PrintPlace) {
  const x = place.across.mul(STRIPES_PER_TURN);
  const aa = place.acrossPerPixel.mul(STRIPES_PER_TURN);
  // Distance from the stripe's center line, which sits in the middle of each unit of x.
  const fromCenter = abs(fract(x).sub(0.5));
  const w = aa.mul(0.6);
  const half = STRIPE_WIDTH / 2;
  const sharp = float(1).sub(smoothstep(float(half).sub(w), float(half).add(w), fromCenter));
  return mix(sharp, float(STRIPE_WIDTH), smoothstep(0.3, 0.6, aa));
}

/** Gingham checks per turn, around and up (1.7 to 2.5 cm). */
const CHECKS_PER_TURN = 52;

/**
 * Gingham: bands of the print color half a check wide, running around and up the garment. Where
 * they cross the fabric shows the full print color, where one band runs alone half of it, the
 * rest the fabric color: the three tones of a woven check. When checks shrink toward a pixel the
 * bands fade to their average, so the print never shimmers in the distance.
 */
function ginghamMask(place: PrintPlace) {
  const across = place.across.mul(CHECKS_PER_TURN);
  const up = place.up.mul(CHECKS_PER_TURN);
  const aaAcross = place.acrossPerPixel.mul(CHECKS_PER_TURN);
  const aaUp = fwidth(up);
  const vertical = band(across, aaAcross);
  const horizontal = band(up, aaUp);
  return vertical.add(horizontal).mul(0.5);
}

/** 1 on the first half of each unit of `x`, 0 on the second, antialiased over `aa` units. */
function band(x: Node<'float'>, aa: Node<'float'>) {
  // Distance from the band's center line, 0 to 0.5; inside the band when below 0.25.
  const fromCenter = abs(fract(x).sub(0.25)).min(abs(fract(x).sub(1.25)));
  const w = aa.mul(0.6);
  const sharp = float(1).sub(smoothstep(float(0.25).sub(w), float(0.25).add(w), fromCenter));
  return mix(sharp, float(0.5), smoothstep(0.3, 0.6, aa));
}

/** Flowers per turn, around and up (3 to 4.4 cm apart). */
const FLOWERS_PER_TURN = 30;
/** Largest flower radius at the petal tips, as a fraction of the spacing. */
const FLOWER_RADIUS = 0.24;
/** Smallest flower, as a fraction of the largest. */
const FLOWER_MIN_SCALE = 0.7;
/** How far each flower or bud may sit off its spot, as a fraction of the spacing. */
const FLOWER_JITTER = 0.17;
/** Bud radius, as a fraction of the largest flower's. */
const BUD_SCALE = 0.22;

/** A stable pseudo-random number in [0, 1) per cell id (the classic sine hash). */
function hash(id: Node<'vec2'>, seed: readonly [number, number, number]) {
  return fract(sin(dot(id, vec2(seed[0], seed[1]))).mul(seed[2]));
}

/**
 * A cell id wrapped around the body, for hashing. The cell that straddles the back seam is cell
 * `perTurn` (or -1) on one side and 0 (or `perTurn - 1`) on the other; hashing the raw id would give
 * its two halves a different size, offset and turn, cutting the motif at the seam.
 */
function aroundId(id: Node<'vec2'>, perTurn: number) {
  return vec2(mod(id.x, perTurn), id.y);
}

/**
 * A ditsy floral: small five-petal flowers tossed over the fabric. They sit on a staggered grid,
 * each nudged off its spot, turned and sized by a hash of its cell, so the print reads as scattered
 * rather than in rows. Each flower's eye shows the fabric color, and buds fill some of the gaps.
 */
function floralMask(place: PrintPlace) {
  const grid = vec2(place.across, place.up).mul(FLOWERS_PER_TURN);
  // Antialiasing width in cell units.
  const aa = fwidth(grid.y).add(place.acrossPerPixel.mul(FLOWERS_PER_TURN)).mul(0.6);
  const disc = (distance: Node<'float'>, radius: Node<'float'>) =>
    float(1).sub(smoothstep(radius.sub(aa), radius.add(aa), distance));

  // Flowers.
  const shifted = vec2(grid.x.add(mod(floor(grid.y), 2).mul(0.5)), grid.y);
  const id = aroundId(floor(shifted), FLOWERS_PER_TURN);
  const a = hash(id, [12.9898, 78.233, 43758.5453]);
  const b = hash(id, [39.3468, 11.135, 24634.6345]);
  const c = hash(id, [73.156, 52.235, 15731.743]);
  const p = fract(shifted)
    .sub(0.5)
    .sub(
      vec2(a, b)
        .sub(0.5)
        .mul(2 * FLOWER_JITTER),
    );
  const radius = float(FLOWER_RADIUS).mul(c.mul(1 - FLOWER_MIN_SCALE).add(FLOWER_MIN_SCALE));
  const angle = atan(p.y, p.x).add(a.mul(2 * Math.PI));
  // Five rounded petals: |cos(2.5θ)| has five lobes around the circle.
  const edge = radius.mul(
    abs(cos(angle.mul(2.5)))
      .mul(0.45)
      .add(0.55),
  );
  const r = length(p);
  const flower = disc(r, edge).mul(float(1).sub(disc(r, radius.mul(0.24))));

  // Buds in the gaps between flowers, in about half of them, jittered like the flowers. Their rows
  // sit half a row up, with their own stagger, which switches at their own row edges (shifting
  // with the flowers' stagger would cut buds in half where it switches).
  const gapY = grid.y.add(0.5);
  const gap = vec2(grid.x.add(0.25).add(mod(floor(gapY), 2).mul(0.5)), gapY);
  const gapId = aroundId(floor(gap), FLOWERS_PER_TURN);
  const ga = hash(gapId, [27.619, 57.583, 31415.9265]);
  const gb = hash(gapId, [91.317, 23.719, 27182.8182]);
  const q = fract(gap)
    .sub(0.5)
    .sub(
      vec2(ga, gb)
        .sub(0.5)
        .mul(2 * FLOWER_JITTER),
    );
  const bud = disc(length(q), float(FLOWER_RADIUS * BUD_SCALE)).mul(
    ga.greaterThan(0.5).select(1, 0),
  );

  const sharp = flower.max(bud);
  // Average coverage when flowers shrink toward a pixel, so the print never shimmers far away.
  return mix(sharp, float(0.15), smoothstep(0.15, 0.4, aa));
}

/** Rosettes per turn, around and up (5 to 7 cm apart). */
const ROSETTES_PER_TURN = 18;
/** Radius of a rosette's ring at its center line, as a fraction of the spacing. */
const ROSETTE_RADIUS = 0.36;
/** Half the ring's width, as a fraction of the spacing (it swells and thins around the ring). */
const ROSETTE_RING = 0.075;
/** How far each rosette may sit off its spot, as a fraction of the spacing. */
const ROSETTE_JITTER = 0.18;
/** Smallest rosette, as a fraction of the largest. */
const ROSETTE_MIN_SCALE = 0.6;
/** The tone inside a rosette, between the fabric color (0) and the ring's (1). */
const ROSETTE_FILL = 0.32;
/** Small spots per turn, around and up, on their own grid; about a third of the cells get one. */
const SPOTS_PER_TURN = 41;
/** Radius of a small spot, as a fraction of its spacing. */
const SPOT_RADIUS = 0.13;

/**
 * Leopard: rosettes of broken, wobbly rings with a deeper tone inside, and small spots scattered
 * between them (never inside one). Each ring's outline and thickness wave around it (whole numbers of lobes, so it
 * closes) and two waves break it into the uneven C-shaped blotches of a real coat. A hash per cell
 * nudges, sizes and turns each rosette, so no two match; they may cross into the next cell, so
 * each pixel looks at the four nearest cells and keeps the strongest.
 */
function leopardMask(place: PrintPlace) {
  const grid = vec2(place.across, place.up).mul(ROSETTES_PER_TURN);
  // Antialiasing width in cell units.
  const aa = fwidth(grid.y).add(place.acrossPerPixel.mul(ROSETTES_PER_TURN)).mul(0.6);
  const below = (value: Node<'float'>, edge: Node<'float'>) =>
    float(1).sub(smoothstep(edge.sub(aa), edge.add(aa), value));

  // The 2 × 2 cells whose centers are nearest: any rosette reaching this pixel is in one of them.
  const corner = floor(grid.sub(0.5));
  let sharp: Node<'float'> = float(0);
  let covered: Node<'float'> = float(0);
  for (const [i, j] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    const id = corner.add(vec2(i, j));
    // The center uses the raw id (so it sits next to this pixel); the hash uses the wrapped one.
    const key = aroundId(id, ROSETTES_PER_TURN);
    const a = hash(key, [12.9898, 78.233, 43758.5453]);
    const b = hash(key, [39.3468, 11.135, 24634.6345]);
    const c = hash(key, [73.156, 52.235, 15731.743]);
    const d = hash(key, [45.164, 94.673, 35412.237]);
    const center = id.add(0.5).add(
      vec2(c, d)
        .sub(0.5)
        .mul(2 * ROSETTE_JITTER),
    );
    const p = grid.sub(center);
    const angle = atan(p.y, p.x);
    const turn = a.mul(2 * Math.PI);
    const scale = b.mul(1 - ROSETTE_MIN_SCALE).add(ROSETTE_MIN_SCALE);
    // The outline waves with three and five lobes, the thickness with two.
    const radius = float(ROSETTE_RADIUS)
      .mul(scale)
      .mul(
        sin(angle.mul(3).add(turn))
          .mul(0.14)
          .add(sin(angle.mul(5).add(turn.mul(2.3))).mul(0.07))
          .add(1),
      );
    const halfWidth = float(ROSETTE_RING)
      .mul(scale)
      .mul(
        sin(angle.mul(2).add(turn.mul(1.7)))
          .mul(0.35)
          .add(1),
      );
    const r = length(p);
    // Two waves peak together in two to four uneven places: gaps that break the ring apart.
    const wave = sin(angle.mul(2).add(turn.mul(3.1)))
      .mul(0.6)
      .add(sin(angle.mul(3).add(turn.mul(5.3))).mul(0.5));
    const gaps = smoothstep(0.56, 0.66, wave);
    const ring = below(abs(r.sub(radius)), halfWidth).mul(float(1).sub(gaps));
    const inside = below(r, radius.sub(halfWidth));
    sharp = sharp.max(ring).max(inside.mul(ROSETTE_FILL));
    covered = covered.max(below(r, radius.add(halfWidth)));
  }

  // Small, slightly oval spots on a finer grid, in about a third of its cells, outside rosettes.
  const spots = vec2(place.across, place.up).mul(SPOTS_PER_TURN);
  const spotId = floor(spots);
  const sa = hash(spotId, [27.619, 57.583, 31415.9265]);
  const sb = hash(spotId, [91.317, 23.719, 27182.8182]);
  const q = fract(spots).sub(0.5).sub(vec2(sa, sb).sub(0.5).mul(0.5));
  const spotAa = aa.mul(SPOTS_PER_TURN / ROSETTES_PER_TURN);
  const spot = float(1)
    .sub(
      smoothstep(
        float(SPOT_RADIUS).sub(spotAa),
        float(SPOT_RADIUS).add(spotAa),
        length(q.mul(vec2(0.8, 1.2))),
      ),
    )
    .mul(sb.greaterThan(0.65).select(1, 0))
    .mul(float(1).sub(covered));

  // Average coverage when rosettes shrink toward a pixel, so the print never shimmers far away.
  return mix(sharp.max(spot), float(0.3), smoothstep(0.15, 0.4, aa));
}

/** Relative luminance (0 dark to 1 light) of an sRGB color. */
function luminance(color: THREE.Color): number {
  const c = color.clone().convertLinearToSRGB();
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** Above this luminance a fabric gets a darker print; below it, a lighter one. */
const LIGHT_FABRIC = 0.45;

/**
 * The print color for a fabric color: a deeper shade of it on light fabric (taupe dots on ivory),
 * and a near-white tint of it on dark fabric (blush-white on wine), so the print always reads.
 * Gingham is symmetric, so a light check on a dark ground still reads as gingham.
 */
export function printColor(fabric: string): THREE.Color {
  const base = new THREE.Color(fabric);
  return luminance(base) > LIGHT_FABRIC
    ? base.clone().multiplyScalar(0.55)
    : base.clone().lerp(new THREE.Color(0xffffff), 0.78);
}
