import { LitElement, css, html, nothing } from 'lit';
import type { EngineInfo } from '../engines/types';
import { sharedStyles } from './shared';

/** An engine as the picker shows it. */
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
 * The cloth engine switch: one card per engine (a radio button), with where it runs, whether the
 * cloth collides with itself, its license note (NeDO's weights are non-commercial: shown plainly,
 * as agreed) and, if this browser cannot run it, how to get one that can.
 *
 * Properties: `engines`, `value` (active engine id), `loading` (disables switching).
 * Events: `pick` (`CustomEvent<string>`, the chosen engine id).
 */
export class EnginePicker extends LitElement {
  static override properties = {
    engines: { attribute: false },
    value: { attribute: false },
    loading: { type: Boolean },
  };

  declare engines: readonly EngineOption[];
  declare value: string | null;
  declare loading: boolean;

  constructor() {
    super();
    this.engines = [];
    this.value = null;
    this.loading = false;
  }

  override render() {
    return html`<div class="label" id="label">Engine</div>
      <div class="cards" role="radiogroup" aria-labelledby="label">
        ${this.engines.map((e) => this.#renderEngine(e))}
      </div>
      ${
        this.engines.length > 0 && this.engines.every((e) => !e.supported)
          ? html`<p class="note warn">No cloth engine runs in this browser yet.</p>`
          : nothing
      }`;
  }

  #renderEngine({ info, supported }: EngineOption) {
    const selected = info.id === this.value;
    const meta = [
      info.backend === 'webgpu' ? 'GPU' : 'CPU',
      info.capabilities.selfCollision ? 'self-collision' : 'no self-collision',
    ];
    if (selected && this.loading) meta.push('loading…');
    return html`<label class="card" ?data-selected=${selected} ?data-disabled=${!supported}>
      <input
        type="radio"
        name="engine"
        .checked=${selected}
        ?disabled=${!supported || this.loading}
        @change=${() => this.#pick(info.id)}
      />
      <span class="text">
        <span class="name">${info.name}</span>
        <span class="meta">${meta.join(' · ')}</span>
        ${
          !supported && info.requires
            ? html`<span class="note warn"
                >Not supported in this browser. ${REQUIREMENT_HELP[info.requires]}</span
              >`
            : nothing
        }
        ${info.license.weights ? html`<span class="note">${info.license.weights}.</span>` : nothing}
      </span>
    </label>`;
  }

  #pick(id: string): void {
    this.dispatchEvent(new CustomEvent('pick', { detail: id, bubbles: true, composed: true }));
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
      .cards {
        display: grid;
        gap: var(--sp-2);
      }
      .card {
        display: flex;
        align-items: flex-start;
        gap: var(--sp-3);
        padding: var(--sp-3);
        border: 1px solid var(--line);
        border-radius: var(--r-md);
        background: var(--surface-sunken);
        cursor: pointer;
        transition:
          border-color var(--duration-base) var(--ease-out),
          background-color var(--duration-base) var(--ease-out),
          transform var(--duration-fast) var(--ease-out);
      }
      .card:hover {
        background: var(--surface-hover);
      }
      .card:active:not([data-disabled]) {
        transform: scale(0.98);
      }
      .card[data-selected] {
        border-color: var(--accent);
        background: var(--accent-soft);
      }
      .card[data-disabled] {
        cursor: default;
      }
      .card[data-disabled] .name,
      .card[data-disabled] .meta {
        opacity: 0.55;
      }
      input {
        appearance: none;
        flex: none;
        width: 1rem;
        height: 1rem;
        margin: 0.1rem 0 0;
        border: 1.5px solid var(--line-strong);
        border-radius: var(--r-pill);
        transition:
          border-color var(--duration-base) var(--ease-out),
          border-width var(--duration-base) var(--ease-out);
      }
      input:checked {
        border: 5px solid var(--accent);
      }
      .text {
        display: grid;
        gap: 0.1rem;
        min-width: 0;
      }
      .name {
        font-weight: 600;
      }
      .meta {
        color: var(--text-muted);
        font-size: var(--fs-xs);
      }
    `,
  ];
}

customElements.define('engine-picker', EnginePicker);

declare global {
  interface HTMLElementTagNameMap {
    'engine-picker': EnginePicker;
  }
}
