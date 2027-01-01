import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { blend, smoothCurve, surfaceOf, type Field } from './skinSurface';
import { flexPoint, upTrunk, type SkinBone, type Joints, type Limbs } from './formRig';

/*
 * The drawn mannequin: one skin over the whole figure, from the crown to the soles, so its neck,
 * shoulders, arms and legs run into each other instead of meeting at seams. It is made here from
 * the mannequin's own capsules: a field (how far a point is from the figure) built out of a few
 * soft shapes, meshed once (`surfaceOf`), pressed back inside the capsules, and then bent by the
 * same bones as they are, on the GPU (a `SkinnedMesh`).
 */

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

/** The mannequin's capsules by part. It is mirrored, so only the +x limbs are given. */
export interface FigureParts {
  readonly neck: Capsule;
  readonly shoulders: Capsule;
  /** The torso's levels, top to bottom. */
  readonly levels: readonly Capsule[];
  /** The leg's capsules, top to bottom. */
  readonly leg: readonly Capsule[];
  readonly upperArm: Capsule;
  readonly forearm: Capsule;
  readonly hand: Capsule;
  readonly foot: Capsule;
}

/** Side of the skin's mesh, meters. */
const CELL = 0.008;
/** How far under its capsules the torso and the legs are drawn, so cloth on them never looks sunk in. */
const INSET = 0.005;
/** How far under the capsules' surface the whole skin stays at the least, meters. */
const LEAST_INSET = 0.001;
/** Passes of pressing the skin back under the capsules. */
const PRESSES = 4;

/** How squarely the torso turns at its sides: 2 is an ellipse, more is boxier. */
const TORSO_SQUARE = 2.3;
/**
 * The torso under the seat, where it runs into the thighs: how far below the lowest level (m), its
 * half-width and half-depth there, as fractions of that level's, and how far it has come to the
 * thighs' middle from the seat's, which is further back.
 */
const UNDER_SEAT: readonly (readonly [down: number, w: number, d: number, toLeg: number])[] = [
  [0.05, 0.95, 0.82, 0.5],
  [0.1, 0.86, 0.6, 1],
];
/** Which of the leg's capsules ends just under the crotch. */
const THIGH = 1;
/** The torso above its top level: its half-depth at the shoulders' height, meters. */
const SHOULDER_DEPTH = 0.039;

/** How far out along the shoulder capsule the drawn shoulder starts to slope down, 0 to 1. */
const SLOPE_FROM = 0.65;

/** Radius along the arm, meters: at the shoulder, mid upper arm, elbow, mid forearm and wrist. */
const UPPER_ARM = [0.0385, 0.0365, 0.0305] as const;
const FOREARM = [0.0305, 0.0315, 0.022] as const;

/**
 * The hand, hanging at ease: a palm, the fingers as one, curling in, and a thumb in front. Places are
 * (toward the body, past the wrist, forward) and half sizes the same way, meters.
 */
const PALM = { center: [0, 0.045, 0] as Vec3, half: [0.017, 0.052, 0.034] as Vec3 };
const FINGERS = { center: [0.008, 0.108, -0.005] as Vec3, half: [0.0125, 0.052, 0.025] as Vec3 };
const THUMB = {
  from: [0.005, 0.022, 0.018] as Vec3,
  to: [0.017, 0.082, 0.026] as Vec3,
  radii: [0.013, 0.0085],
};

/**
 * The foot: a heel, a ball and the toes, an outer edge that joins them on the floor (the arch is
 * what it leaves open inside) and an instep coming down from the ankle. Places are (out, up, forward
 * of the heel) and sizes, meters.
 */
const HEEL = { center: [0, 0.034, 0.001] as Vec3, half: [0.029, 0.033, 0.034] as Vec3 };
const BALL = { center: [0, 0.021, 0.122] as Vec3, half: [0.034, 0.019, 0.042] as Vec3 };
const TOES = { center: [0.001, 0.015, 0.157] as Vec3, half: [0.029, 0.0125, 0.034] as Vec3 };
const OUTER_EDGE = {
  from: [0.006, 0.024, 0.02] as Vec3,
  to: [0.012, 0.02, 0.11] as Vec3,
  radius: 0.02,
};
const INSTEP = {
  from: [0, 0.074, 0.034] as Vec3,
  to: [0, 0.03, 0.118] as Vec3,
  radii: [0.027, 0.018],
};
/** From the ankle down to the back of the heel. */
const TENDON = {
  from: [0, 0.074, 0.027] as Vec3,
  to: [0, 0.04, 0.008] as Vec3,
  radii: [0.027, 0.026],
};
/** The leg's radius where it meets the foot, meters: an ankle is narrower than its capsule. */
const ANKLE_RADIUS = 0.032;

/**
 * The head: a skull (an ellipsoid, deep from the brow to the back) and, under its front, a jaw (a
 * smaller one, narrower, ending in the chin), with no face. Centers and half sizes, meters.
 */
const SKULL = { center: [0, 1.726, 0] as Vec3, half: [0.072, 0.078, 0.082] as Vec3 };
const JAW = { center: [0, 1.688, 0.024] as Vec3, half: [0.063, 0.082, 0.058] as Vec3 };
/** The neck, from inside the chest to inside the skull, leaning into the head, and its radii. */
const NECK = {
  from: [0, 1.49, -0.004] as Vec3,
  to: [0, 1.66, 0.008] as Vec3,
  radii: [0.045, 0.04],
};

/** How softly each part runs into the next (see `blend`), meters. */
const SOFT = {
  shoulders: 0.012,
  neck: 0.03,
  arm: 0.022,
  hip: 0.006,
  groin: 0.035,
  ankle: 0.014,
  wrist: 0.02,
  hand: 0.012,
  thumb: 0.006,
  foot: 0.014,
  jaw: 0.02,
  head: 0.012,
};
/** How far from the middle the groin's fillet starts to fade, and ends, meters. */
const GROIN = { from: 0.07, to: 0.14 };
/** How far above the floor the soles are, so the two never flicker, meters. */
const SOLE_Y = 0.002;

/** A capsule's field, its radius going from `from` at `a` to `to` at `b`. */
function cone(a: Vec3, b: Vec3, from: number, to = from): Field {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length2 = dx * dx + dy * dy + dz * dz || 1;
  return (x, y, z) => {
    const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
    const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / length2));
    return distance(px - t * dx, py - t * dy, pz - t * dz) - (from + (to - from) * t);
  };
}

/** Length of a vector (`Math.hypot` is many times slower, and this runs millions of times). */
function distance(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

function ellipsoid({ center, half }: { center: Vec3; half: Vec3 }): Field {
  return (x, y, z) => {
    const a = (x - center[0]) / half[0];
    const b = (y - center[1]) / half[1];
    const c = (z - center[2]) / half[2];
    const r = distance(a, b, c);
    const growth = distance(a / half[0], b / half[1], c / half[2]);
    return growth < 1e-9 ? -Math.min(...half) : (r * (r - 1)) / growth;
  };
}

/** `across` (a distance within a level) for a solid that ends at heights `from` and `to`. */
function ended(across: number, y: number, from: number, to: number): number {
  const over = Math.max(from - y, y - to);
  if (over <= 0) return across;
  return across > 0 ? Math.sqrt(across * across + over * over) : Math.max(across, over);
}

/** The torso: a smooth loft through its levels, from between the thighs up into the shoulders. */
function torsoField({ levels, shoulders, leg }: FigureParts): Field {
  const seat = levels[levels.length - 1];
  const halfWidth = (c: Capsule) => Math.abs(c.a[0]) + c.radius - INSET;
  const rows = [
    ...UNDER_SEAT.map(([down, width, depth, toLeg]) => ({
      y: seat.a[1] - down,
      w: halfWidth(seat) * width,
      d: (seat.radius - INSET) * depth,
      z: seat.a[2] + (leg[THIGH].b[2] - seat.a[2]) * toLeg,
    })).reverse(),
    ...[...levels]
      .reverse()
      .map((c) => ({ y: c.a[1], w: halfWidth(c), d: c.radius - INSET, z: c.a[2] })),
    { y: shoulders.a[1], w: halfWidth(shoulders) - 0.02, d: SHOULDER_DEPTH, z: shoulders.a[2] },
  ];
  const at = rows.map((row) => row.y);
  const width = smoothCurve(
    at,
    rows.map((row) => row.w),
  );
  const depth = smoothCurve(
    at,
    rows.map((row) => row.d),
  );
  const middle = smoothCurve(
    at,
    rows.map((row) => row.z),
  );
  return (x, y, z) => {
    const [w, d] = [width(y), depth(y)];
    const a = Math.abs(x) / w;
    const b = Math.abs(z - middle(y)) / d;
    const r = (a ** TORSO_SQUARE + b ** TORSO_SQUARE) ** (1 / TORSO_SQUARE);
    // Too near the middle to measure a slope: well inside.
    if (r < 0.2) return ended(-0.8 * d, y, at[0], at[at.length - 1]);
    const growth = distance(
      (a / r) ** (TORSO_SQUARE - 1) / w,
      (b / r) ** (TORSO_SQUARE - 1) / d,
      0,
    );
    return ended((r - 1) / growth, y, at[0], at[at.length - 1]);
  };
}

/** The +x leg: a smooth limb along its capsules. */
function legField({ leg }: FigureParts): Field {
  const points = [...leg.map((c) => c.b)].reverse();
  const at = points.map((p) => p[1]);
  const radii = leg.map((c, i) =>
    i === leg.length - 1 ? ANKLE_RADIUS : (c.radius + leg[i + 1].radius) / 2 - INSET,
  );
  const out = smoothCurve(
    at,
    points.map((p) => p[0]),
  );
  const middle = smoothCurve(
    at,
    points.map((p) => p[2]),
  );
  const radius = smoothCurve(at, [...radii].reverse());
  return (x, y, z) =>
    ended(distance(x - out(y), z - middle(y), 0) - radius(y), y, at[0], at[at.length - 1]);
}

/** The +x shoulder: level where straps rest, then sloping down into the top of the arm. */
function shoulderField({ shoulders, upperArm }: FigureParts): Field {
  const radius = shoulders.radius - INSET;
  const [, y, z] = shoulders.a;
  const edge: Vec3 = [Math.abs(shoulders.a[0]) * SLOPE_FROM, y, z];
  const level = cone([0, y, z], edge, radius);
  const slope = cone(edge, upperArm.a, radius, UPPER_ARM[0]);
  return (x, y, z) => Math.min(level(x, y, z), slope(x, y, z));
}

/** The +x arm, shoulder to wrist, its radius changing smoothly along each half. */
function armField({ upperArm, forearm }: FigureParts): Field {
  const half = ({ a, b }: Capsule, radii: readonly number[]): Field => {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const length2 = dx * dx + dy * dy + dz * dz;
    const radius = smoothCurve([0, 0.5, 1], radii);
    return (x, y, z) => {
      const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
      const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / length2));
      return distance(px - t * dx, py - t * dy, pz - t * dz) - radius(t);
    };
  };
  const [upper, lower] = [half(upperArm, UPPER_ARM), half(forearm, FOREARM)];
  return (x, y, z) => Math.min(upper(x, y, z), lower(x, y, z));
}

/** The +x hand along its arm, its palm towards the body. */
function handField({ forearm }: FigureParts): Field {
  const [a, b] = [forearm.a, forearm.b];
  const length = distance(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const along = [0, 1, 2].map((k) => (b[k] - a[k]) / length);
  const [palm, fingers] = [ellipsoid(PALM), ellipsoid(FINGERS)];
  const thumb = cone(THUMB.from, THUMB.to, THUMB.radii[0], THUMB.radii[1]);
  return (x, y, z) => {
    const [px, py, pz] = [x - b[0], y - b[1], z - b[2]];
    // Across the arm in its own plane, along it, and front to back (near enough: it hangs in x-y).
    const at = [
      px * along[1] - py * along[0],
      px * along[0] + py * along[1] + pz * along[2],
      pz,
    ] as const;
    return blend(blend(palm(...at), fingers(...at), SOFT.hand), thumb(...at), SOFT.thumb);
  };
}

/** The +x foot, under its ankle. */
function footField({ foot, leg }: FigureParts): Field {
  const ankle = leg[leg.length - 1].b;
  const [heel, ball, toes] = [ellipsoid(HEEL), ellipsoid(BALL), ellipsoid(TOES)];
  const edge = cone(OUTER_EDGE.from, OUTER_EDGE.to, OUTER_EDGE.radius);
  const instep = cone(INSTEP.from, INSTEP.to, INSTEP.radii[0], INSTEP.radii[1]);
  const tendon = cone(TENDON.from, TENDON.to, TENDON.radii[0], TENDON.radii[1]);
  return (x, y, z) => {
    const at = [x - ankle[0], y, z - foot.a[2]] as const;
    return [ball, toes, edge, instep, tendon].reduce(
      (d, part) => blend(d, part(...at), SOFT.foot),
      heel(...at),
    );
  };
}

/** The whole figure: how far a point is outside it, and outside its trunk and its arm alone. */
function figureFields(parts: FigureParts) {
  const torso = torsoField(parts);
  const shoulders = shoulderField(parts);
  const neck = cone(NECK.from, NECK.to, NECK.radii[0], NECK.radii[1]);
  const [skull, jaw] = [ellipsoid(SKULL), ellipsoid(JAW)];
  const arm = armField(parts);
  const hand = handField(parts);
  const leg = legField(parts);
  const foot = footField(parts);
  const trunk: Field = (x, y, z) =>
    blend(Math.min(torso(x, y, z), shoulders(x, y, z)), neck(x, y, z), SOFT.neck);
  const figure: Field = (x, y, z) => {
    const ax = Math.abs(x);
    let d = blend(torso(ax, y, z), blend(arm(ax, y, z), hand(ax, y, z), SOFT.wrist), SOFT.arm);
    d = blend(d, shoulders(ax, y, z), SOFT.shoulders);
    d = blend(d, neck(ax, y, z), SOFT.neck);
    // The groin is filled; the outside of the hip, where thigh and seat already run on, is not.
    const groin = 1 - smooth((ax - GROIN.from) / (GROIN.to - GROIN.from));
    d = blend(d, blend(leg(ax, y, z), foot(ax, y, z), SOFT.ankle), SOFT.hip + groin * SOFT.groin);
    d = blend(d, blend(skull(ax, y, z), jaw(ax, y, z), SOFT.jaw), SOFT.head);
    return Math.max(d, SOLE_Y - y);
  };
  return { figure, trunk, arm };
}

/** Moves `positions` that are less than `LEAST_INSET` under the capsules' surface back to that. */
function pressInside(positions: Float32Array, capsules: readonly Capsule[]): void {
  const solids = capsules.map((c) => cone(c.a, c.b, c.radius));
  const union: Field = (x, y, z) => {
    let least = Infinity;
    for (const solid of solids) least = Math.min(least, solid(x, y, z));
    return least;
  };
  const e = 1e-4;
  for (let i = 0; i < positions.length; i += 3) {
    for (let pass = 0; pass < PRESSES; pass++) {
      const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
      const out = union(x, y, z) + LEAST_INSET;
      if (out <= 0) break;
      const gx = union(x + e, y, z) - union(x - e, y, z);
      const gy = union(x, y + e, z) - union(x, y - e, z);
      const gz = union(x, y, z + e) - union(x, y, z - e);
      const back = out / (distance(gx, gy, gz) || 1);
      positions[i] -= gx * back;
      positions[i + 1] -= gy * back;
      positions[i + 2] -= gz * back;
    }
  }
}

/** The skin's bones, in the order its vertices name them. */
const SKIN_BONES: readonly SkinBone[] = [
  { part: 'pelvis' },
  { part: 'chest' },
  ...([0, 1] as const).flatMap((side): SkinBone[] => [
    { part: 'thigh', side },
    { part: 'shin', side },
    { part: 'foot', side },
    { part: 'arm', side },
    { part: 'forearm', side },
  ]),
];
/** Where in `SKIN_BONES` each side's limbs start, and their order from there. */
const LIMBS_AT = 2;
const LIMB = { thigh: 0, shin: 1, foot: 2, arm: 3, forearm: 4, count: 5 };

/** Half the height over which the skin goes from one bone to the next at a hip or a knee, meters. */
const JOINT_BLEND = 0.05;
/** The same at an ankle. */
const ANKLE_BLEND = 0.02;
/** The same at an elbow, along the arm. */
const ELBOW_BLEND = 0.03;
/** How far from the middle a thigh takes its side of the crotch with it in full, meters. */
const CROTCH_BLEND = 0.06;
/** How far apart an arm's and the trunk's surfaces are where the skin goes from one to the other. */
const SHOULDER_BLEND = 0.05;

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** How far along its arm `p` is past the elbow, meters (negative above it). */
function pastElbow(p: Vec3, { shoulders, elbows }: Joints): number {
  const side = p[0] >= 0 ? 0 : 1;
  const [from, to] = [shoulders![side], elbows![side]];
  const along = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = distance(along[0], along[1], along[2]);
  return along.reduce((sum, d, k) => sum + (d * (p[k] - to[k])) / length, 0);
}

/**
 * How much each of `SKIN_BONES` moves the point `p` of the standing figure, whose thighs part at
 * `crotchY`; sums to 1.
 */
function boneWeights(p: Vec3, joints: Joints, crotchY: number, trunk: Field, arm: Field): number[] {
  const weights = SKIN_BONES.map(() => 0);
  const [x, y] = [Math.abs(p[0]), p[1]];
  const limbs = LIMBS_AT + (p[0] >= 0 ? 0 : LIMB.count);
  const below = (joint: number, half: number) => smooth((joint + half - y) / (2 * half));
  const inThigh = Math.max(smooth(x / CROTCH_BLEND), smooth((crotchY - y) / JOINT_BLEND));
  const leg = below(joints.hips[0][1], JOINT_BLEND) * inThigh;
  const shin = below(joints.knees[0][1], JOINT_BLEND);
  const foot = joints.ankles ? below(joints.ankles[0][1], ANKLE_BLEND) : 0;
  // An arm hangs beside the hips, so what is an arm's is told by which surface is nearer.
  const nearer = trunk(x, y, p[2]) - arm(x, y, p[2]);
  const onArm = y > joints.hips[0][1] - JOINT_BLEND || nearer > SHOULDER_BLEND;
  const armed = onArm && y > joints.knees[0][1] + 0.2 ? smooth(0.5 + nearer / SHOULDER_BLEND) : 0;
  const bent = joints.elbows ? smooth(0.5 + pastElbow(p, joints) / (2 * ELBOW_BLEND)) : 0;
  weights[limbs + LIMB.arm] = armed * (1 - bent);
  weights[limbs + LIMB.forearm] = armed * bent;
  const rest = 1 - armed;
  weights[limbs + LIMB.thigh] = rest * leg * (1 - shin);
  weights[limbs + LIMB.shin] = rest * leg * shin * (1 - foot);
  weights[limbs + LIMB.foot] = rest * leg * shin * foot;
  const up = upTrunk(y, joints);
  weights[0] = rest * (1 - leg) * (1 - up);
  weights[1] = rest * (1 - leg) * up;
  return weights;
}

/** The four largest of `weights` (as many as a skinned vertex takes) and whose they are. */
function largestFour(weights: readonly number[]): { index: number; weight: number }[] {
  const top = weights
    .map((weight, index) => ({ index, weight }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4);
  const total = top.reduce((sum, { weight }) => sum + weight, 0);
  return top.map(({ index, weight }) => ({ index, weight: weight / total }));
}

/**
 * The drawn figure, standing, inside `capsules` (all of the mannequin's; `parts` names them), to be
 * bent about `joints` with `bendFigure`.
 */
export function createFigure(
  capsules: readonly Capsule[],
  parts: FigureParts,
  joints: Joints,
  material: THREE.Material,
): THREE.SkinnedMesh {
  const { figure, trunk, arm } = figureFields(parts);
  const side = Math.max(...capsules.map((c) => Math.max(c.a[0], c.b[0]) + c.radius)) + CELL;
  const top = Math.max(...capsules.map((c) => Math.max(c.a[1], c.b[1]) + c.radius)) + CELL;
  const deep = Math.max(
    ...capsules.map((c) => Math.max(Math.abs(c.a[2]), Math.abs(c.b[2])) + c.radius),
  );
  const { positions, indices } = surfaceOf(
    figure,
    { min: [-side, -CELL, -deep - CELL], max: [side, top, deep + CELL] },
    CELL,
  );
  const crotchY = Math.min(...parts.levels.map((c) => c.a[1] - c.radius));
  const skinIndex = new Uint16Array((positions.length / 3) * 4);
  const skinWeight = new Float32Array(skinIndex.length);
  for (let i = 0; i < positions.length / 3; i++) {
    const p: Vec3 = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
    largestFour(boneWeights(p, joints, crotchY, trunk, arm)).forEach(({ index, weight }, k) => {
      skinIndex[4 * i + k] = index;
      skinWeight[4 * i + k] = weight;
    });
  }
  pressInside(positions, capsules);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  const mesh = new THREE.SkinnedMesh(geometry, material);
  const bones = SKIN_BONES.map(() => {
    const bone = new THREE.Bone();
    bone.matrixAutoUpdate = false;
    return bone;
  });
  mesh.add(...bones);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  // Its limbs move within arm's reach: always drawn, rather than measured again in every pose.
  mesh.frustumCulled = false;
  return mesh;
}

/** Bends `figure` (from `createFigure`, with the same `joints`) by `limbs`, as `flexPoint` does its capsules. */
export function bendFigure(figure: THREE.SkinnedMesh, limbs: Limbs, joints: Joints): void {
  figure.skeleton.bones.forEach((bone, i) => {
    const at = (p: Vec3) => new THREE.Vector3(...flexPoint(p, SKIN_BONES[i], limbs, joints));
    // Each bone moves rigidly: where it puts the origin and the axes is all there is to know.
    const origin = at([0, 0, 0]);
    bone.matrix
      .makeBasis(at([1, 0, 0]).sub(origin), at([0, 1, 0]).sub(origin), at([0, 0, 1]).sub(origin))
      .setPosition(origin);
    bone.matrixWorldNeedsUpdate = true;
  });
}
