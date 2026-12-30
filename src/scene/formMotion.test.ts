import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  EASE_SECONDS,
  FormMotion,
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
    for (let i = 0; i < 60; i++) expect(motion.advance(frame, false)).toEqual(REST_POSE);
    expect(motion.moving).toBe(false);
  });

  it('ignores a frame that reports a time before the last one', () => {
    const motion = new FormMotion();
    expect(motion.advance(-0.004, false)).toEqual(REST_POSE);
    expect(motion.moving).toBe(false);
  });

  it('never jerks: the turning speed changes a little per frame, starting and stopping', () => {
    const motion = new FormMotion();
    let last = motion.pose.yaw;
    let lastSpeed = 0;
    let worstJump = 0;
    const run = (seconds: number, on: boolean) => {
      for (let i = 0; i < seconds * 60; i++) {
        const yaw = motion.advance(frame, on).yaw;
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
    for (let i = 0; i < 180; i++) motion.advance(frame, true);
    for (let i = 0; i < 120; i++) motion.advance(frame, false);
    const stopped = motion.pose;
    expect(stopped.yaw).toBeGreaterThan(0.5);
    expect(motion.advance(frame, false)).toEqual(stopped);
    expect(motion.advance(frame, true).yaw).toBeCloseTo(stopped.yaw, 3);
  });

  it('turns no faster than the engines take, keeping the same shape', () => {
    const peak = (limit: number) => {
      const motion = new FormMotion();
      let [last, most] = [0, 0];
      for (let i = 0; i < 20 * 60; i++) {
        const yaw = motion.advance(frame, true, limit).yaw;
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
      const yaw = motion.advance(frame, true, i < 120 ? Infinity : TURN_PEAK_SPEED / 3).yaw;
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
      slow.advance(frame, true);
      fast.advance(frame, true);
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
