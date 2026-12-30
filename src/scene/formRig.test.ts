import { describe, expect, it } from 'vitest';
import type { ColliderSpec, Vec3 } from '../engines/types';
import * as THREE from 'three';
import {
  createLegsForm,
  createWalkerForm,
  dressForm,
  flexLegsForm,
  legsBones,
  legsForm,
  legsJoints,
  walkerForm,
} from './dressForm';
import { WALK_SECONDS, walkLimbs } from './formMotion';
import {
  REST_LIMBS,
  TRUNK,
  flexCollider,
  flexPoint,
  sameLimbs,
  scaleLimbs,
  type Bone,
  type Limbs,
} from './formRig';
import { SIZES } from '../garments/sizes';

const joints = legsJoints();
const thigh: Bone = { part: 'thigh', side: 0 };
const shin: Bone = { part: 'shin', side: 0 };
const bent: Limbs = {
  ...REST_LIMBS,
  hip: [0.3, -0.2],
  knee: [0.5, 0],
  pelvisTurn: 0.1,
  sway: 0.01,
};
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('flexPoint', () => {
  it('leaves a standing form exactly where it is', () => {
    const p: Vec3 = [0.1, 0.5, 0.02];
    expect(flexPoint(p, shin, REST_LIMBS, joints)).toBe(p);
    expect(flexPoint(p, shin, scaleLimbs(bent, 0), joints)).toBe(p);
  });

  it('keeps joints closed: a point at a joint is in one place for both bones meeting there', () => {
    const [hip, knee] = [joints.hips[0], joints.knees[0]];
    expect(
      distance(flexPoint(knee, thigh, bent, joints), flexPoint(knee, shin, bent, joints)),
    ).toBeLessThan(1e-12);
    expect(
      distance(flexPoint(hip, TRUNK, bent, joints), flexPoint(hip, thigh, bent, joints)),
    ).toBeLessThan(1e-12);
  });

  it('moves each bone rigidly: lengths along a limb stay the same', () => {
    const [hip, knee] = [joints.hips[0], joints.knees[0]];
    const ankle: Vec3 = [knee[0], 0.09, 0];
    const at = (p: Vec3, bone: Bone) => flexPoint(p, bone, bent, joints);
    expect(distance(at(hip, thigh), at(knee, thigh))).toBeCloseTo(distance(hip, knee), 12);
    expect(distance(at(knee, shin), at(ankle, shin))).toBeCloseTo(distance(knee, ankle), 12);
  });

  it('swings a thigh forward and bends a knee back', () => {
    const knee = joints.knees[0];
    const ankle: Vec3 = [knee[0], 0.09, 0];
    const swing: Limbs = { ...REST_LIMBS, hip: [0.3, 0] };
    expect(flexPoint(knee, thigh, swing, joints)[2]).toBeGreaterThan(0.1);
    expect(flexPoint(joints.knees[1], { part: 'thigh', side: 1 }, swing, joints)).toEqual(
      joints.knees[1],
    );
    const kneel: Limbs = { ...REST_LIMBS, knee: [0.5, 0] };
    expect(flexPoint(ankle, shin, kneel, joints)[2]).toBeLessThan(-0.1);
    expect(flexPoint(ankle, shin, kneel, joints)[1]).toBeGreaterThan(ankle[1]);
  });

  it('twists the trunk between the pelvis and the chest, and sways the hips only', () => {
    const turn: Limbs = { ...REST_LIMBS, pelvisTurn: -0.1, chestTurn: 0.1, sway: 0.02 };
    const low = flexPoint([0.1, joints.hipY - 0.1, 0], TRUNK, turn, joints);
    const high = flexPoint([0.1, joints.chestY + 0.1, 0], TRUNK, turn, joints);
    const middle = flexPoint([0.1, (joints.hipY + joints.chestY) / 2, 0], TRUNK, turn, joints);
    expect(low[2]).toBeCloseTo(0.1 * Math.sin(0.1), 12);
    expect(high[2]).toBeCloseTo(-0.1 * Math.sin(0.1), 12);
    expect(middle[2]).toBeCloseTo(0, 12);
    expect(low[0]).toBeCloseTo(0.1 * Math.cos(0.1) + 0.02, 12);
    expect(high[0]).toBeCloseTo(0.1 * Math.cos(0.1), 12);
  });

  it('bends a twin about its own axis', () => {
    const p: Vec3 = [0.1, 0.5, 0.02];
    const here = flexPoint(p, shin, bent, joints);
    const there = flexPoint([p[0] + 0.9, p[1], p[2]], shin, bent, joints, 0.9);
    expect(there[0] - 0.9).toBeCloseTo(here[0], 12);
    expect(there[1]).toBeCloseTo(here[1], 12);
    expect(there[2]).toBeCloseTo(here[2], 12);
  });
});

describe('the legs form walking', () => {
  it('gives every capsule a bone: pelvis and leg tops on the trunk, then thigh, then shin', () => {
    for (const { girth } of SIZES) {
      const form = legsForm(girth);
      const bones = legsBones(form.length);
      expect(bones).toHaveLength(form.length);
      const rig = legsJoints(girth);
      form.forEach((c, i) => {
        const bone = bones[i];
        const [top, bottom] = [Math.max(c.a[1], c.b[1]), Math.min(c.a[1], c.b[1])];
        if (bone.part === 'thigh') {
          expect(top).toBeLessThanOrEqual(rig.hips[0][1] + 1e-9);
          expect(bottom).toBeGreaterThanOrEqual(rig.knees[0][1] - 1e-9);
          expect(Math.sign(c.a[0])).toBe(bone.side === 0 ? 1 : -1);
        } else if (bone.part === 'shin') expect(top).toBeLessThanOrEqual(rig.knees[0][1] + 1e-9);
        else expect(bottom).toBeGreaterThanOrEqual(rig.hips[0][1] - 1e-9);
      });
    }
  });

  it('never opens a gap along a leg: neighbouring capsules keep sharing their ends', () => {
    const form = legsForm();
    const bones = legsBones(form.length);
    for (let t = 0; t < WALK_SECONDS; t += WALK_SECONDS / 16) {
      const posed = form.map((c, i) => flexCollider(c, bones[i], walkLimbs(t), joints));
      const leg = posed.filter(
        (_, i) => bones[i].part !== 'trunk' && (bones[i] as { side: number }).side === 0,
      );
      const capsule = (c: ColliderSpec) => c as Extract<ColliderSpec, { type: 'capsule' }>;
      for (let i = 1; i < leg.length; i++)
        expect(distance(capsule(leg[i - 1]).b, capsule(leg[i]).a)).toBeLessThan(1e-9);
    }
  });

  it('keeps the thighs apart and every ankle above the base through the whole walk', () => {
    const form = legsForm();
    const bones = legsBones(form.length);
    for (let t = 0; t < WALK_SECONDS; t += WALK_SECONDS / 32) {
      const limbs = walkLimbs(t);
      const knees = ([0, 1] as const).map((side) =>
        flexPoint(joints.knees[side], { part: 'thigh', side }, limbs, joints),
      );
      // Knees pass each other in z, never closer sideways than they stand.
      expect(Math.abs(knees[0][0] - knees[1][0])).toBeGreaterThan(0.19);
      for (const [i, c] of form.entries()) {
        const posed = flexCollider(c, bones[i], limbs, joints);
        if (posed.type === 'capsule')
          expect(Math.min(posed.a[1], posed.b[1]) - posed.radius).toBeGreaterThan(0.022);
      }
    }
  });

  it('draws what it collides with: the drawn legs bend with the capsules, in one piece', () => {
    const form = legsForm();
    const group = createLegsForm(form);
    const limbs = walkLimbs(WALK_SECONDS / 8);
    flexLegsForm(group, limbs, joints);
    const leg = group.children.find((o) => o.name === 'leg')!;
    const position = (
      leg as unknown as { geometry: { getAttribute(n: string): { array: Float32Array } } }
    ).geometry.getAttribute('position').array;
    // The lowest ring went with the shin: forward of where it stood, by about the ankle's move.
    const ankle = flexPoint([joints.knees[0][0], 0.09, 0], shin, limbs, joints);
    expect(position[2]).toBeGreaterThan(ankle[2] - 0.06);
    expect(position[2]).toBeLessThan(ankle[2] + 0.06);
    // Neighbouring rings never part: no step along the surface longer than a few centimeters.
    const segments = 40;
    for (let i = 0; i + 3 * segments < position.length - 6; i += 3)
      expect(
        Math.hypot(
          position[i] - position[i + 3 * segments],
          position[i + 1] - position[i + 3 * segments + 1],
          position[i + 2] - position[i + 3 * segments + 2],
        ),
      ).toBeLessThan(0.03);
    // The stand: rods gone, hanging from above.
    expect(group.getObjectByName('hang')!.visible).toBe(true);
    expect(group.children.filter((o) => o.name === 'rod').every((o) => !o.visible)).toBe(true);
    flexLegsForm(group, REST_LIMBS, joints);
    expect(group.getObjectByName('hang')!.visible).toBe(false);
    expect(position[2]).toBeCloseTo(0, 12);
  });
});

describe('the dress form on legs', () => {
  it("is the dress form with the legs form's legs, each capsule on its bone", () => {
    const form = walkerForm();
    const torso = dressForm();
    expect(form.slice(0, torso.length)).toEqual(torso);
    expect(form.slice(torso.length)).toEqual(legsForm().slice(-(form.length - torso.length)));
    const bones = legsBones(form.length);
    expect(bones).toHaveLength(form.length);
    expect(bones.slice(0, torso.length).every((b) => b.part === 'trunk')).toBe(true);
    expect(bones.filter((b) => b.part === 'shin')).toHaveLength(
      legsBones(legsForm().length).filter((b) => b.part === 'shin').length,
    );
  });

  it('is drawn with legs, bends with them, and hangs instead of standing on a pole', () => {
    const group = createWalkerForm(walkerForm());
    expect(group.children.filter((o) => o.name === 'leg')).toHaveLength(2);
    expect(group.children.some((o) => o.name === 'stand')).toBe(false);
    expect(group.getObjectByName('hang')!.visible).toBe(true);
    const leg = group.children.find((o) => o.name === 'leg') as THREE.Mesh;
    const z = () => leg.geometry.getAttribute('position').array[2];
    flexLegsForm(group, walkLimbs(WALK_SECONDS / 4), joints);
    expect(Math.abs(z())).toBeGreaterThan(0.05);
    flexLegsForm(group, REST_LIMBS, joints);
    expect(z()).toBeCloseTo(0, 12);
    expect(group.getObjectByName('hang')!.visible).toBe(true);
  });
});

describe('limbs', () => {
  it('scale from standing to the full bend', () => {
    expect(scaleLimbs(bent, 0)).toBe(REST_LIMBS);
    expect(scaleLimbs(bent, 1)).toBe(bent);
    expect(scaleLimbs(bent, 0.5).knee[0]).toBeCloseTo(0.25, 12);
    expect(sameLimbs(scaleLimbs(bent, 0.5), scaleLimbs(bent, 0.5))).toBe(true);
    expect(sameLimbs(bent, REST_LIMBS)).toBe(false);
  });
});
