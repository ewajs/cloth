import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { SIZE_S_BODY, type Body } from '../garments/body';
import { shoulderScale } from '../garments/sizes';
import type { TopFrame } from '../garments/top';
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

/** The two A-pose arms of the form for this size or body (they follow the shoulders' width). */
export function formArms(girth = 1, body?: Body): readonly FormArm[] {
  const x = shoulderHalfSpan(girth, body) + ARM_JOINT_OUT;
  const y = SHOULDER_Y - ARM_JOINT_DOWN;
  const [dx, dy] = [Math.sin(ARM_ANGLE), -Math.cos(ARM_ANGLE)];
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
const TORSO_INSET = 0.003;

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
  const jersey = new THREE.MeshPhysicalMaterial({
    color: 0xd9d0c4,
    roughness: 0.85,
    sheen: 0.6,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(0xffffff),
  });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x2f2f34,
    metalness: 0.85,
    roughness: 0.3,
  });

  const rings = formRings(colliders, TORSO);
  group.add(new THREE.Mesh(torsoGeometry(rings), jersey));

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

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, TORSO_BOTTOM, 16), metal);
  pole.position.y = TORSO_BOTTOM / 2;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.03, 32), metal);
  collar.position.y = TORSO_BOTTOM - 0.012;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.022, 64), metal);
  base.position.y = 0.011;
  group.add(pole, collar, base);

  for (const arm of arms) group.add(createArm(arm, jersey));

  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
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
function createArm(arm: FormArm, jersey: THREE.Material): THREE.Group {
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
function torsoGeometry({ heights, radii, segments }: FormRings): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r < heights.length; r++) {
    for (let s = 0; s < segments; s++) {
      const angle = (2 * Math.PI * s) / segments;
      positions.push(radii[r][s] * Math.cos(angle), heights[r], radii[r][s] * Math.sin(angle));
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
    positions.push(0, heights[ring], 0);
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
