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
  /* Round icon-only button (theme, collapse, close). */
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
