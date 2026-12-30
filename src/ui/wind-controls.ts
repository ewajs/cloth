import { LitElement, css, html } from 'lit';
import { msg, updateWhenLocaleChanges } from '@lit/localize';
import { DEFAULT_WIND, WIND_LIMITS, type Wind } from '../scene/breeze';
import { sharedStyles } from './shared';

/** How much an arrow key turns the dial, and Page Up / Page Down, degrees. */
const KEY_STEP = 15;
const PAGE_STEP = 45;
/** Dragging snaps to whole steps this big, degrees, so links stay short and a straight line easy. */
const DRAG_STEP = 5;
/** Granularity of the strength slider, as a multiple of the default breeze. */
const STRENGTH_STEP = 0.1;

const wrap = (degrees: number): number => ((Math.round(degrees) % 360) + 360) % 360;

/**
 * How hard the breeze blows and which way: a slider from light to strong, and a dial seen from
 * above, with the garment in the middle and its front at the bottom. The arrow points where the
 * wind goes. The dial is a `slider` to keyboards and screen readers: arrows turn it, and it reads
 * out the direction in words.
 *
 * Properties: `wind`.
 * Events: `wind-change` (`CustomEvent<Wind>`, on every move).
 */
export class WindControls extends LitElement {
  static override properties = { wind: { attribute: false } };

  declare wind: Wind;

  constructor() {
    super();
    this.wind = DEFAULT_WIND;
    updateWhenLocaleChanges(this);
  }

  override render() {
    const { strength, heading } = this.wind;
    const percent = `${Math.round(strength * 100)}%`;
    return html`<div class="strength">
        <label class="label" for="strength">${msg('Wind strength')}</label>
        <input
          id="strength"
          type="range"
          min=${WIND_LIMITS.min}
          max=${WIND_LIMITS.max}
          step=${STRENGTH_STEP}
          .value=${String(strength)}
          aria-valuetext=${percent}
          @input=${this.#onStrength}
        />
        <div class="ends" aria-hidden="true">
          <span>${msg('Gentle', { desc: 'Weakest end of the wind strength slider' })}</span>
          <span>${msg('Strong', { desc: 'Strongest end of the wind strength slider' })}</span>
        </div>
      </div>
      <div class="direction">
        <div
          class="dial"
          role="slider"
          tabindex="0"
          aria-label=${msg('Wind direction')}
          aria-valuemin="0"
          aria-valuemax="359"
          aria-valuenow=${wrap(heading)}
          aria-valuetext=${directionLabel(heading)}
          title=${msg('Seen from above: the arrow points where the wind goes, the front is at the bottom')}
          @pointerdown=${this.#onDown}
          @pointermove=${this.#onMove}
          @keydown=${this.#onKey}
        >
          <svg viewBox="-24 -24 48 48" aria-hidden="true">
            <path class="front" d="M-4 18.5 L0 22 L4 18.5" />
            <ellipse class="garment" rx="6" ry="3.5" />
            <g transform="rotate(${-heading})">
              <path class="arrow" d="M9 0 H18 M14 -4 L18 0 L14 4" />
            </g>
          </svg>
        </div>
        <span class="toward" aria-hidden="true">${directionLabel(heading)}</span>
      </div>`;
  }

  #onStrength = (e: Event): void => {
    this.#emit({ ...this.wind, strength: Number((e.target as HTMLInputElement).value) });
  };

  #onDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const dial = e.currentTarget as HTMLElement;
    dial.setPointerCapture(e.pointerId);
    this.#point(e, dial);
  };

  #onMove = (e: PointerEvent): void => {
    const dial = e.currentTarget as HTMLElement;
    if (dial.hasPointerCapture(e.pointerId)) this.#point(e, dial);
  };

  /** Points the wind from the middle of the dial to the pointer. */
  #point(e: PointerEvent, dial: HTMLElement): void {
    const box = dial.getBoundingClientRect();
    const x = e.clientX - (box.left + box.width / 2);
    const y = e.clientY - (box.top + box.height / 2);
    if (x === 0 && y === 0) return;
    const degrees = (Math.atan2(-y, x) * 180) / Math.PI;
    this.#turnTo(Math.round(degrees / DRAG_STEP) * DRAG_STEP);
  }

  #onKey = (e: KeyboardEvent): void => {
    // From the next whole step, so the default (34 degrees) lands on round numbers at once.
    const step = (by: number) =>
      (by > 0 ? Math.floor(this.wind.heading / by) + 1 : Math.ceil(this.wind.heading / by) + 1) *
      by;
    const to: Record<string, number | undefined> = {
      ArrowRight: step(KEY_STEP),
      ArrowUp: step(KEY_STEP),
      ArrowLeft: step(-KEY_STEP),
      ArrowDown: step(-KEY_STEP),
      PageUp: this.wind.heading + PAGE_STEP,
      PageDown: this.wind.heading - PAGE_STEP,
      Home: 0,
      End: 360 - KEY_STEP,
    };
    const heading = to[e.key];
    if (heading === undefined) return;
    e.preventDefault();
    this.#turnTo(heading);
  };

  #turnTo(degrees: number): void {
    const heading = wrap(degrees);
    if (heading !== this.wind.heading) this.#emit({ ...this.wind, heading });
  }

  #emit(wind: Wind): void {
    this.dispatchEvent(
      new CustomEvent('wind-change', { detail: wind, bubbles: true, composed: true }),
    );
  }

  static override styles = [
    sharedStyles,
    css`
      :host {
        display: flex;
        align-items: center;
        gap: var(--sp-4);
      }
      .strength {
        flex: 1;
        min-width: 0;
      }
      .label {
        display: block;
        margin-bottom: var(--sp-1);
        color: var(--text-faint);
        font-size: var(--fs-xs);
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }
      input {
        display: block;
        width: 100%;
        height: var(--sp-5);
        margin: 0;
        accent-color: var(--accent);
        cursor: pointer;
      }
      .ends {
        display: flex;
        justify-content: space-between;
        color: var(--text-muted);
        font-size: var(--fs-xs);
      }
      .direction {
        display: grid;
        justify-items: center;
        gap: var(--sp-1);
        width: 6rem;
      }
      .toward {
        color: var(--text-muted);
        font-size: var(--fs-xs);
        line-height: 1.2;
        text-align: center;
      }
      .dial {
        width: var(--dial-size);
        height: var(--dial-size);
        border: 1px solid var(--line-strong);
        border-radius: var(--r-pill);
        background: var(--surface-sunken);
        cursor: grab;
        touch-action: none;
      }
      .dial:hover {
        background: var(--surface-hover);
      }
      .dial:active {
        cursor: grabbing;
      }
      svg {
        display: block;
        width: 100%;
        height: 100%;
        fill: none;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .garment {
        fill: var(--text-faint);
      }
      .front {
        stroke: var(--text-faint);
        stroke-width: 1.5;
      }
      .arrow {
        stroke: var(--accent);
        stroke-width: 2.5;
      }
    `,
  ];
}

/** The nearest of eight directions, in words, as seen from the front of the garment. */
function directionLabel(heading: number): string {
  return [
    msg('To the right'),
    msg('Back and right'),
    msg('To the back'),
    msg('Back and left'),
    msg('To the left'),
    msg('Front and left'),
    msg('To the front'),
    msg('Front and right'),
  ][Math.round(wrap(heading) / 45) % 8];
}

customElements.define('wind-controls', WindControls);

declare global {
  interface HTMLElementTagNameMap {
    'wind-controls': WindControls;
  }
}
