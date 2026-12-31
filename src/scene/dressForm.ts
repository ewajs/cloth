import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { SIZE_S_BODY, type Body } from '../garments/body';
import { shoulderScale } from '../garments/sizes';
import type { PantsFrame } from '../garments/pants';
import type { TopFrame } from '../garments/top';
import { TRUNK, flexPoint, type Bone, type Joints, type Limbs } from './formRig';
import { formRings, type FormRingOptions, type FormRings } from './formSurface';

/** Height of the shoulder line (center of the shoulder capsule), meters above the floor. */
export const SHOULDER_Y = 1.5;
const SHOULDER_RADIUS = 0.045;

/** Where strap apexes rest: on top of the shoulder capsule, a few mm above its surface. */
export const FORM_ANCHOR: Vec3 = [0, SHOULDER_Y + SHOULDER_RADIUS + 0.004, 0];

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

const capsule = (a: Vec3, b: Vec3, radius: number): Capsule => ({ type: 'capsule', a, b, radius });

/**
 * The torso's shape, from the shoulder line down: at each level, how far down (m), the half-width
 * and half-depth of the body there (m), and how far forward its middle sits (m, the bust leans
 * forward and the seat back). Roughly a size S dress form: bust 86 cm, waist 66 cm, hips 92 cm
 * around, measured on the collider union.
 */
const PROFILE: readonly (readonly [
  down: number,
  halfWidth: number,
  halfDepth: number,
  forward: number,
])[] = [
  [0.06, 0.15, 0.06, 0], // upper chest, narrower than the shoulders (the armholes)
  [0.1, 0.146, 0.075, 0.002],
  [0.14, 0.15, 0.088, 0.004],
  [0.18, 0.156, 0.095, 0.006], // bust
  [0.22, 0.155, 0.096, 0.006],
  [0.26, 0.148, 0.093, 0.005],
  [0.3, 0.137, 0.086, 0.003], // under the bust
  [0.34, 0.127, 0.079, 0.003],
  [0.38, 0.121, 0.075, 0], // waist
  [0.42, 0.122, 0.077, 0],
  [0.46, 0.13, 0.082, 0],
  [0.5, 0.142, 0.09, 0],
  [0.54, 0.155, 0.098, -0.002],
  [0.58, 0.164, 0.104, -0.004], // hips and seat
  [0.62, 0.168, 0.107, -0.005],
  [0.66, 0.168, 0.106, -0.004],
  [0.7, 0.164, 0.102, -0.003],
];

/** Half the shoulder capsule's length at size S, meters. */
const SHOULDER_HALF_SPAN = 0.12;

/** Profile levels (meters down from the shoulder line) where the bust, waist and hips are measured. */
const BUST_DOWN = 0.18;
const WAIST_DOWN = 0.38;
const HIPS_DOWN = 0.58;

/**
 * How much a body grows each profile level, as a multiple of size S: the bust's ratio from the
 * bust up, the hips' from the hips down, easing from one to the next in between (smoothstep), so
 * the waist is exactly the waist's ratio at its level.
 */
function levelGrowth(body: Body): (down: number) => number {
  const bust = body.bust / SIZE_S_BODY.bust;
  const waist = body.waist / SIZE_S_BODY.waist;
  const hips = body.hips / SIZE_S_BODY.hips;
  const ease = (from: number, to: number, t: number) => from + (to - from) * t * t * (3 - 2 * t);
  return (down) => {
    if (down <= BUST_DOWN) return bust;
    if (down <= WAIST_DOWN) return ease(bust, waist, (down - BUST_DOWN) / (WAIST_DOWN - BUST_DOWN));
    if (down <= HIPS_DOWN) return ease(waist, hips, (down - WAIST_DOWN) / (HIPS_DOWN - WAIST_DOWN));
    return hips;
  };
}

/**
 * One horizontal capsule per profile level: its cross-section is a stadium as wide and deep as the
 * body there, times that level's growth. Stacked 4 cm apart, the union is a smooth body: the dips
 * between neighbours are about 2 mm deep, unlike vertical capsules, whose round ends bulge where
 * bust, waist and hips meet.
 */
function torsoLevels(growth: (down: number) => number): Capsule[] {
  return PROFILE.map(([down, halfWidth, halfDepth, forward]) => {
    const girth = growth(down);
    const half = Math.max(0, (halfWidth - halfDepth) * girth);
    const y = SHOULDER_Y - down;
    const z = forward * girth;
    return capsule([-half, y, z], [half, y, z], halfDepth * girth);
  });
}

/**
 * A dress form made of capsules, which every engine supports as a collider: the neck, the
 * shoulders, and a stack of horizontal capsules that follows the body (`PROFILE`). It is graded by
 * `girth` (see `SIZES`) or, for the try-on, shaped to a visitor's `body`; height stays the same.
 * What is drawn is a smooth torso fitted just inside them (`formRings`).
 */
export function dressForm(girth = 1, body?: Body): readonly Capsule[] {
  const shoulder = shoulderHalfSpan(girth, body);
  return [
    capsule([0, SHOULDER_Y - 0.02, 0], [0, SHOULDER_Y + 0.11, 0], 0.05), // neck
    capsule([-shoulder, SHOULDER_Y, 0], [shoulder, SHOULDER_Y, 0], SHOULDER_RADIUS), // shoulders
    ...torsoLevels(body ? levelGrowth(body) : () => girth),
  ];
}

/** Half the shoulder capsule's length for this size or body, meters. */
function shoulderHalfSpan(girth: number, body?: Body): number {
  return SHOULDER_HALF_SPAN * shoulderScale(body ? levelGrowth(body)(0) : girth);
}

/**
 * One of the dress form's arms, for tops: a straight limb from the shoulder joint through the
 * elbow to the wrist. It collides as two capsules (`armColliders`) and is drawn as a smooth limb
 * tapering inside them (`createDressForm`).
 */
export interface FormArm {
  readonly shoulder: Vec3;
  readonly elbow: Vec3;
  readonly wrist: Vec3;
}

/**
 * How far the arms hang out from the body, radians from vertical: an A-pose. A sleeve then hangs
 * around its arm instead of lying on the torso, which matters in Jolt (no self-collision there
 * yet: a sleeve pressed against the body panel would pass through it). 35 degrees leaves about
 * 5 cm between the arm and the side of the bust, enough for a sleeve under the arm.
 */
const ARM_ANGLE = (35 * Math.PI) / 180;
/** Where the arm joins the shoulder: past the end of the shoulder capsule and a little below it. */
const ARM_JOINT_OUT = 0.02;
const ARM_JOINT_DOWN = 0.035;
/** Shoulder to elbow and elbow to wrist, meters (a size S form). */
const UPPER_ARM_LENGTH = 0.28;
const FOREARM_LENGTH = 0.24;
/** Collider radii: the upper arm and the forearm, meters. */
const UPPER_ARM_RADIUS = 0.043;
const FOREARM_RADIUS = 0.035;

/** How a form holds its arms: how far out from vertical, radians, and where they join the shoulders. */
export interface ArmPose {
  readonly angle: number;
  /** How far past the end of the shoulder capsule the joint is, meters. */
  readonly jointOut: number;
}

/** The dress form's A-pose (see `ARM_ANGLE`). */
export const A_POSE: ArmPose = { angle: ARM_ANGLE, jointOut: ARM_JOINT_OUT };

/**
 * The two arms of the form for this size or body (they follow the shoulders' width), in its A-pose
 * or in another `pose`.
 */
export function formArms(girth = 1, body?: Body, pose: ArmPose = A_POSE): readonly FormArm[] {
  const x = shoulderHalfSpan(girth, body) + pose.jointOut;
  const y = SHOULDER_Y - ARM_JOINT_DOWN;
  const [dx, dy] = [Math.sin(pose.angle), -Math.cos(pose.angle)];
  return ([1, -1] as const).map((side) => {
    const along = (length: number): Vec3 => [side * (x + dx * length), y + dy * length, 0];
    return {
      shoulder: along(0),
      elbow: along(UPPER_ARM_LENGTH),
      wrist: along(UPPER_ARM_LENGTH + FOREARM_LENGTH),
    };
  });
}

/** What a top is built around on this form (see `buildTop`): its shoulders and its +x arm. */
export function topFrame(girth = 1, body?: Body): TopFrame {
  const [arm] = formArms(girth, body);
  const along = [0, 1, 2].map((k) => arm.elbow[k] - arm.shoulder[k]);
  const length = Math.hypot(...along);
  return {
    shoulderY: SHOULDER_Y,
    shoulderRadius: SHOULDER_RADIUS,
    shoulderHalfSpan: shoulderHalfSpan(girth, body),
    armJoint: arm.shoulder,
    armDirection: [along[0] / length, along[1] / length, along[2] / length],
    armRadius: UPPER_ARM_RADIUS,
    colliders: [...dressForm(girth, body), ...formArms(girth, body).flatMap(armColliders)],
  };
}

/** The arm's colliders: the upper arm and the forearm. */
export function armColliders(arm: FormArm): readonly Capsule[] {
  return [
    capsule(arm.shoulder, arm.elbow, UPPER_ARM_RADIUS),
    capsule(arm.elbow, arm.wrist, FOREARM_RADIUS),
  ];
}

/** The size S dress form. */
export const DRESS_FORM: readonly Capsule[] = dressForm();

/** Bottom and top of the drawn torso, meters: a flat base just below the hips, and the neck. */
const TORSO_BOTTOM = SHOULDER_Y - 0.74;
const TORSO_TOP = SHOULDER_Y + 0.155;
/** Torso mesh resolution and how far inside the colliders it sits. */
const TORSO_RINGS = 140;
const TORSO_SEGMENTS = 72;
const TORSO_INSET = 0.005;

/** Radius of the dress form's pole as drawn, meters. */
const POLE_RADIUS = 0.011;
/**
 * Radius of the pole's collider, meters, far wider than the pole: engines collide the cloth's
 * vertices, so the pole has to be too wide to slip between two of them, and cloth stretched flat
 * across it, which cuts the corner, still has to clear the drawn pole. The widest edges are at the
 * front hem, right where the breeze blows the skirt back (68 mm on the XL maxi); this takes them
 * stretched by a fifth (see the test).
 */
const POLE_COLLIDER_RADIUS = 0.043;

/**
 * The collider of the dress form's pole, from the floor into the torso, so a skirt blown back rests
 * against it. A display adds it after the form's own capsules (`dressForm` is the body alone, which
 * the drawn torso, the bones and the garments are built from). Its foot is on the form's axis at the
 * floor, where a leaning form pivots, so it stays on the base. The legs form's two rods have none:
 * they are 9 cm long, under the ankles, and gone while the form walks.
 */
export const STAND_POLE: ColliderSpec = {
  ...capsule([0, 0, 0], [0, TORSO_BOTTOM, 0], POLE_COLLIDER_RADIUS),
  stand: true,
};

/** How the drawn torso is fitted inside the capsules (see `formRings`). */
export const TORSO: FormRingOptions = {
  bottom: TORSO_BOTTOM,
  top: TORSO_TOP,
  rings: TORSO_RINGS,
  segments: TORSO_SEGMENTS,
  inset: TORSO_INSET,
  smoothRings: 4,
  smoothAroundPasses: 4,
  step: 0.0015,
  reach: 0.3,
};

/** The forms' materials: the jersey cover, the turned wood of the neck cap, the stand's metal. */
function formMaterials() {
  return {
    jersey: new THREE.MeshPhysicalMaterial({
      color: 0xd9d0c4,
      roughness: 0.85,
      sheen: 0.6,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xffffff),
    }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.55 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x2f2f34, metalness: 0.85, roughness: 0.3 }),
  };
}

/**
 * The visual dress form: a smooth jersey-covered torso fitted inside the collider capsules
 * (`colliders`, the torso's: arms are drawn on their own), a turned wooden cap on the neck, a metal
 * pole on a round base, and `arms` if any, each a tapered limb with a wooden cap at the wrist.
 */
export function createDressForm(
  colliders: readonly Capsule[] = DRESS_FORM,
  arms: readonly FormArm[] = [],
): THREE.Group {
  const group = new THREE.Group();
  const { jersey, wood, metal } = formMaterials();

  const rings = formRings(colliders, TORSO);
  const torso = new THREE.Mesh(torsoGeometry(rings), jersey);
  torso.name = 'torso';
  group.add(torso);

  const neckTop = rings.radii[rings.radii.length - 1];
  const capRadius = Math.max(...neckTop) + 0.004;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(capRadius * 0.7, capRadius, 0.018, 40),
    wood,
  );
  cap.position.y = TORSO_TOP + 0.009;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 24, 12), wood);
  knob.position.y = TORSO_TOP + 0.026;
  group.add(cap, knob);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(POLE_RADIUS, POLE_RADIUS, TORSO_BOTTOM, 16),
    metal,
  );
  pole.position.y = TORSO_BOTTOM / 2;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.03, 32), metal);
  collar.position.y = TORSO_BOTTOM - 0.012;
  pole.name = collar.name = 'stand';
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.022, 64), metal);
  base.name = BASE_NAME;
  base.position.y = 0.011;
  group.add(pole, collar, base);

  for (const arm of arms) group.add(createArm(arm, jersey));

  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}

/** Profile levels (meters down from the shoulder line) the legs form's pelvis keeps: waist to seat. */
const PELVIS_FROM_DOWN = 0.3;
const PELVIS_TO_DOWN = 0.62;

/**
 * One leg of the legs form at size S, from the hip joint (inside the pelvis) to the ankle: at each
 * height (m above the floor), how far the leg's axis is from the middle (m) and its radius (m).
 * The thigh starts inside the pelvis, its outer side within the hip line, so the hip flows into it
 * with no step. Thigh 47 cm around at the crotch, knee 33, calf 34, ankle 21. The legs stand a
 * little apart (the axes lean out 4 cm from hip to ankle), so the crotch leaves about 3.5 cm between
 * the thighs: a pant leg's inner seam and its neighbour's fit between them.
 */
const LEG_PROFILE: readonly (readonly [y: number, out: number, radius: number])[] = [
  [0.94, 0.084, 0.07], // inside the pelvis, so the thigh grows out of the hip
  [0.86, 0.084, 0.079],
  [0.78, 0.092, 0.075], // crotch
  [0.7, 0.096, 0.07],
  [0.62, 0.1, 0.064],
  [0.54, 0.103, 0.058],
  [0.47, 0.106, 0.052], // knee
  [0.4, 0.109, 0.053],
  [0.32, 0.112, 0.054], // calf
  [0.24, 0.116, 0.048],
  [0.16, 0.12, 0.04],
  [0.09, 0.124, 0.033], // ankle
];

/**
 * Height of the top of the legs form's round base, meters: the jeans' hems rest on it (the legs
 * display adds it as a plane collider), so their extra length stacks there instead of hanging.
 */
export const LEGS_BASE_TOP = 0.022;

/** The name of a drawn form's round base: it stays flat on the floor when the form leans. */
export const BASE_NAME = 'base';

/** Height of the ankles (where the legs end) and of the hip joints, meters. */
const ANKLE_Y = LEG_PROFILE[LEG_PROFILE.length - 1][0];
const HIP_JOINT_Y = LEG_PROFILE[0][0];

/**
 * How a leg grows with the hips, from the top (fully, like the hips) to the ankle (half as much):
 * thighs follow the hips, ankles barely change between sizes.
 */
function legGrowth(hips: number, y: number): number {
  const t = (HIP_JOINT_Y - y) / (HIP_JOINT_Y - ANKLE_Y);
  return 1 + (hips - 1) * (1 - t / 2);
}

/** The ratio a body's (or a size's) hips are to size S's. */
function hipsGrowth(girth: number, body?: Body): number {
  return body ? body.hips / SIZE_S_BODY.hips : girth;
}

/**
 * The legs form, for jeans: a pelvis (the dress form's levels from the waist down to the seat, so
 * waist and hips match the dress form's) on two legs, each a stack of capsules tapering from the
 * thigh to the ankle (`LEG_PROFILE`). Graded by `girth` or shaped to a try-on `body` (only its waist
 * and hips matter here); its height stays the same.
 */
export function legsForm(girth = 1, body?: Body): readonly Capsule[] {
  const hips = hipsGrowth(girth, body);
  return [...pelvisLevels(girth, body), ...[1, -1].flatMap((side) => legCapsules(side, hips))];
}

/** The legs form's pelvis: the dress form's capsule levels from just above the waist to the seat. */
function pelvisLevels(girth: number, body?: Body): readonly Capsule[] {
  const growth = body ? levelGrowth(body) : () => girth;
  return torsoLevels(growth).filter((_, i) => {
    const down = PROFILE[i][0];
    return down >= PELVIS_FROM_DOWN && down <= PELVIS_TO_DOWN;
  });
}

/** The crotch: the lowest point of a pelvis's round undersides, meters. */
function crotchOf(pelvis: readonly Capsule[]): number {
  return Math.min(...pelvis.map((c) => c.a[1] - c.radius));
}

/**
 * What a pair of trousers is cut around on the legs form (see `buildPants`): the form of their size
 * (`girth`), whose shape they follow, and the form they are on, a try-on `body` if any, which they
 * start clear of.
 */
export function pantsFrame(girth = 1, body?: Body): PantsFrame {
  const hips = hipsGrowth(girth, undefined);
  return {
    shape: legsForm(girth),
    colliders: legsForm(girth, body),
    legAxis: legAxis(1, hips),
    legRadius: (y) => legProfileAt(y).radius * legGrowth(hips, y),
    waistY: SHOULDER_Y - WAIST_DOWN,
    crotchY: Math.min(crotchOf(pelvisLevels(girth)), crotchOf(pelvisLevels(girth, body))),
  };
}

/** The capsules of the leg on `side` (+1 is +x), its points scaled by `legGrowth`. */
function legCapsules(side: number, hips: number): Capsule[] {
  const points = LEG_PROFILE.map(([y, out, radius]) => {
    const g = legGrowth(hips, y);
    return { at: [side * out * g, y, 0] as Vec3, radius: radius * g };
  });
  // Each segment takes the mean of its ends' radii: the steps where segments meet stay under 4 mm.
  return points
    .slice(1)
    .map((p, i) => capsule(points[i].at, p.at, (points[i].radius + p.radius) / 2));
}

/** Where the leg on `side` has its axis at height `y`, `[x, z]` (between `LEG_PROFILE` points). */
function legAxis(side: number, hips: number): (y: number) => readonly [number, number] {
  return (y) => [side * legProfileAt(y).out * legGrowth(hips, y), 0];
}

/** `LEG_PROFILE` at height `y`, between its points (its ends above the top and below the ankle). */
function legProfileAt(y: number): { out: number; radius: number } {
  const below = LEG_PROFILE.findIndex(([py]) => py <= y);
  const i = below === -1 ? LEG_PROFILE.length - 1 : below;
  const [y1, out1, radius1] = LEG_PROFILE[Math.max(0, i - 1)];
  const [y2, out2, radius2] = LEG_PROFILE[i];
  const t = y1 === y2 ? 0 : Math.min(1, Math.max(0, (y1 - y) / (y1 - y2)));
  return { out: out1 + (out2 - out1) * t, radius: radius1 + (radius2 - radius1) * t };
}

/** The drawn pelvis's flat top, a little above the waist, meters. */
const PELVIS_TOP = SHOULDER_Y - PELVIS_FROM_DOWN - 0.02;
/** How far above the pelvis colliders' bottom (the crotch) the drawn pelvis starts, meters. */
const PELVIS_BOTTOM_INSET = 0.002;

/**
 * How the drawn pelvis is fitted inside its capsules (see `formRings`): from just above the crotch,
 * which moves with the size (the lowest level's round underside), to the flat top.
 */
function pelvisRings(pelvis: readonly Capsule[]): FormRingOptions {
  return { ...TORSO, bottom: crotchOf(pelvis) + PELVIS_BOTTOM_INSET, top: PELVIS_TOP, rings: 70 };
}

/** How each drawn leg is fitted inside its capsules: from the ankle up into the pelvis. */
const LEG: FormRingOptions = {
  ...TORSO,
  bottom: ANKLE_Y,
  top: HIP_JOINT_Y,
  rings: 100,
  segments: 40,
  smoothRings: 3,
  smoothAroundPasses: 2,
  reach: 0.15,
};

/** Where in `LEG_PROFILE` the hip joint and the knee are: what is between them is the thigh. */
const HIP_AT = 1;
const KNEE_AT = 6;
/** Half the height over which the drawn leg blends from one bone to the next at a joint, meters. */
const JOINT_BLEND = 0.05;
/** How high the rod a walking form hangs from goes: out of any frame, meters. */
const HANG_TOP = 4;
/** Radius of the stand's rods, meters. */
const ROD_RADIUS = 0.008;

/** The legs form's joints (see `legsForm`, with the same `girth` or `body`), standing at x = 0. */
export function legsJoints(girth = 1, body?: Body): Joints {
  const hips = hipsGrowth(girth, body);
  const at = (index: number, side: number): Vec3 => {
    const [y, out] = LEG_PROFILE[index];
    return [side * out * legGrowth(hips, y), y, 0];
  };
  return {
    hips: [at(HIP_AT, 1), at(HIP_AT, -1)],
    knees: [at(KNEE_AT, 1), at(KNEE_AT, -1)],
    hipY: LEG_PROFILE[HIP_AT][0],
    chestY: SHOULDER_Y - 0.1,
  };
}

/**
 * Which bone each of `legsForm`'s `capsules` (how many it has) belongs to, in its order: the pelvis and the top of each
 * leg (inside it, above the hip joint) are the trunk, then a thigh down to the knee, then a shin.
 */
export function legsBones(capsules: number): Bone[] {
  const pelvisCount = capsules - 2 * (LEG_PROFILE.length - 1);
  const leg = (side: 0 | 1): Bone[] =>
    LEG_PROFILE.slice(1).map((_, i) =>
      i < HIP_AT ? TRUNK : { part: i < KNEE_AT ? 'thigh' : 'shin', side },
    );
  return [...Array.from({ length: pelvisCount }, () => TRUNK), ...leg(0), ...leg(1)];
}

/** Smoothstep of `t` clamped to 0..1. */
function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** A drawn part that bends: its mesh, where its vertices are on the standing form, and its side. */
export interface Bendable {
  readonly mesh: THREE.Mesh;
  readonly rest: Float32Array;
  /** The leg's side, or `null` for the pelvis (all trunk). */
  readonly side: 0 | 1 | null;
  /** For a part that moves in one piece with a bone (an arm, a hand, a foot): that bone. */
  readonly bone?: Bone;
}

/**
 * Bends the drawn legs form (from `createLegsForm`) by `limbs`, the way `flexPoint` moves its
 * capsules: the pelvis twists with the trunk, and each leg's surface follows its thigh and shin,
 * blending from one bone to the next over `JOINT_BLEND` either side of the hip joint and the knee,
 * so the surface stays in one piece there. As the form leaves its stand (`limbs.float`), the rods
 * under its ankles sink into the base and a rod from above comes down to its waist: a walking form
 * hangs, its legs free, rather than sliding its feet on the base.
 */
export function flexLegsForm(group: THREE.Group, limbs: Limbs, joints: Joints): void {
  const parts = group.userData.bendable as Bendable[] | undefined;
  if (!parts) return;
  const hipY = joints.hips[0][1];
  const kneeY = joints.knees[0][1];
  for (const { mesh, rest, side, bone } of parts) {
    const position = mesh.geometry.getAttribute('position');
    const out = position.array as Float32Array;
    for (let i = 0; i < rest.length; i += 3) {
      const p: Vec3 = [rest[i], rest[i + 1], rest[i + 2]];
      let q = p;
      if (bone) q = flexPoint(p, bone, limbs, joints);
      else if (side === null) q = flexPoint(p, TRUNK, limbs, joints);
      else {
        // 0 above the joint, 1 below it.
        const thigh = smooth((hipY + JOINT_BLEND - p[1]) / (2 * JOINT_BLEND));
        const shin = smooth((kneeY + JOINT_BLEND - p[1]) / (2 * JOINT_BLEND));
        q = [0, 0, 0];
        const add = (weight: number, bone: Bone) => {
          if (weight === 0) return;
          const b = flexPoint(p, bone, limbs, joints);
          q = [q[0] + weight * b[0], q[1] + weight * b[1], q[2] + weight * b[2]];
        };
        add(1 - thigh, TRUNK);
        add(thigh * (1 - shin), { part: 'thigh', side });
        add(thigh * shin, { part: 'shin', side });
      }
      out[i] = q[0];
      out[i + 1] = q[1];
      out[i + 2] = q[2];
    }
    position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
  }
  const standing = Math.max(0, 1 - limbs.float);
  for (const rod of group.children.filter((o) => o.name === 'rod')) {
    rod.visible = standing > 0;
    rod.scale.y = Math.max(standing, 1e-3);
    rod.position.y = (standing * ANKLE_Y) / 2;
  }
  const hanger = group.getObjectByName('hang');
  if (hanger) {
    // A form that only ever hangs (the dress form on legs) keeps its rod whole.
    const down = hanger.userData.always ? 1 : limbs.float;
    const from = hanger.userData.from as number;
    hanger.visible = down > 0;
    hanger.scale.y = Math.max(down, 1e-3);
    hanger.position.set(
      flexPoint([0, from, 0], TRUNK, limbs, joints)[0],
      HANG_TOP - (down * (HANG_TOP - from)) / 2,
      0,
    );
  }
}

/**
 * The visual legs form: a smooth pelvis and two smooth legs in the dress form's jersey, fitted just
 * inside `colliders` (from `legsForm`, with the same `girth` or `body`), standing on a round base on
 * two metal rods under the ankles.
 */
export function createLegsForm(colliders: readonly Capsule[], girth = 1, body?: Body): THREE.Group {
  const group = new THREE.Group();
  const { jersey, metal } = formMaterials();
  const legStart = colliders.length - 2 * (LEG_PROFILE.length - 1);
  const pelvis = colliders.slice(0, legStart);
  const pelvisMesh = new THREE.Mesh(torsoGeometry(formRings(pelvis, pelvisRings(pelvis))), jersey);
  pelvisMesh.name = 'pelvis';
  group.add(pelvisMesh);
  const bendable: Bendable[] = [{ mesh: pelvisMesh, rest: restOf(pelvisMesh), side: null }];
  const hips = hipsGrowth(girth, body);
  [1, -1].forEach((side, k) => {
    const start = legStart + k * (LEG_PROFILE.length - 1);
    const leg = colliders.slice(start, start + LEG_PROFILE.length - 1);
    const axis = legAxis(side, hips);
    const legMesh = new THREE.Mesh(torsoGeometry(formRings(leg, { ...LEG, axis })), jersey);
    legMesh.name = 'leg';
    group.add(legMesh);
    bendable.push({ mesh: legMesh, rest: restOf(legMesh), side: k === 0 ? 0 : 1 });
    // A rod from under the ankle down to the base.
    const [x] = axis(ANKLE_Y);
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(ROD_RADIUS, ROD_RADIUS, ANKLE_Y, 16),
      metal,
    );
    rod.name = 'rod';
    rod.position.set(x, ANKLE_Y / 2, 0);
    group.add(rod);
  });
  // What a walking form hangs from (see `flexLegsForm`): hidden while it stands.
  const hang = new THREE.Mesh(
    new THREE.CylinderGeometry(ROD_RADIUS, ROD_RADIUS, HANG_TOP - PELVIS_TOP, 16),
    metal,
  );
  hang.name = 'hang';
  hang.userData.from = PELVIS_TOP;
  hang.visible = false;
  group.add(hang);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, LEGS_BASE_TOP, 64), metal);
  base.name = BASE_NAME;
  base.position.y = LEGS_BASE_TOP / 2;
  group.add(base);
  group.userData.bendable = bendable;
  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}

/**
 * The dress form on legs, to walk in a nightgown: the dress form's capsules, then the legs form's
 * two legs (`LEG_PROFILE`), which start inside its hips. Same sizes and bodies as both. Its bones
 * are `legsBones`: the torso is all trunk.
 */
export function walkerForm(girth = 1, body?: Body): readonly Capsule[] {
  const hips = hipsGrowth(girth, body);
  return [...dressForm(girth, body), ...[1, -1].flatMap((side) => legCapsules(side, hips))];
}

/**
 * The visual dress form on legs (see `walkerForm`, with the same `girth` or `body`): the dress
 * form's torso and neck cap, two smooth legs under it, and no stand. It hangs from a rod from
 * above, over its base, since it is only ever shown walking. Bends with `flexLegsForm`.
 */
export function createWalkerForm(
  colliders: readonly Capsule[],
  girth = 1,
  body?: Body,
): THREE.Group {
  const legStart = colliders.length - 2 * (LEG_PROFILE.length - 1);
  const group = createDressForm(colliders.slice(0, legStart));
  for (const part of group.children.filter((o) => o.name === 'stand')) group.remove(part);
  const { jersey, metal } = formMaterials();
  const torso = group.children.find((o) => o.name === 'torso') as THREE.Mesh;
  const bendable: Bendable[] = [{ mesh: torso, rest: restOf(torso), side: null }];
  const hips = hipsGrowth(girth, body);
  [1, -1].forEach((side, k) => {
    const start = legStart + k * (LEG_PROFILE.length - 1);
    const leg = colliders.slice(start, start + LEG_PROFILE.length - 1);
    const legMesh = new THREE.Mesh(
      torsoGeometry(formRings(leg, { ...LEG, axis: legAxis(side, hips) })),
      jersey,
    );
    legMesh.name = 'leg';
    group.add(legMesh);
    bendable.push({ mesh: legMesh, rest: restOf(legMesh), side: k === 0 ? 0 : 1 });
  });
  const from = TORSO_TOP + 0.03;
  const hang = new THREE.Mesh(
    new THREE.CylinderGeometry(ROD_RADIUS, ROD_RADIUS, HANG_TOP - from, 16),
    metal,
  );
  hang.name = 'hang';
  hang.userData.from = from;
  hang.userData.always = true;
  hang.position.y = (HANG_TOP + from) / 2;
  group.add(hang);
  group.userData.bendable = bendable;
  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}

/**
 * A whole body's trunk and legs, for the mannequin: the dress form's neck, shoulders and levels down
 * to the seat (below it the legs form's pelvis ends too, so the crotch is the legs form's and
 * trousers fit both), then the legs form's two legs. Same sizes and bodies as both; its bones are
 * `legsBones`.
 */
export function bodyForm(girth = 1, body?: Body): readonly Capsule[] {
  const hips = hipsGrowth(girth, body);
  const torso = dressForm(girth, body);
  const levels = torso.length - PROFILE.length;
  return [
    ...torso.filter((_, i) => i < levels || PROFILE[i - levels][0] <= PELVIS_TO_DOWN),
    ...[1, -1].flatMap((side) => legCapsules(side, hips)),
  ];
}

/**
 * The drawn trunk and legs of a whole body (see `bodyForm`, with the same `girth` or `body`): one
 * smooth torso from the neck down to a rounded crotch, and two smooth legs, in the form's jersey,
 * with no stand, base or neck cap. Bends with `flexLegsForm`.
 */
export function createBodyForm(colliders: readonly Capsule[], girth = 1, body?: Body): THREE.Group {
  const group = new THREE.Group();
  const { jersey } = formMaterials();
  const legStart = colliders.length - 2 * (LEG_PROFILE.length - 1);
  const trunk = colliders.slice(0, legStart);
  // The neck and the shoulders come first; the levels after them end at the crotch.
  const bottom = crotchOf(trunk.slice(2)) + PELVIS_BOTTOM_INSET;
  const torso = new THREE.Mesh(torsoGeometry(formRings(trunk, { ...TORSO, bottom })), jersey);
  torso.name = 'torso';
  group.add(torso);
  const bendable: Bendable[] = [{ mesh: torso, rest: restOf(torso), side: null }];
  const hips = hipsGrowth(girth, body);
  [1, -1].forEach((side, k) => {
    const start = legStart + k * (LEG_PROFILE.length - 1);
    const leg = colliders.slice(start, start + LEG_PROFILE.length - 1);
    const legMesh = new THREE.Mesh(
      torsoGeometry(formRings(leg, { ...LEG, axis: legAxis(side, hips) })),
      jersey,
    );
    legMesh.name = 'leg';
    group.add(legMesh);
    bendable.push({ mesh: legMesh, rest: restOf(legMesh), side: k === 0 ? 0 : 1 });
  });
  group.userData.bendable = bendable;
  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}

/** A copy of where a mesh's vertices are now. */
export function restOf(mesh: THREE.Mesh): Float32Array {
  return Float32Array.from(mesh.geometry.getAttribute('position').array);
}

/** Drawn arm radii, meters: at the shoulder, the elbow (upper arm, forearm) and the wrist. */
const ARM_DRAWN = { shoulder: 0.04, elbowAbove: 0.034, elbowBelow: 0.032, wrist: 0.026 };
/** Profile points along the arm, and around it. */
const ARM_PROFILE_STEPS = 24;
const ARM_SEGMENTS = 32;
/** Steps of the rounded ends, at the shoulder and the wrist. */
const ARM_END_STEPS = 8;

/**
 * A smooth limb from shoulder to wrist: a lathe whose radius tapers from the shoulder to the elbow
 * and on to the wrist, always a few millimeters inside its capsules, rounded at the shoulder (it
 * sinks into the torso there) and at the wrist, all in the form's jersey: inside the round end of
 * the forearm's capsule, so it reads as one clean limb.
 */
export function createArm(arm: FormArm, jersey: THREE.Material): THREE.Group {
  const start = new THREE.Vector3(...arm.shoulder);
  const end = new THREE.Vector3(...arm.wrist);
  const length = start.distanceTo(end);
  const elbowAt = start.distanceTo(new THREE.Vector3(...arm.elbow)) / length;
  const radiusAt = (t: number): number =>
    t < elbowAt
      ? THREE.MathUtils.lerp(ARM_DRAWN.shoulder, ARM_DRAWN.elbowAbove, t / elbowAt)
      : THREE.MathUtils.lerp(ARM_DRAWN.elbowBelow, ARM_DRAWN.wrist, (t - elbowAt) / (1 - elbowAt));
  // Lathe profile in the arm's frame: y = 0 at the shoulder, -length at the wrist, bottom to top.
  const wrist = ARM_DRAWN.wrist;
  const profile: THREE.Vector2[] = [];
  // A rounded end at the wrist, from its tip up to the full wrist radius.
  for (let i = 0; i < ARM_END_STEPS; i++) {
    const a = (i / ARM_END_STEPS) * (Math.PI / 2);
    profile.push(new THREE.Vector2(wrist * Math.sin(a), -length - wrist * Math.cos(a)));
  }
  for (let i = 0; i <= ARM_PROFILE_STEPS; i++) {
    const t = 1 - i / ARM_PROFILE_STEPS;
    profile.push(new THREE.Vector2(radiusAt(t), -t * length));
  }
  // A rounded top at the shoulder.
  for (let i = 1; i <= ARM_END_STEPS; i++) {
    const a = (i / ARM_END_STEPS) * (Math.PI / 2);
    profile.push(
      new THREE.Vector2(ARM_DRAWN.shoulder * Math.cos(a), ARM_DRAWN.shoulder * Math.sin(a)),
    );
  }
  const limb = new THREE.Mesh(new THREE.LatheGeometry(profile, ARM_SEGMENTS), jersey);
  limb.name = 'arm';
  const group = new THREE.Group();
  group.add(limb);
  group.position.copy(start);
  // The lathe runs down its -y axis; turn that onto the arm.
  group.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, -1, 0),
    end.clone().sub(start).normalize(),
  );
  return group;
}

/** A closed mesh through the rings, with flat caps at the bottom and the top. */
function torsoGeometry({ heights, radii, segments, centers }: FormRings): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r < heights.length; r++) {
    const [cx, cz] = centers[r];
    for (let s = 0; s < segments; s++) {
      const angle = (2 * Math.PI * s) / segments;
      positions.push(
        cx + radii[r][s] * Math.cos(angle),
        heights[r],
        cz + radii[r][s] * Math.sin(angle),
      );
    }
  }
  const at = (r: number, s: number) => r * segments + (s % segments);
  for (let r = 0; r < heights.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      indices.push(
        at(r, s),
        at(r + 1, s),
        at(r + 1, s + 1),
        at(r, s),
        at(r + 1, s + 1),
        at(r, s + 1),
      );
    }
  }
  for (const [ring, up] of [
    [0, false],
    [heights.length - 1, true],
  ] as const) {
    const center = positions.length / 3;
    positions.push(centers[ring][0], heights[ring], centers[ring][1]);
    for (let s = 0; s < segments; s++) {
      if (up) indices.push(center, at(ring, s + 1), at(ring, s));
      else indices.push(center, at(ring, s), at(ring, s + 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
