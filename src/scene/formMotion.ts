import { markOf } from '../engines/colliderPose';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { REST_LIMBS, sameLimbs, scaleLimbs, type Limbs } from './formRig';

/** The motions a form can make (`?motion=`); `null` is standing still. */
export type MotionId = 'turn' | 'walk';

/** Every motion, in the order the panel would list them. */
export const MOTIONS: readonly MotionId[] = ['turn', 'walk'];

/**
 * Where a form stands, as a rigid move from its rest pose: turned `yaw` radians about its vertical
 * axis (counter-clockwise seen from above), and leaning `lean` radians to its own side, pivoting
 * where its axis meets the floor; before that, its limbs bent by `limbs` (see `flexPoint`).
 */
export interface FormPose {
  readonly yaw: number;
  readonly lean: number;
  readonly limbs: Limbs;
}

/** Where a form stands, whatever its limbs do: the rigid part of a pose. */
export type Stand = Pick<FormPose, 'yaw' | 'lean'>;

/** The pose every form is built in. */
export const REST_POSE: FormPose = { yaw: 0, lean: 0, limbs: REST_LIMBS };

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
    limbs: REST_LIMBS,
  };
}

const DEGREES = Math.PI / 180;
/**
 * The walk, on the spot: one cycle (a step with each leg) every `WALK_SECONDS`, a calm runway pace
 * of about 86 steps a minute. Each thigh swings `HIP_SWING` either side of `HIP_FORWARD` (a leg
 * reaches further forward than back); its knee bends by `KNEE_BEND` as it comes through, so the
 * foot clears the floor; the pelvis turns `PELVIS_TURN` with the leading leg and shifts `HIP_SWAY`
 * over the standing one; the chest turns `CHEST_TURN` the other way, and the arms swing `ARM_SWING`
 * against the legs.
 */
export const WALK_SECONDS = 1.4;
export const HIP_SWING = 13 * DEGREES;
export const HIP_FORWARD = 3 * DEGREES;
export const KNEE_BEND = 32 * DEGREES;
export const PELVIS_TURN = 4 * DEGREES;
export const CHEST_TURN = 3 * DEGREES;
export const ARM_SWING = 8 * DEGREES;
export const HIP_SWAY = 0.012;
/** The fastest a thigh swings in the walk, rad/s, as it passes under the hip. */
export const WALK_PEAK_SPEED = (HIP_SWING * 2 * Math.PI) / WALK_SECONDS;

/**
 * How the walk has the limbs `phase` seconds into it. A pure function of the phase, periodic over
 * `WALK_SECONDS`; the second half is the first with the sides swapped.
 */
export function walkLimbs(phase: number): Limbs {
  const cycle = (2 * Math.PI * phase) / WALK_SECONDS;
  const swing = Math.sin(cycle);
  // A knee bends while its leg comes forward (fastest at cycle 0 for side 0), smoothly from none.
  const lift = Math.max(0, Math.cos(cycle)) ** 2;
  const liftOther = Math.max(0, -Math.cos(cycle)) ** 2;
  return {
    hip: [HIP_FORWARD + HIP_SWING * swing, HIP_FORWARD - HIP_SWING * swing],
    knee: [KNEE_BEND * lift, KNEE_BEND * liftOther],
    arm: [-ARM_SWING * swing, ARM_SWING * swing],
    armsDown: 0,
    stance: 0,
    // Side 0 is at +x: turning it forward (+z) is a clockwise turn seen from above.
    pelvisTurn: -PELVIS_TURN * swing,
    chestTurn: CHEST_TURN * swing,
    // Over the standing leg: away from the one coming through.
    sway: -HIP_SWAY * Math.cos(cycle),
    float: 1,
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

/** The fastest the forms on stage may move, rad/s: turning, and swinging a thigh. */
export interface MotionLimits {
  readonly turn: number;
  readonly stride: number;
}

const NO_LIMITS: MotionLimits = { turn: Infinity, stride: Infinity };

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
   * For a clip (see `steady`): how long it lasts, seconds. The motion then runs a whole number of
   * cycles in that time, a little slower than it would (the walk five cycles in 8 s instead of
   * 5.7, the turn one instead of 1.3), so the clip's last frame leads back into its first. The
   * clock eases to that pace and back, as it does to an engine's limit. `null` otherwise.
   */
  loop: number | null = null;
  /** Whether each motion is off, or fully on at the pace asked of it (see `steady`). */
  #turnSteady = true;
  #walkSteady = true;
  /** The walk's own clock, seconds, and how far it is from standing (0) to the full walk (1). */
  #walkPhase = 0;
  #walkGate = 0;
  #walkPace = 1;

  /**
   * Advances by a frame of `dt` seconds, with `motion` on (or none), and returns the pose.
   * `limits` are the fastest the forms may turn and their thighs may swing, rad/s (the slowest
   * engine's on stage): a whole motion runs slower for it, so its shape stays the same.
   *
   * The turn stops where it is and goes on from there. The walk eases in from standing and back to
   * it, in step: a form doesn't stop mid-stride.
   */
  advance(dt: number, motion: MotionId | null, limits: MotionLimits = NO_LIMITS): FormPose {
    // A renderer's first frame can report a time just before its start: never run backwards.
    const seconds = Math.max(0, dt);
    const step = seconds / EASE_SECONDS;
    // Lands on the target itself (not a rounding error away), so `steady` can tell.
    const toward = (value: number, target: number) =>
      Math.abs(target - value) <= step ? target : value + Math.sign(target - value) * step;
    const turnPace = this.#looped(Math.min(1, limits.turn / TURN_PEAK_SPEED), TURN_SECONDS);
    const walkPace = this.#looped(Math.min(1, limits.stride / WALK_PEAK_SPEED), WALK_SECONDS);
    this.#gate = toward(this.#gate, motion === 'turn' ? 1 : 0);
    this.#pace = toward(this.#pace, turnPace);
    this.#phase += seconds * (this.speed ?? this.#pace) * motionRate(this.#gate);
    this.#walkGate = toward(this.#walkGate, motion === 'walk' ? 1 : 0);
    this.#walkPace = toward(this.#walkPace, walkPace);
    if (this.#walkGate > 0) this.#walkPhase += seconds * (this.speed ?? this.#walkPace);
    this.#turnSteady = this.#gate === 0 || (this.#gate === 1 && this.#pace === turnPace);
    this.#walkSteady =
      this.#walkGate === 0 || (this.#walkGate === 1 && this.#walkPace === walkPace);
    return this.pose;
  }

  /**
   * `pace` (the clock's speed), or while a clip is recorded the nearest slower one that fits a
   * whole number of `cycle`-second cycles in it. A motion too slow for even one keeps its pace.
   */
  #looped(pace: number, cycle: number): number {
    if (this.loop === null) return pace;
    const cycles = Math.floor((pace * this.loop) / cycle + 1e-9);
    return cycles > 0 ? (cycles * cycle) / this.loop : pace;
  }

  /** The pose now. */
  get pose(): FormPose {
    const turn = turnPose(this.#phase);
    if (this.#walkGate === 0) return turn;
    return { ...turn, limbs: scaleLimbs(walkLimbs(this.#walkPhase), motionRate(this.#walkGate)) };
  }

  /**
   * Whether the motion repeats exactly from here on, as a looping clip needs: a form standing
   * still, or one fully in its motion with the clock at its pace (not easing in or out, nor
   * between two paces).
   */
  get steady(): boolean {
    return this.#turnSteady && this.#walkSteady;
  }

  /** Whether the form is moving (or still easing to a stop). */
  get moving(): boolean {
    return this.#gate > 0 || this.#walkGate > 0;
  }
}

/** Whether two poses are the same, limbs and all. */
export function samePose(a: FormPose, b: FormPose): boolean {
  return sameStand(a, b) && sameLimbs(a.limbs, b.limbs);
}

/** Whether two poses have the form standing in the same place, whatever its limbs do. */
export function sameStand(a: Stand, b: Stand): boolean {
  return a.yaw === b.yaw && a.lean === b.lean;
}

/**
 * `p` moved by `pose` (its rigid part: limbs are bent first, by `flexPoint`), for a form whose axis stands at `axisX` along x (0, or beside it for a
 * twin). The same move as an `Object3D` at `[axisX, 0, 0]` with `rotation.set(0, yaw, lean, 'YXZ')`
 * (see `poseObject` in showcase.ts), so what is drawn and what collides move together exactly.
 */
export function posePoint(p: Vec3, pose: Stand, axisX = 0): Vec3 {
  if (pose.yaw === 0 && pose.lean === 0) return p; // exactly, not within rounding
  const [cl, sl] = [Math.cos(pose.lean), Math.sin(pose.lean)];
  const [cy, sy] = [Math.cos(pose.yaw), Math.sin(pose.yaw)];
  // Lean about z, then yaw about y.
  const x = (p[0] - axisX) * cl - p[1] * sl;
  const y = (p[0] - axisX) * sl + p[1] * cl;
  return [axisX + x * cy + p[2] * sy, y, -x * sy + p[2] * cy];
}

/** `collider` moved by `pose` (see `posePoint`). Planes stay: the floor doesn't move. */
export function poseCollider(collider: ColliderSpec, pose: Stand, axisX = 0): ColliderSpec {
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
        mark: posePoint(markOf(collider), pose, axisX),
      };
  }
}

/** The points `[x0, y0, z0, ...]` moved by `pose` (see `posePoint`), into `out` (or a new array). */
export function posePoints(
  points: Float32Array,
  pose: Stand,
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
