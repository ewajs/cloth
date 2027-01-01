import { css, unsafeCSS } from 'lit';

/**
 * Below this width the panel becomes a bottom sheet (phones). Used by CSS (`PHONE_MEDIA`) and JS
 * (`isPhone()`), so both switch at the same point.
 */
export const PHONE_QUERY = '(max-width: 640px)';
export const PHONE_MEDIA = unsafeCSS(`@media ${PHONE_QUERY}`);

/** Whether the phone layout applies right now. */
export const isPhone = (): boolean => window.matchMedia(PHONE_QUERY).matches;

/**
 * A row of choices: chips or swatches (`.line`) under their `.label`, wrapping. With the `row`
 * attribute, on phones it is a single line with the label at its left that swipes sideways, and
 * whichever ends hide more fade out (see `markMore`).
 */
export const rowStyles = css`
  :host {
    display: block;
  }
  .line {
    position: relative;
    display: flex;
    flex-wrap: wrap;
  }
  ${PHONE_MEDIA} {
    :host([row]) {
      display: grid;
      grid-template-columns: var(--row-label) minmax(0, 1fr);
      align-items: center;
    }
    :host([row]) .label {
      margin: 0;
    }
    :host([row]) .line {
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
      /* Room for the focus and picked rings (4.5px at most), which a scrolling box would cut. */
      --ring: 5px;
      padding: var(--ring);
      margin: calc(-1 * var(--ring));
      /* A host whose rows reach the screen's edge says how far that is. */
      margin-right: calc(-1 * max(var(--ring), var(--row-bleed, 0px)));
      padding-right: max(var(--ring), var(--row-bleed, 0px));
      --before: 0px;
      --after: 0px;
      mask-image: linear-gradient(
        to right,
        transparent,
        #000 var(--before),
        #000 calc(100% - var(--after)),
        transparent
      );
    }
    :host([row]) .line[data-more-before] {
      --before: var(--row-fade);
    }
    :host([row]) .line[data-more-after] {
      --after: var(--row-fade);
    }
    /* A note under the row lines up with its choices. */
    :host([row]) .note {
      grid-column: 2;
    }
  }
`;

/**
 * Marks which ends of a sideways-scrolling `line` hide more choices (`data-more-before`,
 * `data-more-after`), for `rowStyles` to fade them. Call it when it scrolls, resizes or changes.
 */
export function markMore(line: HTMLElement): void {
  const hidden = line.scrollWidth - line.clientWidth;
  // A pixel of slack: scroll positions are fractional on some screens.
  line.toggleAttribute('data-more-before', line.scrollLeft > 1);
  line.toggleAttribute('data-more-after', hidden - line.scrollLeft > 1);
}

/** Scrolls a `line` that overflows so `item` sits in its middle; does nothing in one that wraps. */
export function bringIntoView(line: HTMLElement, item: HTMLElement, smooth: boolean): void {
  if (line.scrollWidth <= line.clientWidth) return;
  const left = item.offsetLeft - (line.clientWidth - item.offsetWidth) / 2;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  line.scrollTo({ left, behavior: smooth && !reduced ? 'smooth' : 'instant' });
}

/**
 * Styles shared by the UI components (each has its own shadow DOM). They only use tokens from
 * src/tokens.css, so both themes and reduced motion apply without any component knowing.
 */
export const sharedStyles = css`
  :host {
    font: var(--fs-md) / 1.45 var(--font-ui);
    color: var(--text);
  }
  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  :focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .icon {
    width: var(--icon-size);
    height: var(--icon-size);
    flex: none;
  }
  /* The name of a row of choices (chips, swatches, engines). */
  .label {
    margin-bottom: var(--sp-1);
    color: var(--text-muted);
    font-size: var(--fs-sm);
  }
  /* Pill button: secondary actions (reset, spin). */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--sp-2);
    height: var(--control-h);
    padding: 0 var(--sp-3);
    white-space: nowrap;
    border: 1px solid var(--line-strong);
    border-radius: var(--r-pill);
    background: transparent;
    transition:
      background-color var(--duration-fast) var(--ease-out),
      transform var(--duration-fast) var(--ease-out);
  }
  .btn:hover {
    background: var(--surface-hover);
  }
  .btn:active:not([aria-disabled='true']),
  .icon-btn:active {
    transform: scale(var(--press-scale));
  }
  .btn[aria-pressed='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--on-ink);
  }
  .btn[aria-disabled='true'] {
    opacity: 0.45;
    cursor: not-allowed;
  }
  /* Round icon-only button (share, menu, shuffle, fold, close). */
  .icon-btn {
    display: inline-grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    padding: 0;
    border: none;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--text-muted);
    transition:
      background-color var(--duration-fast) var(--ease-out),
      color var(--duration-fast) var(--ease-out),
      transform var(--duration-fast) var(--ease-out);
  }
  .icon-btn:hover {
    background: var(--surface-hover);
    color: var(--text);
  }
  .link {
    padding: 0;
    border: none;
    background: none;
    color: var(--text-muted);
    font-size: var(--fs-xs);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .link:hover {
    color: var(--text);
  }
  .note {
    margin: var(--sp-1) 0 0;
    color: var(--text-faint);
    font-size: var(--fs-xs);
    line-height: 1.4;
  }
  .note.warn {
    color: var(--warn);
  }
`;
