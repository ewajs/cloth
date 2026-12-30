import { LitElement, css, html, nothing } from 'lit';
import { msg, str, updateWhenLocaleChanges } from '@lit/localize';
import { animate } from 'motion';
import {
  Camera,
  Check,
  CircleDot,
  ArrowLeft,
  ChevronDown,
  Columns2,
  Dices,
  Code,
  Link,
  Pause,
  Settings,
  RotateCcw,
  Ruler,
  RotateCw,
  Footprints,
  Rotate3d,
  Thermometer,
  Video,
  Wind,
  X,
} from 'lucide';
import type { FabricId } from '../engines/types';
import { COLORS, swatches, type ColorChoice } from '../fabrics';
import { LOCALES, type Locale } from '../i18n';
import { DEFAULT_WIND, type Wind as WindSetting } from '../scene/breeze';
import type { DisplayId } from '../scene/displays';
import type { MotionId } from '../scene/formMotion';
import { DEFAULT_SIZE, SIZES, type SizeId } from '../garments/sizes';
import { comparedSize, recommendSize, type Body } from '../garments/body';
import type { CompareMode } from '../state';
import { GARMENTS, garmentById, type GarmentId } from '../garments/garments';
import { ROBE_FABRICS, takesRobe } from '../garments/robe';
import { STYLES, TEE_STYLES, type StyleId, type TeeStyleId } from '../garments/styles';
import type { ThemePreference } from '../theme';
import type { EngineOption } from './engine-picker';
import type { ModalDialog } from './modal-dialog';
import { icon } from './icons';
import {
  displayLabel,
  fabricLabel,
  garmentLabel,
  printLabel,
  styleLabel,
  teeStyleLabel,
  teeStyleName,
} from './labels';
import type { PrintId } from '../scene/print';
import { duration, easeOut } from './motion';
import { isPhone, PHONE_MEDIA, sharedStyles } from './shared';
import './chip-group';
import './about-dialog';
import './credits-dialog';
import './engine-picker';
import './swatch-picker';
import './try-on-dialog';
import './wind-controls';

export type { EngineOption } from './engine-picker';

/** The demo's name: the same in every language. */
const DEMO_NAME = 'Cloth';

/** The theme choices, in the order the settings list them. */
const THEME_CYCLE: readonly ThemePreference[] = ['system', 'light', 'dark'];
const themeLabel = (preference: ThemePreference): string =>
  ({
    system: msg('System', { desc: 'Theme option: follow the device' }),
    light: msg('Light', { desc: 'Theme option' }),
    dark: msg('Dark', { desc: 'Theme option' }),
  })[preference];

/** How the last Copy link went: `idle` until pressed, then `copied` or `failed` for a moment. */
export type LinkStatus = 'idle' | 'copied' | 'failed';

/**
 * Each language's name in that language itself, untranslated on purpose: a visitor who cannot read
 * the current language still recognizes their own.
 */
const LOCALE_NAMES: Record<Locale, string> = { en: 'English', 'es-AR': 'Español' };

/** The robe row's chip for no robe. */
const NO_ROBE = 'none';

/** How far the panel slides in when the page opens (from the right, or up from the bottom). */
const ENTER_OFFSET_PX = 24;
/** How far the body rises as it fades in when swapping between the garment and the settings. */
const VIEW_SHIFT_PX = 6;

/** A vertical swipe on the sheet's header longer than this (px) opens or closes it. */
const SWIPE_PX = 24;
/** A press that moves less than this (px) is a tap. */
const TAP_SLOP_PX = 8;
/** The event that turns each kind of comparison on or off. */
const COMPARE_TOGGLES: Readonly<Record<CompareMode, string>> = {
  engines: 'compare-toggle',
  sizes: 'compare-sizes-toggle',
  fabrics: 'compare-fabrics-toggle',
};

/**
 * The floating control panel. Play comes first: a header (title, settings gear, collapse) over the
 * garment's controls (garment, display, style, robe, size and try-on, fabric, print, color, reset, spin, breeze,
 * shuffle, sharing and credits). The gear swaps them for the technical settings (engine with
 * NeDO's license note, comparing engines, language, theme, frame rate). It only reports what the
 * visitor picked; `main.ts` decides what to do with it. Each part is its own component in this
 * folder.
 *
 * Events (all `CustomEvent`, bubbling): `engine-change` (detail: engine id), `garment-change`
 * (detail: GarmentId), `display-change`
 * (detail: display id), `style-change` (detail: StyleId), `tee-style-change` (detail: TeeStyleId), `size-change` (detail: SizeId), `fabric-change` (detail: FabricId), `robe-change` (detail: FabricId | null), `print-change` (detail: PrintId),
 * `color-change` (detail: ColorChoice), `theme-change` (detail: ThemePreference), `locale-change`
 * (detail: Locale), `body-change` (detail: Body | null, from the try-on), `fit-toggle`, `motion-toggle` (detail: MotionId, the one pressed), `compare-sizes-toggle`, `reset-cloth`, `spin-toggle`, `breeze-toggle`, `wind-change` (detail: Wind), `shuffle`, `copy-link`, `copy-embed`, `save-photo`, `record-clip`, `compare-toggle`, `versus-change` (detail: engine id, the one compared with), `compare-fabrics-toggle`, `versus-fabric-change` (detail: FabricId, the one compared with).
 *
 * No decorators: Vite 8's transformer leaves standard decorators untranspiled and browsers do not
 * run them yet, so reactive properties are declared with `static properties`.
 */
export class ClothPanel extends LitElement {
  static override properties = {
    engines: { attribute: false },
    engineId: { attribute: false },
    displays: { attribute: false },
    displayId: { attribute: false },
    spinning: { attribute: false },
    breezing: { attribute: false },
    wind: { attribute: false },
    linkStatus: { attribute: false },
    embedStatus: { attribute: false },
    canRecord: { attribute: false },
    recording: { attribute: false },
    compare: { attribute: false },
    canCompare: { attribute: false },
    versusId: { attribute: false },
    versusFabric: { attribute: false },
    garment: { attribute: false },
    garmentStyle: { attribute: false },
    teeStyle: { attribute: false },
    size: { attribute: false },
    body: { attribute: false },
    fit: { attribute: false },
    motion: { attribute: false },
    fabric: { attribute: false },
    robe: { attribute: false },
    print: { attribute: false },
    color: { attribute: false },
    loading: { attribute: false },
    fps: { attribute: false },
    themePreference: { attribute: false },
    locale: { attribute: false },
    collapsed: { type: Boolean, reflect: true },
    settingsOpen: { attribute: false },
  };

  declare engines: readonly EngineOption[];
  declare engineId: string | null;
  declare displays: readonly DisplayId[];
  declare displayId: string | null;
  declare spinning: boolean;
  /** Whether the breeze is blowing. */
  declare breezing: boolean;
  /** How hard and which way it blows. */
  declare wind: WindSetting;
  /** Set briefly after Copy link, to confirm it (or say it failed) on the button. */
  declare linkStatus: LinkStatus;
  /** The same after Embed (the code for another page was copied, or not). */
  declare embedStatus: LinkStatus;
  /** Whether this browser can record a video of the canvas. */
  declare canRecord: boolean;
  /** Seconds left while a clip records, `null` otherwise. */
  declare recording: number | null;
  /** What two stages side by side compare, or `null` for one stage. */
  declare compare: CompareMode | null;
  /** Whether this browser runs more than one engine, so they can be compared. */
  declare canCompare: boolean;
  /** The engine on the right while comparing engines, or `null`. */
  declare versusId: string | null;
  /** The fabric on the right while comparing fabrics, or `null`. */
  declare versusFabric: FabricId | null;
  /** The kind of garment; it decides the styles, fabrics and prints offered. */
  declare garment: GarmentId;
  /** Not `style`: that name is the element's CSS declaration. */
  declare garmentStyle: StyleId;
  /** The tee's style, oversized or fitted. */
  declare teeStyle: TeeStyleId;
  /** Size the form and garment are graded to. */
  declare size: SizeId;
  /** The try-on measurements the dress form is shaped to, or `null` for the standard form. */
  declare body: Body | null;
  /** Whether the fit map colors the garment by how close it sits to the dress form. */
  declare fit: boolean;
  /** How the form is moving, or `null` while it stands still. */
  declare motion: MotionId | null;
  declare fabric: FabricId;
  /** The fabric of the robe over the nightgown, or `null` for none. */
  declare robe: FabricId | null;
  declare print: PrintId;
  declare color: ColorChoice;
  declare loading: boolean;
  declare fps: number | null;
  declare themePreference: ThemePreference;
  declare locale: Locale;
  /** Only the header shows; reflected so the CSS can fold the body away. */
  declare collapsed: boolean;
  /**
   * The body shows the technical settings (engine, comparing engines, language, theme) instead of
   * the garment's controls: what you play with comes first, what configures the demo sits behind
   * the gear.
   */
  declare settingsOpen: boolean;

  constructor() {
    super();
    this.engines = [];
    this.engineId = null;
    this.displays = [];
    this.displayId = null;
    this.spinning = false;
    this.breezing = false;
    this.wind = DEFAULT_WIND;
    this.linkStatus = 'idle';
    this.embedStatus = 'idle';
    this.canRecord = false;
    this.recording = null;
    this.compare = null;
    this.canCompare = false;
    this.versusId = null;
    this.versusFabric = null;
    this.garment = GARMENTS[0].id;
    this.garmentStyle = STYLES[0].id;
    this.teeStyle = TEE_STYLES[0].id;
    this.size = DEFAULT_SIZE;
    this.body = null;
    this.fit = false;
    this.motion = null;
    this.fabric = 'satin';
    this.robe = null;
    this.print = 'none';
    this.color = COLORS[0].id;
    this.loading = false;
    this.fps = null;
    this.themePreference = 'system';
    this.locale = 'en';
    // Phones start with the sheet folded, so the garment fills the screen.
    this.collapsed = isPhone();
    this.settingsOpen = false;
    updateWhenLocaleChanges(this);
  }

  protected override firstUpdated(): void {
    const offset = [ENTER_OFFSET_PX, 0];
    void animate(
      this,
      isPhone() ? { opacity: [0, 1], y: offset } : { opacity: [0, 1], x: offset },
      {
        duration: duration('slow'),
        ease: easeOut(),
      },
    );
  }

  /** Where a press on the header started, to tell a tap or a swipe on the phone sheet. */
  #pressY: number | null = null;

  #onHeaderDown = (e: PointerEvent): void => {
    this.#pressY = isPhone() && !(e.target as Element).closest('button') ? e.clientY : null;
  };

  /** On phones the whole header row is the sheet's handle: tap to toggle, swipe to open or close. */
  #onHeaderUp = (e: PointerEvent): void => {
    if (this.#pressY === null) return;
    const dy = e.clientY - this.#pressY;
    this.#pressY = null;
    if (Math.abs(dy) < TAP_SLOP_PX) this.collapsed = !this.collapsed;
    else if (dy > SWIPE_PX) this.collapsed = true;
    else if (dy < -SWIPE_PX) this.collapsed = false;
  };

  override render() {
    return html`
      <header @pointerdown=${this.#onHeaderDown} @pointerup=${this.#onHeaderUp}>
        <div class="handle" aria-hidden="true"></div>
        <div class="title">
          <h1>${DEMO_NAME}</h1>
          <span class="subtitle"
            >${this.#summary()}<span class="engine-name">${this.#engineSuffix()}</span></span
          >
        </div>
        <button
          class="icon-btn settings"
          aria-label=${msg('Settings')}
          title=${msg('Settings: engine, language, theme')}
          aria-pressed=${this.settingsOpen}
          @click=${this.#toggleSettings}
        >
          ${icon(Settings)}
        </button>
        <button
          class="icon-btn collapse"
          aria-label=${this.collapsed ? msg('Show controls') : msg('Hide controls')}
          aria-expanded=${!this.collapsed}
          aria-controls="body"
          @click=${() => (this.collapsed = !this.collapsed)}
        >
          ${icon(ChevronDown)}
        </button>
      </header>
      ${this.collapsed ? this.#foldedBars() : nothing}
      <div class="body" id="body">
        <div class="inner" ?inert=${this.collapsed}>
          <div class="controls">
            ${this.settingsOpen ? this.#renderSettings() : this.#renderControls()}
          </div>
        </div>
      </div>
      <about-dialog></about-dialog>
      <try-on-dialog
        .measurements=${this.body}
        .sizing=${garmentById(this.garment).sizing ?? 'top'}
      ></try-on-dialog>
      <credits-dialog .engines=${this.engines.map((e) => e.info)}></credits-dialog>
    `;
  }

  #renderControls() {
    const kind = garmentById(this.garment);
    const garments = GARMENTS.map((g) => ({ id: g.id, label: garmentLabel(g.id) }));
    const displays = this.displays.map((id) => ({ id, label: displayLabel(id) }));
    // The garment's styles, if it has any: the nightgown's silhouettes or the tee's styles.
    const styles =
      kind.styleKey === 'style'
        ? {
            options: STYLES.map((s) => ({ id: s.id, label: styleLabel(s.id) })),
            value: this.garmentStyle,
            event: 'style-change',
          }
        : kind.styleKey === 'teeStyle'
          ? {
              options: TEE_STYLES.map((s) => ({ id: s.id, label: teeStyleLabel(s.id) })),
              value: this.teeStyle,
              event: 'tee-style-change',
            }
          : null;
    const fabrics = kind.fabrics.map((id) => ({ id, label: fabricLabel(id) }));
    const prints = kind.prints.map((id) => ({ id, label: printLabel(id) }));
    // On a try-on body, sizes smaller than the recommended one would start inside the form.
    const sizing = garmentById(this.garment).sizing;
    const fits = this.body ? SIZES.findIndex((s) => s.id === recommendSize(this.body!, sizing)) : 0;
    const sizes = SIZES.map((s, i) => ({
      id: s.id,
      label: s.label,
      unavailable: i < fits ? msg('Too small for your measurements') : undefined,
    }));
    // A row with one choice says nothing: it is left out (a tee is only shown on the form).
    return html`
      ${
        garments.length > 1
          ? html`<chip-group
              label=${msg('Garment', { desc: 'Label of the row of kinds of garment (nightgown, t-shirt)' })}
              .options=${garments}
              .value=${this.garment}
              @pick=${(e: CustomEvent<string>) => this.#emit('garment-change', e.detail)}
            ></chip-group>`
          : nothing
      }
      ${
        displays.length > 1
          ? html`<chip-group
              label=${msg('Display')}
              .options=${displays}
              .value=${this.displayId}
              ?disabled=${this.#busy}
              @pick=${(e: CustomEvent<string>) => this.#emit('display-change', e.detail)}
            ></chip-group>`
          : nothing
      }
      ${
        styles
          ? html`<chip-group
              label=${msg('Style')}
              .options=${styles.options}
              .value=${styles.value}
              @pick=${(e: CustomEvent<string>) => this.#emit(styles.event, e.detail)}
            ></chip-group>`
          : nothing
      }
      ${takesRobe(this.garment, this.garmentStyle) ? this.#robePicker() : nothing}
      <chip-group
        label=${msg('Size', { desc: 'Clothing size (XS to XL); in Argentina, talle' })}
        .options=${sizes}
        .value=${this.size}
        ?disabled=${this.#busy}
        @pick=${(e: CustomEvent<string>) => this.#emit('size-change', e.detail)}
      ></chip-group>
      ${this.#tryOn()}
      <chip-group
        label=${msg('Fabric')}
        .options=${fabrics}
        .value=${this.fabric}
        @pick=${(e: CustomEvent<string>) => this.#emit('fabric-change', e.detail)}
      ></chip-group>
      <chip-group
        label=${msg('Print', { desc: 'Label of the row of fabric prints (dots, gingham, floral)' })}
        .options=${prints}
        .value=${this.print}
        @pick=${(e: CustomEvent<string>) => this.#emit('print-change', e.detail)}
      ></chip-group>
      <swatch-picker
        label=${msg('Color')}
        .colors=${swatches(garmentById(this.garment).colors)}
        .value=${this.color}
        @pick=${(e: CustomEvent<ColorChoice>) => this.#emit('color-change', e.detail)}
      ></swatch-picker>
      <div class="actions">
        <button
          class="btn"
          aria-label=${msg('Reset cloth')}
          title=${msg('Reset cloth')}
          @click=${() => this.#emit('reset-cloth', null)}
        >
          ${icon(RotateCcw)} ${msg('Reset', { desc: 'Button: puts the cloth back at rest' })}
        </button>
        <button
          class="btn"
          aria-pressed=${this.spinning}
          @click=${() => this.#emit('spin-toggle', null)}
        >
          ${icon(this.spinning ? Pause : RotateCw)} ${msg('Spin')}
        </button>
        <button
          class="btn"
          aria-pressed=${this.breezing}
          title=${msg('A gentle, gusting breeze')}
          @click=${this.#toggleBreeze}
        >
          ${icon(Wind)}
          ${msg('Breeze', { desc: 'Button: turns a gentle wind on the garment on and off' })}
        </button>
        ${this.#motionButtons()}
        <button
          class="btn"
          title=${msg('A random style, fabric, print and color')}
          @click=${() => this.#emit('shuffle', null)}
        >
          ${icon(Dices)} ${msg('Shuffle', { desc: 'Button: dresses the garment in a random look' })}
        </button>
      </div>
      ${this.breezing ? html`<wind-controls .wind=${this.wind}></wind-controls>` : nothing}
      <!-- Sharing fits one row with short visible words; each accessible name contains its word
        (label in name), so voice control and Playwright find "Save photo" or just "photo". -->
      <div class="actions">
        <button
          class="btn"
          title=${msg('Copy a link to exactly this setup')}
          aria-label=${this.#linkName()}
          @click=${() => this.#emit('copy-link', null)}
        >
          ${icon(this.linkStatus === 'copied' ? Check : this.linkStatus === 'failed' ? X : Link)}
          ${
            this.linkStatus === 'copied'
              ? msg('Copied', { desc: 'Short button label: the link was copied' })
              : this.linkStatus === 'failed'
                ? msg('Not copied', { desc: 'Short button label: copying the link failed' })
                : msg('Link', { desc: 'Short button label: copies a link to this setup' })
          }
        </button>
        <button
          class="btn"
          title=${msg('Download a picture of the garment')}
          aria-label=${msg('Save photo')}
          @click=${() => this.#emit('save-photo', null)}
        >
          ${icon(Camera)} ${msg('Photo', { desc: 'Short button label: saves a photo' })}
        </button>
        ${this.canRecord ? this.#recordButton() : null}
        <button
          class="btn"
          title=${msg('Copy the code to put this garment on your own page')}
          aria-label=${this.#embedName()}
          @click=${() => this.#emit('copy-embed', null)}
        >
          ${icon(this.embedStatus === 'copied' ? Check : this.embedStatus === 'failed' ? X : Code)}
          ${
            this.embedStatus === 'copied'
              ? msg('Copied', { desc: 'Short button label: the link was copied' })
              : this.embedStatus === 'failed'
                ? msg('Not copied', { desc: 'Short button label: copying the link failed' })
                : msg('Embed', {
                    desc: 'Short button label: copies the code to embed this garment in a page',
                  })
          }
        </button>
        <span class="announce" aria-live="polite"
          >${
            this.embedStatus !== 'idle'
              ? this.#embedName()
              : this.linkStatus !== 'idle'
                ? this.#linkName()
                : ''
          }</span
        >
      </div>
      <footer>
        <span class="hint">${msg('Drag the cloth to pull it, drag around it to orbit.')}</span>
        <div class="links">
          <button class="link" @click=${() => this.#showDialog('about-dialog')}>
            ${msg('What am I looking at?')}
          </button>
          <button class="link" @click=${() => this.#showDialog('credits-dialog')}>
            ${msg('Credits and licenses')}
          </button>
        </div>
      </footer>
    `;
  }

  /**
   * The open robe over the nightgown, by its fabric. An engine that can't keep two garments apart
   * (`capabilities.layers`) keeps the row, with none on and the reason under it.
   */
  #robePicker() {
    const engine = this.engines.find((e) => e.info.id === this.engineId)?.info;
    const unavailable =
      engine && !engine.capabilities.layers
        ? msg(str`The robe needs Veil: ${engine.name} can't keep two garments apart yet`)
        : undefined;
    const options = [
      { id: NO_ROBE, label: msg('None', { desc: 'Robe option: no robe over the nightgown' }) },
      ...ROBE_FABRICS.map((id) => ({ id, label: fabricLabel(id), unavailable })),
    ];
    return html`<chip-group
      label=${msg('Robe', { desc: 'Label of the row that puts an open robe over the nightgown' })}
      .options=${options}
      .value=${unavailable ? NO_ROBE : (this.robe ?? NO_ROBE)}
      ?disabled=${this.#busy}
      @pick=${(e: CustomEvent<string>) =>
        this.#emit('robe-change', e.detail === NO_ROBE ? null : e.detail)}
    ></chip-group>`;
  }

  /** The wind controls open under the actions, which may be past the panel's edge: show them. */
  #toggleBreeze = (): void => {
    this.#emit('breeze-toggle', null);
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector('wind-controls')?.scrollIntoView({ block: 'nearest' }),
    );
  };

  /**
   * While comparing engines or fabrics, what stands on the right: any other engine this browser
   * runs, or any other fabric the garment is made in. Nothing when there is no choice to make.
   */
  #versusPicker() {
    const engines = this.compare === 'engines';
    if (!engines && this.compare !== 'fabrics') return nothing;
    const others = engines
      ? this.engines
          .filter((e) => e.supported && e.info.id !== this.engineId)
          .map((e) => ({ id: e.info.id, label: e.info.name }))
      : garmentById(this.garment)
          .fabrics.filter((id) => id !== this.fabric)
          .map((id) => ({ id, label: fabricLabel(id) }));
    if (others.length < 2) return nothing;
    return html`<chip-group
      label=${msg('Compare with')}
      .options=${others}
      .value=${engines ? this.versusId : this.versusFabric}
      ?disabled=${engines && this.#busy}
      @pick=${(e: CustomEvent<string>) =>
        this.#emit(engines ? 'versus-change' : 'versus-fabric-change', e.detail)}
    ></chip-group>`;
  }

  /**
   * On phones, what the folded sheet keeps at hand, since the open one covers the garment: the wind
   * while it blows, and the comparison.
   */
  #foldedBars() {
    return html`${
      this.breezing
        ? html`<div class="folded-bar"><wind-controls .wind=${this.wind}></wind-controls></div>`
        : nothing
    }
    ${this.#compareBar()}`;
  }

  /**
   * On phones, over the folded sheet while comparing: what is on the right, to change it with both
   * garments in view, and a way to stop.
   */
  #compareBar() {
    if (this.compare === null) return nothing;
    return html`<div class="folded-bar compare-bar">
      ${this.#versusPicker()}
      <button
        class="btn"
        aria-disabled=${this.#busy ? 'true' : nothing}
        @click=${() => {
          if (!this.#busy) this.#emit(COMPARE_TOGGLES[this.compare!], null);
        }}
      >
        ${icon(X)} ${msg('Stop comparing')}
      </button>
    </div>`;
  }

  /**
   * The form's motions, one pressed at a time: Sway (it turns back and forth) and, for
   * garments with legs under them, Walk (it walks on the spot). An engine that can't do one (`capabilities.maxTurnSpeed` or
   * `maxStrideSpeed` of 0) keeps its button, off, with the reason under them.
   */
  #motionButtons() {
    const engine = this.engines.find((e) => e.info.id === this.engineId)?.info;
    const cant = (speed: number | undefined) => speed === 0;
    const cantTurn = cant(engine?.capabilities.maxTurnSpeed);
    const walks = garmentById(this.garment).walks === true;
    const cantWalk = cantTurn || cant(engine?.capabilities.maxStrideSpeed);
    const button = (id: MotionId, unavailable: boolean, label: unknown, title: string) =>
      html`<button
        class="btn"
        data-motion=${id}
        aria-pressed=${this.motion === id && !unavailable}
        aria-disabled=${unavailable || this.#busy ? 'true' : nothing}
        aria-describedby=${unavailable ? 'motion-note' : nothing}
        title=${unavailable ? nothing : title}
        @click=${() => {
          if (!unavailable && !this.#busy) this.#emit('motion-toggle', id);
        }}
      >
        ${label}
      </button>`;
    return html`${button(
      'turn',
      cantTurn,
      html`${icon(Rotate3d)}
      ${msg('Sway', { desc: 'Button: makes the dress form turn back and forth' })}`,
      msg('The form turns back and forth, and the garment follows'),
    )}
    ${
      walks
        ? button(
            'walk',
            cantWalk,
            html`${icon(Footprints)}
            ${msg('Walk', { desc: 'Button: makes the form walk on the spot' })}`,
            msg('The form walks on the spot, and the garment moves with its legs'),
          )
        : nothing
    }
    ${
      engine && cantTurn
        ? html`<p class="note motion-note" id="motion-note">
            ${msg(str`The form can't move on ${engine.name} yet`)}
          </p>`
        : engine && walks && cantWalk
          ? html`<p class="note motion-note" id="motion-note">
              ${msg(str`The form can't walk on ${engine.name} yet`)}
            </p>`
          : nothing
    }`;
  }

  /**
   * Comparing fabrics: the garment in the picked fabric beside the same one in another, on one
   * engine, and which other one, among those the garment is made in.
   */
  #compareFabrics() {
    const others = garmentById(this.garment).fabrics.filter((id) => id !== this.fabric);
    const unavailable = others.length === 0;
    const comparing = this.compare === 'fabrics';
    return html`<button
        class="btn compare"
        aria-pressed=${comparing}
        aria-disabled=${unavailable || this.#busy ? 'true' : nothing}
        aria-describedby=${unavailable ? 'compare-fabrics-note' : nothing}
        title=${
          unavailable
            ? nothing
            : msg('Two fabrics at once: the picked one on the left, another on the right')
        }
        @click=${() => {
          if (!unavailable && !this.#busy) this.#emit('compare-fabrics-toggle', null);
        }}
      >
        ${icon(Columns2)} ${msg('Compare fabrics')}
      </button>
      ${
        unavailable
          ? html`<p class="note compare-note" id="compare-fabrics-note">
              ${msg('This garment comes in one fabric only')}
            </p>`
          : nothing
      }
      ${comparing ? this.#versusPicker() : nothing}`;
  }

  /**
   * The settings behind the gear: the engine (with NeDO's license note), comparing engines (and with which),
   * comparing fabrics, language, theme and the frame rate. The demo starts on the best engine this device runs, so
   * nobody has to come here to see it at its best.
   */
  #renderSettings() {
    const locales = LOCALES.map((id) => ({ id, label: LOCALE_NAMES[id] }));
    const themes = THEME_CYCLE.map((id) => ({ id, label: themeLabel(id) }));
    return html`
      <button class="btn back" @click=${this.#toggleSettings}>
        ${icon(ArrowLeft)} ${msg('Back to the garment')}
      </button>
      <engine-picker
        .engines=${this.engines}
        .value=${this.engineId}
        ?loading=${this.loading}
        ?disabled=${this.recording !== null}
        @pick=${(e: CustomEvent<string>) => this.#emit('engine-change', e.detail)}
      ></engine-picker>
      <button
        class="btn compare"
        aria-pressed=${this.compare === 'engines'}
        aria-disabled=${!this.canCompare || this.#busy ? 'true' : nothing}
        aria-describedby=${this.canCompare ? nothing : 'compare-note'}
        title=${
          this.canCompare
            ? msg('Two engines at once: the picked one on the left, another on the right')
            : nothing
        }
        @click=${() => {
          if (this.canCompare && !this.#busy) this.#emit('compare-toggle', null);
        }}
      >
        ${icon(Columns2)} ${msg('Compare engines')}
      </button>
      ${
        this.canCompare
          ? nothing
          : html`<p class="note compare-note" id="compare-note">
              ${msg('Comparing needs two engines, and Veil and NeDO need WebGPU')}
            </p>`
      }
      ${this.compare === 'engines' ? this.#versusPicker() : nothing} ${this.#compareFabrics()}
      <chip-group
        label=${msg('Language')}
        .options=${locales}
        .value=${this.locale}
        @pick=${(e: CustomEvent<string>) => this.#emit('locale-change', e.detail)}
      ></chip-group>
      <chip-group
        label=${msg('Theme')}
        .options=${themes}
        .value=${this.themePreference}
        @pick=${(e: CustomEvent<string>) => this.#emit('theme-change', e.detail)}
      ></chip-group>
      <p class="note fps-line" ?hidden=${this.fps === null}>
        ${msg(str`Running at ${this.fps ?? 0} frames per second`)}
      </p>
    `;
  }

  #toggleSettings = (): void => {
    this.settingsOpen = !this.settingsOpen;
    // On the phone the gear also opens the sheet: settings are no use folded away.
    if (this.settingsOpen) this.collapsed = false;
    // Keyboard focus follows the swap: to Back when the settings open, to the gear when they close.
    void this.updateComplete.then(() =>
      this.renderRoot
        .querySelector<HTMLElement>(this.settingsOpen ? '.back' : '.settings')
        ?.focus({ preventScroll: true }),
    );
  };

  /** Set when "Use the standard form" is clicked: it disappears, so focus goes to "Try it on". */
  #refocusTryOn = false;

  protected override willUpdate(changed: Map<string, unknown>): void {
    // On a phone the open sheet covers the garments: a comparison folds it, to show both at once.
    if (changed.has('compare') && this.compare !== null && isPhone()) this.collapsed = true;
  }

  protected override updated(changed: Map<string, unknown>): void {
    if (this.#refocusTryOn && changed.has('body') && this.body === null) {
      this.#refocusTryOn = false;
      this.renderRoot.querySelector<HTMLElement>('.try-on-button')?.focus({ preventScroll: true });
    }
    // A short crossfade when the body swaps between the garment and the settings.
    if (changed.has('settingsOpen') && changed.get('settingsOpen') !== undefined) {
      const controls = this.renderRoot.querySelector('.controls');
      if (controls) {
        void animate(
          controls,
          { opacity: [0, 1], y: [VIEW_SHIFT_PX, 0] },
          {
            duration: duration('base'),
            ease: easeOut(),
          },
        );
      }
    }
  }

  /**
   * The running engine after the garment in the desktop subtitle, so it stays in view with the
   * settings closed. Not while loading: the summary names the engine then.
   */
  #engineSuffix(): string {
    const name = this.engines.find((e) => e.info.id === this.engineId)?.info.name;
    return name && !this.loading ? ` · ${name}` : '';
  }

  /**
   * One line about what is on stage, under the title: the garment, or the engine while it loads
   * (the wait is worth explaining).
   */
  #summary(): string {
    if (this.loading) {
      const name = this.engines.find((e) => e.info.id === this.engineId)?.info.name ?? '';
      return `${name} · ${msg('loading…')}`;
    }
    const key = garmentById(this.garment).styleKey;
    const what =
      key === 'style'
        ? styleLabel(this.garmentStyle)
        : key === 'teeStyle'
          ? teeStyleName(this.teeStyle)
          : garmentLabel(this.garment);
    return `${what} · ${fabricLabel(this.fabric)}`;
  }

  /** Whether controls that reload the cloth are off: while an engine loads or a clip records. */
  get #busy(): boolean {
    return this.loading || this.recording !== null;
  }

  /**
   * Under the sizes: try it on your measurements (or which ones are in use), and the fit map with
   * its legend.
   */
  #tryOn() {
    return html`<div class="try-on">
      ${this.body ? this.#measurements(this.body) : nothing}
      <div class="fit">
        ${this.#tryOnButton()}
        <button
          class="btn"
          aria-pressed=${this.fit}
          aria-disabled=${this.#busy ? 'true' : nothing}
          title=${msg('Color the garment by how close it sits to the body')}
          @click=${() => {
            if (!this.#busy) this.#emit('fit-toggle', null);
          }}
        >
          ${icon(Thermometer)} ${msg('Fit map')}
        </button>
        ${
          this.fit
            ? html`<span class="fit-legend">
                ${msg('Snug', { desc: 'Fit map legend: the cloth rests on the body' })}
                <span class="fit-ramp" aria-hidden="true"></span>
                ${msg('Loose', { desc: 'Fit map legend: the cloth hangs away from the body' })}
              </span>`
            : nothing
        }
        ${this.#compareSizesButton()}
      </div>
      ${
        comparedSize(this.size, this.body, garmentById(this.garment).sizing) === null
          ? html`<p class="note compare-sizes-note" id="compare-sizes-note">
              ${msg('No other size fits these measurements')}
            </p>`
          : nothing
      }
    </div>`;
  }

  /** Puts the picked size next to the following one (see `comparedSize`), on the same engine. */
  #compareSizesButton() {
    const other = comparedSize(this.size, this.body, garmentById(this.garment).sizing);
    const label = SIZES.find((s) => s.id === other)?.label ?? '';
    const unavailable = other === null;
    return html`<button
      class="btn"
      aria-pressed=${this.compare === 'sizes'}
      aria-disabled=${unavailable || this.#busy ? 'true' : nothing}
      aria-describedby=${unavailable ? 'compare-sizes-note' : nothing}
      title=${unavailable ? nothing : msg('See both sizes side by side')}
      @click=${() => {
        if (!unavailable && !this.#busy) this.#emit('compare-sizes-toggle', null);
      }}
    >
      ${icon(Columns2)} ${unavailable ? msg('Compare sizes') : msg(str`Compare with ${label}`)}
    </button>`;
  }

  /**
   * Opens the try-on dialog. It stays in place whether or not measurements are in use (only its
   * words change), so the dialog can give keyboard focus back to it after trying a body on.
   */
  #tryOnButton() {
    return html`<button
      class="btn try-on-button"
      aria-label=${this.body ? msg('Change your measurements') : msg('Try it on your measurements')}
      aria-disabled=${this.#busy ? 'true' : nothing}
      @click=${() => {
        if (!this.#busy) this.#showDialog('try-on-dialog');
      }}
    >
      ${icon(Ruler)} ${this.body ? msg('Change') : msg('Try it on')}
    </button>`;
  }

  #measurements(body: Body) {
    return html`<p class="note try-on-note">
      ${msg(str`On your measurements: ${body.bust} · ${body.waist} · ${body.hips} cm.`)}
      <span class="try-on-links">
        <button
          class="link"
          aria-disabled=${this.#busy ? 'true' : nothing}
          @click=${() => {
            if (this.#busy) return;
            // This link goes away with the measurements: keyboard focus moves to "Try it on".
            this.#refocusTryOn = true;
            this.#emit('body-change', null);
          }}
        >
          ${msg('Use the standard form')}
        </button>
      </span>
    </p>`;
  }

  #showDialog(tag: 'about-dialog' | 'credits-dialog' | 'try-on-dialog'): void {
    this.renderRoot.querySelector<ModalDialog>(tag)?.show();
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  /** Copy link's accessible name, which says how the last copy went. */
  #linkName(): string {
    if (this.linkStatus === 'copied') return msg('Link copied');
    if (this.linkStatus === 'failed') return msg("Couldn't copy the link");
    return msg('Copy link');
  }

  /** Embed's accessible name, which says how the last copy went. */
  #embedName(): string {
    if (this.embedStatus === 'copied') return msg('Embed code copied');
    if (this.embedStatus === 'failed') return msg("Couldn't copy the embed code");
    return msg('Copy embed code');
  }

  /** Record clip, which counts down while the camera turns. */
  #recordButton() {
    const recording = this.recording;
    return html`<button
      class="btn"
      title=${msg('Download a short looping video of the garment, the camera turning around it')}
      aria-label=${
        recording === null
          ? msg('Record clip', { desc: 'Button: records a short video' })
          : msg(str`Recording… ${recording} s`)
      }
      aria-pressed=${recording !== null}
      aria-disabled=${this.loading ? 'true' : nothing}
      @click=${() => {
        if (!this.loading) this.#emit('record-clip', null);
      }}
    >
      ${
        recording === null
          ? html`${icon(Video)} ${msg('Clip', { desc: 'Short button label: records a video' })}`
          : html`<span class="rec">${icon(CircleDot)}</span>${msg(str`${recording} s`)}`
      }
    </button>`;
  }

  static override styles = [
    sharedStyles,
    css`
      :host([hidden]) {
        display: none;
      }
      :host {
        position: fixed;
        top: var(--panel-inset);
        right: var(--panel-inset);
        display: flex;
        flex-direction: column;
        width: var(--panel-width);
        max-height: calc(100dvh - 2 * var(--panel-inset));
        box-sizing: border-box;
        border: 1px solid var(--line);
        border-radius: var(--r-lg);
        background: var(--surface);
        backdrop-filter: blur(var(--blur)) saturate(1.2);
        -webkit-backdrop-filter: blur(var(--blur)) saturate(1.2);
        box-shadow: var(--shadow);
        transition:
          background-color var(--duration-slow) var(--ease-out),
          border-color var(--duration-slow) var(--ease-out);
      }
      .handle,
      .folded-bar {
        display: none;
      }
      /* Phones: a bottom sheet. Folded, only the header row shows (the garment, settings, open). */
      ${PHONE_MEDIA} {
        :host {
          top: auto;
          right: 0;
          bottom: 0;
          left: 0;
          width: auto;
          max-height: var(--sheet-max-height);
          border-width: 1px 0 0;
          border-radius: var(--r-lg) var(--r-lg) 0 0;
          padding-bottom: env(safe-area-inset-bottom);
        }
        header {
          position: relative;
          padding-top: var(--sp-4);
          touch-action: none;
          cursor: grab;
        }
        .handle {
          display: block;
          position: absolute;
          top: var(--sp-2);
          left: 50%;
          width: 2.25rem;
          height: 4px;
          border-radius: var(--r-pill);
          background: var(--line-strong);
          transform: translateX(-50%);
        }
        /* One row whatever the number of fabrics: the chips scroll sideways, Stop stays put. */
        .folded-bar {
          display: block;
          padding: 0 var(--sp-4) var(--sp-3);
        }
        .compare-bar {
          display: flex;
          align-items: end;
          gap: var(--sp-3);
        }
        .compare-bar chip-group {
          --chips-wrap: nowrap;
          --chips-overflow: auto;
          flex: 1;
          min-width: 0;
        }
        .compare-bar .btn {
          flex: none;
        }
        /* The folded row is narrow: the garment only. */
        .engine-name {
          display: none;
        }
      }
      header {
        display: flex;
        align-items: center;
        gap: var(--sp-1);
        padding: var(--sp-3) var(--sp-3) var(--sp-3) var(--sp-4);
      }
      .title {
        display: grid;
        flex: 1;
        min-width: 0;
      }
      h1 {
        margin: 0;
        font: 400 var(--fs-lg) / 1.15 var(--font-display);
        letter-spacing: 0.01em;
      }
      .subtitle {
        color: var(--text-faint);
        font-size: var(--fs-xs);
      }
      .settings[aria-pressed='true'] {
        background: var(--surface-sunken);
        color: var(--text);
      }
      .back {
        justify-self: start;
      }
      .fps-line {
        font-variant-numeric: tabular-nums;
      }
      .fps-line[hidden] {
        display: none;
      }
      /* The chevron points where the panel will go: up to fold the desktop panel into its header,
         up to open the phone sheet, down to close it. */
      .collapse .icon {
        transform: rotate(180deg);
        transition: transform var(--duration-base) var(--ease-out);
      }
      :host([collapsed]) .collapse .icon {
        transform: rotate(0deg);
      }
      ${PHONE_MEDIA} {
        .collapse .icon {
          transform: rotate(0deg);
        }
        :host([collapsed]) .collapse .icon {
          transform: rotate(180deg);
        }
      }
      /* Folds with a grid-row transition: 1fr to 0fr animates the content's own height. */
      .body {
        display: grid;
        grid-template-rows: 1fr;
        min-height: 0;
        transition:
          grid-template-rows var(--duration-slow) var(--ease-out),
          opacity var(--duration-base) var(--ease-out),
          visibility var(--duration-slow);
      }
      /* visibility flips only at the end of the fold, so the content stays visible while it folds. */
      :host([collapsed]) .body {
        grid-template-rows: 0fr;
        opacity: 0;
        visibility: hidden;
      }
      .inner {
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
      }
      .controls {
        display: grid;
        /* 0.75 rem between groups keeps every control in view in a 900 px tall window. */
        gap: var(--sp-3);
        padding: 0 var(--sp-4) var(--sp-4);
      }
      .compare {
        justify-self: start;
        margin-top: calc(var(--sp-2) - var(--sp-3));
      }
      .try-on {
        display: grid;
        gap: var(--sp-2);
        justify-items: start;
        margin-top: calc(var(--sp-2) - var(--sp-3));
      }
      .try-on-note,
      .compare-sizes-note {
        margin: 0;
      }
      .fit {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--sp-2) var(--sp-3);
      }
      .fit-legend {
        display: inline-flex;
        align-items: center;
        gap: var(--sp-2);
        font-size: var(--fs-xs);
        color: var(--text-muted);
      }
      .fit-ramp {
        width: 64px;
        height: 8px;
        border-radius: var(--r-pill);
        background: linear-gradient(
          to right,
          var(--fit-snug),
          var(--fit-fitted) 30%,
          var(--fit-loose)
        );
        box-shadow: inset 0 0 0 1px var(--line);
      }
      .try-on-links {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-1) var(--sp-3);
        margin-top: var(--sp-1);
      }
      .compare-note {
        margin-top: calc(var(--sp-1) - var(--sp-3));
      }
      .btn[aria-disabled='true'] {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-2);
      }
      /* Its own line under the buttons. */
      .motion-note {
        flex-basis: 100%;
        margin: 0;
      }
      /* Read out by screen readers only (the copied link), without taking space. */
      .announce {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      /* The recording light: a soft red pulse (steady when motion is reduced). */
      .rec {
        display: inline-flex;
        color: var(--rec);
        animation: rec-pulse 1.2s ease-in-out infinite;
      }
      @keyframes rec-pulse {
        50% {
          opacity: 0.35;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .rec {
          animation: none;
        }
      }
      /* The second row of actions sits as close to the first as buttons within a row do. */
      .actions + .actions {
        margin-top: calc(var(--sp-2) - var(--sp-3));
      }
      footer {
        display: grid;
        justify-items: start;
        gap: var(--sp-2);
        padding-top: var(--sp-3);
        border-top: 1px solid var(--line);
      }
      .links {
        display: flex;
        flex-wrap: wrap;
        gap: var(--sp-1) var(--sp-4);
      }
      .hint {
        color: var(--text-faint);
        font-size: var(--fs-xs);
      }
    `,
  ];
}

customElements.define('cloth-panel', ClothPanel);

declare global {
  interface HTMLElementTagNameMap {
    'cloth-panel': ClothPanel;
  }
}
