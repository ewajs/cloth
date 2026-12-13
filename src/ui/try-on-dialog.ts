import { css, html, nothing, type CSSResultGroup } from 'lit';
import { msg, str, updateWhenLocaleChanges } from '@lit/localize';
import {
  BODY_LIMITS,
  SIZE_S_BODY,
  clampBody,
  recommendSize,
  type Body,
  type SizingRule,
} from '../garments/body';
import { sizeById } from '../garments/sizes';
import { ModalDialog } from './modal-dialog';

/**
 * Try it on: the visitor enters bust, waist and hips, sees the size that fits, and the dress form
 * takes their shape (see `garments/body.ts`). Opens filled with the measurements in use, or size
 * S's.
 *
 * Properties: `measurements` (the body in use, or `null`).
 * Events: `body-change` (`CustomEvent<Body | null>`: the measurements to try on, or `null` to go
 * back to the standard form).
 * Methods: `show()` (from `ModalDialog`).
 */
export class TryOnDialog extends ModalDialog {
  static override properties = {
    measurements: { attribute: false },
    draft: { state: true },
    sizing: { attribute: false },
  };

  declare measurements: Body | null;
  /** How the garment on stage is sized (see `SizingRule`): the size recommended follows it. */
  declare sizing: SizingRule;
  /** What the inputs say now; applied only on "Try it on". */
  declare draft: Body;

  constructor() {
    super();
    this.measurements = null;
    this.draft = SIZE_S_BODY;
    this.sizing = 'top';
    updateWhenLocaleChanges(this);
  }

  override show(): void {
    this.draft = this.measurements ?? SIZE_S_BODY;
    super.show();
  }

  protected override heading(): string {
    return msg('Try it on');
  }

  protected override body() {
    const size = sizeById(recommendSize(clampBody(this.draft), this.sizing)).label;
    return html`
      <p class="lead">
        ${msg(
          'Enter your measurements and the dress form takes your shape. The garment stays in the size you pick, so you can see how it falls on you.',
        )}
      </p>
      <form
        @submit=${(e: SubmitEvent) => {
          e.preventDefault();
          this.#apply(clampBody(this.draft));
        }}
      >
        <div class="fields">
          ${this.#field('bust', msg('Bust'), msg('fullest point'))}
          ${this.#field('waist', msg('Waist'), msg('narrowest point'))}
          ${this.#field('hips', msg('Hips'), msg('widest point'))}
        </div>
        <p class="fit" aria-live="polite">${msg(str`Your size: ${size}`)}</p>
        <div class="buttons">
          ${
            this.measurements
              ? html`<button type="button" class="btn" @click=${() => this.#apply(null)}>
                  ${msg('Use the standard form')}
                </button>`
              : nothing
          }
          <button type="submit" class="btn primary">${msg('Try it on')}</button>
        </div>
      </form>
    `;
  }

  #field(key: keyof Body, label: string, hint: string) {
    const [min, max] = BODY_LIMITS[key];
    return html`<label class="field">
      <span class="name">${label}</span>
      <span class="input">
        <input
          type="number"
          inputmode="numeric"
          min=${min}
          max=${max}
          step="1"
          required
          .value=${String(this.draft[key])}
          @input=${(e: Event) => {
            const value = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(value) && value > 0) this.draft = { ...this.draft, [key]: value };
          }}
        />
        <span class="unit">cm</span>
      </span>
      <span class="hint">${hint}</span>
    </label>`;
  }

  #apply(body: Body | null): void {
    this.dispatchEvent(
      new CustomEvent('body-change', { detail: body, bubbles: true, composed: true }),
    );
    void this.close();
  }

  static override styles: CSSResultGroup = [
    ModalDialog.styles,
    css`
      .lead {
        color: var(--text-muted);
      }
      .fields {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: var(--sp-3);
        margin-top: var(--sp-3);
      }
      .field {
        display: grid;
        align-content: start;
        gap: var(--sp-1);
      }
      .name {
        font-weight: 600;
      }
      .input {
        display: flex;
        align-items: center;
        gap: var(--sp-1);
      }
      input {
        width: 100%;
        min-width: 0;
        height: var(--control-h);
        padding: 0 var(--sp-2);
        border: 1px solid var(--line-strong);
        border-radius: var(--r-md);
        background: var(--surface-sunken);
        color: var(--text);
        font: inherit;
        font-variant-numeric: tabular-nums;
      }
      input:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 1px;
      }
      input:invalid {
        border-color: var(--warn);
      }
      .unit,
      .hint {
        color: var(--text-faint);
        font-size: var(--fs-xs);
      }
      .fit {
        margin-top: var(--sp-4);
        font: 400 var(--fs-lg) var(--font-display);
      }
      .buttons {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--sp-2);
        margin-top: var(--sp-3);
      }
      .primary {
        background: var(--ink);
        border-color: var(--ink);
        color: var(--on-ink);
      }
      @media (max-width: 420px) {
        .fields {
          grid-template-columns: 1fr;
        }
      }
    `,
  ];
}

customElements.define('try-on-dialog', TryOnDialog);

declare global {
  interface HTMLElementTagNameMap {
    'try-on-dialog': TryOnDialog;
  }
}
