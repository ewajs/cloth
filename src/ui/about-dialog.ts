import { css, html, type CSSResultGroup } from 'lit';
import { msg, updateWhenLocaleChanges } from '@lit/localize';
import { ModalDialog } from './modal-dialog';

/**
 * "What am I looking at?": what the demo is, how the two engines differ, and what to try. Plain
 * language for a visitor who has never heard of a cloth solver.
 *
 * Methods: `show()` (from `ModalDialog`).
 */
export class AboutDialog extends ModalDialog {
  constructor() {
    super();
    updateWhenLocaleChanges(this);
  }

  protected override heading(): string {
    return msg('What am I looking at?');
  }

  protected override body() {
    return html`
      <p class="lead">
        ${msg(
          'A garment simulated as real cloth, live in your browser. It is not a video or a canned animation: every fold is computed many times a second, on your device.',
        )}
      </p>
      <h3>${msg('Three engines, one garment')}</h3>
      <dl>
        <dt>Veil</dt>
        <dd>
          ${msg(
            'Our own cloth solver (XPBD, open source under MIT): the fabric is particles held by constraints that are solved many times a frame on your graphics card (WebGPU). It folds, sways in moving air and keeps layers from passing through each other. It is the default wherever WebGPU runs.',
          )}
        </dd>
        <dt>NeDO</dt>
        <dd>
          ${msg(
            'A learned solver: a neural network trained on cloth simulations predicts how the fabric moves. It runs on your graphics card (WebGPU) and keeps the front and back of the garment from passing through each other.',
          )}
        </dd>
        <dt>Jolt</dt>
        <dd>
          ${msg(
            'A game physics engine: it treats the garment as a soft body of particles and constraints, solved on your processor (WebAssembly). It is quick and runs everywhere; a pass of our own keeps the cloth from passing through itself.',
          )}
        </dd>
      </dl>
      <h3>${msg('Try this')}</h3>
      <ul>
        <li>${msg('Drag the garment to pull it, and let go to watch it settle.')}</li>
        <li>${msg('Open Motion and make the form walk, or let the wind blow.')}</li>
        <li>
          ${msg('Compare two engines side by side, then turn on the wind and watch them differ.')}
        </li>
        <li>
          ${msg('Put chiffon or lace on the dress form, try it in another size, and spin around it.')}
        </li>
        <li>
          ${msg('Try it on: enter your measurements, see your size on a dress form with your shape, turn on the fit map and compare it with the next size.')}
        </li>
        <li>
          ${msg('Switch garments and fabrics: satin, chiffon, lace, velvet and jersey each fall and move differently.')}
        </li>
        <li>
          ${msg('Try a print (dots, stripes, gingham, floral or leopard) in any color from the color wheel.')}
        </li>
        <li>
          ${msg(
            'Record a looping clip as the camera turns around the garment, save a photo, or copy a link to exactly what you are looking at.',
          )}
        </li>
      </ul>
      <p class="note">
        ${msg('A free, non-commercial demo. Each engine’s license is in Credits and licenses.')}
      </p>
    `;
  }

  static override styles: CSSResultGroup = [
    ModalDialog.styles,
    css`
      .lead {
        font-size: var(--fs-md);
      }
      dl {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: var(--sp-2) var(--sp-3);
        margin: var(--sp-2) 0 0;
      }
      dt {
        font-weight: 600;
      }
      dd {
        margin: 0;
      }
    `,
  ];
}

customElements.define('about-dialog', AboutDialog);

declare global {
  interface HTMLElementTagNameMap {
    'about-dialog': AboutDialog;
  }
}
