import { animate } from 'motion';

/** A duration token from tokens.css (`--duration-fast`, `--duration-base`, `--duration-slow`). */
export type DurationToken = 'fast' | 'base' | 'slow';

/** A cubic Bézier as Motion takes it. */
export type CubicBezier = [number, number, number, number];

/** Used if `--ease-out` is missing or unreadable (same curve as tokens.css). */
const FALLBACK_EASE: CubicBezier = [0.22, 1, 0.36, 1];

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * A duration token in seconds. Under `prefers-reduced-motion` tokens.css sets every duration to 0,
 * so animations driven from here jump straight to their end, like the CSS transitions do.
 */
export function duration(name: DurationToken): number {
  const value = token(`--duration-${name}`);
  const seconds = value.endsWith('ms') ? parseFloat(value) / 1000 : parseFloat(value);
  return Number.isFinite(seconds) ? seconds : 0;
}

/** The `--ease-out` token as a Motion easing. */
export function easeOut(): CubicBezier {
  const match = /cubic-bezier\(([^)]+)\)/.exec(token('--ease-out'));
  const numbers = match?.[1].split(',').map(Number);
  return numbers?.length === 4 && numbers.every(Number.isFinite)
    ? (numbers as CubicBezier)
    : FALLBACK_EASE;
}

/**
 * Animates a number from `from` to `to` with the design tokens' timing, calling `onUpdate` every
 * frame (e.g. to ease the camera). Resolves when done; with reduced motion, right away.
 */
export async function tween(
  from: number,
  to: number,
  onUpdate: (value: number) => void,
  length: DurationToken = 'slow',
): Promise<void> {
  const seconds = duration(length);
  if (seconds === 0) {
    onUpdate(to);
    return;
  }
  await animate(from, to, { duration: seconds, ease: easeOut(), onUpdate });
}
