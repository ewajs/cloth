import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { animate } from 'motion';
import { duration, easeOut } from './motion';
import { sharedStyles } from './shared';

/** One choice in a chip group. */
export interface ChipOption {
  readonly id: string;
  readonly label: string;
  /** Why this one can't be picked now (shown under the row, as its description); unset if it can. */
  readonly unavailable?: string;
}

/**
 * A labelled row of chips where exactly one is picked (display, style, fabric). A pill slides
 * from the old pick to the new one; with reduced motion it jumps.
 *
 * Each chip is a toggle button (`aria-pressed`), so tests and screen readers find it by its label.
 *
 * Properties: `label`, `options`, `value` (picked id), `disabled` (`aria-disabled`: chips keep focus
 * and ignore presses).
 * Events: `pick` (`CustomEvent<string>`, the chosen id; not fired for the current one).
 */
export class ChipGroup extends LitElement {
  static override properties = {
    label: {},
    options: { attribute: false },
    value: { attribute: false },
    disabled: { type: Boolean },
  };

  declare label: string;
  declare options: readonly ChipOption[];
  declare value: string | null;
  declare disabled: boolean;

  /** Re-places the pill without animating when the layout changes (resize, panel expanded). */
  readonly #resize = new ResizeObserver(() => this.#placePill(false));
  #placed = false;

  constructor() {
    super();
    this.label = '';
    this.options = [];
    this.value = null;
    this.disabled = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#resize.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#resize.disconnect();
  }

  override render() {
    // Why some chips can't be picked, each reason once, in view under the row (a tooltip alone
    // reaches neither touch screens nor every screen reader).
    const reasons = [
      ...new Set(this.options.flatMap((o) => (o.unavailable ? [o.unavailable] : []))),
    ];
    return html`<div class="label" id="label">${this.label}</div>
      <div class="chips" role="group" aria-labelledby="label">
        <div class="pill" aria-hidden="true"></div>
        ${this.options.map(
          (o) =>
            html`<button
              class="chip"
              aria-pressed=${o.id === this.value}
              aria-disabled=${this.disabled || o.unavailable ? 'true' : nothing}
              aria-describedby=${o.unavailable ? `reason-${reasons.indexOf(o.unavailable)}` : nothing}
              @click=${() => {
                if (!o.unavailable) this.#pick(o.id);
              }}
            >
              ${o.label}
            </button>`,
        )}
      </div>
      ${reasons.map((r, i) => html`<p class="note reason" id="reason-${i}">${r}</p>`)}`;
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has('value') || changed.has('options')) {
      this.#placePill(this.#placed);
      this.#reveal();
    }
  }

  /** Brings the picked chip into view in a row that scrolls; does nothing in one that wraps. */
  #reveal(): void {
    const row = this.renderRoot.querySelector<HTMLElement>('.chips');
    const chip = this.renderRoot.querySelector<HTMLElement>('.chip[aria-pressed="true"]');
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  }

  #pick(id: string): void {
    // aria-disabled rather than disabled, so a focused chip keeps focus while the stage reloads.
    if (this.disabled || id === this.value) return;
    this.dispatchEvent(new CustomEvent('pick', { detail: id, bubbles: true, composed: true }));
  }

  #placePill(animated: boolean): void {
    const pill = this.renderRoot.querySelector<HTMLElement>('.pill');
    const chip = this.renderRoot.querySelector<HTMLElement>('.chip[aria-pressed="true"]');
    if (!pill) return;
    if (!chip || chip.offsetWidth === 0) {
      pill.style.opacity = '0';
      return;
    }
    const target = {
      x: chip.offsetLeft,
      y: chip.offsetTop,
      width: chip.offsetWidth,
      height: chip.offsetHeight,
      opacity: 1,
    };
    if (animated) {
      void animate(pill, target, { duration: duration('base'), ease: easeOut() });
    } else {
      pill.style.transform = `translate(${target.x}px, ${target.y}px)`;
      pill.style.width = `${target.width}px`;
      pill.style.height = `${target.height}px`;
      pill.style.opacity = '1';
      this.#placed = true;
    }
  }

  static override styles = [
    sharedStyles,
    css`
      :host {
        display: block;
      }
      .label {
        margin-bottom: var(--sp-2);
        color: var(--text-faint);
        font-size: var(--fs-xs);
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      .reason {
        margin: var(--sp-1) 0 0;
      }
      .chips {
        position: relative;
        display: flex;
        /* A host may ask for one row that scrolls sideways (the phone's compare bar). */
        flex-wrap: var(--chips-wrap, wrap);
        overflow-x: var(--chips-overflow, visible);
        scrollbar-width: none;
        gap: var(--sp-1);
      }
      .pill {
        position: absolute;
        top: 0;
        left: 0;
        border-radius: var(--r-pill);
        background: var(--ink);
        opacity: 0;
      }
      .chip {
        position: relative;
        flex: none;
        height: var(--control-h);
        padding: 0 var(--sp-3);
        border: none;
        border-radius: var(--r-pill);
        background: transparent;
        color: var(--text-muted);
        transition:
          color var(--duration-base) var(--ease-out),
          background-color var(--duration-fast) var(--ease-out),
          transform var(--duration-fast) var(--ease-out);
      }
      .chip:hover {
        background: var(--surface-hover);
        color: var(--text);
      }
      .chip:active:not([aria-disabled='true']) {
        transform: scale(var(--press-scale));
      }
      .chip[aria-pressed='true'] {
        background: transparent;
        color: var(--on-ink);
      }
      .chip[aria-disabled='true'] {
        cursor: progress;
        opacity: 0.55;
      }
    `,
  ];
}

customElements.define('chip-group', ChipGroup);

declare global {
  interface HTMLElementTagNameMap {
    'chip-group': ChipGroup;
  }
}
