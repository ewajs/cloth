/** Id of a size, as it appears in the URL (`?size=m`). */
export type SizeId = 'xs' | 's' | 'm' | 'l' | 'xl';

export interface Size {
  readonly id: SizeId;
  /** What the chip says; the same in every language. */
  readonly label: string;
  /** Bust, waist and hips around, as a multiple of size S (bust 86 cm). */
  readonly girth: number;
}

/**
 * The sizes the dress form and the nightgown are graded to, in panel order. Girths follow a common
 * women's size chart by bust: XS 80, S 86, M 92, L 99, XL 107 cm.
 */
export const SIZES: readonly Size[] = [
  { id: 'xs', label: 'XS', girth: 0.93 },
  { id: 's', label: 'S', girth: 1 },
  { id: 'm', label: 'M', girth: 1.07 },
  { id: 'l', label: 'L', girth: 1.15 },
  { id: 'xl', label: 'XL', girth: 1.24 },
];

/** The size the demo starts in: the one the dress form and the styles were designed at. */
export const DEFAULT_SIZE: SizeId = 's';

export function sizeById(id: SizeId): Size {
  return SIZES.find((s) => s.id === id) ?? SIZES[1];
}

/** Shoulders (and so strap spacing) widen at half the rate girth grows, as on real bodies. */
export function shoulderScale(girth: number): number {
  return 1 + (girth - 1) / 2;
}
