import { LitElement, css, html } from 'lit';
import { animate } from 'motion';
import { ChevronDown, Monitor, Moon, Pause, RotateCcw, RotateCw, Sun } from 'lucide';
import type { IconNode } from 'lucide';
import type { FabricId } from '../engines/types';
import { COLORS, FABRICS, type ColorId } from '../fabrics';
import { STYLES, type StyleId } from '../garments/styles';
import type { ThemePreference } from '../theme';
import type { ChipOption } from './chip-group';
import type { EngineOption } from './engine-picker';
import type { CreditsDialog } from './credits-dialog';
import { icon } from './icons';
import { duration, easeOut } from './motion';
import { sharedStyles } from './shared';
import './chip-group';
import './credits-dialog';
import './engine-picker';
import './swatch-picker';

export type { EngineOption } from './engine-picker';
/** A place to show the cloth (hanger, dress form) as the panel lists it. */
export type DisplayOption = ChipOption;

/** The theme button cycles through these, in order. */
const THEME_CYCLE: readonly ThemePreference[] = ['system', 'light', 'dark'];
const THEME_ICONS: Record<ThemePreference, IconNode> = { system: Monitor, light: Sun, dark: Moon };
const THEME_NAMES: Record<ThemePreference, string> = {
  system: 'system',
  light: 'light',
  dark: 'dark',
};

/** How far the panel slides in from the right when the page opens. */
const ENTER_OFFSET_PX = 24;

/**
 * The floating control panel: a header (title, fps, theme, collapse) over the engine switch,
 * display, style, fabric, color, reset, spin and credits. It only reports what the visitor picked;
 * `main.ts` decides what to do with it. Each part is its own component in this folder.
 *
 * Events (all `CustomEvent`, bubbling): `engine-change` (detail: engine id), `display-change`
 * (detail: display id), `style-change` (detail: StyleId), `fabric-change` (detail: FabricId),
 * `color-change` (detail: ColorId), `theme-change` (detail: ThemePreference), `reset-cloth`,
 * `spin-toggle`.
 *
 * No decorators: Vite 8's transformer leaves standard decorators untranspiled and browsers do not
 * run them yet, so reactive properties are declared with `static properties`.
 */
export class ClothPanel extends LitElement {
  static override properties = {
    engines: { attribute: false },
    engineId: { attribute: false },
    displays: { attribute: false },
    displayId: { attribute: false },
    spinning: { attribute: false },
    garmentStyle: { attribute: false },
    fabric: { attribute: false },
    color: { attribute: false },
    loading: { attribute: false },
    fps: { attribute: false },
    themePreference: { attribute: false },
    collapsed: { type: Boolean, reflect: true },
  };

  declare engines: readonly EngineOption[];
  declare engineId: string | null;
  declare displays: readonly DisplayOption[];
  declare displayId: string | null;
  declare spinning: boolean;
  /** Not `style`: that name is the element's CSS declaration. */
  declare garmentStyle: StyleId;
  declare fabric: FabricId;
  declare color: ColorId;
  declare loading: boolean;
  declare fps: number | null;
  declare themePreference: ThemePreference;
  /** Only the header shows; reflected so the CSS can fold the body away. */
  declare collapsed: boolean;

  constructor() {
    super();
    this.engines = [];
    this.engineId = null;
    this.displays = [];
    this.displayId = null;
    this.spinning = false;
    this.garmentStyle = STYLES[0].id;
    this.fabric = 'satin';
    this.color = COLORS[0].id;
    this.loading = false;
    this.fps = null;
    this.themePreference = 'system';
    this.collapsed = false;
  }

  protected override firstUpdated(): void {
    void animate(
      this,
      { opacity: [0, 1], x: [ENTER_OFFSET_PX, 0] },
      { duration: duration('slow'), ease: easeOut() },
    );
  }

  override render() {
    const nextTheme =
      THEME_CYCLE[(THEME_CYCLE.indexOf(this.themePreference) + 1) % THEME_CYCLE.length];
    return html`
      <header>
        <div class="title">
          <h1>Nightgown</h1>
          <span class="subtitle">live cloth simulation</span>
        </div>
        <span class="fps" aria-label="frames per second" ?hidden=${this.fps === null}
          >${this.fps ?? ''} fps</span
        >
        <button
          class="icon-btn"
          aria-label="Theme: ${THEME_NAMES[this.themePreference]}. Switch to ${
            THEME_NAMES[nextTheme]
          }"
          title="Theme: ${THEME_NAMES[this.themePreference]}"
          @click=${() => this.#emit('theme-change', nextTheme)}
        >
          ${icon(THEME_ICONS[this.themePreference])}
        </button>
        <button
          class="icon-btn collapse"
          aria-label=${this.collapsed ? 'Show controls' : 'Hide controls'}
          aria-expanded=${!this.collapsed}
          aria-controls="body"
          @click=${() => (this.collapsed = !this.collapsed)}
        >
          ${icon(ChevronDown)}
        </button>
      </header>
      <div class="body" id="body">
        <div class="inner" ?inert=${this.collapsed}>
          <div class="controls">${this.#renderControls()}</div>
        </div>
      </div>
      <credits-dialog .engines=${this.engines.map((e) => e.info)}></credits-dialog>
    `;
  }

  #renderControls() {
    const styles = STYLES.map((s) => ({ id: s.id, label: s.label }));
    const fabrics = FABRICS.map((f) => ({ id: f.id, label: f.name }));
    return html`
      <engine-picker
        .engines=${this.engines}
        .value=${this.engineId}
        ?loading=${this.loading}
        @pick=${(e: CustomEvent<string>) => this.#emit('engine-change', e.detail)}
      ></engine-picker>
      <chip-group
        label="Display"
        .options=${this.displays}
        .value=${this.displayId}
        ?disabled=${this.loading}
        @pick=${(e: CustomEvent<string>) => this.#emit('display-change', e.detail)}
      ></chip-group>
      <chip-group
        label="Style"
        .options=${styles}
        .value=${this.garmentStyle}
        @pick=${(e: CustomEvent<string>) => this.#emit('style-change', e.detail)}
      ></chip-group>
      <chip-group
        label="Fabric"
        .options=${fabrics}
        .value=${this.fabric}
        @pick=${(e: CustomEvent<string>) => this.#emit('fabric-change', e.detail)}
      ></chip-group>
      <swatch-picker
        label="Color"
        .colors=${COLORS}
        .value=${this.color}
        @pick=${(e: CustomEvent<ColorId>) => this.#emit('color-change', e.detail)}
      ></swatch-picker>
      <div class="actions">
        <button class="btn" @click=${() => this.#emit('reset-cloth', null)}>
          ${icon(RotateCcw)} Reset cloth
        </button>
        <button
          class="btn"
          aria-pressed=${this.spinning}
          @click=${() => this.#emit('spin-toggle', null)}
        >
          ${icon(this.spinning ? Pause : RotateCw)} ${this.spinning ? 'Stop spin' : 'Spin'}
        </button>
      </div>
      <footer>
        <span class="hint">Drag the cloth to pull it, drag around it to orbit.</span>
        <button
          class="link"
          @click=${() => this.renderRoot.querySelector<CreditsDialog>('credits-dialog')?.show()}
        >
          Credits and licenses
        </button>
      </footer>
    `;
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  static override styles = [
    sharedStyles,
    css`
      :host([hidden]) {
        display: none;
      }
      :host {
        position: fixed;
        top: var(--panel-inset);
        right: var(--panel-inset);
        display: flex;
        flex-direction: column;
        width: var(--panel-width);
        max-height: calc(100dvh - 2 * var(--panel-inset));
        box-sizing: border-box;
        border: 1px solid var(--line);
        border-radius: var(--r-lg);
        background: var(--surface);
        backdrop-filter: blur(var(--blur)) saturate(1.2);
        -webkit-backdrop-filter: blur(var(--blur)) saturate(1.2);
        box-shadow: var(--shadow);
        transition:
          background-color var(--duration-slow) var(--ease-out),
          border-color var(--duration-slow) var(--ease-out);
      }
      @media (max-width: 640px) {
        :host {
          top: auto;
          right: 0;
          bottom: 0;
          left: 0;
          width: auto;
          max-height: 60dvh;
          border-radius: var(--r-lg) var(--r-lg) 0 0;
          padding-bottom: env(safe-area-inset-bottom);
        }
      }
      header {
        display: flex;
        align-items: center;
        gap: var(--sp-1);
        padding: var(--sp-3) var(--sp-3) var(--sp-3) var(--sp-4);
      }
      .title {
        display: grid;
        flex: 1;
        min-width: 0;
      }
      h1 {
        margin: 0;
        font: 400 var(--fs-lg) / 1.15 var(--font-display);
        letter-spacing: 0.01em;
      }
      .subtitle {
        color: var(--text-faint);
        font-size: var(--fs-xs);
      }
      .fps {
        margin-right: var(--sp-1);
        padding: 0.1rem var(--sp-2);
        border-radius: var(--r-pill);
        background: var(--surface-sunken);
        color: var(--text-muted);
        font: var(--fs-xs) var(--font-mono);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .fps[hidden] {
        display: none;
      }
      .collapse .icon {
        transition: transform var(--duration-base) var(--ease-out);
      }
      :host([collapsed]) .collapse .icon {
        transform: rotate(-180deg);
      }
      /* Folds with a grid-row transition: 1fr to 0fr animates the content's own height. */
      .body {
        display: grid;
        grid-template-rows: 1fr;
        min-height: 0;
        transition:
          grid-template-rows var(--duration-slow) var(--ease-out),
          opacity var(--duration-base) var(--ease-out),
          visibility var(--duration-slow);
      }
      /* visibility flips only at the end of the fold, so the content stays visible while it folds. */
      :host([collapsed]) .body {
        grid-template-rows: 0fr;
        opacity: 0;
        visibility: hidden;
      }
      .inner {
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
      }
      .controls {
        display: grid;
        gap: var(--sp-4);
        padding: 0 var(--sp-4) var(--sp-4);
      }
      .actions {
        display: flex;
        gap: var(--sp-2);
      }
      footer {
        display: grid;
        justify-items: start;
        gap: var(--sp-2);
        padding-top: var(--sp-3);
        border-top: 1px solid var(--line);
      }
      .hint {
        color: var(--text-faint);
        font-size: var(--fs-xs);
      }
    `,
  ];
}

customElements.define('cloth-panel', ClothPanel);

declare global {
  interface HTMLElementTagNameMap {
    'cloth-panel': ClothPanel;
  }
}
