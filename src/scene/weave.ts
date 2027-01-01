import {
  Fn,
  If,
  abs,
  atan,
  attribute,
  cameraProjectionMatrix,
  clamp,
  dFdx,
  dFdy,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  mix,
  mod,
  normalView,
  normalViewGeometry,
  positionView,
  positionViewDirection,
  screenSize,
  select,
  sign,
  smoothstep,
  step,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';

/*
 * What a fabric is made of, seen up close: threads, stitches, fuzz, seams and hems, computed in the
 * garment's fragment shader (no image textures to license).
 *
 * Each structure gives a **tone** (a multiplier on the color, 1 on average, so nothing gets darker
 * as the camera leaves) and a **tilt** of the normal (how the thread's round surface leans across
 * and up the cloth), which is what makes threads catch the light one by one. Satin's
 * long threads lean only sideways, and its highlight is stretched along them by the material (see
 * `ClothMaterial`).
 *
 * Coordinates are the ones lace and prints use (`around`, `upTurns`), counted in cells: whole
 * numbers per turn, so a weave meets itself at the back and follows the cloth as it moves.
 *
 * Every structure fades before a cell gets as small as a couple of pixels (see `visibility`), so it
 * never shimmers and the garment looks as it always did from the default distance.
 */

type Float = Node<'float'>;
type Color = Node<'vec3'> | Node<'color'>;

/** How a fabric is made. */
export type WeaveKind = 'plain' | 'satin' | 'gauze' | 'knit' | 'pile' | 'fuzz';

/** A fabric's structure up close (see `Fabric.weave`). */
export interface Weave {
  readonly kind: WeaveKind;
  /** Threads (or knitted columns) once around the body; a whole number, so they meet at the back. */
  readonly perTurn: number;
  /** How strongly it shows, 1 being the structure's own strength. */
  readonly strength?: number;
}

/** Rows of stitches along the hem and the cuffs (see `Fabric.hem`), meters. */
export interface HemStitch {
  /** How far above the edge the (lower) row runs. */
  readonly height: number;
  /** One row, or two as a tee's double needle leaves. */
  readonly rows: 1 | 2;
}

/** What the shader knows about how the garment is sewn. */
export interface Sewing {
  readonly hem?: HemStitch;
  /** Height of a rib band, meters: it is sewn on, so a seam runs along its top. */
  readonly ribHeight?: number;
}

/** A structure's effect on a point of the cloth. */
interface Relief {
  /** Multiplier on the color, about 1 on average. */
  readonly tone: Float;
  /** Lean of the surface around the garment and up it (0 is flat, 1 is 45 degrees). */
  readonly tilt: Node<'vec2'>;
}

/** The girth cell sizes are worked out for, meters: about a size S body. */
const NOMINAL_TURN = 1.15;
/** Pixels per cell where a structure starts to show, and where it shows fully. */
const CELL_PIXELS_GONE = 2.4;
const CELL_PIXELS_FULL = 5;

/**
 * How big a pixel is on the cloth at this point, meters: from the distance, the field of view and
 * the picture's height, over how squarely the cloth faces the eye. Not `fwidth`: that is constant
 * over a triangle, so fades by it show the mesh.
 */
function pixelOnCloth(): Float {
  const perPixel = positionView.z
    .negate()
    .mul(2)
    .div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y));
  const facing = normalViewGeometry.dot(positionViewDirection).abs();
  return perPixel.div(facing.max(0.15));
}

/** 1 where a cell this big (meters) spans enough pixels to be drawn, easing to 0 where it doesn't. */
function visibility(cell: number): Float {
  return smoothstep(CELL_PIXELS_GONE, CELL_PIXELS_FULL, float(cell).div(pixelOnCloth()));
}

/** Where a pixel lies on the cloth, for its threads. */
interface ClothPlace {
  /** Across and up the threads, in turns of the body (see `GarmentMesh.turnScale`, `upTurns`). */
  readonly turns: Node<'vec2'>;
  /** How `turns` changes along the screen's x and y; only the direction matters. */
  readonly acrossSlope: Node<'vec2'>;
  readonly upSlope: Node<'vec2'>;
  /** How far around the garment is at this height, meters. */
  readonly girth: Float;
}

/** Slopes are taken in thousandths, so products of per-pixel changes stay inside a float's range. */
const SLOPE_SCALE = 1000;

/** A place counted around the body and up from the hem. */
function aroundTheBody(): ClothPlace {
  const around = attribute<'vec2'>('around', 'vec2');
  const turnScale = attribute<'float'>('turnScale', 'float');
  const turn = atan(around.y, around.x)
    .div(2 * Math.PI)
    .add(0.5)
    .mul(turnScale);
  return {
    turns: vec2(turn, attribute<'float'>('upTurns', 'float')),
    // The angle's own slope, not the wrapped turn's: it doesn't jump at the back.
    acrossSlope: screenSlope(around.y)
      .mul(around.x)
      .sub(screenSlope(around.x).mul(around.y))
      .mul(SLOPE_SCALE),
    upSlope: slopeUpTheGarment(),
    girth: turnScale.mul(NOMINAL_TURN),
  };
}

/**
 * A place on the flat piece the garment is cut from (see `GarmentMesh.cut`), where threads run
 * straight. Counting around a flared skirt instead would stretch them several times at its hem.
 */
function onTheCut(): ClothPlace {
  const cut = attribute<'vec2'>('cut', 'vec2');
  return {
    turns: cut.div(NOMINAL_TURN),
    acrossSlope: screenSlope(cut.x).mul(SLOPE_SCALE),
    upSlope: screenSlope(cut.y).mul(SLOPE_SCALE),
    girth: length(cut).mul(2 * Math.PI),
  };
}

/** How the height above the hem changes along the screen's x and y. */
function slopeUpTheGarment(): Node<'vec2'> {
  return screenSlope(attribute<'float'>('upTurns', 'float')).mul(SLOPE_SCALE);
}

/** How a pixel's neighbors change a value along the screen's x and y. */
function screenSlope(value: Float): Node<'vec2'> {
  return vec2(dFdx(value), dFdy(value));
}

/**
 * The direction on the surface (view space, unit length) in which a value grows, given its slope on
 * the screen (Mikkelsen, "Bump Mapping Unparametrized Surfaces on the GPU").
 */
function growth(slope: Node<'vec2'>): Node<'vec3'> {
  // Millimeters, so products of per-pixel changes stay well inside a float's range.
  const px = dFdx(positionView).mul(1000);
  const py = dFdy(positionView).mul(1000);
  const r1 = py.cross(normalViewGeometry);
  const r2 = normalViewGeometry.cross(px);
  const g = r1
    .mul(slope.x)
    .add(r2.mul(slope.y))
    .mul(sign(px.dot(r1)));
  return g.div(length(g).max(1e-9));
}

/** The normal of the cloth leaning by a weave's and a seam's tilt, for a material's `normalNode`. */
function tiltedNormal(
  place: ClothPlace,
  weave: Node<'vec2'>,
  sewing: Node<'vec2'> | null,
): Node<'vec3'> {
  const threads = normalView
    .sub(growth(place.acrossSlope).mul(weave.x))
    .sub(growth(place.upSlope).mul(weave.y));
  // Hems run around the garment whichever way its threads do.
  return (sewing ? threads.sub(growth(slopeUpTheGarment()).mul(sewing.y)) : threads).normalize();
}

/** The direction across the threads that run up the cloth (view space, unit length). */
export function acrossThreads(flatCut: boolean): Node<'vec3'> {
  return growth((flatCut ? onTheCut() : aroundTheBody()).acrossSlope);
}

/** Plain weave: every thread goes over one and under one, like a tiny basket (cotton poplin). */
function plainWeave(cells: Node<'vec2'>): Relief {
  const at = fract(cells).sub(0.5);
  const warpOnTop = mod(floor(cells.x).add(floor(cells.y)), 2).lessThan(0.5);
  // Across and along the thread on top.
  const across = select(warpOnTop, at.x, at.y);
  const along = select(warpOnTop, at.y, at.x);
  const groove = smoothstep(0.28, 0.5, abs(across));
  const dive = smoothstep(0.2, 0.5, abs(along));
  // The mean over a cell is about 0.9; dividing by it keeps the color.
  const tone = float(1).sub(groove.mul(0.17)).sub(dive.mul(0.1)).div(0.93);
  const lean = vec2(across.mul(0.7), along.mul(0.45));
  return { tone, tilt: select(warpOnTop, lean, lean.yx) };
}

/**
 * Satin (five-harness): long threads run up the cloth, each held by a crossing thread once every five
 * rows, never next to its neighbor's. Cells are a thread wide and half a thread's float tall.
 */
function satinWeave(cells: Node<'vec2'>): Relief {
  const column = floor(cells.x);
  const x = fract(cells.x).sub(0.5);
  // Each column's ties sit two rows further up than the last one's.
  const row = fract(cells.y.mul(SATIN_ROWS).add(column.mul(0.4))).sub(0.5);
  const tie = smoothstep(0.12, 0.04, abs(row)).mul(smoothstep(0.5, 0.25, abs(x)));
  const groove = smoothstep(0.25, 0.5, abs(x));
  const tone = float(1).sub(groove.mul(0.08)).sub(tie.mul(SATIN_TIE_SHADE)).div(0.957);
  // Level in the groove too: satin's highlight is narrow across the threads, and a lean that flips
  // there from one thread to the next drew hard, jagged lines.
  const lean = x
    .mul(2 * Math.PI)
    .sin()
    .mul(SATIN_LEAN);
  return { tone, tilt: vec2(lean, row.mul(tie).mul(0.9)) };
}

/** Ties up one satin thread per thread-width of height. */
const SATIN_ROWS = 0.22;
/** How far a satin thread's sides lean (0 is flat, 1 is 45 degrees). */
const SATIN_LEAN = 0.07;
/** How much darker a tie is than the thread it holds down. */
const SATIN_TIE_SHADE = 0.16;

/** Stockinette knit: columns of little Vs, as on a tee's right side. */
function knit(cells: Node<'vec2'>): Relief {
  const x = fract(cells.x).sub(0.5);
  const side = abs(x);
  // Each leg of a V rises outward from the column's middle; courses are a bit flatter than wide.
  const course = fract(cells.y.mul(KNIT_COURSES).sub(side.mul(1.5))).sub(0.5);
  const leg = side.sub(0.25).mul(4); // -1..1 across one leg
  const between = smoothstep(0.55, 1, abs(leg));
  const loop = smoothstep(0.2, 0.5, abs(course));
  const tone = float(1).sub(between.mul(0.2)).sub(loop.mul(0.2)).div(0.9);
  return { tone, tilt: vec2(leg.mul(sign(x)).mul(0.3), course.mul(0.75)) };
}

/** Knitted rows per column width. */
const KNIT_COURSES = 1.25;

/** Three random numbers (0..1) for a lattice point (Dave Hoskins, "Hash without Sine", MIT). */
function hash3(point: Node<'vec3'>): Node<'vec3'> {
  const scaled = fract(point.mul(vec3(0.1031, 0.103, 0.0973)));
  const p = scaled.add(scaled.dot(scaled.yxz.add(33.33)));
  return fract(p.xxy.add(p.yxx).mul(p.zyx));
}

/**
 * Gradient noise, three channels, about -1 to 1. Each lattice point's one random vector serves all
 * three channels with its components rotated, so it takes 8 hashes, a fraction of what three's
 * `mx_noise_vec3` costs. (Plain value noise is as cheap, but it looks like blocky pixels.)
 */
function softNoise(point: Node<'vec3'>): Node<'vec3'> {
  const cell = floor(point);
  const at = fract(point);
  const w = smoothstep(0, 1, at);
  const corner = (x: number, y: number, z: number) => {
    const g = hash3(cell.add(vec3(x, y, z)))
      .mul(2)
      .sub(1);
    const d = at.sub(vec3(x, y, z));
    return vec3(g.dot(d), g.yzx.dot(d), g.zxy.dot(d));
  };
  const edge = (y: number, z: number) => mix(corner(0, y, z), corner(1, y, z), w.x);
  const face = (z: number) => mix(edge(0, z), edge(1, z), w.y);
  return mix(face(0), face(1), w.z);
}

/**
 * Fibers with no order: velvet's cut pile (fine) and fleece's brushed fuzz (coarser, with clumps).
 * Noise in the cut's own space, so it has no seams anywhere. Only worked out where it shows: noise
 * is the dearest structure here, and from the default distance none of it does.
 */
function fibers(perMeter: number, clumps: number, shade: number, shown: Float): Relief {
  const rest = attribute<'vec3'>('rest', 'vec3');
  const n = Fn(() => {
    const noise = vec3(0).toVar();
    If(shown.greaterThan(0), () => {
      const fine = softNoise(rest.mul(perMeter));
      const broad = softNoise(rest.mul(perMeter * 0.31));
      noise.assign(mix(fine, broad, clumps).mul(FIBER_CONTRAST));
    });
    return noise;
  })().toVar();
  return { tone: float(1).add(n.x.mul(shade)), tilt: n.yz.mul(shade * 2.3) };
}

/** Evens the noise's spread out to what `shade` was tuned with. */
const FIBER_CONTRAST = 1.4;

/** The relief of a fabric's structure, faded where it would be too fine to draw. */
function weaveRelief(weave: Weave, place: ClothPlace): Relief {
  const cell = NOMINAL_TURN / weave.perTurn;
  const cells = place.turns.mul(weave.perTurn);
  // Where a sleeve joins the body its height starts again from the cuff, so one row of triangles
  // squeezes many cells together: leave that row plain.
  const squeezed = smoothstep(0.6, 0.9, fwidth(cells.y));
  const shown = visibility(cell)
    .mul(float(1).sub(squeezed))
    .mul(weave.strength ?? 1)
    .toVar();
  const relief = (() => {
    switch (weave.kind) {
      case 'plain':
      case 'gauze':
        return plainWeave(cells);
      case 'satin':
        return satinWeave(cells);
      case 'knit':
        return knit(cells);
      case 'pile':
        return fibers(0.5 / cell, 0.25, 0.3, shown);
      case 'fuzz':
        return fibers(0.5 / cell, 0.3, 0.16, shown);
    }
  })();
  return { tone: mix(float(1), relief.tone, shown), tilt: relief.tilt.mul(shown) };
}

/** Half a stitch's thickness, its length and the gap after it, meters. */
const STITCH_HALF_WIDTH = 0.0003;
const STITCH_LENGTH = 0.0022;
const STITCH_GAP = 0.0008;
/** Rows of a double needle, this far apart, meters. */
const NEEDLE_GAP = 0.006;
/** Half the width of the crease where two pieces are sewn together, meters. */
const SEAM_HALF_WIDTH = 0.0011;
/** A pixel's size on the cloth where seams start to fade, and where they are gone, meters. */
const SEWING_FULL = 0.0003;
const SEWING_GONE = 0.0008;

/** 1 on a line where `distance` (meters) is 0, `half` wide on each side, softened by a pixel. */
function line(distance: Float, half: number, pixel: Float): Float {
  const soft = pixel.mul(0.75).add(half * 0.3);
  return float(1).sub(
    smoothstep(float(half).sub(soft).max(0), float(half).add(soft), abs(distance)),
  );
}

/** A value's distance from where it is 0, meters, from its slope on the cloth. */
function metersFrom(value: Float, perMeter: Float): Float {
  return value.div(perMeter.max(1e-4));
}

/**
 * How the garment is sewn: stitches along the hems, creases down the side seams, under the arms,
 * around the armholes and along the top of a rib band.
 */
function sewingRelief(sewing: Sewing, { girth }: ClothPlace): Relief {
  const pixel = pixelOnCloth();
  const shown = smoothstep(SEWING_GONE, SEWING_FULL, pixel);
  const up = attribute<'float'>('fromHem', 'float');
  const around = attribute<'vec2'>('around', 'vec2');
  const turnScale = attribute<'float'>('turnScale', 'float');
  const onSleeve = step(turnScale, 0.97);

  // Side seams at both sides of the body; on a sleeve only the one under the arm (angle pi).
  const angle = atan(around.y, around.x).div(2 * Math.PI);
  const fromFirst = select(onSleeve.greaterThan(0.5), float(1), abs(angle));
  const sideSeam = line(
    fromFirst.min(float(0.5).sub(abs(angle))).mul(girth),
    SEAM_HALF_WIDTH,
    pixel,
  );
  // The armhole: where the body's girth starts to become the sleeve's.
  const scaleSlope = length(screenSlope(turnScale)).div(length(dFdx(positionView)).max(1e-6));
  const intoSleeve = metersFrom(float(1).sub(turnScale), scaleSlope);
  const armhole = line(intoSleeve.sub(SEAM_HALF_WIDTH * 2), SEAM_HALF_WIDTH, pixel).mul(
    step(turnScale, 0.9995),
  );
  const ribSeam =
    sewing.ribHeight === undefined
      ? float(0)
      : line(up.sub(sewing.ribHeight), SEAM_HALF_WIDTH, pixel);
  const crease = max(max(sideSeam, armhole), ribSeam).mul(shown);

  let stitches: Float = float(0);
  let fold: Float = float(0);
  if (sewing.hem) {
    const { height, rows } = sewing.hem;
    const pitch = STITCH_LENGTH + STITCH_GAP;
    const along = abs(fract(angle.mul(girth).div(pitch)).sub(0.5)).mul(pitch);
    const dash = smoothstep(
      float(STITCH_LENGTH / 2).add(pixel.mul(0.5)),
      float(STITCH_LENGTH / 2).sub(pixel.mul(0.5)),
      along,
    );
    const lower = line(up.sub(height), STITCH_HALF_WIDTH, pixel);
    const both =
      rows === 2 ? max(lower, line(up.sub(height + NEEDLE_GAP), STITCH_HALF_WIDTH, pixel)) : lower;
    stitches = both.mul(dash).mul(shown);
    // The cloth pulled in along the row: a soft dent on both sides of the thread.
    fold = line(up.sub(height), STITCH_HALF_WIDTH * 5, pixel).mul(shown);
  }
  const tone = float(1).sub(crease.mul(0.28)).sub(stitches.mul(0.3)).sub(fold.mul(0.08));
  // Below its stitches a hem is double cloth, so the row leans in from both sides.
  const dent = clamp(up.sub(sewing.hem?.height ?? 0).div(STITCH_HALF_WIDTH * 5), -1, 1);
  return { tone, tilt: vec2(0, dent.mul(fold).mul(-0.35)) };
}

/** The close-up look of a garment's cloth: what to do to its color, normal and opacity. */
export interface CloseUp {
  shade(base: Color): Color;
  readonly normal: Node<'vec3'>;
}

/** What `closeUp` needs to know about the garment. */
export interface CloseUpOptions {
  /** How it is sewn, or `null` when it draws its own seams (jeans). */
  readonly sewing: Sewing | null;
  /** Leaves out a band at the hem, up to this many meters, that isn't this fabric: a lace trim. */
  readonly solidAbove?: number;
  /** Whether the garment has a flat cut for its threads to run on (`GarmentMesh.cut`). */
  readonly flatCut: boolean;
}

/** Builds the close-up detail for a fabric. */
export function closeUp(weave: Weave, { sewing, solidAbove, flatCut }: CloseUpOptions): CloseUp {
  const place = flatCut ? onTheCut() : aroundTheBody();
  const cloth = weaveRelief(weave, place);
  const sewn = sewing ? sewingRelief(sewing, place) : null;
  const here =
    solidAbove === undefined ? float(1) : step(solidAbove, attribute<'float'>('fromHem', 'float'));
  const tone = mix(float(1), sewn ? cloth.tone.mul(sewn.tone) : cloth.tone, here);
  return {
    shade: (base) => base.mul(tone),
    normal: tiltedNormal(place, cloth.tilt.mul(here), sewn ? sewn.tilt.mul(here) : null),
  };
}

/** Half a gauze thread's width, in cells: the rest of the cell is open. */
const GAUZE_THREAD = 0.31;

/**
 * How much of a sheer weave's opacity is at this point: more on its threads, little in the holes
 * between them, 1 on average.
 */
export function gauzeCover(weave: Weave, flatCut: boolean): Float {
  const place = flatCut ? onTheCut() : aroundTheBody();
  const at = abs(fract(place.turns.mul(weave.perTurn)).sub(0.5));
  const thread = (distance: Float) =>
    float(1).sub(smoothstep(GAUZE_THREAD - 0.08, GAUZE_THREAD + 0.08, distance));
  const covered = max(thread(at.x), thread(at.y));
  const average = 1 - (1 - 2 * GAUZE_THREAD) ** 2;
  return mix(
    float(1),
    covered
      .mul(0.8)
      .add(0.2)
      .div(average * 0.8 + 0.2),
    visibility(NOMINAL_TURN / weave.perTurn),
  );
}
