import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import type { Body } from '../garments/body';
import {
  armColliders,
  A_POSE,
  dressForm,
  formArms,
  formMaterials,
  legsBones,
  legsJoints,
  LEG_CAPSULES,
  pantsFrame,
  topFrame,
  bodyForm,
  type ArmPose,
  type FormArm,
} from './dressForm';
import type { PantsFrame } from '../garments/pants';
import { heightOver } from '../garments/shoulders';
import type { TopFrame } from '../garments/top';
import { createFigure, type FigureParts } from './figure';
import { smoothCurve } from './skinSurface';
import { REST_LIMBS, TRUNK, flexPoint, type Bone, type Joints, type Stance } from './formRig';

/*
 * The whole mannequin: the dress form's torso on the legs form's legs (`bodyForm`), with the
 * form's A-pose arms, a head without a face (a skull and a jaw), hands with their fingers as one and
 * a thumb, and bare feet. It stands on its own feet, on the floor, with no stand. Everything is generated here, in the dress form's jersey.
 */

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

const capsule = (a: Vec3, b: Vec3, radius: number): Capsule => ({ type: 'capsule', a, b, radius });

/** The head's collider: an upright capsule on the neck, chin to crown, meters. */
const HEAD_FROM: Vec3 = [0, 1.685, 0.01];
const HEAD_TO: Vec3 = [0, 1.72, 0.01];
const HEAD_RADIUS = 0.09;
/** The hand's collider, along the arm past the wrist: where it starts and ends, and its radius, meters. */
const HAND_FROM = 0.025;
const HAND_TO = 0.115;
const HAND_RADIUS = 0.04;

/**
 * The foot's collider, under the ankle: a capsule lying on the floor from the heel to the toes
 * (how far behind and in front of the ankle), meters.
 */
const FOOT_BACK = 0.03;
const FOOT_FRONT = 0.13;
const FOOT_RADIUS = 0.036;
/**
 * How far the arms come down towards the body once a garment has settled, radians: from the 35
 * degrees every garment is built around to about 20, a figure standing at ease.
 */
export const ARMS_DOWN = (15 * Math.PI) / 180;
/**
 * How the figure stands, seen from the side: how far forward (+z) its middle is at each height,
 * besides the forms' own lean, meters. Chest forward, waist forward of the seat (so the back curves
 * in), calves behind the knees. It moves the capsules whole, so every girth stays what the size
 * table says. The shoulders and the arms stay where they are, for the garments that hang from them.
 */
const POSTURE: readonly (readonly [y: number, forward: number])[] = [
  [0.09, -0.012], // ankle
  [0.24, -0.018],
  [0.32, -0.018], // calf
  [0.4, -0.01],
  [0.47, 0], // knee
  [0.62, 0.004],
  [0.78, -0.004],
  [0.86, -0.013],
  [0.92, -0.015], // seat
  [1, -0.006],
  [1.08, 0.005],
  [1.12, 0.007], // waist
  [1.2, 0.004],
  [1.32, 0.006], // bust
  [1.4, 0],
  [1.44, -0.003],
  [1.5, 0], // shoulders
];
/** How far forward the figure's middle is at height `y` (see `POSTURE`). */
const posture = smoothCurve(
  POSTURE.map(([y]) => y),
  POSTURE.map(([, forward]) => forward),
);

/** `p`, of a form standing straight, where it is on the mannequin. */
function stood([x, y, z]: Vec3): Vec3 {
  return [x, y, z + posture(y)];
}

/** The mannequin's trunk and legs: `bodyForm`, standing as a figure does (`POSTURE`). */
function trunkAndLegs(girth: number, body?: Body): readonly Capsule[] {
  return bodyForm(girth, body).map((c) => capsule(stood(c.a), stood(c.b), c.radius));
}

/** What trousers and the skirt are cut around on the mannequin: the legs form's, standing as it does. */
export function mannequinPantsFrame(girth = 1, body?: Body): PantsFrame {
  const frame = pantsFrame(girth, body);
  const stand = (capsules: PantsFrame['shape']) =>
    capsules.map((c) => capsule(stood(c.a), stood(c.b), c.radius));
  return {
    ...frame,
    shape: stand(frame.shape),
    colliders: stand(frame.colliders),
    legAxis: (y) => {
      const [x, z] = frame.legAxis(y);
      return [x, z + posture(y)];
    },
    middle: posture,
  };
}

/**
 * The shoulders' slope (see `shoulderSlopes`): its height in the middle of the neck, and how far
 * back of it; where it turns down towards the arm, past the end of the form's shoulder capsule; and
 * its radius, meters.
 */
const SLOPE_NECK_Y = 1.545;
const SLOPE_BACK = -0.008;
const SLOPE_EDGE_OUT = 0.005;
const SLOPE_EDGE_Y = 1.497;
const SLOPE_RADIUS = 0.045;

const DEGREES = Math.PI / 180;
/** How far each forearm swings forward and in from its upper arm once the arms are down. */
const ELBOW_BEND = { forward: 20 * DEGREES, inward: 5 * DEGREES };
/**
 * The stance at ease: the weight on the -x leg, its hip up and out over the foot; the other leg free,
 * a little to the side and forward, its foot turned out; the chest level again over the hips. How
 * far the free leg bends comes from the floor (`atEase`).
 */
const EASE: Omit<Stance, 'hip' | 'knee'> = {
  pelvisTip: -3.5 * DEGREES,
  chestTip: 1 * DEGREES,
  sway: -0.02,
  spread: [7.5 * DEGREES, -6 * DEGREES],
  footTurn: [20 * DEGREES, 7 * DEGREES],
};
/** How far the free knee bends for each radian its thigh swings forward. */
const EASE_KNEE = 1.4;
/** The most the free thigh may swing forward, and how many times the range is halved to find it. */
const EASE_MOST = 30 * DEGREES;
const EASE_STEPS = 24;

/**
 * The mannequin's tone: a warm mid taupe, darker than the dress form's ivory jersey, so an ivory or
 * white top reads against it, and lighter than midnight and wine; it stands apart from the light
 * theme's backdrop and the dark one's.
 */
export const MANNEQUIN_COLOR = 0x94867a;

/** How many capsules the slope of both shoulders is (`shoulderSlopes`). */
const SLOPE_CAPSULES = 4;
/** How many the shoulders' slope, the arms, the head, the hands and the feet add to `bodyForm`'s. */
const EXTRA_CAPSULES = SLOPE_CAPSULES + 4 + 1 + 2 + 2;

/** Which of the dress form's capsules is its bust level (after the neck and the shoulders). */
const BUST_LEVEL = 2 + 3;

/** Half the width of a dress form at the bust, meters. */
function bustHalfWidth(form: readonly Capsule[]): number {
  const bust = form[BUST_LEVEL];
  return Math.abs(bust.a[0]) + bust.radius;
}

/**
 * How the mannequin holds its arms: out like the dress form's (its A-pose is the pose every garment
 * is built around: a flared skirt starts as a wide cone, which arms held closer would stand in),
 * from shoulders a little broader, as a whole figure's are next to a dress form's.
 */
const ARMS: ArmPose = { ...A_POSE, jointOut: 0.045 };

/**
 * The mannequin's arms: the dress form's arms (`formArms`) in its own pose, moved apart as far as the bust
 * outgrows the shoulders. The form's arms follow its shoulders only, which widen less than the body
 * (`shoulderScale`), so on a large size they would lie against the bust; here the room under the arm
 * stays what it is at size S, for a nightgown's side or a sleeve to pass.
 */
export function mannequinArms(girth = 1, body?: Body): readonly FormArm[] {
  const arms = formArms(girth, body, ARMS);
  const wider = bustHalfWidth(dressForm(girth, body)) - bustHalfWidth(dressForm());
  const shoulders = arms[0].shoulder[0] - formArms(1, undefined, ARMS)[0].shoulder[0];
  const out = Math.max(0, wider - shoulders);
  const moved = (p: Vec3, side: number): Vec3 => [p[0] + side * out, p[1], p[2]];
  return arms.map((arm) => {
    const side = Math.sign(arm.shoulder[0]);
    return {
      shoulder: moved(arm.shoulder, side),
      elbow: moved(arm.elbow, side),
      wrist: moved(arm.wrist, side),
    };
  });
}

/**
 * The slope of the shoulders, `[+x, -x]` each: from the neck out to the shoulder, and over the
 * shoulder into the top of the arm. The dress form's shoulders are one level capsule, which met the
 * neck at a step and the arms at a notch. They belong to the trunk; the arms come down under them.
 */
function shoulderSlopes(girth: number, body?: Body): readonly Capsule[] {
  const shoulders = dressForm(girth, body)[1];
  const [arm] = mannequinArms(girth, body);
  const edge = Math.abs(shoulders.a[0]) + SLOPE_EDGE_OUT;
  return ([1, -1] as const).flatMap((side) => {
    const turn: Vec3 = [side * edge, SLOPE_EDGE_Y, 0];
    return [
      capsule([0, SLOPE_NECK_Y, SLOPE_BACK], turn, SLOPE_RADIUS),
      capsule(turn, [side * arm.shoulder[0], arm.shoulder[1], arm.shoulder[2]], SLOPE_RADIUS),
    ];
  });
}

/** How high the mannequin's shoulders are `x` to the side: what a strap there rests on, meters. */
export function mannequinShoulderTop(x: number, girth = 1, body?: Body): number {
  return heightOver([dressForm(girth, body)[1], ...shoulderSlopes(girth, body)], Math.abs(x));
}

/**
 * What a top is built around on the mannequin (see `buildTop`): the dress form's shoulders, the
 * mannequin's own +x arm, and all of it to start clear of (hands and head included, for cuffs and
 * a hood).
 */
export function mannequinTopFrame(girth = 1, body?: Body): TopFrame {
  const [arm] = mannequinArms(girth, body);
  return {
    ...topFrame(girth, body),
    shoulderSlopes: shoulderSlopes(girth, body),
    armJoint: arm.shoulder,
    armDirection: towards(arm.shoulder, arm.elbow),
    colliders: mannequinForm(girth, body),
  };
}

/** A unit vector from `a` towards `b`. */
function towards(a: Vec3, b: Vec3): Vec3 {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(...d);
  return [d[0] / length, d[1] / length, d[2] / length];
}

/** The point `distance` along `direction` from `from`. */
function along(from: Vec3, direction: Vec3, distance: number): Vec3 {
  return [
    from[0] + direction[0] * distance,
    from[1] + direction[1] * distance,
    from[2] + direction[2] * distance,
  ];
}

/** A hand's collider: past the wrist, along its arm. */
function handCollider(arm: FormArm): Capsule {
  const direction = towards(arm.elbow, arm.wrist);
  return capsule(
    along(arm.wrist, direction, HAND_FROM),
    along(arm.wrist, direction, HAND_TO),
    HAND_RADIUS,
  );
}

/** A foot's collider under `ankle` (the end of a leg's last capsule). */
function footCollider(ankle: Vec3): Capsule {
  return capsule(
    [ankle[0], FOOT_RADIUS, ankle[2] - FOOT_BACK],
    [ankle[0], FOOT_RADIUS, ankle[2] + FOOT_FRONT],
    FOOT_RADIUS,
  );
}

/** Where each leg of a `bodyForm` ends: its ankles, `[+x, -x]`. */
function ankles(body: readonly Capsule[]): readonly [Vec3, Vec3] {
  // The last shin capsule of each leg: the +x leg's comes right before the -x leg's first capsule.
  const bones = legsBones(body.length);
  const secondLeg = bones.findIndex((bone) => bone.part !== 'trunk' && bone.side === 1) - 1;
  return [body[secondLeg - 1].b, body[body.length - 1].b];
}

/**
 * The mannequin's colliders, graded by `girth` or shaped to a try-on `body` like the other forms:
 * its trunk and legs (`bodyForm`), its shoulders' slope, then two capsules per arm, the head, a hand
 * each and a foot each. 52 capsules in all.
 */
export function mannequinForm(girth = 1, body?: Body): readonly Capsule[] {
  const figure = trunkAndLegs(girth, body);
  const arms = mannequinArms(girth, body);
  return [
    ...figure,
    ...shoulderSlopes(girth, body),
    ...arms.flatMap(armColliders),
    capsule(HEAD_FROM, HEAD_TO, HEAD_RADIUS),
    ...arms.map(handCollider),
    ...ankles(figure).map(footCollider),
  ];
}

/** Which bone each of `mannequinForm`'s `capsules` belongs to, in its order. */
export function mannequinBones(capsules: number): Bone[] {
  const side = (k: number): 0 | 1 => (k === 0 ? 0 : 1);
  return [
    ...legsBones(capsules - EXTRA_CAPSULES),
    ...Array.from({ length: SLOPE_CAPSULES }, () => TRUNK),
    ...[0, 1].flatMap((k): Bone[] => [
      { part: 'arm', side: side(k) },
      { part: 'forearm', side: side(k) },
    ]),
    TRUNK,
    ...[0, 1].map((k): Bone => ({ part: 'forearm', side: side(k) })),
    ...[0, 1].map((k): Bone => ({ part: 'foot', side: side(k) })),
  ];
}

/**
 * The mannequin's joints (see `mannequinForm`, with the same `girth` or `body`), and how it stands
 * at ease: arms down, elbows a little bent, its weight on one leg.
 */
export function mannequinJoints(girth = 1, body?: Body, armsDown = ARMS_DOWN): Joints {
  const [left, right] = mannequinArms(girth, body);
  const joints = legsJoints(girth, body);
  const both = ([a, b]: readonly [Vec3, Vec3]): [Vec3, Vec3] => [stood(a), stood(b)];
  const standing: Joints = {
    ...joints,
    hips: both(joints.hips),
    knees: both(joints.knees),
    shoulders: [left.shoulder, right.shoulder],
    armsDown,
    elbows: [left.elbow, right.elbow],
    elbowBend: ELBOW_BEND,
    ankles: ankles(trunkAndLegs(girth, body)),
  };
  return { ...standing, stance: atEase(standing) };
}

/**
 * The stance at ease for a figure with these `joints`: `EASE`, with the free leg bent by just what
 * puts both feet flat on the floor.
 */
function atEase(joints: Joints): Stance {
  const bent = (by: number): Stance => ({ ...EASE, hip: [by, 0], knee: [EASE_KNEE * by, 0] });
  /** How much higher the free foot is than the standing one, the free thigh swung forward `by`. */
  const lift = (by: number): number => {
    const posed = { ...joints, stance: bent(by) };
    const limbs = { ...REST_LIMBS, stance: 1 };
    const height = (side: 0 | 1) =>
      flexPoint(joints.ankles![side], { part: 'foot', side }, limbs, posed)[1];
    return height(0) - height(1);
  };
  let [low, high] = [0, EASE_MOST];
  for (let i = 0; i < EASE_STEPS; i++) {
    const middle = (low + high) / 2;
    if (lift(middle) < 0) low = middle;
    else high = middle;
  }
  return bent((low + high) / 2);
}

/** The mannequin's `capsules` (from `mannequinForm`) by part, its +x limbs (see `FigureParts`). */
function partsOf(capsules: readonly Capsule[]): FigureParts {
  const bones = mannequinBones(capsules.length);
  const trunk = capsules.length - EXTRA_CAPSULES;
  const legStart = trunk - 2 * LEG_CAPSULES;
  const arms = trunk + SLOPE_CAPSULES;
  const of = (part: Bone['part'], from: number) =>
    capsules[bones.findIndex((bone, i) => i >= from && bone.part === part)];
  return {
    neck: capsules[0],
    shoulders: [capsules[trunk], capsules[trunk + 1]],
    levels: capsules.slice(2, legStart),
    leg: capsules.slice(legStart, legStart + LEG_CAPSULES),
    upperArm: capsules[arms],
    forearm: capsules[arms + 1],
    hand: of('forearm', arms + 4),
    foot: of('foot', arms),
  };
}

/**
 * The drawn mannequin, just inside `colliders` (from `mannequinForm`, with the same `girth` or
 * `body`): one skin over the whole figure, in the form's jersey and its own tone. Bends with
 * `bendFigure`.
 */
export function createMannequin(
  colliders: readonly Capsule[],
  girth = 1,
  body?: Body,
): THREE.SkinnedMesh {
  const { jersey } = formMaterials();
  jersey.color.set(MANNEQUIN_COLOR);
  const figure = createFigure(colliders, partsOf(colliders), mannequinJoints(girth, body), jersey);
  figure.name = 'figure';
  figure.castShadow = true;
  figure.receiveShadow = true;
  return figure;
}
