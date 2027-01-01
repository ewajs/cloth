import { LitElement, css, html, type PropertyValues } from 'lit';
import { msg, updateWhenLocaleChanges } from '@lit/localize';
import {
  colorHex,
  isCustomColor,
  parseCustomColor,
  type ColorChoice,
  type FabricColor,
} from '../fabrics';
import { colorLabel } from './labels';
import { PHONE_MEDIA, bringIntoView, markMore, rowStyles, sharedStyles } from './shared';

/**
 * The color swatches, with the picked color's name next to the label. The last swatch is a color
 * wheel that opens the browser's color picker for any color; the garment follows while dragging.
 *
 * Properties: `label`, `colors`, `value` (a swatch id or a custom `#rrggbb`). With the `row`
 * attribute it is one swipeable line on phones (`rowStyles`), without the name: the label's column
 * has no room for it, and the panel's subtitle says it just above.
 * Events: `pick` (`CustomEvent<ColorChoice>`; not fired for the current one).
 */
export class SwatchPicker extends LitElement {
  static override properties = {
    label: {},
    colors: { attribute: false },
    value: { attribute: false },
  };

  declare label: string;
  declare colors: readonly FabricColor[];
  declare value: ColorChoice | null;

  constructor() {
    super();
    this.label = '';
    this.colors = [];
    this.value = null;
    updateWhenLocaleChanges(this);
  }

  override render() {
    const value = this.value;
    const custom = value !== null && isCustomColor(value) ? value : null;
    const picked =
      value === null ? '' : isCustomColor(value) ? value.toUpperCase() : colorLabel(value);
    return html`<div class="label" id="label">
        ${this.label}<span class="picked">${picked}</span>
      </div>
      <div
        class="line swatches"
        role="group"
        aria-labelledby="label"
        @scroll=${(e: Event) => markMore(e.currentTarget as HTMLElement)}
      >
        ${this.colors.map(
          (c) =>
            html`<button
              class="swatch"
              title=${colorLabel(c.id)}
              aria-label=${colorLabel(c.id)}
              aria-pressed=${c.id === this.value}
              style="--swatch: ${c.hex}"
              @click=${() => this.#pick(c.id)}
            ></button>`,
        )}
        <label
          class="swatch custom"
          title=${msg('Any color', { desc: 'Opens a color picker to choose any garment color' })}
          ?data-picked=${custom !== null}
          style=${custom ? `--swatch: ${custom}` : ''}
        >
          <input
            type="color"
            aria-label=${msg('Any color', {
              desc: 'Opens a color picker to choose any garment color',
            })}
            .value=${value ? colorHex(value) : '#000000'}
            @input=${this.#pickCustom}
          />
        </label>
      </div>`;
  }

  /** Follows the width, so the fading ends stay right. */
  readonly #resize = new ResizeObserver(() => this.#reveal(false));

  override connectedCallback(): void {
    super.connectedCallback();
    this.#resize.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize.disconnect();
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has('value') || changed.has('colors')) this.#reveal(true);
  }

  /** Brings the picked swatch into view in a row that scrolls. */
  #reveal(smooth: boolean): void {
    const row = this.renderRoot.querySelector<HTMLElement>('.swatches');
    if (!row) return;
    const picked = row.querySelector<HTMLElement>('[aria-pressed="true"], [data-picked]');
    if (picked) bringIntoView(row, picked, smooth);
    markMore(row);
  }

  #pickCustom = (e: Event): void => {
    const color = parseCustomColor((e.target as HTMLInputElement).value);
    if (color) this.#pick(color);
  };

  #pick(id: ColorChoice): void {
    if (id === this.value) return;
    this.dispatchEvent(new CustomEvent('pick', { detail: id, bubbles: true, composed: true }));
  }

  static override styles = [
    sharedStyles,
    rowStyles,
    css`
      .label {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
      }
      .picked {
        color: var(--text);
      }
      ${PHONE_MEDIA} {
        :host([row]) .picked {
          display: none;
        }
      }
      .swatches {
        gap: var(--sp-3);
      }
      .swatch {
        flex: none;
        width: var(--swatch-size);
        height: var(--swatch-size);
        padding: 0;
        border: none;
        border-radius: var(--r-pill);
        background: var(--swatch);
        /* Inner hairline keeps light swatches visible on a light panel; the ring marks the pick. */
        box-shadow:
          inset 0 0 0 1px var(--line-strong),
          0 0 0 0 var(--surface-solid),
          0 0 0 0 var(--ink);
        transition:
          box-shadow var(--duration-base) var(--ease-out),
          transform var(--duration-fast) var(--ease-out);
      }
      .swatch:hover {
        transform: scale(1.08);
      }
      .swatch:active {
        transform: scale(var(--press-scale));
      }
      .swatch[aria-pressed='true'] {
        box-shadow:
          inset 0 0 0 1px var(--line-strong),
          0 0 0 3px var(--surface-solid),
          0 0 0 4.5px var(--ink);
      }
      /* Any color: a color wheel; once picked, the color sits inside the wheel's rim. */
      .custom {
        position: relative;
        display: block;
        cursor: pointer;
        background: conic-gradient(
          from 90deg,
          #e35d5b,
          #e3b23c,
          #8fc45a,
          #4fb3c4,
          #6a6fd6,
          #c45ab3,
          #e35d5b
        );
      }
      .custom::after {
        content: '';
        position: absolute;
        inset: var(--custom-rim);
        border-radius: inherit;
        background: var(--swatch, transparent);
        box-shadow: inset 0 0 0 1px var(--line-strong);
        opacity: 0;
        transition: opacity var(--duration-base) var(--ease-out);
      }
      .custom[data-picked] {
        box-shadow:
          0 0 0 3px var(--surface-solid),
          0 0 0 4.5px var(--ink);
      }
      .custom[data-picked]::after {
        opacity: 1;
      }
      .custom:has(:focus-visible) {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      /* The real input covers the swatch, invisible, so a tap opens the native picker everywhere. */
      .custom input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        padding: 0;
        border: none;
        opacity: 0;
        cursor: pointer;
      }
    `,
  ];
}

customElements.define('swatch-picker', SwatchPicker);

declare global {
  interface HTMLElementTagNameMap {
    'swatch-picker': SwatchPicker;
  }
}
