import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import type { Body } from '../garments/body';
import {
  armColliders,
  createArm,
  A_POSE,
  createBodyForm,
  dressForm,
  formArms,
  legsBones,
  legsJoints,
  restOf,
  topFrame,
  bodyForm,
  type ArmPose,
  type Bendable,
  type FormArm,
} from './dressForm';
import type { TopFrame } from '../garments/top';
import { TRUNK, type Bone, type Joints } from './formRig';

/*
 * The whole mannequin: the dress form's torso on the legs form's legs (`bodyForm`), with the
 * form's A-pose arms, a head without a face, simple hands and feet. It stands on its own feet, on
 * the floor, with no stand. Everything is generated here, in the dress form's jersey.
 */

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

const capsule = (a: Vec3, b: Vec3, radius: number): Capsule => ({ type: 'capsule', a, b, radius });

/** The head's collider: an upright capsule on the neck, chin to crown, meters. */
const HEAD_FROM: Vec3 = [0, 1.685, 0.01];
const HEAD_TO: Vec3 = [0, 1.72, 0.01];
const HEAD_RADIUS = 0.09;
/** The drawn head, an egg just inside its collider: its center and half its width, height and depth. */
const HEAD_CENTER: Vec3 = [0, 1.701, 0.01];
const HEAD_HALF: Vec3 = [0.07, 0.105, 0.085];
/** How much narrower the egg is at the chin than at the temples (0 is an ellipsoid). */
const CHIN_TAPER = 0.24;

/** The hand's collider, along the arm past the wrist: where it starts and ends, and its radius, meters. */
const HAND_FROM = 0.025;
const HAND_TO = 0.115;
const HAND_RADIUS = 0.04;
/** The drawn hand, a flat mitten: its center past the wrist, and half its length, width and thickness. */
const HAND_CENTER = 0.07;
const HAND_HALF = { length: 0.08, width: 0.037, thickness: 0.024 };

/**
 * The foot's collider, under the ankle: a capsule lying on the floor from the heel to the toes
 * (how far behind and in front of the ankle), meters.
 */
const FOOT_BACK = 0.03;
const FOOT_FRONT = 0.13;
const FOOT_RADIUS = 0.036;
/** The drawn foot: the middle of its length in front of the ankle and half its length, meters. */
const FOOT_MIDDLE = 0.05;
const FOOT_HALF_LENGTH = 0.106;
/** Half its width at the heel and at the ball, meters. */
const FOOT_HALF_WIDTH = { heel: 0.033, ball: 0.043 };
/** Its height where the leg comes down into it, and at the toes, meters. */
const FOOT_HEIGHT = { ankle: 0.085, toes: 0.034 };
/**
 * The drawn ankle: an egg around the joint, where the leg's surface ends, so the leg runs into the
 * foot with no rim showing and the foot can turn about it. Half its width and half its height,
 * meters; inside the round end of the leg's last capsule.
 */
const ANKLE_HALF = { width: 0.032, height: 0.05 };
/**
 * How far the arms come down towards the body once a garment has settled, radians: from the 35
 * degrees every garment is built around to about 20, a figure standing at ease.
 */
export const ARMS_DOWN = (15 * Math.PI) / 180;
/** How far the sole is drawn above the floor, so the two never flicker, meters. */
const SOLE_Y = 0.002;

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

/** A unit sphere's geometry with every vertex moved by `shape` (from its place on the sphere). */
function shapedSphere(shape: (n: THREE.Vector3) => THREE.Vector3): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 48, 32);
  const position = geometry.getAttribute('position');
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const p = shape(n.fromBufferAttribute(position, i));
    position.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** The head: an egg, narrower at the chin, with no face. */
function headGeometry(): THREE.BufferGeometry {
  return shapedSphere((n) => {
    const down = Math.max(0, -n.y);
    const taper = 1 - CHIN_TAPER * down * down;
    return new THREE.Vector3(
      HEAD_CENTER[0] + n.x * HEAD_HALF[0] * taper,
      HEAD_CENTER[1] + n.y * HEAD_HALF[1],
      HEAD_CENTER[2] + n.z * HEAD_HALF[2] * taper,
    );
  });
}

/** A hand: a flat mitten along its arm, its palm towards the body. */
function handGeometry(arm: FormArm): THREE.BufferGeometry {
  const direction = new THREE.Vector3(...towards(arm.elbow, arm.wrist));
  const depth = new THREE.Vector3(0, 0, 1);
  const across = new THREE.Vector3().crossVectors(direction, depth);
  const center = new THREE.Vector3(...along(arm.wrist, towards(arm.elbow, arm.wrist), HAND_CENTER));
  return shapedSphere((n) =>
    center
      .clone()
      .addScaledVector(direction, n.y * HAND_HALF.length)
      .addScaledVector(depth, n.z * HAND_HALF.width)
      .addScaledVector(across, n.x * HAND_HALF.thickness),
  );
}

/**
 * A foot under `ankle`: rounded at the heel and the toes, wider at the ball, high where the leg
 * comes down into it and low at the toes, with a flat sole on the floor.
 */
function footGeometry(ankle: Vec3): THREE.BufferGeometry {
  // Where along the foot (0 heel, 1 toes) the ankle is: the instep slopes down from there.
  const ankleAt = (FOOT_HALF_LENGTH - FOOT_MIDDLE) / (2 * FOOT_HALF_LENGTH);
  return shapedSphere((n) => {
    const t = (n.z + 1) / 2;
    const slope = THREE.MathUtils.smoothstep(t, ankleAt, 1);
    const height = THREE.MathUtils.lerp(FOOT_HEIGHT.ankle, FOOT_HEIGHT.toes, slope);
    const halfWidth = THREE.MathUtils.lerp(FOOT_HALF_WIDTH.heel, FOOT_HALF_WIDTH.ball, t);
    return new THREE.Vector3(
      ankle[0] + n.x * halfWidth,
      // The upper half is the foot; the lower half is pressed flat into the sole.
      SOLE_Y + Math.max(0, n.y) * height,
      ankle[2] + FOOT_MIDDLE + n.z * FOOT_HALF_LENGTH,
    );
  });
}

/**
 * The drawn mannequin, just inside `colliders` (from `mannequinForm`, with the same `girth` or
 * `body`): the dress form's torso and the legs form's legs, with arms, a head, hands and feet, all
 * in the form's jersey. Bends with `flexLegsForm`.
 */
export function createMannequin(
  colliders: readonly Capsule[],
  girth = 1,
  body?: Body,
): THREE.Group {
  const trunkAndLegs = colliders.slice(0, colliders.length - EXTRA_CAPSULES);
  const group = createBodyForm(trunkAndLegs, girth, body);
  const torso = group.children.find((o) => o.name === 'torso') as THREE.Mesh;
  // The form's jersey in the mannequin's own tone, on every part.
  const jersey = (torso.material as THREE.MeshPhysicalMaterial).clone();
  jersey.color.set(MANNEQUIN_COLOR);
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = jersey;
  });
  const bendable = group.userData.bendable as Bendable[];
  const add = (name: string, geometry: THREE.BufferGeometry, bone: Bone): void => {
    const mesh = new THREE.Mesh(geometry, jersey);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    bendable.push({ mesh, rest: restOf(mesh), side: null, bone });
  };
  add('head', headGeometry(), TRUNK);
  mannequinArms(girth, body).forEach((arm, k) => {
    const bone: Bone = { part: 'arm', side: k === 0 ? 0 : 1 };
    // The arm as the dress form draws it, moved from its own frame into the form's.
    const drawn = createArm(arm, jersey);
    drawn.updateMatrix();
    const limb = drawn.children[0] as THREE.Mesh;
    add('arm', limb.geometry.applyMatrix4(drawn.matrix), bone);
    add('hand', handGeometry(arm), bone);
  });
  ankles(trunkAndLegs).forEach((ankle, k) => {
    const side = k === 0 ? 0 : 1;
    const bone: Bone = { part: 'shin', side };
    add('foot', footGeometry(ankle), { part: 'foot', side });
    add(
      'ankle',
      new THREE.SphereGeometry(1, 24, 16)
        .scale(ANKLE_HALF.width, ANKLE_HALF.height, ANKLE_HALF.width)
        .translate(...ankle),
      bone,
    );
  });
  return group;
}
