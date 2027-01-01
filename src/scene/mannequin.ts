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
  topFrame,
  bodyForm,
  type ArmPose,
  type FormArm,
} from './dressForm';
import type { TopFrame } from '../garments/top';
import { createFigure, type FigureParts } from './figure';
import { TRUNK, type Bone, type Joints } from './formRig';

/*
 * The whole mannequin: the dress form's torso on the legs form's legs (`bodyForm`), with the
 * form's A-pose arms, a head without a face (a skull and a jaw), hands with their fingers as one and a thumb, bare feet. It stands on its own feet, on
 * the floor, with no stand. Everything is generated here, in the dress form's jersey.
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
 * The mannequin's tone: a warm mid taupe, darker than the dress form's ivory jersey, so an ivory or
 * white top reads against it, and lighter than midnight and wine; it stands apart from the light
 * theme's backdrop and the dark one's.
 */
export const MANNEQUIN_COLOR = 0x94867a;

/** How many capsules the arms, the head, the hands and the feet add to `bodyForm`'s. */
const EXTRA_CAPSULES = 4 + 1 + 2 + 2;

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
 * What a top is built around on the mannequin (see `buildTop`): the dress form's shoulders, the
 * mannequin's own +x arm, and all of it to start clear of (hands and head included, for cuffs and
 * a hood).
 */
export function mannequinTopFrame(girth = 1, body?: Body): TopFrame {
  const [arm] = mannequinArms(girth, body);
  return {
    ...topFrame(girth, body),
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
function ankles(trunkAndLegs: readonly Capsule[]): readonly [Vec3, Vec3] {
  // The last shin capsule of each leg: the +x leg's comes right before the -x leg's first capsule.
  const bones = legsBones(trunkAndLegs.length);
  const secondLeg = bones.findIndex((bone) => bone.part !== 'trunk' && bone.side === 1) - 1;
  return [trunkAndLegs[secondLeg - 1].b, trunkAndLegs[trunkAndLegs.length - 1].b];
}

/**
 * The mannequin's colliders, graded by `girth` or shaped to a try-on `body` like the other forms:
 * its trunk and legs (`bodyForm`), then two capsules per arm, the head, a hand each and a foot
 * each. 48 capsules in all.
 */
export function mannequinForm(girth = 1, body?: Body): readonly Capsule[] {
  const trunkAndLegs = bodyForm(girth, body);
  const arms = mannequinArms(girth, body);
  return [
    ...trunkAndLegs,
    ...arms.flatMap(armColliders),
    capsule(HEAD_FROM, HEAD_TO, HEAD_RADIUS),
    ...arms.map(handCollider),
    ...ankles(trunkAndLegs).map(footCollider),
  ];
}

/** Which bone each of `mannequinForm`'s `capsules` belongs to, in its order. */
export function mannequinBones(capsules: number): Bone[] {
  const side = (k: number): 0 | 1 => (k === 0 ? 0 : 1);
  return [
    ...legsBones(capsules - EXTRA_CAPSULES),
    ...[0, 0, 1, 1].map((k): Bone => ({ part: 'arm', side: side(k) })),
    TRUNK,
    ...[0, 1].map((k): Bone => ({ part: 'arm', side: side(k) })),
    ...[0, 1].map((k): Bone => ({ part: 'foot', side: side(k) })),
  ];
}

/** The mannequin's joints (see `mannequinForm`, with the same `girth` or `body`). */
export function mannequinJoints(girth = 1, body?: Body, armsDown = ARMS_DOWN): Joints {
  const [left, right] = mannequinArms(girth, body);
  return {
    ...legsJoints(girth, body),
    shoulders: [left.shoulder, right.shoulder],
    armsDown,
    ankles: ankles(bodyForm(girth, body)),
  };
}

/** The mannequin's `capsules` (from `mannequinForm`) by part, its +x limbs (see `FigureParts`). */
function partsOf(capsules: readonly Capsule[]): FigureParts {
  const bones = mannequinBones(capsules.length);
  const trunk = capsules.length - EXTRA_CAPSULES;
  const legStart = trunk - 2 * LEG_CAPSULES;
  const arms = trunk;
  const of = (part: Bone['part'], from: number) =>
    capsules[bones.findIndex((bone, i) => i >= from && bone.part === part)];
  return {
    neck: capsules[0],
    shoulders: capsules[1],
    levels: capsules.slice(2, legStart),
    leg: capsules.slice(legStart, legStart + LEG_CAPSULES),
    upperArm: capsules[arms],
    forearm: capsules[arms + 1],
    hand: of('arm', arms + 4),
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
