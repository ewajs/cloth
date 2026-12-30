import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  EASE_SECONDS,
  FormMotion,
  type FormPose,
  HIP_FORWARD,
  HIP_SWING,
  KNEE_BEND,
  WALK_PEAK_SPEED,
  WALK_SECONDS,
  walkLimbs,
  REST_POSE,
  SWAY_ANGLE,
  TURN_ANGLE,
  TURN_PEAK_SPEED,
  TURN_SECONDS,
  motionRate,
  poseCollider,
  posePoint,
  posePoints,
  turnPose,
} from './formMotion';

describe('turnPose', () => {
  it('starts at rest, with no speed', () => {
    expect(turnPose(0)).toEqual(REST_POSE);
    expect(Math.abs(turnPose(1e-4).yaw)).toBeLessThan(1e-6);
  });

  it('turns to the full angle half way, then comes back', () => {
    expect(turnPose(TURN_SECONDS / 2).yaw).toBeCloseTo(TURN_ANGLE, 9);
    expect(turnPose(TURN_SECONDS).yaw).toBeCloseTo(0, 9);
    expect(turnPose(TURN_SECONDS).lean).toBeCloseTo(0, 9);
    // The way back mirrors the way out.
    expect(turnPose(TURN_SECONDS * 0.8).yaw).toBeCloseTo(turnPose(TURN_SECONDS * 0.2).yaw, 9);
  });

  it('repeats', () => {
    const [a, b] = [turnPose(1.3), turnPose(1.3 + 3 * TURN_SECONDS)];
    expect(b.yaw).toBeCloseTo(a.yaw, 9);
    expect(b.lean).toBeCloseTo(a.lean, 9);
  });

  it('is still where it reverses, and never faster than its peak', () => {
    const dt = 1e-3;
    const speed = (t: number) => (turnPose(t + dt).yaw - turnPose(t - dt).yaw) / (2 * dt);
    expect(Math.abs(speed(TURN_SECONDS / 2))).toBeLessThan(1e-3);
    const peak = (TURN_ANGLE * Math.PI) / TURN_SECONDS;
    expect(speed(TURN_SECONDS / 4)).toBeCloseTo(peak, 3);
    for (let t = 0; t < TURN_SECONDS; t += 0.05)
      expect(Math.abs(speed(t))).toBeLessThanOrEqual(peak + 1e-6);
  });

  it('sways gently to both sides', () => {
    let [least, most] = [0, 0];
    for (let t = 0; t < TURN_SECONDS; t += 0.01) {
      least = Math.min(least, turnPose(t).lean);
      most = Math.max(most, turnPose(t).lean);
    }
    expect(most).toBeCloseTo(SWAY_ANGLE, 4);
    expect(least).toBeCloseTo(-SWAY_ANGLE, 4);
  });
});

describe('motionRate', () => {
  it('eases from stopped to full speed, with no jump at either end', () => {
    expect(motionRate(0)).toBe(0);
    expect(motionRate(1)).toBe(1);
    expect(motionRate(0.5)).toBeCloseTo(0.5, 9);
    expect(motionRate(0.01)).toBeLessThan(0.001);
    expect(motionRate(0.99)).toBeGreaterThan(0.999);
    expect(motionRate(-1)).toBe(0);
    expect(motionRate(2)).toBe(1);
  });
});

describe('FormMotion', () => {
  const frame = 1 / 60;

  it('stands still until it is turned on', () => {
    const motion = new FormMotion();
    for (let i = 0; i < 60; i++) expect(motion.advance(frame, null)).toEqual(REST_POSE);
    expect(motion.moving).toBe(false);
  });

  it('ignores a frame that reports a time before the last one', () => {
    const motion = new FormMotion();
    expect(motion.advance(-0.004, null)).toEqual(REST_POSE);
    expect(motion.moving).toBe(false);
  });

  it('never jerks: the turning speed changes a little per frame, starting and stopping', () => {
    const motion = new FormMotion();
    let last = motion.pose.yaw;
    let lastSpeed = 0;
    let worstJump = 0;
    const run = (seconds: number, on: boolean) => {
      for (let i = 0; i < seconds * 60; i++) {
        const yaw = motion.advance(frame, on ? 'turn' : null).yaw;
        const speed = (yaw - last) / frame;
        worstJump = Math.max(worstJump, Math.abs(speed - lastSpeed));
        [last, lastSpeed] = [yaw, speed];
      }
    };
    run(3, true);
    expect(motion.moving).toBe(true);
    run(EASE_SECONDS + 0.5, false);
    expect(motion.moving).toBe(false);
    expect(lastSpeed).toBe(0);
    run(4, true);
    // Under 0.05 rad/s of change per frame: an acceleration of 3 rad/s² at most.
    expect(worstJump).toBeLessThan(0.05);
  });

  it('stays where it stopped, and goes on from there', () => {
    const motion = new FormMotion();
    for (let i = 0; i < 180; i++) motion.advance(frame, 'turn');
    for (let i = 0; i < 120; i++) motion.advance(frame, null);
    const stopped = motion.pose;
    expect(stopped.yaw).toBeGreaterThan(0.5);
    expect(motion.advance(frame, null)).toEqual(stopped);
    expect(motion.advance(frame, 'turn').yaw).toBeCloseTo(stopped.yaw, 3);
  });

  it('turns no faster than the engines take, keeping the same shape', () => {
    const peak = (limit: number) => {
      const motion = new FormMotion();
      let [last, most] = [0, 0];
      for (let i = 0; i < 20 * 60; i++) {
        const yaw = motion.advance(frame, 'turn', { turn: limit, stride: Infinity }).yaw;
        most = Math.max(most, Math.abs(yaw - last) / frame);
        last = yaw;
      }
      return most;
    };
    expect(peak(Infinity)).toBeCloseTo(TURN_PEAK_SPEED, 2);
    expect(peak(TURN_PEAK_SPEED / 2)).toBeCloseTo(TURN_PEAK_SPEED / 2, 2);
    expect(peak(0.4)).toBeCloseTo(0.4, 2);
  });

  it('eases to a new limit instead of jumping to it', () => {
    const motion = new FormMotion();
    let last = 0;
    let lastSpeed = 0;
    let worstJump = 0;
    for (let i = 0; i < 6 * 60; i++) {
      // Two seconds in, an engine that takes a third of the speed comes on stage.
      const yaw = motion.advance(frame, 'turn', {
        turn: i < 120 ? Infinity : TURN_PEAK_SPEED / 3,
        stride: Infinity,
      }).yaw;
      const speed = (yaw - last) / frame;
      worstJump = Math.max(worstJump, Math.abs(speed - lastSpeed));
      [last, lastSpeed] = [yaw, speed];
    }
    expect(worstJump).toBeLessThan(0.05);
  });

  it('runs its clock faster with `speed`', () => {
    const [slow, fast] = [new FormMotion(), new FormMotion()];
    fast.speed = 2;
    for (let i = 0; i < 120; i++) {
      slow.advance(frame, 'turn');
      fast.advance(frame, 'turn');
    }
    expect(fast.pose.yaw).toBeGreaterThan(slow.pose.yaw);
  });
});

describe('posePoint', () => {
  it('moves a point exactly as three moves the drawn form', () => {
    const pose = { yaw: 1.1, lean: -0.07 };
    for (const axisX of [0, 1.1]) {
      const object = new THREE.Object3D();
      object.position.set(axisX, 0, 0);
      object.rotation.set(0, pose.yaw, pose.lean, 'YXZ');
      object.updateMatrixWorld();
      // A point of the form in its own space is that point minus the axis.
      const local = new THREE.Vector3(0.2, 1.4, -0.1);
      const drawn = local.clone().applyMatrix4(object.matrixWorld);
      const moved = posePoint([local.x + axisX, local.y, local.z], pose, axisX);
      expect(moved[0]).toBeCloseTo(drawn.x, 6);
      expect(moved[1]).toBeCloseTo(drawn.y, 6);
      expect(moved[2]).toBeCloseTo(drawn.z, 6);
    }
  });

  it('leaves everything in place at rest', () => {
    expect(posePoint([0.3, 1.2, -0.4], REST_POSE, 1.1)).toEqual([0.3, 1.2, -0.4]);
  });

  it('keeps distances: a rigid move', () => {
    const pose = { yaw: 2.4, lean: 0.03 };
    const [a, b] = [posePoint([0.1, 1, 0.2], pose), posePoint([-0.2, 0.5, 0.1], pose)];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeCloseTo(
      Math.hypot(0.3, 0.5, 0.1),
      9,
    );
  });
});

describe('poseCollider and posePoints', () => {
  const pose = { yaw: Math.PI / 2, lean: 0 };

  it('moves capsules and spheres, and leaves the floor', () => {
    const capsule = poseCollider(
      { type: 'capsule', a: [1, 1, 0], b: [0, 1, 1], radius: 0.1 },
      pose,
    );
    expect(capsule.type === 'capsule' && capsule.a[2]).toBeCloseTo(-1, 9);
    expect(capsule.type === 'capsule' && capsule.b[0]).toBeCloseTo(1, 9);
    const sphere = poseCollider({ type: 'sphere', center: [1, 2, 0], radius: 0.1 }, pose);
    expect(sphere.type === 'sphere' && sphere.center[2]).toBeCloseTo(-1, 9);
    const floor = { type: 'plane', normal: [0, 1, 0], offset: 0 } as const;
    expect(poseCollider(floor, pose)).toBe(floor);
  });

  it('moves packed points', () => {
    const out = posePoints(new Float32Array([1, 1, 0, 0, 1, 1]), pose);
    expect(out[2]).toBeCloseTo(-1, 6);
    expect(out[3]).toBeCloseTo(1, 6);
  });
});

describe('walkLimbs', () => {
  const at = (t: number) => walkLimbs(t);

  it('repeats, the second half mirroring the first with the sides swapped', () => {
    for (const t of [0.1, 0.4, 0.9]) {
      const [a, b, c] = [at(t), at(t + WALK_SECONDS / 2), at(t + 3 * WALK_SECONDS)];
      expect(c.hip[0]).toBeCloseTo(a.hip[0], 9);
      expect(c.knee[1]).toBeCloseTo(a.knee[1], 9);
      expect(b.hip[0]).toBeCloseTo(a.hip[1], 9);
      expect(b.hip[1]).toBeCloseTo(a.hip[0], 9);
      expect(b.knee[0]).toBeCloseTo(a.knee[1], 9);
      expect(b.pelvisTurn).toBeCloseTo(-a.pelvisTurn, 9);
      expect(b.sway).toBeCloseTo(-a.sway, 9);
    }
  });

  it('swings each thigh within its range, never faster than its peak', () => {
    const dt = 1e-3;
    for (let t = 0; t < WALK_SECONDS; t += 0.01) {
      expect(Math.abs(at(t).hip[0] - HIP_FORWARD)).toBeLessThanOrEqual(HIP_SWING + 1e-9);
      const speed = (at(t + dt).hip[0] - at(t - dt).hip[0]) / (2 * dt);
      expect(Math.abs(speed)).toBeLessThanOrEqual(WALK_PEAK_SPEED + 1e-6);
    }
  });

  it('bends a knee only while its leg comes forward, the other one straight', () => {
    for (let t = 0; t < WALK_SECONDS; t += 0.01) {
      const { knee } = at(t);
      expect(Math.min(...knee)).toBe(0);
      expect(Math.max(...knee)).toBeLessThanOrEqual(KNEE_BEND + 1e-9);
      expect(knee[0]).toBeGreaterThanOrEqual(0);
    }
    // Side 0's knee is most bent as its thigh passes under the hip, going forward.
    expect(at(0).knee[0]).toBeCloseTo(KNEE_BEND, 9);
    expect(at(1e-3).hip[0]).toBeGreaterThan(at(0).hip[0]);
  });

  it('turns the chest against the pelvis, and the arms against the legs', () => {
    const quarter = at(WALK_SECONDS / 4);
    expect(Math.sign(quarter.chestTurn)).toBe(-Math.sign(quarter.pelvisTurn));
    expect(Math.sign(quarter.arm[0])).toBe(-Math.sign(quarter.hip[0] - HIP_FORWARD));
  });
});

describe('FormMotion, walking', () => {
  const frame = 1 / 60;

  it('eases from standing into the walk and back to standing, with no jump', () => {
    const motion = new FormMotion();
    let last = motion.pose.limbs;
    let worst = 0;
    const run = (seconds: number, on: boolean) => {
      for (let i = 0; i < seconds * 60; i++) {
        const { limbs } = motion.advance(frame, on ? 'walk' : null);
        worst = Math.max(
          worst,
          Math.abs(limbs.knee[0] - last.knee[0]),
          Math.abs(limbs.hip[0] - last.hip[0]),
        );
        last = limbs;
      }
    };
    run(3, true);
    expect(Math.max(...last.knee, ...last.hip.map(Math.abs))).toBeGreaterThan(0.05);
    expect(last.float).toBe(1);
    run(EASE_SECONDS + 0.1, false);
    expect(motion.pose.limbs).toBe(REST_POSE.limbs);
    expect(motion.moving).toBe(false);
    // A knee at full pace moves about 2.5 rad/s: 0.042 rad a frame.
    expect(worst).toBeLessThan(0.05);
  });

  it('walks slower for an engine that takes less, and keeps where the form has turned to', () => {
    const [fast, slow] = [new FormMotion(), new FormMotion()];
    for (let i = 0; i < 120; i++) fast.advance(frame, 'turn');
    let turned = 0;
    let [a, b] = [0, 0];
    let [lastP, lastQ] = [0, 0];
    for (let i = 0; i < 600; i++) {
      const p = fast.advance(frame, 'walk').limbs.hip[0];
      const q = slow.advance(frame, 'walk', { turn: Infinity, stride: WALK_PEAK_SPEED / 2 }).limbs
        .hip[0];
      if (i === 200) turned = fast.pose.yaw;
      if (i > 200) {
        // Count the times each thigh passes its middle: twice a cycle.
        if (Math.sign(p - HIP_FORWARD) !== Math.sign(lastP - HIP_FORWARD)) a++;
        if (Math.sign(q - HIP_FORWARD) !== Math.sign(lastQ - HIP_FORWARD)) b++;
      }
      [lastP, lastQ] = [p, q];
    }
    expect(a).toBeGreaterThanOrEqual(2 * b - 1);
    expect(a).toBeLessThanOrEqual(2 * b + 1);
    // The turn eased to a stop where it was, and the walk goes on from there.
    expect(turned).toBeGreaterThan(0.1);
    expect(fast.pose.yaw).toBe(turned);
  });

  /** Advances `motion` until it is steady, and returns how many frames that took. */
  const settle = (motion: FormMotion, kind: 'turn' | 'walk' | null): number => {
    let frames = 0;
    do {
      motion.advance(frame, kind);
      frames++;
    } while (!motion.steady && frames < 600);
    return frames;
  };

  it('runs a whole number of cycles in a clip once steady, so it loops', () => {
    for (const kind of ['turn', 'walk'] as const) {
      const motion = new FormMotion();
      for (let i = 0; i < 180; i++) motion.advance(frame, kind);
      motion.loop = 8;
      settle(motion, kind);
      const start = motion.pose;
      for (let i = 0; i < 8 * 60; i++) motion.advance(frame, kind);
      const end = motion.pose;
      expect(motion.steady).toBe(true);
      expect(end.yaw).toBeCloseTo(start.yaw, 6);
      expect(end.lean).toBeCloseTo(start.lean, 6);
      expect(end.limbs.hip[0]).toBeCloseTo(start.limbs.hip[0], 6);
      expect(end.limbs.knee[1]).toBeCloseTo(start.limbs.knee[1], 6);
    }
  });

  it("eases to the clip's pace and back, without a jump", () => {
    for (const kind of ['turn', 'walk'] as const) {
      const motion = new FormMotion();
      for (let i = 0; i < 180; i++) motion.advance(frame, kind);
      expect(motion.steady).toBe(true);
      // The largest change of any angle from one frame to the next at the motion's own pace.
      const change = (a: FormPose, b: FormPose) =>
        Math.max(
          Math.abs(a.yaw - b.yaw),
          Math.abs(a.limbs.hip[0] - b.limbs.hip[0]),
          Math.abs(a.limbs.knee[0] - b.limbs.knee[0]),
        );
      let usual = 0;
      let last = motion.pose;
      for (let i = 0; i < 240; i++) {
        const next = motion.advance(frame, kind);
        usual = Math.max(usual, change(last, next));
        last = next;
      }
      for (const loop of [8, null]) {
        motion.loop = loop;
        motion.advance(frame, kind);
        // The pace changes over a moment, not at once.
        expect(motion.steady).toBe(false);
        last = motion.pose;
        for (let i = 0; i < 240; i++) {
          const next = motion.advance(frame, kind);
          expect(change(last, next)).toBeLessThanOrEqual(usual * 1.001);
          last = next;
        }
        expect(motion.steady).toBe(true);
      }
    }
  });

  it('is steady standing still and in full motion, not while easing in or out', () => {
    const motion = new FormMotion();
    motion.advance(frame, null);
    expect(motion.steady).toBe(true);
    motion.loop = 8;
    motion.advance(frame, null);
    expect(motion.steady).toBe(true);
    motion.loop = null;
    for (const kind of ['turn', 'walk'] as const) {
      motion.advance(frame, kind);
      expect(motion.steady).toBe(false);
      expect(settle(motion, kind)).toBeGreaterThan(10);
      motion.advance(frame, null);
      expect(motion.steady).toBe(false);
      settle(motion, null);
      expect(motion.moving).toBe(false);
    }
  });

  it('keeps its pace in a clip too short for one cycle', () => {
    const motion = new FormMotion();
    motion.loop = 1;
    for (let i = 0; i < 180; i++) motion.advance(frame, 'walk');
    expect(motion.steady).toBe(true);
    const start = motion.pose;
    for (let i = 0; i < Math.round(WALK_SECONDS * 60); i++) motion.advance(frame, 'walk');
    expect(motion.pose.limbs.hip[0]).toBeCloseTo(start.limbs.hip[0], 6);
  });
});
