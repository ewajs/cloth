import { LitElement, css, html, type CSSResultGroup, type TemplateResult } from 'lit';
import { msg } from '@lit/localize';
import { animate } from 'motion';
import { X } from 'lucide';
import { icon } from './icons';
import { duration, easeOut } from './motion';
import { sharedStyles } from './shared';

/** How far a dialog rises and grows as it opens. */
const ENTER_OFFSET_PX = 12;
const ENTER_SCALE = 0.97;

/**
 * Base for the panel's modal dialogs (credits, about): a `<dialog>` with a heading and a close
 * button that fades and rises in, and drops back out on close (Escape, the close button or a click
 * on the backdrop). Subclasses provide `heading()` and `body()`, and add their own styles after
 * `ModalDialog.styles`.
 *
 * Methods: `show()`; subclasses can also `close()`.
 */
export abstract class ModalDialog extends LitElement {
  /** The dialog's title, in the current locale. */
  protected abstract heading(): string;
  /** The dialog's content under the title. */
  protected abstract body(): TemplateResult;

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

  /** Closes the dialog with its exit animation. */
  protected async close(): Promise<void> {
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
        void this.close();
      }}
      @click=${(e: MouseEvent) => {
        if (e.target === e.currentTarget) void this.close();
      }}
    >
      <div class="content">
        <header>
          <h2 id="title">${this.heading()}</h2>
          <button class="icon-btn" aria-label=${msg('Close')} @click=${() => void this.close()}>
            ${icon(X)}
          </button>
        </header>
        ${this.body()}
      </div>
    </dialog>`;
  }

  static override styles: CSSResultGroup = [
    sharedStyles,
    css`
      dialog {
        max-width: min(32rem, calc(100vw - 2rem));
        max-height: calc(100dvh - 2rem);
        padding: 0;
        /* The top bar lets the pointer through to the stage; its dialogs don't. */
        pointer-events: auto;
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
        gap: var(--sp-3);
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
