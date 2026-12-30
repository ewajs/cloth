import { DEFAULT_TEE, type TopParams } from './top';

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
  armpitDepth: 0.3,
  shoulderPointOut: 0.045,
  neckHalfWidth: 0.075,
  sleeveLength: 0.28,
  sleeveRadius: 0.085,
  rowSpacing: 0.028,
  drape: undefined, // the opening lets the front fall in its own folds
  openFront: true,
  clearance: 0.012,
  panelRound: 2.5,
};
