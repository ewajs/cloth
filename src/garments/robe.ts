import type { FabricId } from '../engines/types';
import { colorHex, contrast, type ColorId } from '../fabrics';
import type { GarmentId } from './garments';
import type { StyleId } from './styles';
import { DEFAULT_TEE, type TopParams } from './top';

/** The fabrics the robe is made in, the first its default: opaque ones, that hang on their own. */
export const ROBE_FABRICS: readonly FabricId[] = ['satin', 'velvet', 'cotton'];

/** The nightgown styles the robe goes over: the others are wider than it and pass through it. */
const ROBE_STYLES: readonly StyleId[] = ['slip', 'long-v'];

/** Whether the robe can be worn over this garment (`style` is the nightgown's). */
export function takesRobe(garment: GarmentId, style: StyleId): boolean {
  return garment === 'nightgown' && ROBE_STYLES.includes(style);
}

/** The robe's two colors: one deep, which goes with every light swatch, and one light. */
const ROBE_COLORS: readonly ColorId[] = ['indigo', 'ivory'];

/**
 * The robe's color over a nightgown of this color (`#rrggbb` both): the one of its two that
 * contrasts more, so the two garments never blend together.
 */
export function robeColor(nightgown: string): string {
  const [deep, light] = ROBE_COLORS.map(colorHex);
  return contrast(deep, nightgown) >= contrast(light, nightgown) ? deep : light;
}

/**
 * A robe at size S, for the dress form with arms, cut to be worn over the slip: open down the
 * front, with wide three-quarter sleeves and a hem a little below the slip's. It is a top
 * (`buildTop`) with an open front. Every ring is wider than the slip's at its height, and the
 * panels turn squarely over the shoulders to pass over its straps, so the two start apart: a solver
 * keeps two layers on the sides they start on, whichever those are. The slip's own shape is
 * `DEFAULT_SLIP` as the form widens it (`src/scene/displays.ts`); `robe.test.ts` checks the pair in
 * every size.
 */
export const DEFAULT_ROBE: TopParams = {
  ...DEFAULT_TEE,
  length: 1.14,
  chestHalfWidth: 0.205,
  chestHalfDepth: 0.15,
  hemHalfWidth: 0.345,
  hemHalfDepth: 0.215,
  armpitDepth: 0.31,
  shoulderPointOut: 0.045,
  dropped: false, // cut for its larger sizes with these armholes already
  neckHalfWidth: 0.075,
  sleeveLength: 0.28,
  sleeveRadius: 0.085,
  rowSpacing: 0.028,
  drape: undefined, // the opening lets the front fall in its own folds
  openFront: true,
  panelRound: 2.5,
};

/**
 * How far a solver should keep the robe from the slip, meters, for a size: 8 mm up to S, 12 mm at XL.
 * More than its fabrics' own contact thickness: between two of its vertices, about 3 cm apart, the
 * robe cuts 2 to 4 mm inside the curve of a shoulder, so at 3 mm the slip's straps came through.
 * It grows with the size because the straps' pinned ends stand further out from the shoulder.
 */
function robeContact(girth: number): number {
  return 0.008 + Math.max(0, girth - 1) / 60;
}

/** The robe's pattern for a size, before `gradeTop`: how far it stands off what is under it. */
export function robeCut(girth: number): TopParams & { readonly layerGap: number } {
  const contact = robeContact(girth);
  // Twice the contact over the shoulders, so it settles onto the straps instead of starting there.
  return { ...DEFAULT_ROBE, layerGap: contact, clearance: 2 * contact + 0.002 };
}
