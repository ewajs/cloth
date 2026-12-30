import type { AirFlow, Vec3 } from '../engines/types';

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
/**
 * The wind the visitor sets: `strength` multiplies the breeze (1 is the default one), `heading` is
 * where it blows toward, in degrees seen from above: facing the garment's front, 0 is to the right
 * (+X) and 90 away from you (-Z).
 */
export interface Wind {
  readonly strength: number;
  readonly heading: number;
}

export const DEFAULT_WIND: Wind = { strength: 1, heading: (HEADING * 180) / Math.PI };

/** The strengths offered. The top comes from what the garments take (docs/verification.md). */
export const WIND_LIMITS = { min: 0.4, max: 1.5 } as const;

/** How far the heading wanders either side, radians, and how fast, Hz. */
const WANDER = 0.35;
const WANDER_HZ = 0.05;

/**
 * The breeze at time `t` seconds: a horizontal acceleration that gusts and slowly changes heading.
 * Pure and deterministic, so tests and both engines see the same wind. Engines apply it to every
 * point alike (added to gravity); real wind pushes harder on faces turned into it, which neither
 * engine models, so this reads as a gentle, even breeze rather than flapping in a gale.
 */
export function breezeAt(t: number, wind: Wind = DEFAULT_WIND): Vec3 {
  let gust = 0;
  for (let i = 0; i < GUST_HZ.length; i++) {
    // A phase offset per frequency, so they don't all start together at t = 0.
    gust += GUST_MIX[i] * Math.sin(2 * Math.PI * GUST_HZ[i] * t + i * 1.7);
  }
  const strength = wind.strength * BREEZE_STRENGTH * (1 + GUST_DEPTH * gust);
  const heading = headingAt(t, wind);
  return [strength * Math.cos(heading), 0, -strength * Math.sin(heading)];
}

/** The heading at time `t`, radians: the wind's own, wandering a little either side. */
function headingAt(t: number, wind: Wind): number {
  return (wind.heading * Math.PI) / 180 + WANDER * Math.sin(2 * Math.PI * WANDER_HZ * t);
}

/**
 * Mean air speed of the breeze, m/s, for engines that model air (`ClothEngine.setAirVelocity`):
 * they make their own gusts around it, `GUST_DEPTH` deep, travelling downwind. Tuned so a slip on
 * the hanger sways about as far as with the push above (see docs/veil-gate.md).
 */
export const BREEZE_AIR_SPEED = 0.85;

/**
 * The breeze at time `t` seconds as moving air: the same heading as `breezeAt`, at the mean speed;
 * the gusts are left to the engine.
 */
export function airAt(t: number, wind: Wind = DEFAULT_WIND): AirFlow {
  const heading = headingAt(t, wind);
  const v = wind.strength * BREEZE_AIR_SPEED;
  return { velocity: [v * Math.cos(heading), 0, -v * Math.sin(heading)], gustiness: GUST_DEPTH };
}

/** The strongest push the default breeze reaches, m/s². */
export const BREEZE_MAX = BREEZE_STRENGTH * (1 + GUST_DEPTH);

/** How long the breeze takes to rise or die down, seconds, so toggling it never jerks the cloth. */
const BREEZE_RAMP_S = 1.5;
/** How long one gust blows before it dies down, seconds: about its rise, so it peaks and goes. */
const GUST_S = 1.7;
/** How fast a new strength or heading takes over, seconds, so moving the dial never jerks it. */
const WIND_EASE_S = 0.4;
const CALM: Vec3 = [0, 0, 0];
const STILL_AIR: AirFlow = { velocity: CALM, gustiness: 0 };

/**
 * The one breeze on stage: whether the visitor turned it on, how strong it is now (rising and
 * dying down over `BREEZE_RAMP_S`), the wind they set and its clock. One for the whole stage, so both engines in a
 * comparison feel the same gust at the same moment, whenever each one loaded.
 */
export class Breeze {
  #on = false;
  /** 0 calm to 1 full, before easing. */
  #level = 0;
  #time = 0;
  /** Seconds since one gust started (negative while it waits its turn), or `null` without one. */
  #gust: number | null = null;
  /** The wind asked for, and the one blowing, which follows it. */
  #target = DEFAULT_WIND;
  #wind = DEFAULT_WIND;

  get on(): boolean {
    return this.#on;
  }

  set on(on: boolean) {
    this.#on = on;
  }

  /** Blows a single gust, `delay` seconds from now, whether or not the breeze is on. */
  gust(delay = 0): void {
    this.#gust = -delay;
  }

  /** Calls off the gust: one that waits never comes, one that blows dies down gently. */
  calmGust(): void {
    this.#gust = null;
  }

  /** The strength and heading to blow at; a change eases in while the breeze blows. */
  set wind(wind: Wind) {
    this.#target = wind;
  }

  /** Advances the ramp and the clock by `dt` seconds; returns this frame's push, m/s². */
  advance(dt: number): Vec3 {
    const calm = this.#level === 0;
    const change = dt / BREEZE_RAMP_S;
    if (this.#gust !== null) this.#gust = this.#gust + dt < GUST_S ? this.#gust + dt : null;
    const blowing = this.#on || (this.#gust !== null && this.#gust > 0);
    this.#level = Math.min(1, Math.max(0, this.#level + (blowing ? change : -change)));
    // Nothing to ease from in still air.
    this.#wind = calm ? this.#target : follow(this.#wind, this.#target, dt);
    if (this.#level === 0) return CALM;
    this.#time += dt;
    const level = this.#eased();
    const [x, y, z] = breezeAt(this.#time, this.#wind);
    return [x * level, y * level, z * level];
  }

  /** This frame's breeze as moving air (see `airAt`), ramped like the push. */
  get air(): AirFlow {
    if (this.#level === 0) return STILL_AIR;
    const level = this.#eased();
    const {
      velocity: [x, y, z],
      gustiness,
    } = airAt(this.#time, this.#wind);
    return { velocity: [x * level, y * level, z * level], gustiness };
  }

  /** The level eased in and out, so the breeze starts and stops gently. */
  #eased(): number {
    return this.#level * this.#level * (3 - 2 * this.#level);
  }
}

/** `from` moved toward `to` for `dt` seconds, turning the short way around. */
function follow(from: Wind, to: Wind, dt: number): Wind {
  if (from.strength === to.strength && from.heading === to.heading) return to;
  const k = 1 - Math.exp(-dt / WIND_EASE_S);
  const turn = ((((to.heading - from.heading) % 360) + 540) % 360) - 180;
  return {
    strength: from.strength + (to.strength - from.strength) * k,
    heading: from.heading + turn * k,
  };
}
