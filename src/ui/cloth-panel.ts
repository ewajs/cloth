import { LitElement, css, html, nothing } from 'lit';
import type { EngineInfo, FabricId } from '../engines/types';
import { COLORS, FABRICS, type ColorId } from '../fabrics';
import { LIBRARIES, NEDO_WEIGHTS_NOTE, SOURCE_URL } from '../credits';
import { STYLES, type StyleId } from '../garments/styles';

export interface DisplayOption {
  readonly id: string;
  readonly label: string;
}

export interface EngineOption {
  readonly info: EngineInfo;
  readonly supported: boolean;
}

/** How to get each browser feature an engine may require. */
const REQUIREMENT_HELP: Record<NonNullable<EngineInfo['requires']>, string> = {
  webgpu:
    'Needs WebGPU. Try a recent Chrome or Edge on a computer, Chrome on Android, or Safari 26+ on ' +
    'iPhone, iPad or Mac. If you opened this link inside Instagram or another app, open it in your browser.',
};

/**
 * The control panel: engine switch (with each engine's license note), display, style, fabric, color,
 * reset, spin, and a credits dialog with every engine's and library's license.
 * It only reports what the user picked through events; `main.ts` decides what to do with them.
 *
 * Events (all `CustomEvent`, bubbling): `engine-change` (detail: engine id), `display-change`
 * (detail: display id), `style-change` (detail: StyleId), `fabric-change` (detail: FabricId),
 * `color-change` (detail: ColorId), `reset-cloth`, `spin-toggle`.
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
    collapsed: { state: true },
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
    this.collapsed = false;
  }

  override render() {
    return html`
      <header>
        <h1>Nightgown, live</h1>
        <span class="fps" aria-label="frames per second"
          >${this.fps === null ? '' : `${this.fps} fps`}</span
        >
        <button
          class="toggle"
          aria-expanded=${!this.collapsed}
          @click=${() => (this.collapsed = !this.collapsed)}
        >
          ${this.collapsed ? 'Show controls' : 'Hide'}
        </button>
      </header>
      ${this.collapsed ? nothing : this.renderControls()}
    `;
  }

  private renderControls() {
    return html`
      <fieldset>
        <legend>Engine</legend>
        ${this.engines.map((e) => this.renderEngine(e))}
        ${
          this.engines.every((e) => !e.supported)
            ? html`<p class="note warn">No cloth engine runs in this browser yet.</p>`
            : nothing
        }
      </fieldset>

      <fieldset>
        <legend>Display</legend>
        <div class="chips">
          ${this.displays.map(
            (d) =>
              html`<button
                class="chip"
                aria-pressed=${d.id === this.displayId}
                ?disabled=${this.loading}
                @click=${() => this.emit('display-change', d.id)}
              >
                ${d.label}
              </button>`,
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend>Style</legend>
        <div class="chips">
          ${STYLES.map(
            (st) =>
              html`<button
                class="chip"
                aria-pressed=${st.id === this.garmentStyle}
                @click=${() => this.emit('style-change', st.id)}
              >
                ${st.label}
              </button>`,
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend>Fabric</legend>
        <div class="chips">
          ${FABRICS.map(
            (f) =>
              html`<button
                class="chip"
                aria-pressed=${f.id === this.fabric}
                @click=${() => this.emit('fabric-change', f.id)}
              >
                ${f.name}
              </button>`,
          )}
        </div>
      </fieldset>

      <fieldset>
        <legend>Color</legend>
        <div class="swatches">
          ${COLORS.map(
            (c) =>
              html`<button
                class="swatch"
                title=${c.name}
                aria-label=${c.name}
                aria-pressed=${c.id === this.color}
                style="--swatch: ${c.hex}"
                @click=${() => this.emit('color-change', c.id)}
              ></button>`,
          )}
        </div>
      </fieldset>

      <div class="actions">
        <div class="buttons">
          <button @click=${() => this.emit('reset-cloth', null)}>Reset cloth</button>
          <button aria-pressed=${this.spinning} @click=${() => this.emit('spin-toggle', null)}>
            ${this.spinning ? 'Stop spin' : 'Spin'}
          </button>
        </div>
        <span class="hint">Drag the cloth to pull it, drag around it to orbit.</span>
        <button class="link" @click=${() => this.renderRoot.querySelector('dialog')?.showModal()}>
          Credits and licenses
        </button>
      </div>
      ${this.renderCredits()}
    `;
  }

  private renderCredits() {
    const close = (e: Event) => (e.target as HTMLElement).closest('dialog')?.close();
    return html`<dialog aria-labelledby="credits-title">
      <h2 id="credits-title">Credits and licenses</h2>
      <p>A free, non-commercial demo of real-time cloth simulation in the browser.</p>
      <h3>Cloth engines</h3>
      <ul>
        ${this.engines.map(
          ({ info }) =>
            html`<li>
              <a href=${info.homepage} target="_blank" rel="noopener">${info.name}</a>: code
              ${info.license.code}${info.license.weights ? html`; ${info.license.weights.toLowerCase()}` : nothing}.
              Commercial use: ${info.license.commercialUse ? 'yes' : 'no'}.
            </li>`,
        )}
      </ul>
      ${this.engines.some(({ info }) => info.id === 'nedo') ? html`<p class="note">${NEDO_WEIGHTS_NOTE}</p>` : nothing}
      <h3>Libraries</h3>
      <ul>
        ${LIBRARIES.map(
          (l) =>
            html`<li>
              <a href=${l.homepage} target="_blank" rel="noopener">${l.name}</a>: ${l.license}.
            </li>`,
        )}
      </ul>
      <p><a href=${SOURCE_URL} target="_blank" rel="noopener">Source code</a> (Apache-2.0).</p>
      <button @click=${close}>Close</button>
    </dialog>`;
  }

  private renderEngine({ info, supported }: EngineOption) {
    const selected = info.id === this.engineId;
    return html`
      <label class="engine" ?data-disabled=${!supported}>
        <input
          type="radio"
          name="engine"
          .checked=${selected}
          ?disabled=${!supported || this.loading}
          @change=${() => this.emit('engine-change', info.id)}
        />
        <span class="name">${info.name}</span>
        <span class="meta"
          >${info.backend === 'webgpu' ? 'GPU' : 'CPU'}${
            info.capabilities.selfCollision ? '' : ' · no self-collision'
          }${selected && this.loading ? ' · loading…' : ''}</span
        >
      </label>
      ${
        !supported && info.requires
          ? html`<p class="note warn">
              Not supported in this browser. ${REQUIREMENT_HELP[info.requires]}
            </p>`
          : nothing
      }
      ${info.license.weights ? html`<p class="note">${info.license.weights}.</p>` : nothing}
    `;
  }

  private emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  static override styles = css`
    :host([hidden]) {
      display: none;
    }
    :host {
      position: fixed;
      top: 1rem;
      right: 1rem;
      width: 17rem;
      max-height: calc(100vh - 2rem);
      overflow-y: auto;
      box-sizing: border-box;
      padding: 0.9rem 1rem;
      border-radius: 14px;
      background: rgb(20 20 24 / 0.82);
      backdrop-filter: blur(10px);
      border: 1px solid rgb(255 255 255 / 0.08);
      font-size: 0.85rem;
      color: #e9e6e1;
    }
    @media (max-width: 640px) {
      :host {
        top: auto;
        right: 0;
        bottom: 0;
        left: 0;
        width: auto;
        max-height: 55vh;
        border-radius: 16px 16px 0 0;
        padding-bottom: calc(0.9rem + env(safe-area-inset-bottom));
      }
    }
    header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    h1 {
      flex: 1;
      margin: 0;
      font-size: 0.95rem;
      font-weight: 600;
    }
    .fps {
      opacity: 0.55;
      font-variant-numeric: tabular-nums;
    }
    fieldset {
      border: 0;
      margin: 0.9rem 0 0;
      padding: 0;
    }
    legend {
      padding: 0;
      margin-bottom: 0.4rem;
      font-size: 0.72rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      opacity: 0.6;
    }
    .engine {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.25rem 0;
      cursor: pointer;
    }
    .engine[data-disabled] {
      opacity: 0.5;
      cursor: default;
    }
    .engine .name {
      flex: 1;
    }
    .meta {
      opacity: 0.55;
      font-size: 0.75rem;
    }
    .note {
      margin: 0.1rem 0 0.5rem 1.6rem;
      font-size: 0.72rem;
      line-height: 1.35;
      opacity: 0.6;
    }
    .note.warn {
      opacity: 0.85;
      color: #f0c9a0;
    }
    button {
      font: inherit;
      color: inherit;
      background: rgb(255 255 255 / 0.07);
      border: 1px solid rgb(255 255 255 / 0.12);
      border-radius: 999px;
      padding: 0.3rem 0.8rem;
      cursor: pointer;
    }
    button:hover {
      background: rgb(255 255 255 / 0.13);
    }
    .toggle {
      padding: 0.15rem 0.6rem;
      font-size: 0.75rem;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .chip[aria-pressed='true'] {
      background: #e9e6e1;
      color: #141418;
    }
    .swatches {
      display: flex;
      gap: 0.5rem;
    }
    .swatch {
      width: 1.6rem;
      height: 1.6rem;
      padding: 0;
      background: var(--swatch);
      border: 2px solid rgb(255 255 255 / 0.15);
    }
    .swatch[aria-pressed='true'] {
      border-color: #e9e6e1;
    }
    .actions {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.4rem;
      margin-top: 1rem;
    }
    button.link {
      background: none;
      border: none;
      padding: 0;
      color: inherit;
      opacity: 0.7;
      text-decoration: underline;
      font-size: 0.72rem;
      cursor: pointer;
    }
    dialog {
      max-width: min(32rem, 90vw);
      border: none;
      border-radius: 12px;
      padding: 1.2rem 1.4rem;
      background: #1b1b20;
      color: #eee;
      font-size: 0.85rem;
      line-height: 1.45;
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.55);
    }
    dialog h2 {
      margin: 0 0 0.6rem;
      font-size: 1.05rem;
    }
    dialog h3 {
      margin: 1rem 0 0.3rem;
      font-size: 0.9rem;
    }
    dialog ul {
      margin: 0;
      padding-left: 1.1rem;
    }
    dialog a {
      color: #f0c9c2;
    }
    .buttons {
      display: flex;
      gap: 0.4rem;
    }
    .chip:disabled {
      opacity: 0.5;
      cursor: progress;
    }
    .hint {
      font-size: 0.72rem;
      opacity: 0.55;
    }
  `;
}

customElements.define('cloth-panel', ClothPanel);

declare global {
  interface HTMLElementTagNameMap {
    'cloth-panel': ClothPanel;
  }
}
