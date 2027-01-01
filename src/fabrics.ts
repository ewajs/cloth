import type { FabricId } from './engines/types';
import type { HemStitch, Weave } from './scene/weave';

/**
 * How satin shines. Its light is reflected inside dyed threads, so the highlight has the cloth's
 * color, and what the threads mirror they don't scatter: folds turned away from the lamp go dark. A
 * white highlight over evenly lit color is what vinyl does instead.
 */
export interface ThreadShine {
  /**
   * How much of the light a dark dye's threads mirror instead of scattering (0 to 1). Pale dyes
   * mirror less (see `threadShare`), or ivory would look like silver.
   */
  readonly share: number;
  /** How far the highlight stretches along the threads (0 round, 1 all the way). */
  readonly stretch: number;
  /**
   * How much light the thread's surface mirrors whatever the dye's depth, face-on (0 to 1), in the
   * dye's hue: what lets a near-black satin still glow.
   */
  readonly gloss: number;
}

/**
 * How each fabric looks. How it moves is up to each engine (see its own preset table), because
 * material parameters do not translate between solvers.
 */
export interface Fabric {
  readonly id: FabricId;
  readonly roughness: number;
  /** Soft rim highlight typical of cloth (MeshPhysicalMaterial sheen). */
  readonly sheen: number;
  readonly sheenRoughness: number;
  /** Lace is see-through: the garment shader cuts a net of small holes into it. */
  readonly lace?: boolean;
  /** A lace band this tall at the hem (meters), the rest solid: satin with a lace trim. */
  readonly trim?: number;
  /**
   * Sheer fabric: how opaque it is seen face-on (0 to 1). It gets denser toward grazing angles,
   * where the eye looks through more threads, as chiffon does.
   */
  readonly sheer?: number;
  /**
   * How far the sheen's color goes from the fabric's color toward white (0 to 1; 0.5 if unset).
   * Velvet's pile glows in its own color at the rim, so it stays closer to it.
   */
  readonly sheenTint?: number;
  /**
   * Velvet's pile: the shader darkens the face seen straight on and lightens it toward grazing
   * angles, where the eye runs along the fibers instead of into them (see `pileShade`).
   */
  readonly pile?: boolean;
  /**
   * Denim's twill: the shader draws its fine diagonal ribs, where the white weft shows between the
   * indigo warp, and faint slubby streaks down the cloth (see `twillShade`).
   */
  readonly twill?: boolean;
  /** Smooth, long threads that shine in the cloth's own color: satin (see `ThreadShine`). */
  readonly shine?: ThreadShine;
  /** What it is made of, drawn when the camera is close (see `closeUp`). Lace draws its own. */
  readonly weave?: Weave;
  /** How its hems are stitched, seen up close; none on lace, whose edge is scalloped. */
  readonly hem?: HemStitch;
  /** How thick the cloth is, meters (what the eye sees; see `contactThickness` for solvers). */
  readonly thickness: number;
}

/** Satin's threads, also those of the satin above a lace trim. */
const SATIN_WEAVE: Weave = { kind: 'satin', perTurn: 1900 };

/** Satin's surface, also that of the satin above a lace trim. */
const SATIN_LOOK = {
  roughness: 0.42,
  // Its shine lights the folds already; a sheen only greyed them, at a cost for every light.
  sheen: 0,
  sheenRoughness: 1,
  shine: { share: 0.9, stretch: 0.6, gloss: 0.3 },
  thickness: 0.002,
  weave: SATIN_WEAVE,
} as const;

export const FABRICS: readonly Fabric[] = [
  { id: 'satin', ...SATIN_LOOK, hem: { height: 0.012, rows: 1 } },
  { id: 'trim', ...SATIN_LOOK, trim: 0.11 },
  {
    id: 'chiffon',
    roughness: 0.55,
    sheen: 1,
    sheenRoughness: 0.35,
    sheer: 0.62,
    thickness: 0.001,
    weave: { kind: 'gauze', perTurn: 1400, strength: 0.7 },
    hem: { height: 0.005, rows: 1 },
  },
  // Modal jersey: a finer, smoother knit than a tee's.
  {
    id: 'modal',
    roughness: 0.7,
    sheen: 0.8,
    sheenRoughness: 0.5,
    thickness: 0.002,
    weave: { kind: 'knit', perTurn: 1250, strength: 0.6 },
    hem: { height: 0.014, rows: 1 },
  },
  {
    id: 'cotton',
    roughness: 0.92,
    sheen: 0.5,
    sheenRoughness: 0.75,
    thickness: 0.002,
    weave: { kind: 'plain', perTurn: 1500 },
    hem: { height: 0.012, rows: 1 },
  },
  { id: 'lace', roughness: 0.6, sheen: 0.9, sheenRoughness: 0.4, lace: true, thickness: 0.002 },
  // Velvet: no gloss on the face, a soft glow at the rim where the eye runs along the pile.
  {
    id: 'velvet',
    roughness: 0.95,
    sheen: 1,
    sheenRoughness: 0.5,
    sheenTint: 0.3,
    pile: true,
    thickness: 0.003,
    weave: { kind: 'pile', perTurn: 1500 },
    hem: { height: 0.014, rows: 1 },
  },
  // Cotton jersey (tees): a matte knit with a soft, low sheen.
  {
    id: 'jersey',
    roughness: 0.88,
    sheen: 0.6,
    sheenRoughness: 0.7,
    thickness: 0.002,
    weave: { kind: 'knit', perTurn: 900 },
    hem: { height: 0.02, rows: 2 },
  },
  // Fleece (hoodies): brushed and fuzzy, fully matte with a broad, soft sheen.
  {
    id: 'fleece',
    roughness: 0.95,
    sheen: 0.85,
    sheenRoughness: 0.85,
    thickness: 0.004,
    weave: { kind: 'fuzz', perTurn: 1300 },
  },
  // Denim (jeans): a sturdy matte twill with a dry, low sheen.
  {
    id: 'denim',
    roughness: 0.9,
    sheen: 0.35,
    sheenRoughness: 0.8,
    twill: true,
    thickness: 0.003,
    // The yarns the twill's ribs are made of.
    weave: { kind: 'plain', perTurn: 1300, strength: 0.75 },
  },
];

/**
 * The least contact thickness, meters. A collision solver keeps the cloth this far from itself: a
 * contact distance, not a visual one. Under about 3 mm, a light fabric's layers pass through each
 * other between substeps (Veil's chiffon at 1 mm crossed itself in hundreds of places at rest).
 */
export const MIN_CONTACT_THICKNESS = 0.003;

/**
 * How far a collision solver should keep a fabric from itself, meters: its thickness, but never
 * under `MIN_CONTACT_THICKNESS`. Flat-cut layers are built apart by it (see `flatLayerGap`).
 */
export function contactThickness(fabric: Fabric): number {
  return Math.max(fabric.thickness, MIN_CONTACT_THICKNESS);
}

export function fabricById(id: FabricId): Fabric {
  const fabric = FABRICS.find((f) => f.id === id);
  if (!fabric) throw new Error(`Unknown fabric: ${id}`);
  return fabric;
}

/** Id of a color swatch, as it appears in the URL (`?color=blush`). */
export type ColorId =
  'ivory' | 'blush' | 'champagne' | 'sage' | 'dusty-blue' | 'indigo' | 'wine' | 'midnight';

/** A color swatch offered in the panel. */
export interface FabricColor {
  readonly id: ColorId;
  readonly hex: string;
}

/** Swatches offered in the panel (names: src/ui/labels.ts). */
export const COLORS: readonly FabricColor[] = [
  { id: 'ivory', hex: '#efe7dc' },
  { id: 'blush', hex: '#e3b2ab' },
  { id: 'champagne', hex: '#d6bf9b' },
  { id: 'sage', hex: '#a7b39b' },
  { id: 'dusty-blue', hex: '#8fa3b8' },
  { id: 'indigo', hex: '#2f3e5c' },
  { id: 'wine', hex: '#6e2a3a' },
  { id: 'midnight', hex: '#25242b' },
];

/** The swatches a garment is offered in (`ids`, in that order), or every swatch. */
export function swatches(ids?: readonly ColorId[]): readonly FabricColor[] {
  return ids ? ids.map(colorById) : COLORS;
}

/** The swatch with this id (the first one if the id is unknown). */
export function colorById(id: ColorId): FabricColor {
  return COLORS.find((c) => c.id === id) ?? COLORS[0];
}

/** A color the visitor mixed with the color picker, as lowercase `#rrggbb`. */
export type CustomColor = `#${string}`;

/** The garment's color: one of the swatches, or a custom one. */
export type ColorChoice = ColorId | CustomColor;

/** Whether this is a custom color rather than a swatch. */
export function isCustomColor(color: ColorChoice): color is CustomColor {
  return color.startsWith('#');
}

/** The color as a CSS hex string. */
export function colorHex(color: ColorChoice): string {
  return isCustomColor(color) ? color : colorById(color).hex;
}

/** How much two `#rrggbb` colors contrast in lightness, from 1 (none) to 21 (WCAG's ratio). */
export function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const [red, green, blue] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Reads a custom color as the URL writes it (`c45a3b`, without `#` so it needs no escaping) or as
 * a color input gives it (`#C45A3B`). Returns `null` for anything else.
 */
export function parseCustomColor(text: string): CustomColor | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(text);
  return match ? `#${match[1].toLowerCase()}` : null;
}
