import { SIZES, type SizeId } from './sizes';

/**
 * A visitor's body for the try-on: bust, waist and hips around, in centimeters. The dress form is
 * shaped to it (`dressForm`), while the nightgown keeps the size picked, so the visitor sees how
 * that size falls on them.
 */
export interface Body {
  readonly bust: number;
  readonly waist: number;
  readonly hips: number;
}

/** The measurements the size S dress form was modeled on (see `PROFILE` in dressForm.ts). */
export const SIZE_S_BODY: Body = { bust: 86, waist: 66, hips: 92 };

/**
 * The range each measurement accepts, cm: from a little under XS to XL, the largest size the
 * nightgown comes in. Outside it no size would fit, or the form would stop looking like a body.
 */
export const BODY_LIMITS: { readonly [K in keyof Body]: readonly [min: number, max: number] } = {
  bust: [74, 107],
  waist: [54, 98],
  hips: [80, 114],
};

/** Clamps each measurement into `BODY_LIMITS` and rounds it to whole centimeters. */
export function clampBody(body: Body): Body {
  const clamp = (key: keyof Body) => {
    const [min, max] = BODY_LIMITS[key];
    return Math.round(Math.min(max, Math.max(min, body[key])));
  };
  return { bust: clamp('bust'), waist: clamp('waist'), hips: clamp('hips') };
}

/**
 * Reads a body from its URL form, `bust-waist-hips` in cm (`92-74-100`), clamped into
 * `BODY_LIMITS`; `null` if it isn't three numbers.
 */
export function parseBody(text: string | null): Body | null {
  const match = /^(\d{2,3})-(\d{2,3})-(\d{2,3})$/.exec(text ?? '');
  if (!match) return null;
  return clampBody({ bust: Number(match[1]), waist: Number(match[2]), hips: Number(match[3]) });
}

/** A body's URL form: `bust-waist-hips` in cm. */
export function bodyToParam(body: Body): string {
  return `${body.bust}-${body.waist}-${body.hips}`;
}

/**
 * The bust, waist and hips each size is cut for, cm: size S times the size's girth, rounded to whole
 * centimeters like a size chart (and like the measurements entered), so a bust of exactly 80 is an
 * XS and 99 an L, as `SIZES` documents (unrounded they came out at 79.98 and 98.9).
 */
export function sizeChart(id: SizeId): Body {
  const girth = SIZES.find((s) => s.id === id)?.girth ?? 1;
  return {
    bust: Math.round(SIZE_S_BODY.bust * girth),
    waist: Math.round(SIZE_S_BODY.waist * girth),
    hips: Math.round(SIZE_S_BODY.hips * girth),
  };
}

/**
 * How far under a size's hip line the waist must stay, cm. The garments hang about straight from
 * the bust down past the hips, so a waist fits as long as it stays inside that line: measured over
 * every style, each size clears the form by 2 mm up to a waist of its chart hips less about 1 cm
 * (XS 85, S 92, M 98, L 107). A wide waist on a narrow frame (74-98-80) used to get XS and start
 * 13 mm inside the form.
 */
const WAIST_UNDER_HIPS_CM = 1;

/**
 * How a garment is sized on a body. `top`: nightgowns and tops, by the bust and the hips, with the
 * waist inside the hip line (see `WAIST_UNDER_HIPS_CM`). `bottom`: jeans, by the waist and the hips
 * (the bust doesn't reach them).
 */
export type SizingRule = 'top' | 'bottom';

/**
 * The size to wear: the smallest that fits the body by `rule` (see `SizingRule`): for a top, whose
 * bust and hips are at least the body's, as a nightgown is sized, and whose hip line the waist
 * stays inside; for a bottom, whose waist and hips are at least the body's. XL for anything larger,
 * which `BODY_LIMITS` keeps within XL.
 */
export function recommendSize(body: Body, rule: SizingRule = 'top'): SizeId {
  const fits = SIZES.find((s) => {
    const chart = sizeChart(s.id);
    if (rule === 'bottom') return chart.waist >= body.waist && chart.hips >= body.hips;
    return (
      chart.bust >= body.bust &&
      chart.hips >= body.hips &&
      chart.hips - WAIST_UNDER_HIPS_CM >= body.waist
    );
  });
  return (fits ?? SIZES[SIZES.length - 1]).id;
}

/**
 * The size the garment is shown in on `body`: the one picked, but never smaller than the size
 * recommended by `rule`. A smaller garment would start out inside the form, which no engine
 * recovers from gracefully.
 */
export function wornSize(picked: SizeId, body: Body | null, rule: SizingRule = 'top'): SizeId {
  if (!body) return picked;
  const order = SIZES.map((s) => s.id);
  const smallest = recommendSize(body, rule);
  return order.indexOf(picked) < order.indexOf(smallest) ? smallest : picked;
}

/**
 * The size to compare `size` with, side by side: the next size up, or, from the largest, the next
 * one down if it still fits `body` by `rule` (see `wornSize`). `null` when there is none.
 */
export function comparedSize(
  size: SizeId,
  body: Body | null,
  rule: SizingRule = 'top',
): SizeId | null {
  const order = SIZES.map((s) => s.id);
  const i = order.indexOf(size);
  if (i < order.length - 1) return order[i + 1];
  const smaller = order[i - 1];
  return smaller !== undefined && wornSize(smaller, body, rule) === smaller ? smaller : null;
}

/** Whether two bodies (or no body) are the same measurements. */
export function sameBody(a: Body | null, b: Body | null): boolean {
  if (a === null || b === null) return a === b;
  return a.bust === b.bust && a.waist === b.waist && a.hips === b.hips;
}
