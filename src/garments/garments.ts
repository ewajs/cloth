import { FABRICS } from '../fabrics';
import { PRINTS } from '../scene/print';
import type { GarmentRules } from '../state';

/** Id of a kind of garment, as it appears in the URL (`?garment=tee`). */
export type GarmentId = 'nightgown' | 'tee' | 'hoodie' | 'shirt';

/**
 * A kind of garment and what it can be shown on and made of (see `GarmentRules`). Each kind offers
 * only the fabrics and prints it is really made in (jeans come in denim, not lace), so every
 * combination the panel offers reads as a real garment. The first of each list is the default when
 * the visitor switches to this kind; only nightgowns have silhouettes to pick (`STYLES`).
 */
export interface GarmentKind extends GarmentRules {
  readonly id: GarmentId;
  /**
   * Whether the dress form has its A-pose arms for this garment (tops: sleeves hang around them).
   * Nightgowns go on the armless form.
   */
  readonly armsOnForm: boolean;
}

/** The kinds of garment, in panel order (names: src/ui/labels.ts). The first is the default. */
export const GARMENTS: readonly GarmentKind[] = [
  {
    id: 'nightgown',
    displays: ['hanger', 'form'],
    // Every fabric but fleece (a hoodie's): jersey nightgowns are common, fleece ones less so.
    fabrics: FABRICS.map((f) => f.id).filter((id) => id !== 'fleece'),
    prints: PRINTS,
    hasStyles: true,
    armsOnForm: false,
  },
  // A crew-neck tee with short sleeves, on the form with arms.
  {
    id: 'tee',
    displays: ['form'],
    fabrics: ['jersey', 'cotton'],
    prints: PRINTS,
    hasStyles: false,
    armsOnForm: true,
  },
  // A hoodie with long sleeves, its hood lying on the back, on the form with arms. Fleece or
  // cotton jersey; plain or striped, as hoodies are.
  {
    id: 'hoodie',
    displays: ['form'],
    fabrics: ['fleece', 'jersey'],
    prints: ['none', 'stripes'],
    hasStyles: false,
    armsOnForm: true,
  },
  // A button-up shirt: collar, placket, long sleeves with cuffs and a curved shirttail hem, on the
  // form with arms. Woven: cotton poplin, satin or chiffon; plain, striped or gingham, as shirts
  // are.
  {
    id: 'shirt',
    displays: ['form'],
    fabrics: ['cotton', 'satin', 'chiffon'],
    prints: ['none', 'stripes', 'gingham'],
    hasStyles: false,
    armsOnForm: true,
  },
];

/** The kind with this id (the first one if the id is unknown). */
export function garmentById(id: GarmentId): GarmentKind {
  return GARMENTS.find((g) => g.id === id) ?? GARMENTS[0];
}
