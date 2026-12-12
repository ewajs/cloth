import type { Vec3 } from '../engines/types';

/** Mean horizontal push, m/s²: the cloth leans about 8 degrees off vertical. */
export const BREEZE_STRENGTH = 1.4;
/** How far gusts swing the push above and below the mean, as a fraction of it. */
const GUST_DEPTH = 0.75;
/** Gust rhythm: three incommensurate frequencies, Hz, so the pattern never visibly repeats. */
const GUST_HZ = [0.13, 0.31, 0.71] as const;
/** Weight of each frequency in the gust mix (they sum to 1). */
const GUST_MIX = [0.5, 0.33, 0.17] as const;
/** Where the breeze blows toward, radians from +X toward -Z: mostly across, a little away. */
const HEADING = 0.6;
/** How far the heading wanders either side, radians, and how fast, Hz. */
const WANDER = 0.35;
const WANDER_HZ = 0.05;

/**
 * The breeze at time `t` seconds: a horizontal acceleration that gusts and slowly changes heading.
 * Pure and deterministic, so tests and both engines see the same wind. Engines apply it to every
 * point alike (added to gravity); real wind pushes harder on faces turned into it, which neither
 * engine models, so this reads as a gentle, even breeze rather than flapping in a gale.
 */
export function breezeAt(t: number): Vec3 {
  let gust = 0;
  for (let i = 0; i < GUST_HZ.length; i++) {
    // A phase offset per frequency, so they don't all start together at t = 0.
    gust += GUST_MIX[i] * Math.sin(2 * Math.PI * GUST_HZ[i] * t + i * 1.7);
  }
  const strength = BREEZE_STRENGTH * (1 + GUST_DEPTH * gust);
  const heading = HEADING + WANDER * Math.sin(2 * Math.PI * WANDER_HZ * t);
  return [strength * Math.cos(heading), 0, -strength * Math.sin(heading)];
}

/** The strongest push `breezeAt` can return, m/s². */
export const BREEZE_MAX = BREEZE_STRENGTH * (1 + GUST_DEPTH);

/** How long the breeze takes to rise or die down, seconds, so toggling it never jerks the cloth. */
const BREEZE_RAMP_S = 1.5;
const CALM: Vec3 = [0, 0, 0];

/**
 * The one breeze on stage: whether the visitor turned it on, how strong it is now (rising and
 * dying down over `BREEZE_RAMP_S`) and its clock. One for the whole stage, so both engines in a
 * comparison feel the same gust at the same moment, whenever each one loaded.
 */
export class Breeze {
  #on = false;
  /** 0 calm to 1 full, before easing. */
  #level = 0;
  #time = 0;

  get on(): boolean {
    return this.#on;
  }

  set on(on: boolean) {
    this.#on = on;
  }

  /** Advances the ramp and the clock by `dt` seconds; returns this frame's push, m/s². */
  advance(dt: number): Vec3 {
    const change = dt / BREEZE_RAMP_S;
    this.#level = Math.min(1, Math.max(0, this.#level + (this.#on ? change : -change)));
    if (this.#level === 0) return CALM;
    this.#time += dt;
    // Ease in and out, so the push starts and stops gently.
    const level = this.#level * this.#level * (3 - 2 * this.#level);
    const [x, y, z] = breezeAt(this.#time);
    return [x * level, y * level, z * level];
  }
}
