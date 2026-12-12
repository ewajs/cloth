import { html, nothing } from 'lit';
import { msg, updateWhenLocaleChanges } from '@lit/localize';
import { LIBRARIES, SOURCE_URL } from '../credits';
import type { EngineInfo } from '../engines/types';
import { nedoWeightsReason, weightsNote } from './labels';
import { ModalDialog } from './modal-dialog';

/**
 * Credits and licenses: every engine (code, weights, commercial use) and library, and the source.
 *
 * Properties: `engines`. Methods: `show()` (from `ModalDialog`).
 */
export class CreditsDialog extends ModalDialog {
  static override properties = { engines: { attribute: false } };

  declare engines: readonly EngineInfo[];

  constructor() {
    super();
    this.engines = [];
    updateWhenLocaleChanges(this);
  }

  protected override heading(): string {
    return msg('Credits and licenses');
  }

  protected override body() {
    return html`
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
    `;
  }
}

customElements.define('credits-dialog', CreditsDialog);

declare global {
  interface HTMLElementTagNameMap {
    'credits-dialog': CreditsDialog;
  }
}
