import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { deepestPenetration } from '../../test/geometry';
import { SIZES } from '../garments/sizes';
import { STYLES } from '../garments/styles';
import { createDisplays } from './displays';
import { bodyForm, dressForm, formArms, legsForm } from './dressForm';
import { REST_LIMBS, flexCollider } from './formRig';
import { walkLimbs } from './formMotion';
import {
  createMannequin,
  mannequinArms,
  mannequinBones,
  mannequinForm,
  mannequinJoints,
} from './mannequin';

const mannequinOf = (girth = 1) =>
  createDisplays(girth, undefined, 'mannequin').find((d) => d.id === 'mannequin')!;

describe('the mannequin', () => {
  const form = mannequinForm();

  it('is a trunk on two legs with arms, a head, hands and feet: 48 capsules', () => {
    const trunkAndLegs = bodyForm();
    expect(form.slice(0, trunkAndLegs.length)).toEqual(trunkAndLegs);
    expect(form).toHaveLength(trunkAndLegs.length + 9);
    expect(form).toHaveLength(48);
  });

  it('has the dress form from the neck to the seat and the legs form below the waist', () => {
    const torso = dressForm();
    const legs = legsForm();
    // Every capsule of the legs form is one of its own: trousers cut for that form fit it.
    for (const c of legs) expect(form).toContainEqual(c);
    // The dress form's, but for the two lowest levels, which hang below the legs form's crotch.
    expect(form.slice(0, torso.length - 2)).toEqual(torso.slice(0, -2));
    const crotch = (capsules: typeof form) =>
      Math.min(
        ...capsules.filter((c) => c.a[1] === c.b[1] && c.a[1] > 0.5).map((c) => c.a[1] - c.radius),
      );
    expect(crotch(form)).toBeCloseTo(crotch(legs), 9);
  });

  it('stands on the floor: its feet touch it and nothing goes below', () => {
    const lowest = Math.min(...form.map((c) => Math.min(c.a[1], c.b[1]) - c.radius));
    expect(lowest).toBeCloseTo(0, 6);
  });

  it('is about 1.8 m tall, its hands below its hips and clear of them', () => {
    const top = Math.max(...form.map((c) => Math.max(c.a[1], c.b[1]) + c.radius));
    expect(top).toBeGreaterThan(1.78);
    expect(top).toBeLessThan(1.86);
    const hands = form.slice(-4, -2);
    for (const hand of hands) {
      expect(hand.b[1]).toBeLessThan(1.0);
      expect(Math.abs(hand.b[0]) - hand.radius).toBeGreaterThan(0.25);
    }
  });

  it('is mirrored left to right', () => {
    const mirrored = form.map((c) => ({
      ...c,
      a: [-c.a[0], c.a[1], c.a[2]],
      b: [-c.b[0], c.b[1], c.b[2]],
    }));
    const key = (c: { a: readonly number[]; b: readonly number[] }) =>
      [...c.a, ...c.b].map((v) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(6)).join(',');
    const flipped = (c: { a: readonly number[]; b: readonly number[] }) => key({ a: c.b, b: c.a });
    const keys = new Set(form.flatMap((c) => [key(c), flipped(c)]));
    for (const c of mirrored) expect(keys.has(key(c))).toBe(true);
  });

  it('has a bone for every capsule: arms and hands on the arms, feet on the shins, the head on the trunk', () => {
    const bones = mannequinBones(form.length);
    expect(bones).toHaveLength(form.length);
    expect(bones.slice(-9)).toEqual([
      { part: 'arm', side: 0 },
      { part: 'arm', side: 0 },
      { part: 'arm', side: 1 },
      { part: 'arm', side: 1 },
      { part: 'trunk' },
      { part: 'arm', side: 0 },
      { part: 'arm', side: 1 },
      { part: 'shin', side: 0 },
      { part: 'shin', side: 1 },
    ]);
    // Each limb's capsules are on its own side.
    form.forEach((c, i) => {
      const bone = bones[i];
      if (bone.part === 'trunk') return;
      expect(Math.sign(c.b[0])).toBe(bone.side === 0 ? 1 : -1);
    });
  });

  it('swings its arms from its shoulders', () => {
    const joints = mannequinJoints();
    const [left, right] = mannequinArms();
    expect(joints.shoulders).toEqual([left.shoulder, right.shoulder]);
    const bones = mannequinBones(form.length);
    const limbs = { ...REST_LIMBS, arm: [0.3, -0.3] as const };
    const upperArm = form.length - 9;
    const moved = flexCollider(form[upperArm], bones[upperArm], limbs, joints);
    if (moved.type !== 'capsule') throw new Error('a capsule');
    // The shoulder end stays, the elbow goes forward.
    expect(moved.a).toEqual(form[upperArm].a);
    expect(moved.b[2]).toBeGreaterThan(0.05);
  });

  it('holds its arms out like the dress form, from broader shoulders, with room under them in every size', () => {
    const lean = (arm: { shoulder: readonly number[]; wrist: readonly number[] }) =>
      Math.atan2(Math.abs(arm.wrist[0] - arm.shoulder[0]), arm.shoulder[1] - arm.wrist[1]);
    expect(lean(mannequinArms()[0])).toBeCloseTo(lean(formArms()[0]), 9);
    expect(mannequinArms()[0].shoulder[0]).toBeGreaterThan(formArms()[0].shoulder[0] + 0.02);
    // The room between the arm and the side of the bust, at the bust's height.
    const room = (girth: number, arms: typeof mannequinArms) => {
      const bust = dressForm(girth)[5];
      const [arm] = arms(girth);
      const t = (arm.shoulder[1] - bust.a[1]) / (arm.shoulder[1] - arm.elbow[1]);
      const x = arm.shoulder[0] + t * (arm.elbow[0] - arm.shoulder[0]);
      return x - 0.043 / Math.cos(lean(arm)) - (Math.abs(bust.a[0]) + bust.radius);
    };
    // Far more than twice a thick fabric's contact thickness: nothing is pinched there.
    for (const size of SIZES) expect(room(size.girth, mannequinArms)).toBeGreaterThan(0.04);
    // From S up it no longer shrinks as the bust outgrows the shoulders, as the dress form's does.
    const xl = Math.max(...SIZES.map((size) => size.girth));
    expect(room(xl, mannequinArms)).toBeCloseTo(room(1, mannequinArms), 6);
    expect(room(xl, formArms)).toBeLessThan(room(1, formArms) - 0.01);
  });

  it('follows the size and the try-on body like the dress form', () => {
    const hips = (c: readonly { a: readonly number[]; radius: number }[]) =>
      Math.max(...c.slice(2, 17).map((l) => Math.abs(l.a[0]) + l.radius));
    expect(hips(mannequinForm(1.2))).toBeGreaterThan(hips(form) * 1.15);
    const body = { bust: 100, waist: 80, hips: 110 };
    expect(mannequinForm(1, body).slice(0, 39)).toEqual(bodyForm(1, body));
  });

  it('is drawn in one material, every part bending with a bone', () => {
    const group = createMannequin(form);
    const meshes = group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
    expect(meshes.map((m) => m.name).sort()).toEqual(
      [
        'ankle',
        'ankle',
        'arm',
        'arm',
        'foot',
        'foot',
        'hand',
        'hand',
        'head',
        'leg',
        'leg',
        'torso',
      ].sort(),
    );
    expect(new Set(meshes.map((m) => m.material)).size).toBe(1);
    expect((group.userData.bendable as unknown[]).length).toBe(12);
  });

  it('draws its head, hands and arms inside their capsules', () => {
    const group = createMannequin(form);
    for (const name of ['head', 'hand', 'arm']) {
      for (const mesh of group.children.filter((o): o is THREE.Mesh => o.name === name)) {
        const p = mesh.geometry.getAttribute('position').array as Float32Array;
        // Every vertex is inside the union of the capsules: none sticks out by a millimeter.
        let outside = 0;
        for (let i = 0; i < p.length; i += 3) {
          const inside = deepestPenetration(
            p.subarray(i, i + 3),
            form.map((c) => ({ ...c, radius: c.radius + 0.001 })),
          );
          if (inside === 0) outside++;
        }
        expect(outside, name).toBe(0);
      }
    }
  });
});

describe('garments on the mannequin', () => {
  it('is its own display, framed whole, with a rig', () => {
    const display = mannequinOf();
    expect(display.colliders).toHaveLength(48);
    expect(display.rig?.bones).toHaveLength(48);
    expect(display.focus[1]).toBeGreaterThan(0.8);
    expect(display.distance).toBeGreaterThan(4);
    display.rig!.draw(walkLimbs(0.3));
    display.rig!.draw(REST_LIMBS);
  });

  // One display per size for all these: drawing a mannequin takes about a second.
  const sized = new Map(SIZES.map((size) => [size.id, mannequinOf(size.girth)]));
  /** How deep `positions` start in the mannequin's body, and in its upper arms and hands. */
  const depths = (positions: Float32Array, girth: number) => {
    const all = mannequinForm(girth);
    const bones = mannequinBones(all.length);
    const arms = all.filter((_, i) => bones[i].part === 'arm');
    const rest = all.filter((_, i) => bones[i].part !== 'arm');
    return { body: deepestPenetration(positions, rest), arms: deepestPenetration(positions, arms) };
  };

  const cases = SIZES.flatMap((size) => STYLES.map((style) => ({ size, style })));
  it.each(cases)(
    'builds the $style.id nightgown in size $size.label clear of its body, its sides under the arms',
    ({ size, style }) => {
      const garment = sized.get(size.id)!.buildGarment('nightgown', style.params);
      const depth = depths(garment.positions, size.girth);
      expect(depth.body).toBe(0);
      // Its top edge starts where the arms come down past the bust, as under the robe: the engines
      // push it in between them, where it would be worn.
      expect(depth.arms).toBeLessThan(0.02);
    },
  );

  it.each(SIZES)(
    'builds the skirt and the jeans in size $label clear of it, feet included',
    (size) => {
      for (const garment of ['skirt', 'jeans'] as const) {
        const mesh = sized.get(size.id)!.buildGarment(garment, STYLES[0].params);
        const depth = depths(mesh.positions, size.girth);
        expect(depth.body, garment).toBe(0);
        // The skirt is built flared out flat, and in the largest sizes its rim grazes the hands
        // before it falls.
        expect(depth.arms, garment).toBeLessThan(0.005);
      }
    },
  );

  it('says so for a garment it does not wear yet', () => {
    expect(() => mannequinOf().buildGarment('tee', STYLES[0].params)).toThrow(/mannequin/);
  });
});
