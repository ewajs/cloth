import type { ColliderSpec, Vec3 } from '../engines/types';

/**
 * How a form's limbs are bent, away from standing. Sides are `[+x, -x]` (the form's left and right
 * as it faces +z, the camera). Angles in radians, distances in meters.
 */
export interface Limbs {
  /** Each thigh swung forward (+z) about its hip joint. */
  readonly hip: readonly [number, number];
  /** Each knee bent: the shin swung back from the thigh's line. Never negative. */
  readonly knee: readonly [number, number];
  /** Each arm swung forward about its shoulder, where the form has arms. */
  readonly arm: readonly [number, number];
  /**
   * How far the form's arms have come down from the pose it was built in, 0 (as built) to 1 (at
   * rest, `Joints.armsDown` closer to the body): a garment is built around arms held out, and they
   * come down once it has settled.
   */
  readonly armsDown: number;
  /** The pelvis turned about the vertical axis (counter-clockwise seen from above). */
  readonly pelvisTurn: number;
  /** The chest turned about the vertical axis; the trunk twists between it and the pelvis. */
  readonly chestTurn: number;
  /** The hips shifted sideways (+x), fading to nothing at the chest. */
  readonly sway: number;
  /**
   * How far the form has left its stand, 0 (standing on it) to 1 (hanging from above, legs free):
   * the drawn stand follows it (see `flexLegsForm`).
   */
  readonly float: number;
}

/** Standing: the pose every form is built in. */
export const REST_LIMBS: Limbs = {
  hip: [0, 0],
  knee: [0, 0],
  arm: [0, 0],
  armsDown: 0,
  pelvisTurn: 0,
  chestTurn: 0,
  sway: 0,
  float: 0,
};

/** `limbs` with every bend multiplied by `k`: 0 is standing, 1 is `limbs`. */
export function scaleLimbs(limbs: Limbs, k: number): Limbs {
  if (k === 1) return limbs;
  if (k === 0) return REST_LIMBS;
  return {
    hip: [limbs.hip[0] * k, limbs.hip[1] * k],
    knee: [limbs.knee[0] * k, limbs.knee[1] * k],
    arm: [limbs.arm[0] * k, limbs.arm[1] * k],
    armsDown: limbs.armsDown * k,
    pelvisTurn: limbs.pelvisTurn * k,
    chestTurn: limbs.chestTurn * k,
    sway: limbs.sway * k,
    float: limbs.float * k,
  };
}

export function sameLimbs(a: Limbs, b: Limbs): boolean {
  return (
    a === b ||
    (a.hip[0] === b.hip[0] &&
      a.hip[1] === b.hip[1] &&
      a.knee[0] === b.knee[0] &&
      a.knee[1] === b.knee[1] &&
      a.arm[0] === b.arm[0] &&
      a.arm[1] === b.arm[1] &&
      a.armsDown === b.armsDown &&
      a.pelvisTurn === b.pelvisTurn &&
      a.chestTurn === b.chestTurn &&
      a.sway === b.sway &&
      a.float === b.float)
  );
}

/** The part of a form a collider or a point belongs to; limbs have a side (0 is +x, 1 is -x). */
export type Bone =
  | { readonly part: 'trunk' }
  | { readonly part: 'thigh' | 'shin' | 'foot' | 'arm'; readonly side: 0 | 1 };

/**
 * A bone that moves in one piece, as a skin needs: the trunk twists from one end to the other, so
 * its two ends stand for it (`upTrunk` says how much of each).
 */
export type SkinBone =
  Exclude<Bone, { readonly part: 'trunk' }> | { readonly part: 'pelvis' | 'chest' };

/** The trunk: everything that isn't a limb. A garment's pins are on it. */
export const TRUNK: Bone = { part: 'trunk' };

/** Where a form's joints are while it stands, with its axis at x = 0. */
export interface Joints {
  /** Hip joints, `[+x, -x]`: where each thigh swings from. */
  readonly hips: readonly [Vec3, Vec3];
  /** Knees, `[+x, -x]`: where each shin bends from. */
  readonly knees: readonly [Vec3, Vec3];
  /** Shoulders, `[+x, -x]`, where the form has arms. */
  readonly shoulders?: readonly [Vec3, Vec3];
  /** How far each arm comes down towards the body at rest (`Limbs.armsDown` of 1), radians. */
  readonly armsDown?: number;
  /**
   * Ankles, `[+x, -x]`, where the form has feet: each foot stays level about its ankle, and the
   * whole form comes down until the lower foot is on the floor again.
   */
  readonly ankles?: readonly [Vec3, Vec3];
  /** The height of the hips: at and below it the trunk turns and sways with the pelvis. */
  readonly hipY: number;
  /** The height of the chest: at and above it the trunk turns with the chest and doesn't sway. */
  readonly chestY: number;
}

/** `[x, z]` turned by `angle` about the vertical axis, counter-clockwise seen from above. */
function turned(x: number, z: number, angle: number): [number, number] {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [x * c + z * s, -x * s + z * c];
}

/** `p` swung forward (+z) by `angle` about the sideways axis through `pivot`. */
function swung(p: Vec3, pivot: Vec3, angle: number): Vec3 {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const y = p[1] - pivot[1];
  const z = p[2] - pivot[2];
  return [p[0], pivot[1] + y * c + z * s, pivot[2] + z * c - y * s];
}

/** `p` swung towards the form's axis by `angle` about the front-to-back axis through `pivot`. */
function lowered(p: Vec3, pivot: Vec3, angle: number): Vec3 {
  // An arm hangs down and out: turning it in is clockwise seen from the front for the +x arm.
  const turn = pivot[0] >= 0 ? -angle : angle;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const x = p[0] - pivot[0];
  const y = p[1] - pivot[1];
  return [pivot[0] + x * c - y * s, pivot[1] + x * s + y * c, p[2]];
}

/** How far forward a leg's shin leans: its thigh's swing less its knee's bend. */
function shinLean(limbs: Limbs, side: 0 | 1): number {
  return limbs.hip[side] - limbs.knee[side];
}

/** Where the leg on `side` has its ankle, before the form comes down (see `footDrop`). */
function ankleOf(limbs: Limbs, joints: Joints, ankle: Vec3, side: 0 | 1): Vec3 {
  const bent = swung(ankle, joints.knees[side], -limbs.knee[side]);
  return swung(bent, joints.hips[side], limbs.hip[side]);
}

let dropFor: { limbs: Limbs; joints: Joints; drop: number } | null = null;

/**
 * How far a form with feet comes down so it keeps a foot on the floor, meters: a leg swung from
 * the hip lifts its ankle, and the form sinks by what the lower ankle rose. So it bobs as it
 * walks, lowest with both feet down and a leg to each side, highest over the standing leg.
 */
export function footDrop(limbs: Limbs, joints: Joints): number {
  if (!joints.ankles || limbs === REST_LIMBS) return 0;
  // Asked for every point of a form, with the same limbs: worked out once.
  if (dropFor?.limbs === limbs && dropFor.joints === joints) return dropFor.drop;
  const rise = (side: 0 | 1) =>
    ankleOf(limbs, joints, joints.ankles![side], side)[1] - joints.ankles![side][1];
  const drop = Math.max(0, Math.min(rise(0), rise(1)));
  dropFor = { limbs, joints, drop };
  return drop;
}

/** How far up the trunk `y` is, 0 at the hips (and below) to 1 at the chest (and above). */
export function upTrunk(y: number, joints: Joints): number {
  return Math.min(1, Math.max(0, (y - joints.hipY) / (joints.chestY - joints.hipY)));
}

/** A point of the trunk: turned and swayed as much as the trunk is at height `at` (0 to 1). */
function withTrunk(p: Vec3, at: number, limbs: Limbs): Vec3 {
  const angle = limbs.pelvisTurn + (limbs.chestTurn - limbs.pelvisTurn) * at;
  const [x, z] = turned(p[0], p[2], angle);
  return [x + limbs.sway * (1 - at), p[1], z];
}

/**
 * Where `limbs` put the point `p` of `bone`, from where it is on the standing form. A shin bends at
 * the knee, then goes with its thigh; a thigh swings at the hip, then goes with the pelvis; an arm
 * swings at the shoulder, then goes with the chest; the trunk twists between pelvis and chest. So
 * joints never open: a point at a joint is in the same place for both bones that meet there.
 * `axisX` is where the form's axis stands along x (beside 0 for a twin).
 */
export function flexPoint(
  p: Vec3,
  bone: Bone | SkinBone,
  limbs: Limbs,
  joints: Joints,
  axisX = 0,
): Vec3 {
  if (limbs === REST_LIMBS) return p; // exactly, not within rounding
  let q: Vec3 = axisX === 0 ? p : [p[0] - axisX, p[1], p[2]];
  switch (bone.part) {
    case 'trunk':
      q = withTrunk(q, upTrunk(q[1], joints), limbs);
      break;
    case 'pelvis':
      q = withTrunk(q, 0, limbs);
      break;
    case 'chest':
      q = withTrunk(q, 1, limbs);
      break;
    case 'shin':
      // The shin bends at the knee, then goes where its thigh goes.
      q = swung(q, joints.knees[bone.side], -limbs.knee[bone.side]);
      q = withTrunk(swung(q, joints.hips[bone.side], limbs.hip[bone.side]), 0, limbs);
      break;
    case 'thigh':
      q = withTrunk(swung(q, joints.hips[bone.side], limbs.hip[bone.side]), 0, limbs);
      break;
    case 'foot': {
      // The foot stays level about its ankle, then goes where its shin goes.
      const ankle = joints.ankles?.[bone.side];
      if (ankle) q = swung(q, ankle, -shinLean(limbs, bone.side));
      q = swung(q, joints.knees[bone.side], -limbs.knee[bone.side]);
      q = withTrunk(swung(q, joints.hips[bone.side], limbs.hip[bone.side]), 0, limbs);
      break;
    }
    case 'arm': {
      const shoulder = joints.shoulders?.[bone.side];
      if (shoulder) {
        // The arm comes down towards the body, then swings forward from there.
        q = lowered(q, shoulder, (joints.armsDown ?? 0) * limbs.armsDown);
        q = swung(q, shoulder, limbs.arm[bone.side]);
      }
      q = withTrunk(q, 1, limbs);
      break;
    }
  }
  const drop = footDrop(limbs, joints);
  if (drop > 0) q = [q[0], q[1] - drop, q[2]];
  return axisX === 0 ? q : [q[0] + axisX, q[1], q[2]];
}

/** `collider` of `bone` where `limbs` put it (see `flexPoint`). Planes stay. */
export function flexCollider(
  collider: ColliderSpec,
  bone: Bone,
  limbs: Limbs,
  joints: Joints,
  axisX = 0,
): ColliderSpec {
  if (limbs === REST_LIMBS) return collider;
  switch (collider.type) {
    case 'plane':
      return collider;
    case 'sphere':
      return { ...collider, center: flexPoint(collider.center, bone, limbs, joints, axisX) };
    case 'capsule':
      return {
        ...collider,
        a: flexPoint(collider.a, bone, limbs, joints, axisX),
        b: flexPoint(collider.b, bone, limbs, joints, axisX),
      };
  }
}

/** A form that can bend: its joints, and which bone each of its colliders belongs to. */
export interface Rig {
  readonly joints: Joints;
  /** One per collider of the display, in the same order. */
  readonly bones: readonly Bone[];
  /** Bends what is drawn (the display's object) the same way. */
  draw(limbs: Limbs): void;
}
