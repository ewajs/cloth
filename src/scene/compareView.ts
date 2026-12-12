/** How far each garment stands from the center when two engines are compared, meters. */
export const COMPARE_OFFSET = 0.55;
/** Half the width the pair needs on screen, meters: the offset plus a flared hem and a margin. */
const PAIR_HALF_WIDTH = COMPARE_OFFSET + 0.55;

/** The camera's framing for two garments side by side. */
export interface CompareView {
  /** Distance from the focus that fits the pair across the screen, meters. */
  readonly distance: number;
  /**
   * How far to shift the image left, as a fraction of the screen's width, so the pair centers in
   * the part of the screen the panel leaves free (see `PerspectiveCamera.setViewOffset`). Shifting
   * the image instead of the orbit target keeps Spin turning around the pair.
   */
  readonly shift: number;
}

/**
 * Fits the pair horizontally in a camera with vertical field of view `fovDeg` and `aspect`
 * (width / height), never closer than `minDistance`. `coveredFraction` is the share of the screen's
 * width a side panel covers on the right (0 when none, e.g. on phones).
 */
export function compareView(
  fovDeg: number,
  aspect: number,
  minDistance: number,
  coveredFraction = 0,
): CompareView {
  const tanHalfV = Math.tan((fovDeg * Math.PI) / 360);
  const tanHalfH = tanHalfV * aspect;
  const freeTanHalfH = tanHalfH * (1 - coveredFraction);
  const distance = Math.max(minDistance, PAIR_HALF_WIDTH / freeTanHalfH);
  // The free area's center sits half the covered width left of the screen's center.
  return { distance, shift: coveredFraction / 2 };
}
