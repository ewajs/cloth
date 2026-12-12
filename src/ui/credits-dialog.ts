import { LitElement, css, html, nothing } from 'lit';
import { msg, updateWhenLocaleChanges } from '@lit/localize';
import { animate } from 'motion';
import { X } from 'lucide';
import { LIBRARIES, SOURCE_URL } from '../credits';
import type { EngineInfo } from '../engines/types';
import { icon } from './icons';
import { nedoWeightsReason, weightsNote } from './labels';
import { duration, easeOut } from './motion';
import { sharedStyles } from './shared';

/** How far the dialog rises and grows as it opens. */
const ENTER_OFFSET_PX = 12;
const ENTER_SCALE = 0.97;

/**
 * Credits and licenses: every engine (code, weights, commercial use) and library, and the source.
 * A modal `<dialog>` that fades and rises in, and back out on close (Escape, the close button or a
 * click on the backdrop).
 *
 * Properties: `engines`. Methods: `show()`.
 */
export class CreditsDialog extends LitElement {
  static override properties = { engines: { attribute: false } };

  declare engines: readonly EngineInfo[];

  constructor() {
    super();
    this.engines = [];
    updateWhenLocaleChanges(this);
  }

  /** Opens the dialog. */
  show(): void {
    const dialog = this.#dialog;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    void animate(
      dialog,
      { opacity: [0, 1], y: [ENTER_OFFSET_PX, 0], scale: [ENTER_SCALE, 1] },
      { duration: duration('base'), ease: easeOut() },
    );
  }

  async #close(): Promise<void> {
    const dialog = this.#dialog;
    if (!dialog?.open) return;
    await animate(
      dialog,
      { opacity: 0, y: ENTER_OFFSET_PX / 2 },
      { duration: duration('fast'), ease: easeOut() },
    );
    dialog.close();
  }

  get #dialog(): HTMLDialogElement | null {
    return this.renderRoot.querySelector('dialog');
  }

  override render() {
    return html`<dialog
      aria-labelledby="title"
      @cancel=${(e: Event) => {
        e.preventDefault();
        void this.#close();
      }}
      @click=${(e: MouseEvent) => {
        if (e.target === e.currentTarget) void this.#close();
      }}
    >
      <div class="content">
        <header>
          <h2 id="title">${msg('Credits and licenses')}</h2>
          <button class="icon-btn" aria-label=${msg('Close')} @click=${() => void this.#close()}>
            ${icon(X)}
          </button>
        </header>
        <p>${msg('A free, non-commercial demo of real-time cloth simulation in the browser.')}</p>
        <h3>${msg('Cloth engines')}</h3>
        <ul>
          ${this.engines.map(
            (info) =>
              html`<li>
                <a href=${info.homepage} target="_blank" rel="noopener">${info.name}</a>:
                ${msg('code')} ${info.license.code}. ${weightsNote(info) ?? nothing}
                ${msg('Commercial use:')} ${info.license.commercialUse ? msg('yes') : msg('no')}.
              </li>`,
          )}
        </ul>
        ${
          this.engines.some((info) => info.id === 'nedo')
            ? html`<p class="note">${nedoWeightsReason()}</p>`
            : nothing
        }
        <h3>${msg('Libraries')}</h3>
        <ul>
          ${LIBRARIES.map(
            (l) =>
              html`<li>
                <a href=${l.homepage} target="_blank" rel="noopener">${l.name}</a>: ${l.license}.
              </li>`,
          )}
        </ul>
        <p>
          <a href=${SOURCE_URL} target="_blank" rel="noopener">${msg('Source code')}</a>
          (Apache-2.0).
        </p>
      </div>
    </dialog>`;
  }

  static override styles = [
    sharedStyles,
    css`
      dialog {
        max-width: min(32rem, calc(100vw - 2rem));
        max-height: calc(100dvh - 2rem);
        padding: 0;
        border: 1px solid var(--line);
        border-radius: var(--r-lg);
        background: var(--surface-solid);
        color: var(--text);
        box-shadow: var(--shadow);
      }
      dialog::backdrop {
        background: var(--scrim);
        backdrop-filter: blur(4px);
      }
      .content {
        padding: var(--sp-4) var(--sp-5) var(--sp-5);
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-right: calc(-1 * var(--sp-2));
      }
      h2 {
        margin: 0;
        font: 400 var(--fs-lg) var(--font-display);
      }
      h3 {
        margin: var(--sp-4) 0 var(--sp-1);
        color: var(--text-faint);
        font-size: var(--fs-xs);
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      p {
        margin: var(--sp-2) 0;
      }
      ul {
        margin: 0;
        padding-left: 1.1rem;
      }
      li + li {
        margin-top: var(--sp-1);
      }
      a {
        color: var(--accent);
      }
    `,
  ];
}

customElements.define('credits-dialog', CreditsDialog);

declare global {
  interface HTMLElementTagNameMap {
    'credits-dialog': CreditsDialog;
  }
}
