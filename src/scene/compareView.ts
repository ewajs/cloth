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

/** How the image is moved and scaled on screen, without moving the camera (see `viewWindow`). */
export interface Framing {
  /** Shift left, as a fraction of the screen's width (see `CompareView.shift`). */
  readonly shift: number;
  /** Share of the screen's height a bottom sheet covers: the image fits in what is above it. */
  readonly sheet: number;
}

/** How much larger than an exact fit the image is above the sheet: it has air around the garment. */
const SHEET_ZOOM = 1.12;

/**
 * The window to render for a `Framing`, as `PerspectiveCamera.setViewOffset` takes it: x, y, width
 * and height in the pixels of the whole `width` by `height` picture. A larger window is a smaller
 * image. Doing it in the lens leaves the visitor's own orbit and zoom as they are.
 */
export function viewWindow(
  width: number,
  height: number,
  { shift, sheet }: Framing,
): readonly [x: number, y: number, width: number, height: number] {
  const free = 1 - sheet;
  const scale = Math.max(1, 1 / (free * SHEET_ZOOM));
  // The middle of the picture goes to the middle of the free part of the screen.
  return [
    (width - width * scale) / 2 + shift * width * scale,
    height / 2 - (free / 2) * height * scale,
    width * scale,
    height * scale,
  ];
}
