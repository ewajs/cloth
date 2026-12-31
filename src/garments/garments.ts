import { contactThickness, FABRICS, fabricById } from '../fabrics';
import { PRINTS } from '../scene/print';
import type { GarmentRules } from '../state';

/**
 * Which form a garment goes on, besides the hanger: the armless dress form (nightgowns), the dress
 * form with its A-pose arms (tops: sleeves hang around them), that one framed whole (a nightgown
 * under the robe), the legs form (jeans, the skirt), to walk in a nightgown, the dress form on
 * legs (`walker`), or, whatever the garment, the whole mannequin when that is the display picked.
 */
export type FormKind = 'torso' | 'arms' | 'robe' | 'legs' | 'walker' | 'mannequin';

/** Id of a kind of garment, as it appears in the URL (`?garment=tee`). */
export type GarmentId = 'nightgown' | 'tee' | 'hoodie' | 'shirt' | 'jeans' | 'skirt';

/**
 * A kind of garment and what it can be shown on and made of (see `GarmentRules`). Each kind offers
 * only the fabrics and prints it is really made in (jeans come in denim, not lace), so every
 * combination the panel offers reads as a real garment. The first of each list is the default when
 * the visitor switches to this kind; nightgowns have silhouettes to pick (`STYLES`) and the tee
 * has its styles (`TEE_STYLES`).
 */
export interface GarmentKind extends GarmentRules {
  readonly id: GarmentId;
  /** The form it goes on (see `FormKind`). */
  readonly form: FormKind;
}

/** The kinds of garment, in panel order (names: src/ui/labels.ts). The first is the default. */
export const GARMENTS: readonly GarmentKind[] = [
  {
    id: 'nightgown',
    displays: ['hanger', 'form', 'mannequin'],
    // Every fabric but fleece (a hoodie's): jersey nightgowns are common, fleece ones less so.
    fabrics: FABRICS.map((f) => f.id).filter((id) => id !== 'fleece'),
    prints: PRINTS,
    styleKey: 'style',
    form: 'torso',
    walks: true,
  },
  // A crew-neck tee with short sleeves, oversized or fitted (`TEE_STYLES`), on the form with arms,
  // or on the hanger.
  {
    id: 'tee',
    displays: ['form', 'hanger', 'mannequin'],
    fabrics: ['jersey', 'cotton'],
    prints: PRINTS,
    styleKey: 'teeStyle',
    form: 'arms',
    armsDown: 0.67,
  },
  // A hoodie with long sleeves, its hood lying on the back, on the form with arms. Fleece or
  // cotton jersey; plain or striped, as hoodies are.
  {
    id: 'hoodie',
    displays: ['form', 'hanger', 'mannequin'],
    fabrics: ['fleece', 'jersey'],
    prints: ['none', 'stripes'],
    form: 'arms',
    armsDown: 0.4,
  },
  // A button-up shirt: collar, placket, long sleeves with cuffs and a curved shirttail hem, on the
  // form with arms, or on the hanger. Woven: cotton poplin, satin or chiffon; plain, striped or
  // gingham, as shirts are.
  {
    id: 'shirt',
    displays: ['form', 'hanger', 'mannequin'],
    fabrics: ['cotton', 'satin', 'chiffon'],
    prints: ['none', 'stripes', 'gingham'],
    form: 'arms',
    armsDown: 0.67,
  },
  // Straight-leg jeans on the legs form, held up by the waistband, sized by waist and hips. Denim
  // only, plain or with a stripe; raw indigo by default, or black, a light wash or white.
  {
    id: 'jeans',
    displays: ['legs', 'mannequin'],
    fabrics: ['denim'],
    prints: ['none', 'stripes'],
    form: 'legs',
    walks: true,
    sizing: 'bottom',
    colors: ['indigo', 'midnight', 'dusty-blue', 'ivory'],
  },
  // A flared, near-circle skirt on a waistband, to just below the knee, on the legs form: its waist
  // and hips are what the skirt is sized by, and its legs fill the skirt the way a wearer's do. In
  // the fabrics circle skirts are made in, light to heavy, and any print. Every swatch, wine first:
  // ivory on the ivory form hid the folds.
  {
    id: 'skirt',
    displays: ['legs', 'mannequin'],
    fabrics: ['satin', 'chiffon', 'cotton', 'jersey', 'velvet'],
    prints: PRINTS,
    form: 'legs',
    walks: true,
    sizing: 'bottom',
    colors: ['wine', 'midnight', 'indigo', 'dusty-blue', 'sage', 'champagne', 'blush', 'ivory'],
  },
];

/** The kind with this id (the first one if the id is unknown). */
export function garmentById(id: GarmentId): GarmentKind {
  return GARMENTS.find((g) => g.id === id) ?? GARMENTS[0];
}

/**
 * How much more than a fabric's contact thickness a flat-cut double layer (a top's sleeves on the
 * hanger) keeps between its front and back. Twice, so a fold's radius is at least the contact
 * thickness: Veil keeps each vertex that far from the nearest triangle but exempts pairs already
 * that close at rest, and those could pass through each other at a tighter fold.
 */
const LAYER_GAP_PER_THICKNESS = 2;

/**
 * The largest contact thickness among the fabrics a kind of garment is offered in, meters (see
 * `contactThickness`). The mesh is the same for every fabric, so the thickest one sets its gaps.
 */
export function garmentContactThickness(garment: GarmentId): number {
  const kind = GARMENTS.find((g) => g.id === garment);
  if (!kind) throw new Error(`Unknown garment: ${garment}`);
  return Math.max(...kind.fabrics.map((f) => contactThickness(fabricById(f))));
}

/**
 * How far apart the front and back of a flat-cut layer are built for a kind of garment, meters:
 * twice its contact thickness (hoodie 8 mm, tee and shirt 6 mm).
 */
export function flatLayerGap(garment: GarmentId): number {
  return LAYER_GAP_PER_THICKNESS * garmentContactThickness(garment);
}
