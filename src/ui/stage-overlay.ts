import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { msg, str, updateWhenLocaleChanges } from '@lit/localize';
import { animate } from 'motion';
import { Hand } from 'lucide';
import { icon } from './icons';
import { duration, easeOut } from './motion';
import { sharedStyles } from './shared';

/** A load shorter than this shows no loading pill, so quick switches do not flash one. */
const LOADING_DELAY_MS = 250;
/** How long the drag hint stays if the visitor does not touch anything. */
const HINT_DURATION_MS = 6500;
/** localStorage key set once the drag hint has been shown (kept on this device only). */
const HINT_SEEN_KEY = 'cloth.hint-seen';
/** How far the messages rise as they appear. */
const ENTER_OFFSET_PX = 8;

/**
 * Messages over the 3D stage, never in the way of it (they ignore the pointer):
 * - a "Loading NeDO…" pill while an engine loads (only if it takes a moment);
 * - a one-time "drag the nightgown" hint on the first visit, gone at the first touch or after a few
 *   seconds, and not shown again on this device.
 *
 * - when comparing, each engine's name (or size) over its garment (`tags`), kept in place by
 *   `placeTags` every frame without re-rendering.
 *
 * Properties: `loading` (the name of the engine loading, or null), `tags` (engine names over the
 * stage, left to right). Methods: `offerDragHint()`, `placeTags(points)`.
 */
export class StageOverlay extends LitElement {
  static override properties = {
    loading: { attribute: false },
    showLoading: { state: true },
    showHint: { state: true },
    tags: { attribute: false },
  };

  declare loading: string | null;
  declare tags: readonly string[];
  declare showLoading: boolean;
  declare showHint: boolean;

  #loadingTimer = 0;
  #hintTimer = 0;

  constructor() {
    super();
    this.loading = null;
    this.showLoading = false;
    this.showHint = false;
    this.tags = [];
    updateWhenLocaleChanges(this);
  }

  /** Moves each tag to its point on screen, CSS pixels from the top left (in `tags` order). */
  placeTags(points: readonly (readonly [number, number])[]): void {
    const tags = this.renderRoot.querySelectorAll<HTMLElement>('.tag');
    tags.forEach((tag, i) => {
      const point = points[i];
      if (point)
        tag.style.transform = `translate(${point[0]}px, ${point[1]}px) translate(-50%, -50%)`;
    });
  }

  /** Shows the drag hint if this device has not seen it yet. */
  offerDragHint(): void {
    if (readStorage(HINT_SEEN_KEY) !== null) return;
    writeStorage(HINT_SEEN_KEY, '1');
    this.showHint = true;
    const dismiss = () => void this.#dismissHint();
    window.addEventListener('pointerdown', dismiss, { once: true, capture: true });
    this.#hintTimer = window.setTimeout(dismiss, HINT_DURATION_MS);
  }

  async #dismissHint(): Promise<void> {
    window.clearTimeout(this.#hintTimer);
    const hint = this.renderRoot.querySelector('.hint');
    if (!this.showHint || !hint) return;
    await animate(hint, { opacity: 0 }, { duration: duration('base'), ease: easeOut() });
    this.showHint = false;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('loading')) return;
    window.clearTimeout(this.#loadingTimer);
    if (this.loading === null) this.showLoading = false;
    else this.#loadingTimer = window.setTimeout(() => (this.showLoading = true), LOADING_DELAY_MS);
  }

  protected override updated(changed: PropertyValues<this>): void {
    for (const [key, selector] of [
      ['showLoading', '.loading'],
      ['showHint', '.hint'],
    ] as const) {
      const shown = this.renderRoot.querySelector(selector);
      if (changed.has(key) && this[key] && shown) {
        void animate(
          shown,
          { opacity: [0, 1], y: [ENTER_OFFSET_PX, 0] },
          { duration: duration('base'), ease: easeOut() },
        );
      }
    }
  }

  override render() {
    return html`
      ${
        this.showLoading && this.loading
          ? html`<div class="pill loading" role="status">
              <span class="spinner" aria-hidden="true"></span>${msg(str`Loading ${this.loading}…`)}
            </div>`
          : nothing
      }
      ${
        this.showHint
          ? html`<div class="pill hint" role="note">
              <span class="hand">${icon(Hand)}</span>${msg('Drag the nightgown to pull it')}
            </div>`
          : nothing
      }
      ${this.tags.map((name) => html`<div class="pill tag">${name}</div>`)}
    `;
  }

  static override styles = [
    sharedStyles,
    css`
      :host {
        position: fixed;
        inset: 0;
        display: grid;
        place-items: center;
        pointer-events: none;
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: var(--sp-2);
        padding: var(--sp-2) var(--sp-4);
        border: 1px solid var(--line);
        border-radius: var(--r-pill);
        background: var(--surface);
        backdrop-filter: blur(var(--blur));
        -webkit-backdrop-filter: blur(var(--blur));
        box-shadow: var(--shadow);
        white-space: nowrap;
      }
      /* Both sit in the middle; the hint lower, over the skirt, where the visitor should grab. */
      .loading,
      .hint {
        grid-area: 1 / 1;
      }
      .hint {
        align-self: end;
        margin-bottom: 30vh;
      }
      /* Placed by placeTags; until then off screen. */
      .tag {
        position: fixed;
        top: 0;
        left: 0;
        transform: translate(-100vw, 0);
        padding: var(--sp-1) var(--sp-3);
        font-weight: 600;
      }
      .spinner {
        width: 0.9rem;
        height: 0.9rem;
        border: 2px solid var(--line-strong);
        border-top-color: var(--accent);
        border-radius: 50%;
        animation: spin 0.8s linear infinite;
      }
      .hand {
        display: inline-flex;
        color: var(--accent);
        animation: tug 1.6s var(--ease-out) infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(1turn);
        }
      }
      @keyframes tug {
        0%,
        100% {
          transform: translateX(-3px);
        }
        50% {
          transform: translateX(5px);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .spinner,
        .hand {
          animation: none;
        }
      }
    `,
  ];
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked (private mode, embedded browsers): the hint may then show again.
  }
}

customElements.define('stage-overlay', StageOverlay);

declare global {
  interface HTMLElementTagNameMap {
    'stage-overlay': StageOverlay;
  }
}
