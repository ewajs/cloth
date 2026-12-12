import { LitElement, css, html } from 'lit';
import { updateWhenLocaleChanges } from '@lit/localize';
import type { ColorId, FabricColor } from '../fabrics';
import { colorLabel } from './labels';
import { sharedStyles } from './shared';

/**
 * The color swatches, with the picked color's name next to the label.
 *
 * Properties: `label`, `colors`, `value` (picked id).
 * Events: `pick` (`CustomEvent<ColorId>`; not fired for the current one).
 */
export class SwatchPicker extends LitElement {
  static override properties = {
    label: {},
    colors: { attribute: false },
    value: { attribute: false },
  };

  declare label: string;
  declare colors: readonly FabricColor[];
  declare value: ColorId | null;

  constructor() {
    super();
    this.label = '';
    this.colors = [];
    this.value = null;
    updateWhenLocaleChanges(this);
  }

  override render() {
    const picked = this.colors.find((c) => c.id === this.value);
    return html`<div class="label" id="label">
        ${this.label}<span class="picked">${picked ? colorLabel(picked.id) : ''}</span>
      </div>
      <div class="swatches" role="group" aria-labelledby="label">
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
      </div>`;
  }

  #pick(id: ColorId): void {
    if (id === this.value) return;
    this.dispatchEvent(new CustomEvent('pick', { detail: id, bubbles: true, composed: true }));
  }

  static override styles = [
    sharedStyles,
    css`
      :host {
        display: block;
      }
      .label {
        display: flex;
        justify-content: space-between;
        margin-bottom: var(--sp-2);
        color: var(--text-faint);
        font-size: var(--fs-xs);
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .picked {
        color: var(--text-muted);
        font-weight: 400;
        letter-spacing: 0;
        text-transform: none;
      }
      .swatches {
        display: flex;
        gap: var(--sp-2);
      }
      .swatch {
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
    `,
  ];
}

customElements.define('swatch-picker', SwatchPicker);

declare global {
  interface HTMLElementTagNameMap {
    'swatch-picker': SwatchPicker;
  }
}
