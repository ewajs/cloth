import type { ColliderSpec, Vec3 } from '../engines/types';

/** The motions a form can make (`?motion=`); `null` is standing still. */
export type MotionId = 'turn';

/** Every motion, in the order the panel would list them. */
export const MOTIONS: readonly MotionId[] = ['turn'];

/**
 * Where a form stands, as a rigid move from its rest pose: turned `yaw` radians about its vertical
 * axis (counter-clockwise seen from above), and leaning `lean` radians to its own side, pivoting
 * where its axis meets the floor.
 */
export interface FormPose {
  readonly yaw: number;
  readonly lean: number;
}

/** The pose every form is built in. */
export const REST_POSE: FormPose = { yaw: 0, lean: 0 };

/**
 * The turn: the form goes round by `TURN_ANGLE`, comes back, and starts over, one cycle every
 * `TURN_SECONDS`. Its speed follows a sine, so it is still at both ends and fastest half way
 * (`TURN_PEAK_SPEED`, 2.47 rad/s: the skirt lifts and flares). An engine that takes less runs the
 * whole motion slower (`EngineInfo.capabilities.maxTurnSpeed`). How these were chosen: docs/engines.md, "A form that
 * moves".
 */
export const TURN_ANGLE = 1.5 * Math.PI;
export const TURN_SECONDS = 6;
/** The sway: how far the form leans to each side, radians, twice per turn cycle. */
export const SWAY_ANGLE = (2 * Math.PI) / 180;
/** How long the motion takes to reach full speed once started, and to stop, seconds. */
export const EASE_SECONDS = 1.5;
/** The turn's top speed, rad/s, half way through each swing. */
export const TURN_PEAK_SPEED = (TURN_ANGLE * Math.PI) / TURN_SECONDS;

/**
 * Where the turn has the form `phase` seconds into it. A pure function of the phase, periodic over
 * `TURN_SECONDS`, starting at rest (`REST_POSE` at phase 0, with no turning speed).
 */
export function turnPose(phase: number): FormPose {
  const cycle = (2 * Math.PI * phase) / TURN_SECONDS;
  return {
    yaw: (TURN_ANGLE / 2) * (1 - Math.cos(cycle)),
    lean: SWAY_ANGLE * Math.sin(2 * cycle),
  };
}

/** Smoothstep: 0 to 1 with no speed at either end. */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * How fast the motion's clock runs, 0 to 1, `gate` of the way through starting (or stopping): eased,
 * so the form neither jumps to speed nor stops dead, and the cloth is never jerked.
 */
export function motionRate(gate: number): number {
  return ease(Math.min(1, Math.max(0, gate)));
}

/**
 * The form's motion over time: a clock that eases up to speed when the motion is on and eases to a
 * stop when it is off, and the pose at that clock's time. Stopped, the form stays where it is (it
 * doesn't snap back), and going on again continues from there.
 */
export class FormMotion {
  /** Seconds of motion so far (the clock that `turnPose` reads). */
  #phase = 0;
  /** How far the clock is from stopped (0) to full speed (1), before easing. */
  #gate = 0;
  /**
   * How fast the clock runs for the engines on stage, 0 to 1: 1 unless one of them can't take the
   * turn's top speed. It follows `maxTurnSpeed` gradually, so a switch of engine mid-turn doesn't
   * jerk the cloth either.
   */
  #pace = 1;
  /**
   * For measuring (`?debug`): the clock's speed as a multiple of the turn's own, whatever the
   * engines can take. `null` in the demo.
   */
  speed: number | null = null;

  /**
   * Advances by a frame of `dt` seconds, with the motion on or off, and returns the pose.
   * `maxTurnSpeed` is the fastest the forms may turn, rad/s (the slowest engine's on stage): the
   * whole motion runs slower for it, turn and sway alike, so its shape stays the same.
   */
  advance(dt: number, on: boolean, maxTurnSpeed = Infinity): FormPose {
    // A renderer's first frame can report a time just before its start: never run backwards.
    const step = Math.max(0, dt) / EASE_SECONDS;
    this.#gate = on ? Math.min(1, this.#gate + step) : Math.max(0, this.#gate - step);
    const pace = Math.min(1, maxTurnSpeed / TURN_PEAK_SPEED);
    this.#pace += Math.min(step, Math.max(-step, pace - this.#pace));
    this.#phase += Math.max(0, dt) * (this.speed ?? this.#pace) * motionRate(this.#gate);
    return this.pose;
  }

  /** The pose now. */
  get pose(): FormPose {
    return turnPose(this.#phase);
  }

  /** Whether the form is moving (or still easing to a stop). */
  get moving(): boolean {
    return this.#gate > 0;
  }
}

export function samePose(a: FormPose, b: FormPose): boolean {
  return a.yaw === b.yaw && a.lean === b.lean;
}

/**
 * `p` moved by `pose`, for a form whose axis stands at `axisX` along x (0, or beside it for a
 * twin). The same move as an `Object3D` at `[axisX, 0, 0]` with `rotation.set(0, yaw, lean, 'YXZ')`
 * (see `poseObject` in showcase.ts), so what is drawn and what collides move together exactly.
 */
export function posePoint(p: Vec3, pose: FormPose, axisX = 0): Vec3 {
  if (pose.yaw === 0 && pose.lean === 0) return p; // exactly, not within rounding
  const [cl, sl] = [Math.cos(pose.lean), Math.sin(pose.lean)];
  const [cy, sy] = [Math.cos(pose.yaw), Math.sin(pose.yaw)];
  // Lean about z, then yaw about y.
  const x = (p[0] - axisX) * cl - p[1] * sl;
  const y = (p[0] - axisX) * sl + p[1] * cl;
  return [axisX + x * cy + p[2] * sy, y, -x * sy + p[2] * cy];
}

/** `collider` moved by `pose` (see `posePoint`). Planes stay: the floor doesn't move. */
export function poseCollider(collider: ColliderSpec, pose: FormPose, axisX = 0): ColliderSpec {
  switch (collider.type) {
    case 'plane':
      return collider;
    case 'sphere':
      return { ...collider, center: posePoint(collider.center, pose, axisX) };
    case 'capsule':
      return {
        ...collider,
        a: posePoint(collider.a, pose, axisX),
        b: posePoint(collider.b, pose, axisX),
      };
  }
}

/** The points `[x0, y0, z0, ...]` moved by `pose` (see `posePoint`), into `out` (or a new array). */
export function posePoints(
  points: Float32Array,
  pose: FormPose,
  axisX = 0,
  out: Float32Array = new Float32Array(points.length),
): Float32Array {
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = posePoint([points[i], points[i + 1], points[i + 2]], pose, axisX);
    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = z;
  }
  return out;
}
