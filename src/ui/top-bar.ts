import { LitElement, css, html, nothing } from 'lit';
import { msg, str, updateWhenLocaleChanges } from '@lit/localize';
import { animate } from 'motion';
import {
  Camera,
  Check,
  CircleDot,
  Code,
  Columns2,
  Info,
  Link,
  Menu,
  Scale,
  Share2,
  Video,
  X,
  type IconNode,
} from 'lucide';
import { LOCALES, type Locale } from '../i18n';
import type { CompareMode } from '../state';
import type { ThemePreference } from '../theme';
import type { EngineOption } from './engine-picker';
import type { ModalDialog } from './modal-dialog';
import { icon } from './icons';
import { duration, easeOut } from './motion';
import { isPhone, PHONE_MEDIA, sharedStyles } from './shared';
import { otherEngines } from './versus';
import './about-dialog';
import './chip-group';
import './credits-dialog';
import './engine-picker';

/** The demo's name: the same in every language. */
const DEMO_NAME = 'Cloth';

/** The theme choices, in the order the menu lists them. */
const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const themeLabel = (preference: ThemePreference): string =>
  ({
    system: msg('System', { desc: 'Theme option: follow the device' }),
    light: msg('Light', { desc: 'Theme option' }),
    dark: msg('Dark', { desc: 'Theme option' }),
  })[preference];

/** How the last copy went: `idle` until pressed, then `copied` or `failed` for a moment. */
export type LinkStatus = 'idle' | 'copied' | 'failed';

/**
 * Each language's name in that language itself, untranslated on purpose: a visitor who cannot read
 * the current language still recognizes their own.
 */
const LOCALE_NAMES: Record<Locale, string> = { en: 'English', 'es-AR': 'Español' };

/** How far a card drops as it opens. */
const ENTER_OFFSET_PX = -6;

/**
 * The bar over the stage: the demo's name at the left, and two cards behind buttons at the right:
 * **Share** (link, photo, clip, embed code) and **Menu** (engine with NeDO's license note, comparing
 * engines, language, theme, what this is, credits, frame rate). The cards are native popovers, so a
 * press outside or Escape closes them and focus goes back to their button. Only its buttons and
 * cards take the pointer: the rest of the bar lets the stage under it be dragged.
 *
 * The Share button says what a closed card would hide: a tick after a copy, and a red light with the
 * seconds left while a clip records.
 *
 * It only reports what the visitor picked; `main.ts` decides what to do with it. Events (all
 * `CustomEvent`, bubbling): `copy-link`, `save-photo`, `record-clip`, `copy-embed`, `engine-change`
 * (detail: engine id), `compare-toggle`, `versus-change` (detail: engine id, the one compared with),
 * `locale-change` (detail: Locale), `theme-change` (detail: ThemePreference).
 */
export class TopBar extends LitElement {
  static override properties = {
    engines: { attribute: false },
    engineId: { attribute: false },
    loading: { attribute: false },
    compare: { attribute: false },
    canCompare: { attribute: false },
    versusId: { attribute: false },
    linkStatus: { attribute: false },
    embedStatus: { attribute: false },
    canRecord: { attribute: false },
    recording: { attribute: false },
    fps: { attribute: false },
    themePreference: { attribute: false },
    locale: { attribute: false },
  };

  declare engines: readonly EngineOption[];
  declare engineId: string | null;
  declare loading: boolean;
  /** What two stages side by side compare, or `null` for one stage. */
  declare compare: CompareMode | null;
  /** Whether this browser runs more than one engine, so they can be compared. */
  declare canCompare: boolean;
  /** The engine on the right while comparing engines, or `null`. */
  declare versusId: string | null;
  /** Set briefly after Copy link, to confirm it (or say it failed). */
  declare linkStatus: LinkStatus;
  /** The same after Copy embed code. */
  declare embedStatus: LinkStatus;
  /** Whether this browser can record a video of the canvas. */
  declare canRecord: boolean;
  /** Seconds left while a clip records, `null` otherwise. */
  declare recording: number | null;
  declare fps: number | null;
  declare themePreference: ThemePreference;
  declare locale: Locale;

  constructor() {
    super();
    this.engines = [];
    this.engineId = null;
    this.loading = false;
    this.compare = null;
    this.canCompare = false;
    this.versusId = null;
    this.linkStatus = 'idle';
    this.embedStatus = 'idle';
    this.canRecord = false;
    this.recording = null;
    this.fps = null;
    this.themePreference = 'system';
    this.locale = 'en';
    updateWhenLocaleChanges(this);
  }

  override render() {
    return html`
      <h1>${DEMO_NAME}</h1>
      <div class="buttons">
        ${this.#shareButton()}
        <button
          class="icon-btn"
          popovertarget="menu"
          aria-label=${msg('Menu')}
          title=${msg('Menu: engine, language, theme')}
        >
          ${icon(Menu)}
        </button>
      </div>
      <div
        class="card"
        id="share"
        popover
        @beforetoggle=${this.#onBeforeToggle}
        @toggle=${this.#onToggle}
      >
        ${this.#renderShare()}
      </div>
      <div
        class="card"
        id="menu"
        popover
        @beforetoggle=${this.#onBeforeToggle}
        @toggle=${this.#onToggle}
      >
        ${this.#renderMenu()}
      </div>
      <span class="announce" aria-live="polite">${this.#announcement()}</span>
      <about-dialog></about-dialog>
      <credits-dialog .engines=${this.engines.map((e) => e.info)}></credits-dialog>
    `;
  }

  /** Opens the Share card; says how the last copy went and counts a clip down while it is closed. */
  #shareButton() {
    const { recording } = this;
    const last = [this.linkStatus, this.embedStatus];
    const symbol = last.includes('copied') ? Check : last.includes('failed') ? X : Share2;
    return html`<button
      class="icon-btn share"
      popovertarget="share"
      ?data-recording=${recording !== null}
      aria-label=${recording === null ? msg('Share') : msg(str`Share. Recording… ${recording} s`)}
      title=${msg('Share')}
    >
      ${
        recording === null
          ? icon(symbol)
          : html`<span class="rec">${icon(CircleDot)}</span>${msg(str`${recording} s`)}`
      }
    </button>`;
  }

  #renderShare() {
    const { recording } = this;
    return html`
      ${this.#item(statusIcon(this.linkStatus, Link), this.#linkName(), 'copy-link', {
        title: msg('Copy a link to exactly this setup'),
      })}
      ${this.#item(Camera, msg('Save photo'), 'save-photo', {
        title: msg('Download a picture of the garment'),
        closes: true,
      })}
      ${
        this.canRecord
          ? html`<button
              class="item"
              title=${msg('Download a short looping video of the garment, the camera turning around it')}
              aria-pressed=${recording !== null}
              aria-disabled=${this.loading ? 'true' : nothing}
              @click=${() => {
                if (this.loading) return;
                this.#emit('record-clip', null);
                this.#close('share');
              }}
            >
              ${
                recording === null
                  ? html`${icon(Video)}
                    ${msg('Record clip', { desc: 'Button: records a short video' })}`
                  : html`<span class="rec">${icon(CircleDot)}</span>
                      ${msg(str`Recording… ${recording} s`)}`
              }
            </button>`
          : nothing
      }
      ${this.#item(statusIcon(this.embedStatus, Code), this.#embedName(), 'copy-embed', {
        title: msg('Copy the code to put this garment on your own page'),
      })}
    `;
  }

  #item(symbol: IconNode, label: string, event: string, how: { title: string; closes?: boolean }) {
    return html`<button
      class="item"
      title=${how.title}
      @click=${() => {
        this.#emit(event, null);
        if (how.closes) this.#close('share');
      }}
    >
      ${icon(symbol)} ${label}
    </button>`;
  }

  /**
   * What configures the demo rather than the garment. The demo starts on the best engine this device
   * runs, so nobody has to come here to see it at its best.
   */
  #renderMenu() {
    const comparing = this.compare === 'engines';
    const others = otherEngines(this.engines, this.engineId);
    const busy = this.loading || this.recording !== null;
    return html`<div class="menu">
      <engine-picker
        .engines=${this.engines}
        .value=${this.engineId}
        ?loading=${this.loading}
        ?disabled=${this.recording !== null}
        @pick=${(e: CustomEvent<string>) => this.#emit('engine-change', e.detail)}
      ></engine-picker>
      <div>
        <button
          class="btn"
          aria-pressed=${comparing}
          aria-disabled=${!this.canCompare || busy ? 'true' : nothing}
          aria-describedby=${this.canCompare ? nothing : 'compare-note'}
          title=${
            this.canCompare
              ? msg('Two engines at once: the picked one on the left, another on the right')
              : nothing
          }
          @click=${() => {
            if (!this.canCompare || busy) return;
            this.#emit('compare-toggle', null);
            // On a phone the card covers both garments.
            if (!comparing && isPhone()) this.#close('menu');
          }}
        >
          ${icon(Columns2)} ${msg('Compare engines')}
        </button>
        ${
          this.canCompare
            ? nothing
            : html`<p class="note" id="compare-note">
                ${msg('Comparing needs two engines, and Veil and NeDO need WebGPU')}
              </p>`
        }
      </div>
      ${
        comparing && others.length > 1
          ? html`<chip-group
              label=${msg('Compare with')}
              .options=${others}
              .value=${this.versusId}
              ?disabled=${busy}
              @pick=${(e: CustomEvent<string>) => this.#emit('versus-change', e.detail)}
            ></chip-group>`
          : nothing
      }
      <chip-group
        label=${msg('Language')}
        .options=${LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }))}
        .value=${this.locale}
        @pick=${(e: CustomEvent<string>) => this.#emit('locale-change', e.detail)}
      ></chip-group>
      <chip-group
        label=${msg('Theme')}
        .options=${THEMES.map((id) => ({ id, label: themeLabel(id) }))}
        .value=${this.themePreference}
        @pick=${(e: CustomEvent<string>) => this.#emit('theme-change', e.detail)}
      ></chip-group>
      <footer>
        <button class="item" @click=${() => this.#showDialog('about-dialog')}>
          ${icon(Info)} ${msg('What am I looking at?')}
        </button>
        <button class="item" @click=${() => this.#showDialog('credits-dialog')}>
          ${icon(Scale)} ${msg('Credits and licenses')}
        </button>
        <p class="note">${msg('Drag the cloth to pull it, drag around it to orbit.')}</p>
        <p class="note fps" ?hidden=${this.fps === null}>
          ${msg(str`Running at ${this.fps ?? 0} frames per second`)}
        </p>
      </footer>
    </div>`;
  }

  /**
   * A card that closes with focus inside gives it back to its button (Chrome doesn't when the page
   * closes it), so a dialog opened from the menu gives it back there too.
   */
  #onBeforeToggle = (e: Event): void => {
    const card = e.currentTarget as HTMLElement;
    if ((e as ToggleEvent).newState !== 'closed') return;
    if (!card.contains((this.renderRoot as ShadowRoot).activeElement)) return;
    this.renderRoot.querySelector<HTMLElement>(`[popovertarget="${card.id}"]`)?.focus();
  };

  /** A card fades and drops in as it opens. */
  #onToggle = (e: Event): void => {
    if ((e as ToggleEvent).newState !== 'open') return;
    void animate(
      e.currentTarget as HTMLElement,
      { opacity: [0, 1], y: [ENTER_OFFSET_PX, 0] },
      { duration: duration('fast'), ease: easeOut() },
    );
  };

  #close(id: 'share' | 'menu'): void {
    this.renderRoot.querySelector<HTMLElement>(`#${id}`)?.hidePopover();
  }

  /** Closes the menu first: focus goes to its button, where the dialog gives it back. */
  #showDialog(tag: 'about-dialog' | 'credits-dialog'): void {
    this.#close('menu');
    this.renderRoot.querySelector<ModalDialog>(tag)?.show();
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  /** Copy link's words, which say how the last copy went. */
  #linkName(): string {
    if (this.linkStatus === 'copied') return msg('Link copied');
    if (this.linkStatus === 'failed') return msg("Couldn't copy the link");
    return msg('Copy link');
  }

  /** The same for the embed code. */
  #embedName(): string {
    if (this.embedStatus === 'copied') return msg('Embed code copied');
    if (this.embedStatus === 'failed') return msg("Couldn't copy the embed code");
    return msg('Copy embed code');
  }

  #announcement(): string {
    if (this.embedStatus !== 'idle') return this.#embedName();
    return this.linkStatus !== 'idle' ? this.#linkName() : '';
  }

  static override styles = [
    sharedStyles,
    css`
      :host([hidden]) {
        display: none;
      }
      :host {
        position: fixed;
        inset: 0 0 auto;
        display: flex;
        align-items: center;
        box-sizing: border-box;
        height: calc(var(--bar-height) + env(safe-area-inset-top));
        padding: env(safe-area-inset-top) var(--panel-inset) 0
          calc(var(--panel-inset) + var(--sp-1));
        pointer-events: none;
      }
      h1 {
        margin: 0;
        font: 400 var(--fs-brand) / 1.15 var(--font-display);
        letter-spacing: 0.01em;
      }
      .buttons {
        display: flex;
        gap: var(--sp-1);
        /* The icons, not their round press areas, line up with the panel's edge. */
        margin-right: calc((var(--icon-lg) - var(--touch-h)) / 2);
        margin-left: auto;
        pointer-events: auto;
      }
      .buttons .icon-btn {
        --icon-size: var(--icon-lg);
        width: var(--touch-h);
        height: var(--touch-h);
        color: var(--text);
      }
      .share[data-recording] {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--sp-2);
        width: auto;
        padding: 0 var(--sp-3);
        background: var(--surface-solid);
        font-variant-numeric: tabular-nums;
      }
      .card {
        inset: calc(var(--bar-height) + env(safe-area-inset-top) - var(--sp-2)) var(--panel-inset)
          auto auto;
        box-sizing: border-box;
        max-width: calc(100vw - 2 * var(--panel-inset));
        max-height: calc(
          100dvh - var(--bar-height) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - var(
              --sp-2
            )
        );
        margin: 0;
        padding: var(--sp-2);
        overflow-y: auto;
        overscroll-behavior: contain;
        border: 1px solid var(--line);
        border-radius: var(--r-lg);
        background: var(--surface-solid);
        color: var(--text);
        box-shadow: var(--shadow);
        pointer-events: auto;
      }
      .menu {
        display: grid;
        gap: var(--sp-4);
        width: min(20rem, calc(100vw - 2 * var(--panel-inset) - 2 * var(--sp-2) - 2px));
        box-sizing: border-box;
        padding: var(--sp-2);
      }
      .item {
        display: flex;
        align-items: center;
        gap: var(--sp-3);
        width: 100%;
        min-width: 13rem;
        height: var(--touch-h);
        padding: 0 var(--sp-3);
        border: none;
        border-radius: var(--r-md);
        background: transparent;
        text-align: left;
        white-space: nowrap;
        transition: background-color var(--duration-fast) var(--ease-out);
      }
      .item:hover {
        background: var(--surface-hover);
      }
      .item[aria-disabled='true'] {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .item .icon {
        color: var(--text-muted);
      }
      footer {
        padding-top: var(--sp-2);
        border-top: 1px solid var(--line);
      }
      footer .item {
        /* The words line up with the rows above; the press area reaches past them. */
        width: calc(100% + 2 * var(--sp-2));
        margin: 0 calc(-1 * var(--sp-2));
        padding: 0 var(--sp-2);
      }
      .fps {
        font-variant-numeric: tabular-nums;
      }
      .fps[hidden] {
        display: none;
      }
      /* Read out by screen readers only (how a copy went), without taking space. */
      .announce {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      /* The recording light: a soft red pulse (steady when motion is reduced). */
      .rec,
      .rec .icon {
        display: inline-flex;
        color: var(--rec);
      }
      .rec {
        animation: rec-pulse 1.2s ease-in-out infinite;
      }
      @keyframes rec-pulse {
        50% {
          opacity: 0.35;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .rec {
          animation: none;
        }
      }
      ${PHONE_MEDIA} {
        .item {
          font-size: 1rem;
        }
      }
    `,
  ];
}

/** `symbol`, or a tick or cross for a moment after a copy. */
function statusIcon(status: LinkStatus, symbol: IconNode): IconNode {
  return status === 'copied' ? Check : status === 'failed' ? X : symbol;
}

customElements.define('top-bar', TopBar);

declare global {
  interface HTMLElementTagNameMap {
    'top-bar': TopBar;
  }
}
