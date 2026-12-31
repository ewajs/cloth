import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { msg, str, updateWhenLocaleChanges } from '@lit/localize';
import { animate } from 'motion';
import { Hand, X } from 'lucide';
import type { EngineInfo } from '../engines/types';
import { icon } from './icons';
import { embedNote } from './labels';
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
 * - when comparing, each engine's name (or size, or fabric) over its garment (`tags`), kept in place by
 *   `placeTags` every frame without re-rendering;
 * - a notice with one action (`notice`), such as "NeDO ran at 4 fps on this device, so we switched
 *   to Jolt. [Try NeDO anyway]": at the bottom of the stage (the top on phones, where the sheet
 *   is), outside the panel so it is seen without opening the menu. Unlike the rest, it takes
 *   the pointer, and stays until acted on or closed.
 *
 * Properties: `loading` (the name of the engine loading, or null), `tags` (engine names over the
 * stage, left to right), `notice` (or null), `quiet` (only the loading pill, for the embed view).
 * Methods: `offerDragHint()`, `placeTags(points)`.
 * Events: `notice-action` (its button), `notice-dismiss` (its close button).
 */
export class StageOverlay extends LitElement {
  static override properties = {
    loading: { attribute: false },
    showLoading: { state: true },
    showHint: { state: true },
    tags: { attribute: false },
    notice: { attribute: false },
    quiet: { attribute: false },
    engine: { attribute: false },
  };

  declare loading: string | null;
  declare notice: StageNotice | null;
  declare tags: readonly string[];
  declare quiet: boolean;
  /** The engine running on stage, or `null`: an embed says its license note (`embedNote`). */
  declare engine: EngineInfo | null;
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
    this.notice = null;
    this.quiet = false;
    this.engine = null;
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
    if (this.quiet || readStorage(HINT_SEEN_KEY) !== null) return;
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
      ['notice', '.notice'],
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
    const note = embedNote(this.quiet, this.engine);
    return html`
      ${note ? html`<p class="note">${note}</p>` : nothing}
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
              <span class="hand">${icon(Hand)}</span>${msg('Drag the garment to pull it')}
            </div>`
          : nothing
      }
      ${(this.quiet ? [] : this.tags).map((name) => html`<div class="pill tag">${name}</div>`)}
      ${
        this.notice && !this.quiet
          ? html`<div class="pill notice" role="status">
              <span>${this.notice.text}</span>
              <button class="btn act" @click=${() => this.#emit('notice-action')}>
                ${this.notice.action}
              </button>
              <button
                class="icon-btn"
                aria-label=${msg('Close')}
                title=${msg('Close')}
                @click=${() => this.#emit('notice-dismiss')}
              >
                ${icon(X)}
              </button>
            </div>`
          : nothing
      }
    `;
  }

  #emit(type: 'notice-action' | 'notice-dismiss'): void {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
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
      /*
       * An embed's license line: small, at the bottom left corner, on a wash of the surface so it
       * reads over the backdrop in light and dark. It takes no pointer events (the host has none),
       * so the cloth under it can be pulled and the page scrolled.
       */
      .note {
        position: fixed;
        left: var(--sp-3);
        bottom: var(--sp-3);
        max-width: calc(100vw - 2 * var(--sp-3));
        box-sizing: border-box;
        margin: 0;
        padding: var(--sp-1) var(--sp-2);
        border-radius: var(--r-sm);
        background: var(--surface);
        color: var(--text-muted);
        font-size: var(--fs-xs);
      }
      /*
       * Bottom center of the stage left of the panel, where the status line goes, wrapping before
       * it would run under the panel. On phones the sheet has the bottom edge.
       */
      .notice {
        position: fixed;
        left: calc(var(--stage-free) / 2);
        bottom: var(--sp-5);
        translate: -50% 0;
        box-sizing: border-box;
        width: max-content;
        max-width: min(36rem, calc(var(--stage-free) - 2 * var(--sp-4)));
        padding: var(--sp-2) var(--sp-2) var(--sp-2) var(--sp-4);
        border-radius: var(--r-lg);
        white-space: normal;
        pointer-events: auto;
        font-size: var(--fs-md);
      }
      /* Phones: across the top under the bar, the text above its buttons. */
      @media (max-width: 640px) {
        .notice {
          top: calc(var(--bar-height) + env(safe-area-inset-top));
          bottom: auto;
          left: var(--sp-4);
          right: var(--sp-4);
          translate: none;
          width: auto;
          max-width: none;
          flex-wrap: wrap;
          justify-content: flex-end;
          padding: var(--sp-3) var(--sp-3) var(--sp-2) var(--sp-4);
        }
        .notice > span {
          flex-basis: 100%;
        }
      }
      .notice .act {
        flex: none;
        font-weight: 600;
      }
      .notice .icon-btn {
        flex: none;
        margin-right: calc(-1 * var(--sp-2));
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

/** A message over the stage with one action (see `StageOverlay`). */
export interface StageNotice {
  readonly text: string;
  /** The button's label. */
  readonly action: string;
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
