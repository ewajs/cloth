import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { deepestPenetration, distanceToSegment } from '../../test/geometry';
import { SIZES } from '../garments/sizes';
import { STYLES } from '../garments/styles';
import { createDisplays } from './displays';
import { bodyForm, dressForm, formArms, legsForm } from './dressForm';
import type { ColliderSpec } from '../engines/types';
import { bendFigure } from './figure';
import { REST_LIMBS, flexCollider, flexPoint, footDrop, type Bone, type Limbs } from './formRig';
import { walkLimbs } from './formMotion';
import {
  createMannequin,
  mannequinArms,
  mannequinBones,
  mannequinForm,
  mannequinJoints,
  mannequinPantsFrame,
  mannequinShoulderTop,
} from './mannequin';

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

/** The height under which an arm is clear of the body: above it, it grows out of the shoulder. */
const ARMPIT_Y = 1.34;

/** Whether a bone is of an arm: its upper arm, or the forearm with its hand. */
const isArm = (bone: Bone) => bone.part === 'arm' || bone.part === 'forearm';

const mannequinOf = (girth = 1) =>
  createDisplays(girth, undefined, 'mannequin').find((d) => d.id === 'mannequin')!;

/** `capsules` as seen from the front: how wide and how high, not how far forward each is. */
const fromTheFront = (capsules: readonly Capsule[]) =>
  capsules.map(({ a, b, radius }) => ({ a: a.slice(0, 2), b: b.slice(0, 2), radius }));

describe('the mannequin', () => {
  const form = mannequinForm();

  it('is a trunk on two legs with arms, a head, hands and feet: 52 capsules', () => {
    const trunkAndLegs = bodyForm();
    expect(fromTheFront(form.slice(0, trunkAndLegs.length))).toEqual(fromTheFront(trunkAndLegs));
    expect(form).toHaveLength(trunkAndLegs.length + 13);
    // A Veil world holds 64.
    expect(form).toHaveLength(52);
  });

  it('has the dress form from the neck to the seat and the legs form below the waist', () => {
    const torso = dressForm();
    const legs = legsForm();
    // Every capsule of the legs form is one of its own, standing as a figure does: the same girths.
    for (const c of fromTheFront(legs)) expect(fromTheFront(form)).toContainEqual(c);
    // The dress form's, but for the two lowest levels, which hang below the legs form's crotch.
    expect(fromTheFront(form.slice(0, torso.length - 2))).toEqual(fromTheFront(torso.slice(0, -2)));
    const crotch = (capsules: typeof form) =>
      Math.min(
        ...capsules.filter((c) => c.a[1] === c.b[1] && c.a[1] > 0.5).map((c) => c.a[1] - c.radius),
      );
    expect(crotch(form)).toBeCloseTo(crotch(legs), 9);
  });

  it('stands like a figure from the side: chest and waist forward, seat and calves back', () => {
    const middle = (y: number) => {
      const c = form.find((c) => Math.abs(c.a[1] - y) < 1e-6 && c.radius > 0.04)!;
      return c.a[2];
    };
    const [bust, waist, seat] = [middle(1.32), middle(1.12), middle(0.92)];
    expect(bust - seat).toBeGreaterThan(0.025);
    expect(waist - seat).toBeGreaterThan(0.02);
    // Its legs run on from there: no capsule starts away from where the one above ends.
    const leg = form.slice(17, 28);
    for (let i = 1; i < leg.length; i++) expect(leg[i].a).toEqual(leg[i - 1].b);
    // Trousers are cut around the same legs.
    expect(mannequinPantsFrame().shape.slice(-22)).toEqual(form.slice(17, 39));
  });

  it('slopes from the neck down to the arms with no step, in every size', () => {
    for (const { id, girth } of SIZES) {
      const edge = mannequinArms(girth)[0].shoulder[0];
      const tops: number[] = [];
      for (let x = 0.05; x <= edge; x += 0.005) tops.push(mannequinShoulderTop(x, girth));
      const drops = tops.slice(1).map((top, i) => tops[i] - top);
      expect(Math.min(...drops), `${id}: never rises on the way out`).toBeGreaterThan(-1e-6);
      // 45 degrees at most: the dress form's shoulders met the neck at a right angle.
      expect(Math.max(...drops), `${id}: steepest per 5 mm`).toBeLessThan(0.005);
      expect(tops[0] - tops[tops.length - 1], `${id}: its fall`).toBeGreaterThan(0.03);
    }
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

  it('has a bone for every capsule: upper arms, forearms with their hands, feet on their own bones, the head on the trunk', () => {
    const bones = mannequinBones(form.length);
    expect(bones).toHaveLength(form.length);
    expect(bones.slice(-9)).toEqual([
      { part: 'arm', side: 0 },
      { part: 'forearm', side: 0 },
      { part: 'arm', side: 1 },
      { part: 'forearm', side: 1 },
      { part: 'trunk' },
      { part: 'forearm', side: 0 },
      { part: 'forearm', side: 1 },
      { part: 'foot', side: 0 },
      { part: 'foot', side: 1 },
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

  it('brings its arms down to about 20 degrees at rest, in step with armsDown, and mirrored', () => {
    const joints = mannequinJoints();
    const bones = mannequinBones(form.length);
    const posed = (i: number, armsDown: number) =>
      flexCollider(form[i], bones[i], { ...REST_LIMBS, armsDown }, joints) as Capsule;
    const upperArm = (side: 0 | 1, armsDown: number) => posed(form.length - 9 + 2 * side, armsDown);
    const forearm = (side: 0 | 1, armsDown: number) => posed(form.length - 8 + 2 * side, armsDown);
    const lean = (side: 0 | 1, armsDown: number) => {
      const c = upperArm(side, armsDown);
      return (Math.atan2(Math.abs(c.b[0] - c.a[0]), c.a[1] - c.b[1]) * 180) / Math.PI;
    };
    expect(lean(0, 0)).toBeCloseTo(35, 6);
    expect(lean(0, 0.5)).toBeCloseTo(27.5, 6);
    expect(lean(0, 1)).toBeCloseTo(20, 6);
    expect(lean(1, 1)).toBeCloseTo(20, 6);
    expect(forearm(1, 1).b[0]).toBeCloseTo(-forearm(0, 1).b[0], 9);
    // Towards the body, not away from it, and never across it.
    expect(forearm(0, 1).b[0]).toBeLessThan(forearm(0, 0).b[0]);
    expect(forearm(0, 1).b[0]).toBeGreaterThan(0.2);
    // Straight as built, and a little bent at the elbow once down, its hand forward; still joined.
    const direction = (c: Capsule) =>
      new THREE.Vector3(...c.b).sub(new THREE.Vector3(...c.a)).normalize();
    const bend = (armsDown: number) =>
      (direction(upperArm(0, armsDown)).angleTo(direction(forearm(0, armsDown))) * 180) / Math.PI;
    expect(bend(0)).toBeCloseTo(0, 4);
    expect(bend(1)).toBeGreaterThan(15);
    expect(bend(1)).toBeLessThan(30);
    expect(forearm(0, 1).b[2]).toBeGreaterThan(0.05);
    for (const [k, v] of forearm(0, 1).a.entries()) expect(upperArm(0, 1).b[k]).toBeCloseTo(v, 9);
  });

  it.each(SIZES)(
    'stands at ease in size $label: its weight on one leg, both feet flat on the floor',
    ({ girth }) => {
      const capsules = mannequinForm(girth);
      const bones = mannequinBones(capsules.length);
      const joints = mannequinJoints(girth);
      const at = (stance: number) =>
        capsules.map(
          (c, i) => flexCollider(c, bones[i], { ...REST_LIMBS, stance }, joints) as Capsule,
        );
      const sole = (c: Capsule) => Math.min(c.a[1], c.b[1]) - c.radius;
      for (const stance of [0.25, 0.5, 0.75, 1]) {
        const feet = at(stance).slice(-2);
        // One foot carries it all the way there, the other never far off the floor.
        expect(Math.min(...feet.map(sole))).toBeCloseTo(0, 9);
        expect(Math.max(...feet.map(sole))).toBeLessThan(stance === 1 ? 1e-4 : 0.004);
      }
      const [free, standing] = at(1).slice(-2);
      const head = at(1)[capsules.length - 5];
      // The standing foot is nearer under the head than the free one, which is out and forward.
      expect(Math.abs(standing.a[0] - head.a[0])).toBeLessThan(
        Math.abs(free.a[0] - head.a[0]) - 0.03,
      );
      expect(free.a[2]).toBeGreaterThan(standing.a[2] + 0.02);
      const turnedOut = (c: Capsule) =>
        (Math.atan2(Math.abs(c.b[0] - c.a[0]), c.b[2] - c.a[2]) * 180) / Math.PI;
      expect(turnedOut(free)).toBeGreaterThan(turnedOut(standing) + 8);
      // Its legs stay in one piece, and apart.
      const legs = at(1).slice(17, 39);
      for (let i = 2; i < 11; i++)
        for (const leg of [legs.slice(0, 11), legs.slice(11)])
          for (const [k, v] of leg[i].a.entries()) expect(leg[i - 1].b[k]).toBeCloseTo(v, 9);
    },
  );

  it('keeps room for a layer of cloth between its lowered arms and its body, in every size', () => {
    // The least distance between two segments, sampled.
    const apart = (a: Capsule, b: Capsule) => {
      let least = Infinity;
      const at = (c: Capsule, t: number) => c.a.map((v, k) => v + (c.b[k] - v) * t);
      for (let i = 0; i <= 40; i++)
        for (let j = 0; j <= 40; j++) {
          const [p, q] = [at(a, i / 40), at(b, j / 40)];
          least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        }
      return least - a.radius - b.radius;
    };
    for (const size of SIZES) {
      const capsules = mannequinForm(size.girth);
      const bones = mannequinBones(capsules.length);
      const joints = mannequinJoints(size.girth);
      const posed = capsules.map(
        (c, i) =>
          flexCollider(c, bones[i], { ...REST_LIMBS, armsDown: 1, stance: 1 }, joints) as Capsule,
      );
      const arms = posed.filter((_, i) => isArm(bones[i]));
      // Below the armpit, where the arm grows out of the body (as on the dress form).
      const body = posed.filter((c, i) => !isArm(bones[i]) && c.a[1] < ARMPIT_Y);
      const gap = Math.min(...arms.flatMap((arm) => body.map((c) => apart(arm, c))));
      // Twice a 3 mm cloth's contact thickness, the least Veil needs to not pinch one layer.
      expect(gap, size.id).toBeGreaterThan(0.006);
    }
  });

  it('walks with a foot on the floor, both feet level, and no joint opening', () => {
    const joints = mannequinJoints();
    const bones = mannequinBones(form.length);
    const [leftFoot, rightFoot] = [form.length - 2, form.length - 1];
    // The last capsule of each shin: the one that ends at the ankle.
    const shinEnd = (side: 0 | 1) =>
      bones.map((bone) => bone.part === 'shin' && bone.side === side).lastIndexOf(true);
    let [lowest, highest, last] = [Infinity, 0, null as Capsule[] | null];
    for (let phase = 0; phase <= 1.4; phase += 0.01) {
      const limbs = walkLimbs(phase);
      const posed = form.map((c, i) => flexCollider(c, bones[i], limbs, joints) as Capsule);
      const sole = (i: number) => Math.min(posed[i].a[1], posed[i].b[1]) - posed[i].radius;
      // One foot is on the floor (not in it, not above it); the other at or above it.
      expect(Math.min(sole(leftFoot), sole(rightFoot))).toBeCloseTo(0, 6);
      for (const [foot, side] of [
        [leftFoot, 0],
        [rightFoot, 1],
      ] as const) {
        expect(posed[foot].a[1]).toBeCloseTo(posed[foot].b[1], 9);
        // The foot's heel end stays where it was under the ankle.
        const ankle = posed[shinEnd(side)].b;
        expect(Math.hypot(posed[foot].a[0] - ankle[0], posed[foot].a[2] - ankle[2])).toBeCloseTo(
          Math.hypot(
            form[foot].a[0] - form[shinEnd(side)].b[0],
            form[foot].a[2] - form[shinEnd(side)].b[2],
          ),
          6,
        );
      }
      const drop = footDrop(limbs, joints);
      [lowest, highest] = [Math.min(lowest, drop), Math.max(highest, drop)];
      // No capsule jumps from one hundredth of a second to the next.
      if (last)
        posed.forEach((c, i) =>
          expect(Math.hypot(...c.b.map((v, k) => v - last![i].b[k]))).toBeLessThan(0.02),
        );
      last = posed;
    }
    // It bobs: about a centimeter between a leg to each side and standing over one.
    expect(lowest).toBeLessThan(0.003);
    expect(highest).toBeGreaterThan(0.008);
    expect(highest).toBeLessThan(0.03);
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
    expect(fromTheFront(mannequinForm(1, body).slice(0, 39))).toEqual(
      fromTheFront(bodyForm(1, body)),
    );
  });

  it('is drawn as one closed skin: no part of it ends at a seam', () => {
    const { geometry } = createMannequin(form);
    const index = geometry.getIndex()!.array;
    const edges = new Set<number>();
    const key = (a: number, b: number) => a * 1e6 + b;
    for (let t = 0; t < index.length; t += 3)
      for (let k = 0; k < 3; k++) edges.add(key(index[t + k], index[t + ((k + 1) % 3)]));
    for (let t = 0; t < index.length; t += 3)
      for (let k = 0; k < 3; k++)
        expect(edges.has(key(index[t + ((k + 1) % 3)], index[t + k]))).toBe(true);
    // Every vertex is moved by its bones in full.
    const weights = geometry.getAttribute('skinWeight');
    for (let i = 0; i < weights.count; i++)
      expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(
        1,
        5,
      );
  });

  it.each(SIZES)(
    'is drawn inside its capsules in size $label, and still is standing at ease',
    ({ girth }) => {
      const capsules = mannequinForm(girth);
      const bones = mannequinBones(capsules.length);
      const joints = mannequinJoints(girth);
      const figure = createMannequin(capsules, girth);
      /** Between the thighs, where the skin spans what the legs leave open: no cloth gets there. */
      const atGroin = (x: number, y: number) => Math.abs(x) < 0.07 && y > 0.7 && y < 0.82;
      /**
       * How far the drawn figure comes out of its capsules, both bent by `limbs`, meters; `groin`
       * is that place alone, or all but it.
       */
      const outside = (limbs: Limbs, groin = false): number => {
        bendFigure(figure, limbs, joints);
        figure.updateMatrixWorld(true);
        const posed = capsules.map((c, i) => flexCollider(c, bones[i], limbs, joints) as Capsule);
        const p = new THREE.Vector3();
        let most = -Infinity;
        for (let i = 0; i < figure.geometry.getAttribute('position').count; i++) {
          figure.getVertexPosition(i, p);
          if (atGroin(p.x, p.y) !== groin) continue;
          const at: [number, number, number] = [p.x, p.y, p.z];
          let least = Infinity;
          for (const c of posed)
            least = Math.min(least, distanceToSegment(at, c.a, c.b) - c.radius);
          most = Math.max(most, least);
        }
        return most;
      };
      expect(outside(REST_LIMBS)).toBeLessThan(0);
      expect(outside(REST_LIMBS, true)).toBeLessThan(0);
      expect(outside({ ...REST_LIMBS, armsDown: 1, stance: 1 }, true)).toBeLessThan(0.01);
      // By less than half what a thin cloth stands off, where a shoulder gives way to its arm.
      expect(outside({ ...REST_LIMBS, armsDown: 1, stance: 1 })).toBeLessThan(0.0015);
    },
  );

  it('bends with its capsules: a hand goes where the arm takes it, the head stays', () => {
    const figure = createMannequin(form);
    const joints = mannequinJoints();
    const position = figure.geometry.getAttribute('position');
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
    const all = [...Array(position.count).keys()];
    const hand = all.reduce((a, b) => (at(b).x > at(a).x ? b : a));
    const crown = all.reduce((a, b) => (at(b).y > at(a).y ? b : a));
    const limbs: Limbs = { ...REST_LIMBS, armsDown: 1, arm: [0.2, 0] };
    bendFigure(figure, limbs, joints);
    figure.updateMatrixWorld(true);
    const moved = figure.getVertexPosition(hand, new THREE.Vector3());
    const want = flexPoint(at(hand).toArray(), { part: 'forearm', side: 0 }, limbs, joints);
    expect(moved.distanceTo(new THREE.Vector3(...want))).toBeLessThan(1e-6);
    expect(figure.getVertexPosition(crown, new THREE.Vector3()).distanceTo(at(crown))).toBeLessThan(
      1e-6,
    );
  });
});

describe('garments on the mannequin', () => {
  it('is its own display, framed whole, with a rig', () => {
    const display = mannequinOf();
    expect(display.colliders).toHaveLength(52);
    expect(display.rig?.bones).toHaveLength(52);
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
    const arms = all.filter((_, i) => isArm(bones[i]));
    const rest = all.filter((_, i) => !isArm(bones[i]));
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

  it.each(SIZES)(
    'builds the tee, the hoodie, the shirt and the robe in size $label clear of it',
    (size) => {
      // Sleeves around its arms, cuffs clear of its hands, a hood and a collar clear of its head.
      for (const garment of ['tee', 'hoodie', 'shirt'] as const) {
        const mesh = sized.get(size.id)!.buildGarment(garment, STYLES[0].params);
        expect(depths(mesh.positions, size.girth), garment).toEqual({ body: 0, arms: 0 });
      }
      const robe = sized.get(size.id)!.buildRobe!();
      expect(depths(robe.positions, size.girth), 'robe').toEqual({ body: 0, arms: 0 });
    },
  );
});
