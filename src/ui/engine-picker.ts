import { LitElement, css, html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import { msg, updateWhenLocaleChanges } from '@lit/localize';
import type { EngineInfo } from '../engines/types';
import { engineDescription, requirementHelp, weightsNote } from './labels';
import { sharedStyles } from './shared';

/** An engine as the picker shows it. */
export interface EngineOption {
  readonly info: EngineInfo;
  readonly supported: boolean;
}

/**
 * The cloth engine switch: one card per engine (a radio button), with where it runs, whether the
 * cloth collides with itself, its license note (NeDO's weights are non-commercial: shown plainly,
 * as agreed) and, if this browser cannot run it, how to get one that can.
 *
 * Properties: `engines`, `value` (active engine id), `loading` (shows it and locks switching),
 * `disabled` (locks switching without saying why, e.g. while a clip records). Locked radios are
 * `aria-disabled`, not `disabled`, so the focused one keeps focus; an engine this browser can't run
 * is truly disabled.
 * Events: `pick` (`CustomEvent<string>`, the chosen engine id).
 */
export class EnginePicker extends LitElement {
  static override properties = {
    engines: { attribute: false },
    value: { attribute: false },
    loading: { type: Boolean },
    disabled: { type: Boolean },
  };

  declare engines: readonly EngineOption[];
  declare value: string | null;
  declare loading: boolean;
  declare disabled: boolean;

  constructor() {
    super();
    this.engines = [];
    this.value = null;
    this.loading = false;
    this.disabled = false;
    updateWhenLocaleChanges(this);
  }

  override render() {
    return html`<div class="label" id="label">${msg('Engine')}</div>
      <div class="cards" role="radiogroup" aria-labelledby="label">
        ${this.engines.map((e) => this.#renderEngine(e))}
      </div>
      ${
        this.engines.length > 0 && this.engines.every((e) => !e.supported)
          ? html`<p class="note warn">${msg('No cloth engine runs in this browser yet.')}</p>`
          : nothing
      }`;
  }

  #renderEngine({ info, supported }: EngineOption) {
    const selected = info.id === this.value;
    const meta = [
      info.backend === 'webgpu' ? 'GPU' : 'CPU',
      info.capabilities.selfCollision ? msg('self-collision') : msg('no self-collision'),
    ];
    if (selected && this.loading) meta.push(msg('loading…'));
    const note = weightsNote(info);
    const description = engineDescription(info);
    return html`<label
      class="card"
      ?data-selected=${selected}
      ?data-disabled=${!supported}
      ?data-locked=${supported && this.#locked}
    >
      <input
        type="radio"
        name="engine"
        .checked=${live(selected)}
        ?disabled=${!supported}
        aria-disabled=${supported && this.#locked ? 'true' : nothing}
        @change=${() => this.#pick(info.id)}
      />
      <span class="text">
        <span class="name">${info.name}</span>
        ${description ? html`<span class="description">${description}</span>` : nothing}
        <span class="meta">${meta.join(' · ')}</span>
        ${
          !supported && info.requires
            ? html`<span class="note warn"
                >${msg('Not supported in this browser.')} ${requirementHelp(info.requires)}</span
              >`
            : nothing
        }
        ${note ? html`<span class="note">${note}</span>` : nothing}
      </span>
    </label>`;
  }

  get #locked(): boolean {
    return this.loading || this.disabled;
  }

  #pick(id: string): void {
    if (this.#locked) {
      // The browser already checked the pressed radio: put the check back on the running engine.
      this.requestUpdate();
      return;
    }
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
      .card:active:not([data-disabled], [data-locked]) {
        transform: scale(0.98);
      }
      .card[data-selected] {
        border-color: var(--accent);
        background: var(--accent-soft);
      }
      .card[data-locked] {
        cursor: progress;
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
      .description {
        font-size: var(--fs-sm);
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
