import { LitElement, css, html, nothing } from 'lit';

/** One line of the diagnostics overlay. */
export interface DebugStat {
  readonly label: string;
  readonly value: string;
}

/**
 * Diagnostics overlay shown with `?debug`: engine, renderer backend, fps, step time and mesh size.
 * `main.ts` refreshes `stats` twice a second; the overlay only displays them. `failure` is why the
 * last engine that failed to start did, if any.
 */
export class DebugOverlay extends LitElement {
  static override properties = { stats: { attribute: false }, failure: { attribute: false } };

  declare stats: readonly DebugStat[];
  declare failure: string | null;

  constructor() {
    super();
    this.stats = [];
    this.failure = null;
  }

  override render() {
    return html`<dl>
        ${this.stats.map(
          (s) =>
            html`<dt>${s.label}</dt>
              <dd>${s.value}</dd>`,
        )}
      </dl>
      ${this.failure ? html`<p class="failure">${this.failure}</p>` : nothing}`;
  }

  static override styles = css`
    :host {
      position: fixed;
      top: var(--bar-height);
      left: 1rem;
      z-index: 10;
      padding: 0.5rem 0.7rem;
      border-radius: 8px;
      background: rgb(0 0 0 / 0.6);
      color: #d7f5d0;
      font:
        11px/1.45 ui-monospace,
        SFMono-Regular,
        Menlo,
        monospace;
      pointer-events: none;
    }
    dl {
      display: grid;
      grid-template-columns: auto auto;
      gap: 0 0.8rem;
      margin: 0;
    }
    dt {
      opacity: 0.6;
    }
    .failure {
      max-width: 36ch;
      margin: 0.4rem 0 0;
      color: #ffb4a8;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    dd {
      margin: 0;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `;
}

customElements.define('debug-overlay', DebugOverlay);

declare global {
  interface HTMLElementTagNameMap {
    'debug-overlay': DebugOverlay;
  }
}
