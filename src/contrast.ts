import type { FabricId } from './engines/types';

/**
 * How freely each fabric moves next to the others, 0 (holds its shape) to 1 (floats). A ranking for
 * picking two fabrics that move differently; no engine reads it, each has its own table. By how far
 * and fast each swayed in the breeze on Veil where that told them apart (denim least, then velvet;
 * docs/verification.md), and by how softly it folds among the rest, which sway within 10%.
 */
const DRAPE: Readonly<Record<FabricId, number>> = {
  chiffon: 1,
  modal: 0.85,
  satin: 0.8,
  trim: 0.8,
  jersey: 0.7,
  lace: 0.6,
  cotton: 0.4,
  velvet: 0.3,
  fleece: 0.2,
  denim: 0,
};

/**
 * The fabric to compare `fabric` with when the visitor hasn't picked one: of those `offered`, the
 * one that moves most differently (the largest gap in `DRAPE`; the first of them on a tie), so the
 * difference shows at once. `null` when there is no other fabric.
 */
export function contrastingFabric(fabric: FabricId, offered: readonly FabricId[]): FabricId | null {
  const gap = (id: FabricId): number => Math.abs(DRAPE[id] - DRAPE[fabric]);
  return offered
    .filter((id) => id !== fabric)
    .reduce<FabricId | null>((best, id) => (best && gap(best) >= gap(id) ? best : id), null);
}
