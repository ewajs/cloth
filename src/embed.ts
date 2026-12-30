/*
 * The embed view (`?embed`): only the garment in its studio, for an iframe on another page. The
 * page around it scrolls, so what the visitor does here must not trap that scroll.
 */

/** URL switch for the embed view. */
export const EMBED_PARAM = 'embed';

/** Whether the URL asks for the embed view (`?embed`). */
export function isEmbed(search: string): boolean {
  return new URLSearchParams(search).has(EMBED_PARAM);
}

/**
 * Lets the page around an embedded stage scroll through it:
 *
 * - **A finger moving up or down** scrolls the page, unless it landed on the cloth (`holdsCloth`),
 *   which it pulls. Moving sideways orbits, and two fingers pinch to zoom.
 * - **The wheel** scrolls the page. With Ctrl held (a trackpad pinch arrives that way) it zooms.
 *
 * Call it after creating the orbit controls (they turn all of the canvas's touch gestures off) and
 * the grabber: a touch's `pointerdown` comes before its `touchstart`, so by then `holdsCloth`
 * already knows.
 */
export function letPageScroll(canvas: HTMLElement, holdsCloth: () => boolean): void {
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (holdsCloth()) e.preventDefault();
    },
    { passive: false },
  );
  // Capture, so it runs before the orbit controls' own listener, which would zoom and stop the page.
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) e.stopImmediatePropagation();
    },
    { capture: true, passive: true },
  );
}
