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
