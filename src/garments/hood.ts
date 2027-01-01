import type { Vec3 } from '../engines/types';
import {
  add,
  aroundAt,
  cross,
  length,
  lerp,
  MeshBuilder,
  normalize,
  range,
  scale,
  smooth,
  sub,
} from './meshBuilder';

/**
 * A hood, built as it lies when pushed back: a pouch around the neck, deepest between the shoulder
 * blades, with its opening on top. Its cloth runs out from the neckline, over the garment, to the
 * pouch's fold (`halfWidth`, `drop`), turns there and comes back up as the layer seen from outside,
 * to the opening's edge (the face edge of a hood worn up). So from behind the hood shows its outside,
 * and its lining only from above.
 */
export interface HoodParams {
  /** How far the pouch reaches over each shoulder, from the side of the neckline, meters. */
  readonly overShoulder: number;
  /** How far the pouch hangs down the back, from the neckline at the back of the neck, meters. */
  readonly drop: number;
  /** How high the hood rises from the neckline before it turns over, meters. */
  readonly stand: number;
  /** How thick the pouch is, front to back: at its deepest, and over the shoulders, meters. */
  readonly thickness: number;
  readonly sideThickness: number;
  /** How far outside the neckline the opening's edge runs, at the sides and at the back, meters. */
  readonly openSide: number;
  readonly openBack: number;
  /** How high the opening's edge stands over the garment, at the front and sides and at the back, meters. */
  readonly openHeight: number;
  readonly openHeightBack: number;
}

/**
 * The garment's upper part as a hood lies on it: rows of vertices from the neckline and the shoulder
 * seams down, for the front and the back, each from one side of the body to the other.
 */
export interface HoodBed {
  readonly front: readonly (readonly Vec3[])[];
  readonly back: readonly (readonly Vec3[])[];
}

/** A place on the bed: sideways, and how far back over it from the shoulder line (front negative). */
type Flat = readonly [x: number, q: number];

/**
 * Builds the hood on the neckline `loop` (closed, starting at the front center and heading towards
 * -x), lying on `bed` with `gap` of air under it. The neckline's edges are split in two for the
 * hood, which is much wider than the neck. Every column is a cross-section of the pouch, resampled to
 * even rows, so the columns by the chin have one row and the one down the back about twenty.
 */
export function buildHood(
  out: MeshBuilder,
  loop: readonly number[],
  hood: HoodParams,
  bed: HoodBed,
  gap: number,
  rowSpacing: number,
): void {
  const L = loop.length;
  const surface = bedSurface(bed);
  // Both halves are built from the same numbers: the half towards -x, and its mirror. The neckline
  // from the front center to the back center, and how far along it each vertex is.
  const line = loop.slice(0, L / 2 + 1).map((i) => out.position(i));
  const arc = arcLengths(line);
  const total = arc[L / 2];
  const flat = (p: Vec3): Flat => [p[0], -p[2]];
  /** The hood's columns: which of the neckline's edges they rise from, and where on it. */
  const stops = [{ edge: 0, f: 0 }];
  const splits = range(0, L / 2 - 1).map((edge) =>
    Math.max(2, Math.round((arc[edge + 1] - arc[edge]) / (rowSpacing / HOOD_FULLNESS))),
  );
  splits.forEach((k, edge) => stops.push(...range(1, k).map((i) => ({ edge, f: i / k }))));
  // Where the side of the neck is: the neckline's vertex on the shoulder line.
  const sideVertex = line.findIndex((p) => p[2] <= 1e-6);
  const side = arc[sideVertex] / total;
  const neckHalf = Math.max(...line.map((p) => Math.abs(p[0])));
  const [neckFront, neckBack] = [line[0][2], -line[L / 2][2]];
  const fold = ovalAt(neckHalf + hood.overShoulder, neckFront, neckBack + hood.drop, side);
  const opening = ovalAt(
    neckHalf + hood.openSide,
    neckFront + hood.openSide / 2,
    neckBack + hood.openBack,
    side,
  );

  const sections = stops.slice(1).map(({ edge, f }) => {
    const from = mix3(line[edge], line[edge + 1], f);
    const s = lerp(arc[edge], arc[edge + 1], f) / total;
    const base = flat(from);
    const open = smooth(clamp(s / (HOOD_FRONT * side)));
    const away = smooth(clamp((s / side - HOOD_CHIN) / (1 - HOOD_CHIN)));
    const behind = smooth(clamp((s - side) / (1 - side)));
    const thickness = lerp(hood.sideThickness, hood.thickness, behind);
    const section = crossSection(base, mix(base, fold(s), away), mix(base, opening(s), open), {
      stand: hood.stand * open * lerp(1, HOOD_STAND_BEHIND, behind),
      gap: gap * away,
      thickness: thickness * away,
      openHeight: lerp(hood.openHeight * open, hood.openHeightBack, behind),
    });
    // Up over the chest the hood stands; lying on the shoulders and the back it follows them.
    const upright = 1 - smooth(clamp((s / side - HOOD_FRONT) / (1 - HOOD_FRONT)));
    const points = section.map(({ at, h, up }) => {
      const { point, normal } = surface(at);
      return add(point, scale(normalize(mix3(normal, [0, 1, 0], Math.max(upright, up))), h));
    });
    points[0] = from;
    // At the throat there is no pouch yet, only an edge standing up: the section unfolds there into
    // the straight line from the neckline to the opening.
    const folded = smooth(clamp((s / side - HOOD_UNFOLDED) / (1 - HOOD_UNFOLDED)));
    const curve = [from, ...evenly(points, SECTION_STEPS)];
    const end = curve[SECTION_STEPS];
    const opened: Vec3 = [end[0], Math.max(end[1], from[1] + hood.openHeight * open), end[2]];
    const shape = curve.map((p, i) => mix3(mix3(from, opened, i / SECTION_STEPS), p, folded));
    const rows = Math.round(lineLength(shape) / rowSpacing);
    return { s, rows: evenly(shape, Math.max(1, rows)) };
  });
  const place = ({ s, rows }: (typeof sections)[number], mirrored: boolean): number[] => {
    const turn = mirrored ? 2 - s : s;
    return rows.map((p, k) => {
      const vertex = out.add([mirrored ? -p[0] : p[0], p[1], p[2]], aroundAt(1 / 4 + turn / 2), [
        turn / 2,
        2 + (k + 1) / rows.length,
      ]);
      out.setStiffness(vertex, lerp(1, HOOD_STIFFNESS, smooth(clamp((k + 1) / HOOD_STIFF_ROWS))));
      return vertex;
    });
  };
  const columns: number[][] = [
    [loop[0]],
    ...sections.map((c) => place(c, false)),
    ...sections
      .slice(0, -1)
      .reverse()
      .map((c) => place(c, true)),
    [loop[0]],
  ];

  // Winding: the hood's first edges run against the neckline's.
  const flip = out.hasEdge(loop[0], loop[1]);
  const face = (a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return;
    if (flip) out.triangle(b, a, c);
    else out.triangle(a, b, c);
  };
  // The first row, fanned out from the neckline's edges.
  let c = 0;
  [...splits, ...[...splits].reverse()].forEach((k, i) => {
    const [a, b] = [loop[i], loop[(i + 1) % L]];
    const middle = Math.floor(k / 2);
    for (let j = 0; j < k; j++) face(j < middle ? a : b, columns[c + j + 1][0], columns[c + j][0]);
    face(a, b, columns[c + middle][0]);
    c += k;
  });
  for (let c = 0; c + 1 < columns.length; c++) {
    const [a, b] = [columns[c], columns[c + 1]];
    let [i, j] = [0, 0];
    while (i < a.length - 1 || j < b.length - 1) {
      const nextA = i < a.length - 1 ? (i + 1) / (a.length - 1) : Infinity;
      const nextB = j < b.length - 1 ? (j + 1) / (b.length - 1) : Infinity;
      if (a.length === b.length) {
        if (flip) out.quad(b[j], a[i], a[i + 1], b[j + 1], c + i);
        else out.quad(a[i], b[j], b[j + 1], a[i + 1], c + i);
        i++;
        j++;
      } else if (nextA <= nextB) {
        face(a[i], b[j], a[i + 1]);
        i++;
      } else {
        face(a[i], b[j], b[j + 1]);
        j++;
      }
    }
  }
}

/** One column of the pouch as points over the bed: where, and how high above it. */
function crossSection(
  base: Flat,
  fold: Flat,
  opening: Flat,
  size: { stand: number; gap: number; thickness: number; openHeight: number },
): { at: Flat; h: number; up: number }[] {
  const { stand, gap, thickness, openHeight } = size;
  const width = Math.hypot(fold[0] - base[0], fold[1] - base[1]);
  const k = Math.min(1, width / HOOD_ROLL_WIDTH);
  const reach = (w: number) => mix(base, fold, width > 0 ? Math.min(1, (w * k) / width) : 0);
  const points = [{ at: base, h: 0, up: 0 }];
  // Up from the neckline, over, and down onto the bed.
  const roll = [
    [0.003, 0.55 * stand],
    [0.012, stand],
    [0.03, lerp(gap, stand, 0.75)],
    [0.055, lerp(gap, stand, 0.25)],
    [HOOD_ROLL, gap],
  ];
  for (const [w, h] of roll) points.push({ at: reach(w), h, up: 0 });
  // Along the bed to the fold, around it, and back over the outside to the opening.
  const lie = Math.min(1, (HOOD_ROLL * k) / Math.max(width, 1e-6));
  for (const f of [0.35, 0.7])
    points.push({ at: mix(base, fold, lerp(lie, HOOD_TURN, f)), h: gap, up: 0 });
  for (let i = 0; i <= TURN_STEPS; i++) {
    const a = (Math.PI / 2) * (i / TURN_STEPS);
    points.push({
      at: mix(base, fold, lerp(HOOD_TURN, 1, Math.sin(a))),
      h: gap + (thickness / 2) * (1 - Math.cos(a)),
      up: 0,
    });
  }
  for (let i = 1; i <= OUTSIDE_STEPS; i++) {
    const t = i / OUTSIDE_STEPS;
    const bulge = gap + thickness * lerp(0.5, 1, Math.sin((Math.PI / 2) * Math.min(1, t * 2.2)));
    const end = smooth(clamp((t - 0.35) / 0.65));
    points.push({
      at: mix(fold, opening, t),
      h: lerp(bulge, Math.max(gap, openHeight), end),
      up: HOOD_OPEN_UP * end,
    });
  }
  return points;
}

/**
 * An oval over the bed as wide as `side` to each side, reaching `front` ahead of the shoulder line
 * and `back` behind it: the place at `s`, 0 at the front center and 1 at the back center, towards -x,
 * evenly spaced along each of its two quarters, which meet at `HOOD_SIDE`.
 */
function ovalAt(halfWidth: number, front: number, back: number, side: number): (s: number) => Flat {
  const quarter = (reach: number) => {
    const points = Array.from({ length: OVAL_STEPS + 1 }, (_, i): Flat => {
      const a = (Math.PI / 2) * (i / OVAL_STEPS);
      return [
        -halfWidth * Math.cos(a) ** (2 / OVAL_ROUND),
        reach * Math.sin(a) ** (2 / OVAL_ROUND),
      ];
    });
    return (f: number) => along(points, f);
  };
  const [ahead, behind] = [quarter(-front), quarter(back)];
  return (s) => (s < side ? ahead(1 - s / side) : behind((s - side) / (1 - side)));
}

/** The point a share `f` of the way along a line of points. */
function along(points: readonly Flat[], f: number): Flat {
  const total = arcLengths(points.map(([x, q]): Vec3 => [x, q, 0]));
  const want = clamp(f) * total[total.length - 1];
  let i = 0;
  while (i < points.length - 2 && total[i + 1] < want) i++;
  return mix(points[i], points[i + 1], (want - total[i]) / (total[i + 1] - total[i]));
}

/** The bed's point and outward normal at a place on it. */
function bedSurface(bed: HoodBed): (at: Flat) => { point: Vec3; normal: Vec3 } {
  // A slice down the bed at `x`. Cloth cut flat falls away under the neckline (on the hanger); the
  // hood hangs plumb from there instead of following it in.
  const sorted = (rows: HoodBed['front']) =>
    rows.map((row) => [...row].sort((a, b) => a[0] - b[0]));
  const [front, back] = [sorted(bed.front), sorted(bed.back)];
  const slice = (rows: HoodBed['front'], x: number): Vec3[] => {
    let out = 0;
    return rows.map((row) => {
      let i = 0;
      while (i < row.length - 2 && row[i + 1][0] < x) i++;
      const [a, b] = [row[i], row[i + 1]];
      const p = mix3(a, b, clamp((x - a[0]) / (b[0] - a[0])));
      out = Math.max(out, Math.abs(p[2]));
      return [p[0], p[1], Math.sign(p[2]) * out];
    });
  };
  const onCloth = (x: number, q: number): Vec3 => {
    const line = slice(q < 0 ? front : back, x);
    let left = Math.abs(q) - Math.abs(line[0][2]);
    // Between the neckline and the shoulder line there is no cloth: the neckline's own height.
    if (left <= 0) return [x, line[0][1], -q];
    for (let i = 1; i < line.length; i++) {
      const step = length(sub(line[i], line[i - 1]));
      if (left <= step) return mix3(line[i - 1], line[i], left / step);
      left -= step;
    }
    return line[line.length - 1];
  };
  // The shoulder line of a flat cut is a knife's edge. The hood goes over it as over a ball.
  const overRidge = (x: number, q: number): Vec3 => {
    const [, y, z] = onCloth(x, q);
    const over = range(-RIDGE_STEPS, RIDGE_STEPS).map((i) => {
      const d = (i / RIDGE_STEPS) * RIDGE_REACH;
      return onCloth(x, q + d)[1] - d ** 2 / (2 * RIDGE_RADIUS);
    });
    return [x, Math.max(y, ...over), z];
  };
  // Worked out once on a grid, and read between its points: a column asks for hundreds of places.
  const grid = new Map<string, Vec3>();
  const node = (i: number, j: number): Vec3 => {
    const key = `${i},${j}`;
    const known = grid.get(key);
    if (known) return known;
    const p = overRidge(i * BED_GRID, j * BED_GRID);
    grid.set(key, p);
    return p;
  };
  const point = ([x, q]: Flat): Vec3 => {
    const [i, j] = [Math.floor(x / BED_GRID), Math.floor(q / BED_GRID)];
    const [f, g] = [x / BED_GRID - i, q / BED_GRID - j];
    return mix3(
      mix3(node(i, j), node(i + 1, j), f),
      mix3(node(i, j + 1), node(i + 1, j + 1), f),
      g,
    );
  };
  return ([x, q]) => {
    const d = NORMAL_REACH;
    const down = sub(point([x, q + d]), point([x, q - d]));
    const side = sub(point([x + d, q]), point([x - d, q]));
    // Over the shoulder line the hood rides on top, however sharp the bed's ridge is there.
    const ridge = smooth(clamp(1 - Math.abs(q) / RIDGE_REACH));
    return {
      point: point([x, q]),
      normal: normalize(mix3(normalize(cross(side, down)), [0, 1, 0], ridge)),
    };
  };
}

/** `line` without its first point, as `rows` evenly spaced points. */
export function evenly(line: readonly Vec3[], rows: number): Vec3[] {
  const total = arcLengths(line);
  const all = total[total.length - 1];
  let i = 0;
  return Array.from({ length: rows }, (_, k) => {
    const want = (all * (k + 1)) / rows;
    while (i < line.length - 2 && total[i + 1] < want) i++;
    return mix3(line[i], line[i + 1], (want - total[i]) / Math.max(1e-9, total[i + 1] - total[i]));
  });
}

export const lineLength = (line: readonly Vec3[]): number => arcLengths(line)[line.length - 1];

/** How far along a line of points each one is, meters. */
function arcLengths(line: readonly Vec3[]): number[] {
  const total = [0];
  for (let i = 1; i < line.length; i++)
    total.push(total[i - 1] + length(sub(line[i], line[i - 1])));
  return total;
}

const clamp = (t: number): number => Math.min(1, Math.max(0, t));
const mix = (a: Flat, b: Flat, t: number): Flat => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/**
 * Along the neckline from the front center (0) to the side of the neck (1): where the hood starts to
 * lean out from standing at the throat, and where it has its full height.
 */
const HOOD_CHIN = 0.4;
const HOOD_FRONT = 0.3;
/** Where along the same stretch the hood starts to fold over into the pouch. */
const HOOD_UNFOLDED = 0.45;
/** How many of the hood's columns there are to a neckline row spacing: how full it is cut. */
const HOOD_FULLNESS = 2;
/** Width of the roll from the stand onto the bed, meters; columns shorter than this roll tighter. */
const HOOD_ROLL = 0.08;
const HOOD_ROLL_WIDTH = 0.12;
/** How far the opening's edge turns from standing off the bed to standing straight up (0 to 1). */
const HOOD_OPEN_UP = 0.6;
/** Points `crossSection` shapes the fold and the outside with, before they are spaced evenly. */
const SECTION_STEPS = 48;
const TURN_STEPS = 8;
const OUTSIDE_STEPS = 12;
/** Share of the way to the fold after which the cloth starts to turn. */
const HOOD_TURN = 0.85;
/** How much of its stand the hood keeps at the back of the neck, where the opening's edge is close. */
const HOOD_STAND_BEHIND = 0.65;
/** The fold's outline: a superellipse of this exponent (2 is an ellipse), measured in steps. */
const OVAL_ROUND = 2.3;
const OVAL_STEPS = 64;
/** Spacing of the grid the bed is measured on, meters. */
const BED_GRID = 0.01;
/** How far to each side the bed's slope is measured, meters. */
const NORMAL_REACH = 0.03;
/** How far from the shoulder line the hood stands straight up from it, fading out, meters. */
const RIDGE_REACH = 0.07;
/** The ball the hood goes over the shoulder line on: its radius, meters, and the steps it is felt in. */
const RIDGE_RADIUS = 0.08;
const RIDGE_STEPS = 6;
/**
 * The hood's bending stiffness over the fabric's (`ClothSpec.stiffness`): a hood is a lined,
 * double-layered shell that holds its round shape, so the pouch keeps its body instead of collapsing.
 * It ramps up over its first rows from the neckline.
 */
const HOOD_STIFFNESS = 30;
const HOOD_STIFF_ROWS = 3;
