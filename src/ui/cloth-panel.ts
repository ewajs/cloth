import { LitElement, css, html, nothing } from 'lit';
import { msg, str, updateWhenLocaleChanges } from '@lit/localize';
import { animate } from 'motion';
import {
  ChevronDown,
  Columns2,
  Dices,
  Footprints,
  Palette,
  RotateCcw,
  Ruler,
  Shirt,
  SwatchBook,
  Thermometer,
  X,
  type IconNode,
} from 'lucide';
import type { FabricId } from '../engines/types';
import { COLORS, isCustomColor, swatches, type ColorChoice } from '../fabrics';
import { DEFAULT_WIND, type Wind } from '../scene/breeze';
import type { DisplayId } from '../scene/displays';
import type { MotionId } from '../scene/formMotion';
import { DEFAULT_SIZE, SIZES, sizeById, type SizeId } from '../garments/sizes';
import { comparedSize, recommendSize, type Body } from '../garments/body';
import type { CompareMode } from '../state';
import { GARMENTS, garmentById, type GarmentId } from '../garments/garments';
import { ROBE_FABRICS, takesRobe } from '../garments/robe';
import { STYLES, TEE_STYLES, type StyleId, type TeeStyleId } from '../garments/styles';
import type { ChipOption } from './chip-group';
import type { EngineOption } from './engine-picker';
import type { ModalDialog } from './modal-dialog';
import { icon } from './icons';
import {
  colorLabel,
  displayLabel,
  fabricLabel,
  garmentLabel,
  nightgownName,
  printLabel,
  styleLabel,
  teeStyleLabel,
  teeStyleName,
} from './labels';
import type { PrintId } from '../scene/print';
import { duration, easeOut } from './motion';
import { isPhone, PHONE_MEDIA, sharedStyles } from './shared';
import { otherEngines, otherFabrics } from './versus';
import {
  WIND_LEVELS,
  WIND_SIDES,
  atLevel,
  fromSide,
  windLevel,
  windSide,
  type WindLevel,
  type WindSide,
} from './wind-levels';
import './chip-group';
import './swatch-picker';
import './try-on-dialog';

/** The panel's tabs, in order. */
export type PanelTab = 'garment' | 'fabric' | 'color' | 'size' | 'motion';
const TABS: readonly { readonly id: PanelTab; readonly icon: IconNode }[] = [
  { id: 'garment', icon: Shirt },
  { id: 'fabric', icon: SwatchBook },
  { id: 'color', icon: Palette },
  { id: 'size', icon: Ruler },
  { id: 'motion', icon: Footprints },
];

function tabLabel(id: PanelTab): string {
  switch (id) {
    case 'garment':
      return msg('Garment', {
        desc: 'Label of the row of kinds of garment (nightgown, t-shirt)',
      });
    case 'fabric':
      return msg('Fabric');
    case 'color':
      return msg('Color');
    case 'size':
      return msg('Size', { desc: 'Clothing size (XS to XL); in Argentina, talle' });
    case 'motion':
      return msg('Motion', { desc: 'Tab: how the form, the wind and the camera move' });
  }
}

/** The robe row's chip for no robe. */
const NO_ROBE = 'none';
/** The Body row's chip for a form that stands still. */
const STILL = 'still';

/** How far the panel slides in when the page opens (from the right, or up from the bottom). */
const ENTER_OFFSET_PX = 24;
/** How far a tab's content rises as it fades in. */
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
 * The garment's panel: its name as the title with what it is made in under it, Shuffle, and five
 * tabs with what can be changed: **Garment** (garment, style, robe, what it is shown on), **Fabric**
 * (fabric, print, comparing fabrics), **Color**, **Size** (sizes, try-on, fit map, comparing sizes)
 * and **Motion** (body, wind, camera, reset). It folds to the title. On desktop it floats at the
 * right; on phones it is a bottom sheet whose rows are single lines that swipe sideways. What
 * configures the demo (engine, language, theme) and sharing are in the bar on top (`top-bar`).
 *
 * It only reports what the visitor picked; `main.ts` decides what to do with it. Events (all
 * `CustomEvent`, bubbling):
 * - look: `garment-change` (detail: GarmentId), `style-change` (StyleId), `tee-style-change`
 *   (TeeStyleId), `robe-change` (FabricId | null), `display-change` (display id), `fabric-change`
 *   (FabricId), `print-change` (PrintId), `color-change` (ColorChoice), `shuffle`;
 * - size: `size-change` (SizeId), `body-change` (Body | null, from the try-on), `fit-toggle`;
 * - motion: `motion-change` (MotionId | null), `wind-change` (WindChoice), `spin-toggle`,
 *   `reset-cloth`;
 * - comparing: `compare-fabrics-toggle`, `versus-fabric-change` (FabricId, the one compared with),
 *   `compare-sizes-toggle`, and from the phone's folded sheet also `compare-toggle` and
 *   `versus-change` (engine id);
 * - `sheet-change`: the phone's sheet folded, opened or got its compare bar (see `sheetHeight`).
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
    recording: { attribute: false },
    compare: { attribute: false },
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
    collapsed: { type: Boolean, reflect: true },
    tab: { attribute: false },
  };

  declare engines: readonly EngineOption[];
  declare engineId: string | null;
  declare displays: readonly DisplayId[];
  declare displayId: string | null;
  /** Whether the camera orbits the garment on its own. */
  declare spinning: boolean;
  /** Whether the wind is blowing. */
  declare breezing: boolean;
  /** How hard and which way it blows. */
  declare wind: Wind;
  /** Seconds left while a clip records, `null` otherwise. */
  declare recording: number | null;
  /** What two stages side by side compare, or `null` for one stage. */
  declare compare: CompareMode | null;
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
  /** Only the header shows; reflected so the CSS can fold the body away. */
  declare collapsed: boolean;
  /** The tab in view. */
  declare tab: PanelTab;

  constructor() {
    super();
    this.engines = [];
    this.engineId = null;
    this.displays = [];
    this.displayId = null;
    this.spinning = false;
    this.breezing = false;
    this.wind = DEFAULT_WIND;
    this.recording = null;
    this.compare = null;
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
    // Phones start with the sheet folded, so the garment fills the screen.
    this.collapsed = isPhone();
    this.tab = 'garment';
    updateWhenLocaleChanges(this);
  }

  /**
   * How much of the screen's height the phone's sheet takes once it has settled, folded or open, px;
   * 0 on desktop. It doesn't change with the tab, so nothing jumps under the finger.
   */
  get sheetHeight(): number {
    if (!isPhone()) return 0;
    const height = (selector: string) =>
      this.renderRoot.querySelector<HTMLElement>(selector)?.offsetHeight ?? 0;
    const { maxHeight, paddingBottom } = getComputedStyle(this);
    const under = this.collapsed ? '.compare-bar' : '.controls';
    const natural = height('header') + height(under) + parseFloat(paddingBottom);
    return Math.min(natural, parseFloat(maxHeight) || natural);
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
  #press: { readonly y: number; readonly onHandle: boolean } | null = null;
  /** Set by a swipe that began on the handle, so the click that may follow doesn't undo it. */
  #swiped = false;

  #onHeaderDown = (e: PointerEvent): void => {
    const button = (e.target as Element).closest('button');
    const onHandle = button?.classList.contains('fold') === true;
    this.#swiped = false;
    this.#press = isPhone() && (!button || onHandle) ? { y: e.clientY, onHandle } : null;
  };

  /** On phones the whole header row is the sheet's handle: tap to toggle, swipe to open or close. */
  #onHeaderUp = (e: PointerEvent): void => {
    if (this.#press === null) return;
    const { y, onHandle } = this.#press;
    const dy = e.clientY - y;
    this.#press = null;
    if (Math.abs(dy) < TAP_SLOP_PX) {
      if (!onHandle) this.collapsed = !this.collapsed; // on the handle, its click does it
    } else if (Math.abs(dy) > SWIPE_PX) {
      this.#swiped = true;
      this.collapsed = dy > 0;
    }
  };

  override render() {
    return html`
      <header @pointerdown=${this.#onHeaderDown} @pointerup=${this.#onHeaderUp}>
        <div class="title">
          <h2>${this.#title()}</h2>
          <span class="subtitle">${this.#summary()}</span>
        </div>
        <button
          class="icon-btn"
          aria-label=${msg('Shuffle', { desc: 'Button: dresses the garment in a random look' })}
          title=${msg('A random style, fabric, print and color')}
          @click=${() => this.#emit('shuffle', null)}
        >
          ${icon(Dices)}
        </button>
        <button
          class="icon-btn fold"
          aria-label=${this.collapsed ? msg('Show controls') : msg('Hide controls')}
          aria-expanded=${!this.collapsed}
          aria-controls="body"
          @click=${() => {
            if (!this.#swiped) this.collapsed = !this.collapsed;
            this.#swiped = false;
          }}
        >
          ${icon(ChevronDown)}
        </button>
      </header>
      ${this.collapsed ? this.#compareBar() : nothing}
      <div class="body" id="body">
        <div class="inner" ?inert=${this.collapsed}>
          <div class="controls">
            ${this.#renderTabs()}
            <div class="rows" role="tabpanel" id="rows" aria-labelledby="tab-${this.tab}">
              ${this.#renderRows()}
            </div>
          </div>
        </div>
      </div>
      <try-on-dialog
        .measurements=${this.body}
        .sizing=${garmentById(this.garment).sizing ?? 'top'}
      ></try-on-dialog>
    `;
  }

  /** The garment on show: its style and kind ("Maxi nightgown"), or just its kind ("Hoodie"). */
  #title(): string {
    const key = garmentById(this.garment).styleKey;
    if (key === 'style') return nightgownName(this.garmentStyle);
    return key === 'teeStyle' ? teeStyleName(this.teeStyle) : garmentLabel(this.garment);
  }

  /**
   * What it is made in ("Satin, dots, wine, size S"), or the engine while it loads (the wait is
   * worth explaining).
   */
  #summary(): string {
    if (this.loading) return `${this.#engine?.name ?? ''} · ${msg('loading…')}`;
    const color = isCustomColor(this.color)
      ? this.color.toUpperCase()
      : colorLabel(this.color).toLowerCase();
    return [
      fabricLabel(this.fabric),
      ...(this.print === 'none' ? [] : [printLabel(this.print).toLowerCase()]),
      color,
      msg(str`size ${sizeById(this.size).label}`, {
        desc: "Last part of the panel's subtitle: Satin, wine, size S",
      }),
    ].join(', ');
  }

  /** The running engine, once there is one. */
  get #engine() {
    return this.engines.find((e) => e.info.id === this.engineId)?.info;
  }

  /** Whether controls that reload the cloth are off: while an engine loads or a clip records. */
  get #busy(): boolean {
    return this.loading || this.recording !== null;
  }

  /** The tabs, with arrow keys, Home and End as in any tab list. */
  #renderTabs() {
    const index = TABS.findIndex((t) => t.id === this.tab);
    return html`<div
      class="tabs"
      role="tablist"
      aria-label=${msg('What to change', { desc: 'Name of the row of tabs, for screen readers' })}
      style="--index: ${index}; --count: ${TABS.length}"
      @keydown=${this.#onTabKey}
    >
      <div class="mark" aria-hidden="true"></div>
      ${TABS.map(
        (t) =>
          html`<button
            class="tab"
            role="tab"
            id="tab-${t.id}"
            aria-selected=${t.id === this.tab}
            aria-controls="rows"
            tabindex=${t.id === this.tab ? 0 : -1}
            @click=${() => (this.tab = t.id)}
          >
            ${icon(t.icon)}<span>${tabLabel(t.id)}</span>
          </button>`,
      )}
    </div>`;
  }

  #onTabKey = (e: KeyboardEvent): void => {
    const index = TABS.findIndex((t) => t.id === this.tab);
    const last = TABS.length - 1;
    const to: Record<string, number | undefined> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = to[e.key];
    if (next === undefined) return;
    e.preventDefault();
    this.tab = TABS[next].id;
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>(`#tab-${this.tab}`)?.focus(),
    );
  };

  #renderRows() {
    switch (this.tab) {
      case 'garment':
        return this.#garmentRows();
      case 'fabric':
        return this.#fabricRows();
      case 'color':
        return html`<swatch-picker
          row
          label=${msg('Color')}
          .colors=${swatches(garmentById(this.garment).colors)}
          .value=${this.color}
          @pick=${(e: CustomEvent<ColorChoice>) => this.#emit('color-change', e.detail)}
        ></swatch-picker>`;
      case 'size':
        return this.#sizeRows();
      case 'motion':
        return this.#motionRows();
    }
  }

  /** One row of chips. `reloads`: it rebuilds the cloth, so it is off while the panel is busy. */
  #row<T extends string>(
    label: string,
    options: readonly ChipOption[],
    value: T | null,
    pick: (id: T) => void,
    reloads = false,
  ) {
    return html`<chip-group
      row
      label=${label}
      .options=${options}
      .value=${value}
      ?disabled=${reloads && this.#busy}
      @pick=${(e: CustomEvent<T>) => pick(e.detail)}
    ></chip-group>`;
  }

  #garmentRows() {
    const kind = garmentById(this.garment);
    const displays = this.displays.map((id) => ({ id, label: displayLabel(id) }));
    return html`
      ${this.#row(
        tabLabel('garment'),
        GARMENTS.map((g) => ({ id: g.id, label: garmentLabel(g.id) })),
        this.garment,
        (id) => this.#emit('garment-change', id),
      )}
      ${
        kind.styleKey === 'style'
          ? this.#row(
              msg('Style'),
              STYLES.map((s) => ({ id: s.id, label: styleLabel(s.id) })),
              this.garmentStyle,
              (id) => this.#emit('style-change', id),
            )
          : kind.styleKey === 'teeStyle'
            ? this.#row(
                msg('Style'),
                TEE_STYLES.map((s) => ({ id: s.id, label: teeStyleLabel(s.id) })),
                this.teeStyle,
                (id) => this.#emit('tee-style-change', id),
              )
            : nothing
      }
      ${takesRobe(this.garment, this.garmentStyle) ? this.#robeRow() : nothing}
      ${
        // A row with one choice says nothing: it is left out (jeans only go on the legs form).
        displays.length > 1
          ? this.#row(
              msg('Shown on', { desc: 'Label of the row: hanger or dress form' }),
              displays,
              this.displayId,
              (id) => this.#emit('display-change', id),
              true,
            )
          : nothing
      }
    `;
  }

  /**
   * The open robe over the nightgown, by its fabric. An engine that can't keep two garments apart
   * (`capabilities.layers`) keeps the row, with none on and the reason under it.
   */
  #robeRow() {
    const engine = this.#engine;
    const unavailable =
      engine && !engine.capabilities.layers
        ? msg(str`The robe needs Veil: ${engine.name} can't keep two garments apart yet`)
        : undefined;
    return this.#row(
      msg('Robe', { desc: 'Label of the row that puts an open robe over the nightgown' }),
      [
        { id: NO_ROBE, label: msg('None', { desc: 'Robe option: no robe over the nightgown' }) },
        ...ROBE_FABRICS.map((id) => ({ id, label: fabricLabel(id), unavailable })),
      ],
      unavailable ? NO_ROBE : (this.robe ?? NO_ROBE),
      (id) => this.#emit('robe-change', id === NO_ROBE ? null : id),
      true,
    );
  }

  #fabricRows() {
    const kind = garmentById(this.garment);
    return html`
      ${this.#row(
        tabLabel('fabric'),
        kind.fabrics.map((id) => ({ id, label: fabricLabel(id) })),
        this.fabric,
        (id) => this.#emit('fabric-change', id),
      )}
      ${this.#row(
        msg('Print', { desc: 'Label of the row of fabric prints (dots, gingham, floral)' }),
        kind.prints.map((id) => ({ id, label: printLabel(id) })),
        this.print,
        (id) => this.#emit('print-change', id),
      )}
      ${this.#compareFabrics()}
    `;
  }

  /**
   * Comparing fabrics: the garment in the picked fabric beside the same one in another, on one
   * engine, and which other one, among those the garment is made in.
   */
  #compareFabrics() {
    const unavailable = otherFabrics(this.garment, this.fabric).length === 0;
    const comparing = this.compare === 'fabrics';
    return html`<div class="actions">
        ${this.#compareButton('fabrics', msg('Compare fabrics'), {
          title: msg('Two fabrics at once: the picked one on the left, another on the right'),
          unavailable: unavailable ? msg('This garment comes in one fabric only') : null,
        })}
      </div>
      ${comparing ? this.#versusRow() : nothing}`;
  }

  /**
   * Turns one kind of comparison on or off; off for a reason (`unavailable`), it says it below.
   * On the mannequin it says where the two will stand: a simulation holds one mannequin, so two
   * garments are compared on the garment's plain form.
   */
  #compareButton(
    mode: 'fabrics' | 'sizes',
    label: string,
    { title, unavailable }: { title: string; unavailable: string | null },
  ) {
    const off = unavailable !== null || this.#busy;
    const note =
      unavailable ??
      (this.displayId === 'mannequin'
        ? msg('The two are shown on the plain form: there is room for one mannequin only')
        : null);
    return html`<button
        class="btn"
        aria-pressed=${this.compare === mode}
        aria-disabled=${off ? 'true' : nothing}
        aria-describedby=${note === null ? nothing : `compare-${mode}-note`}
        title=${unavailable === null ? title : nothing}
        @click=${() => {
          if (!off) this.#emit(COMPARE_TOGGLES[mode], null);
        }}
      >
        ${icon(Columns2)} ${label}
      </button>
      ${note === null ? nothing : html`<p class="note" id="compare-${mode}-note">${note}</p>`}`;
  }

  /**
   * While comparing engines or fabrics, what stands on the right: any other engine this browser
   * runs, or any other fabric the garment is made in. Nothing when there is no choice to make.
   */
  #versusRow() {
    if (this.compare !== 'engines' && this.compare !== 'fabrics') return nothing;
    const engines = this.compare === 'engines';
    const others = engines
      ? otherEngines(this.engines, this.engineId)
      : otherFabrics(this.garment, this.fabric);
    if (others.length < 2) return nothing;
    return this.#row(
      msg('Compare with'),
      others,
      engines ? this.versusId : this.versusFabric,
      (id) => this.#emit(engines ? 'versus-change' : 'versus-fabric-change', id),
      engines,
    );
  }

  /**
   * On phones, under the folded sheet's title while comparing (the open sheet leaves too little room
   * for two garments): what is on the right, to change it with both in view, and a way to stop.
   */
  #compareBar() {
    if (this.compare === null) return nothing;
    const versus = this.#versusRow();
    const stop = msg('Stop comparing');
    const press = () => {
      if (!this.#busy) this.#emit(COMPARE_TOGGLES[this.compare!], null);
    };
    // Beside a row of choices there is only room for the cross.
    return html`<div class="compare-bar">
      ${versus}
      <button
        class=${versus === nothing ? 'btn' : 'icon-btn'}
        aria-label=${stop}
        title=${stop}
        aria-disabled=${this.#busy ? 'true' : nothing}
        @click=${press}
      >
        ${icon(X)} ${versus === nothing ? stop : nothing}
      </button>
    </div>`;
  }

  /** The sizes, trying it on your measurements, the fit map and comparing two sizes. */
  #sizeRows() {
    // On a try-on body, sizes smaller than the recommended one would start inside the form.
    const { sizing } = garmentById(this.garment);
    const fits = this.body ? SIZES.findIndex((s) => s.id === recommendSize(this.body!, sizing)) : 0;
    const sizes = SIZES.map((s, i) => ({
      id: s.id,
      label: s.label,
      unavailable: i < fits ? msg('Too small for your measurements') : undefined,
    }));
    const other = comparedSize(this.size, this.body, sizing);
    return html`
      ${this.#row(tabLabel('size'), sizes, this.size, (id) => this.#emit('size-change', id), true)}
      ${this.body ? this.#measurements(this.body) : nothing}
      <div class="actions">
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
        ${this.#compareButton(
          'sizes',
          other === null
            ? msg('Compare sizes')
            : msg(str`Compare with ${SIZES.find((s) => s.id === other)?.label ?? ''}`),
          {
            title: msg('See both sizes side by side'),
            unavailable: other === null ? msg('No other size fits these measurements') : null,
          },
        )}
      </div>
      ${
        this.fit
          ? html`<span class="fit-legend">
              ${msg('Snug', { desc: 'Fit map legend: the cloth rests on the body' })}
              <span class="fit-ramp" aria-hidden="true"></span>
              ${msg('Loose', { desc: 'Fit map legend: the cloth hangs away from the body' })}
            </span>`
          : nothing
      }
    `;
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
        if (!this.#busy) this.renderRoot.querySelector<ModalDialog>('try-on-dialog')?.show();
      }}
    >
      ${icon(Ruler)} ${this.body ? msg('Change') : msg('Try it on')}
    </button>`;
  }

  /** Set when "Use the standard form" is clicked: it disappears, so focus goes to "Try it on". */
  #refocusTryOn = false;

  #measurements(body: Body) {
    return html`<p class="note measurements">
      ${msg(str`On your measurements: ${body.bust} · ${body.waist} · ${body.hips} cm.`)}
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
    </p>`;
  }

  /** What moves: the form, the air and the camera, and putting the cloth back at rest. */
  #motionRows() {
    const wind = { on: this.breezing, wind: this.wind };
    const camera = [
      { id: 'fixed', label: msg('Fixed', { desc: 'Camera option: it stays where you leave it' }) },
      {
        id: 'orbit',
        label: msg('Orbit', { desc: 'Camera option: it circles the garment on its own' }),
      },
    ];
    return html`
      ${this.#bodyRow()}
      ${this.#row(
        msg('Wind', { desc: 'Label of the row: how hard the wind blows on the garment' }),
        WIND_LEVELS.map((id) => ({ id, label: windLabel(id) })),
        windLevel(wind),
        (id) => this.#emit('wind-change', atLevel(wind, id)),
      )}
      ${
        this.breezing
          ? this.#row(
              msg('From', { desc: 'Label of the row: which side the wind comes from' }),
              WIND_SIDES.map((id) => ({ id, label: sideLabel(id) })),
              windSide(this.wind),
              (id) => this.#emit('wind-change', { on: true, wind: fromSide(this.wind, id) }),
            )
          : nothing
      }
      <div class="split">
        ${this.#row(msg('Camera'), camera, this.spinning ? 'orbit' : 'fixed', () =>
          this.#emit('spin-toggle', null),
        )}
        <button
          class="btn"
          aria-label=${msg('Reset cloth')}
          title=${msg('Reset cloth')}
          @click=${() => this.#emit('reset-cloth', null)}
        >
          ${icon(RotateCcw)} ${msg('Reset', { desc: 'Button: puts the cloth back at rest' })}
        </button>
      </div>
    `;
  }

  /**
   * How the form moves. Every motion is always listed: on the hanger, picking one brings the form
   * (`main.ts`), and one that this garment's form or the engine can't do is off, with the reason.
   */
  #bodyRow() {
    const engine = this.#engine;
    const can = engine?.capabilities;
    const stuck =
      engine && can?.maxTurnSpeed === 0
        ? msg(str`The form can't move on ${engine.name} yet`)
        : undefined;
    const noWalk =
      !garmentById(this.garment).walks && !this.displays.includes('mannequin')
        ? msg('This form has no legs to walk on: try a nightgown, a skirt or jeans')
        : engine && can?.maxStrideSpeed === 0
          ? msg(str`The form can't walk on ${engine.name} yet`)
          : undefined;
    const motions: readonly (ChipOption & { readonly id: MotionId | typeof STILL })[] = [
      { id: STILL, label: msg('Still', { desc: 'Body option: the form stands still' }) },
      {
        id: 'turn',
        label: msg('Sway', { desc: 'Button: makes the dress form turn back and forth' }),
        title: msg('The form turns back and forth, and the garment follows'),
        unavailable: stuck,
      },
      {
        id: 'walk',
        label: msg('Walk', { desc: 'Button: makes the form walk on the spot' }),
        title: msg('The form walks on the spot, and the garment moves with its legs'),
        unavailable: stuck ?? noWalk,
      },
    ];
    const moving = motions.some((m) => m.id === this.motion && !m.unavailable);
    return this.#row(
      msg('Body', { desc: 'Label of the row: how the dress form moves' }),
      motions,
      moving ? this.motion : STILL,
      (id) => this.#emit('motion-change', id === STILL ? null : id),
      true,
    );
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    if (!isPhone()) return;
    // On a phone the open sheet leaves too little room for two garments, and a clip records what is
    // on screen: either folds it.
    const compared = changed.has('compare') && this.compare !== null;
    const recorded = changed.has('recording') && changed.get('recording') === null;
    if (compared || recorded) this.collapsed = true;
  }

  protected override updated(changed: Map<string, unknown>): void {
    if (this.#refocusTryOn && changed.has('body') && this.body === null) {
      this.#refocusTryOn = false;
      this.renderRoot.querySelector<HTMLElement>('.try-on-button')?.focus({ preventScroll: true });
    }
    if (changed.has('collapsed') || changed.has('compare')) this.#emit('sheet-change', null);
    // A tab opens at its top, with a short crossfade.
    if (changed.has('tab') && changed.get('tab') !== undefined) {
      const rows = this.renderRoot.querySelector('.rows')!;
      rows.scrollTop = 0;
      this.renderRoot.querySelector('.inner')!.scrollTop = 0;
      void animate(
        rows,
        { opacity: [0, 1], y: [VIEW_SHIFT_PX, 0] },
        { duration: duration('base'), ease: easeOut() },
      );
    }
  }

  #emit(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  static override styles = [
    sharedStyles,
    css`
      :host([hidden]) {
        display: none;
      }
      :host {
        position: fixed;
        top: var(--bar-height);
        right: var(--panel-inset);
        display: flex;
        flex-direction: column;
        width: var(--panel-width);
        max-height: calc(100dvh - var(--bar-height) - var(--panel-inset));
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
      header {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--sp-1);
        padding: var(--sp-4) var(--sp-3) var(--sp-4) var(--sp-5);
      }
      header .icon-btn {
        --icon-size: var(--icon-lg);
        flex: none;
        width: var(--touch-h);
        height: var(--touch-h);
        color: var(--text);
      }
      .title {
        display: grid;
        flex: 1;
        gap: 2px;
        min-width: 0;
      }
      h2 {
        margin: 0;
        font: 400 var(--fs-xl) / 1.15 var(--font-display);
        letter-spacing: 0.01em;
      }
      .subtitle {
        overflow: hidden;
        color: var(--text-muted);
        font-size: var(--fs-sm);
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* The chevron points where the panel will go: up to fold it into its title, down to open. */
      .fold .icon {
        transform: rotate(180deg);
        transition: transform var(--duration-base) var(--ease-out);
      }
      :host([collapsed]) .fold .icon {
        transform: rotate(0deg);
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
        gap: var(--sp-4);
        padding: 0 var(--sp-5) var(--sp-5);
      }
      /* Five equal tabs in a sunken strip; a mark in ink slides under the picked one. */
      .tabs {
        position: relative;
        display: grid;
        grid-template-columns: repeat(var(--count), minmax(0, 1fr));
        padding: 3px;
        border-radius: 15px;
        background: var(--surface-sunken);
      }
      .mark {
        position: absolute;
        top: 3px;
        bottom: 3px;
        left: 3px;
        width: calc((100% - 6px) / var(--count));
        border-radius: var(--r-md);
        background: var(--ink);
        transform: translateX(calc(100% * var(--index)));
        transition: transform var(--duration-base) var(--ease-out);
      }
      .tab {
        --icon-size: var(--icon-lg);
        position: relative;
        display: grid;
        align-content: center;
        justify-items: center;
        gap: 3px;
        height: var(--tab-h);
        padding: 0;
        border: none;
        border-radius: var(--r-md);
        background: transparent;
        color: var(--text-muted);
        font-size: var(--fs-xs);
        line-height: 1.2;
        transition: color var(--duration-base) var(--ease-out);
      }
      .tab:hover {
        color: var(--text);
      }
      .tab[aria-selected='true'] {
        color: var(--on-ink);
      }
      .rows {
        display: grid;
        align-content: start;
        gap: var(--sp-3);
        min-width: 0;
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--sp-2);
      }
      .actions .note {
        flex-basis: 100%;
        margin: 0;
      }
      .measurements {
        margin: 0;
      }
      .fit-legend {
        display: inline-flex;
        align-items: center;
        gap: var(--sp-2);
        color: var(--text-muted);
        font-size: var(--fs-sm);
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
      /* The camera's choices and, at the end of the same row, Reset. */
      .split {
        display: flex;
        align-items: end;
        justify-content: space-between;
        gap: var(--sp-2);
      }
      .split chip-group {
        flex: 1;
        min-width: 0;
      }
      .split .btn {
        flex: none;
      }
      .compare-bar {
        display: none;
      }
      /* Phones: a bottom sheet. Folded, only its handle and title show. */
      ${PHONE_MEDIA} {
        :host {
          top: auto;
          right: 0;
          bottom: 0;
          left: 0;
          width: auto;
          max-height: var(--sheet-max-height);
          padding-bottom: env(safe-area-inset-bottom);
          border-width: 1px 0 0;
          border-radius: var(--r-lg) var(--r-lg) 0 0;
        }
        header {
          position: relative;
          padding: var(--sp-5) var(--sp-3) var(--sp-3) var(--sp-4);
          touch-action: none;
          cursor: grab;
        }
        /* The fold button is the handle: a short bar in a wide press area over the title. */
        header .fold {
          position: absolute;
          top: 0;
          left: 50%;
          width: 6rem;
          height: var(--sp-5);
          transform: translateX(-50%);
        }
        .fold:hover {
          background: transparent;
        }
        .fold::before {
          content: '';
          width: 2.25rem;
          height: 4px;
          border-radius: var(--r-pill);
          background: var(--line-strong);
        }
        .fold .icon {
          display: none;
        }
        .controls {
          gap: var(--sp-3);
          padding: 0 var(--sp-4) var(--sp-3);
        }
        /* Four rows tall whatever the tab, so the tabs stay put under the finger. */
        .rows {
          --row-bleed: var(--sp-4);
          box-sizing: border-box;
          gap: var(--sp-1);
          height: calc(4 * var(--touch-h) + 5 * var(--sp-1));
          /* Reaches the screen's edge, where rows swipe off to; the rest is room for focus rings. */
          margin: calc(-1 * var(--sp-1)) calc(-1 * var(--sp-4)) calc(-1 * var(--sp-1))
            calc(-1 * var(--sp-1));
          padding: var(--sp-1) var(--sp-4) var(--sp-1) var(--sp-1);
          overflow-y: auto;
          overscroll-behavior: contain;
          scrollbar-width: none;
        }
        .compare-bar {
          display: flex;
          align-items: center;
          justify-content: end;
          gap: var(--sp-2);
          padding: 0 var(--sp-3) var(--sp-3) var(--sp-4);
        }
        .compare-bar chip-group {
          flex: 1;
          min-width: 0;
        }
        .split {
          --row-bleed: 0px;
          align-items: center;
        }
      }
    `,
  ];
}

function windLabel(level: WindLevel): string {
  switch (level) {
    case 'off':
      return msg('Off', { desc: 'Wind option: no wind' });
    case 'light':
      return msg('Light', { id: 'wind-light', desc: 'Wind option: a gentle breeze' });
    case 'strong':
      return msg('Strong', { desc: 'Wind option: the strongest wind' });
  }
}

function sideLabel(side: WindSide): string {
  switch (side) {
    case 'left':
      return msg('Left', { desc: 'The side the wind comes from' });
    case 'right':
      return msg('Right', { desc: 'The side the wind comes from' });
    case 'front':
      return msg('Front', { desc: 'The side the wind comes from' });
    case 'back':
      return msg('Back', { desc: 'The side the wind comes from' });
  }
}

customElements.define('cloth-panel', ClothPanel);

declare global {
  interface HTMLElementTagNameMap {
    'cloth-panel': ClothPanel;
  }
}
