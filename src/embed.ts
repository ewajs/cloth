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

/** Height of the frame in the copied code: tall enough for a long garment on a phone's width. */
const EMBED_HEIGHT = '560px';

/** Escapes `text` for a double-quoted HTML attribute. */
function attribute(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * The HTML to put the embed view at `src` on another page: an iframe as wide as its container,
 * loaded when it scrolls near. `title` says what it is, for screen readers.
 */
export function embedCode(src: string, title: string): string {
  return [
    '<iframe',
    `  src="${attribute(src)}"`,
    `  title="${attribute(title)}"`,
    `  style="width: 100%; height: ${EMBED_HEIGHT}; border: 0"`,
    '  loading="lazy"',
    '></iframe>',
  ].join('\n');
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
