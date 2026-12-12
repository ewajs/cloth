import type { FabricId } from './engines/types';

/**
 * How each fabric looks. How it moves is up to each engine (see its own preset table), because
 * material parameters do not translate between solvers.
 */
export interface Fabric {
  readonly id: FabricId;
  readonly name: string;
  readonly roughness: number;
  /** Soft rim highlight typical of cloth (MeshPhysicalMaterial sheen). */
  readonly sheen: number;
  readonly sheenRoughness: number;
  /** Lace is see-through: the garment shader cuts a net of small holes into it. */
  readonly lace?: boolean;
}

export const FABRICS: readonly Fabric[] = [
  { id: 'satin', name: 'Satin', roughness: 0.32, sheen: 1, sheenRoughness: 0.22 },
  { id: 'modal', name: 'Modal', roughness: 0.7, sheen: 0.8, sheenRoughness: 0.5 },
  { id: 'cotton', name: 'Cotton', roughness: 0.92, sheen: 0.5, sheenRoughness: 0.75 },
  { id: 'lace', name: 'Lace', roughness: 0.6, sheen: 0.9, sheenRoughness: 0.4, lace: true },
];

export function fabricById(id: FabricId): Fabric {
  const fabric = FABRICS.find((f) => f.id === id);
  if (!fabric) throw new Error(`Unknown fabric: ${id}`);
  return fabric;
}

/** Id of a color swatch, as it appears in the URL (`?color=blush`). */
export type ColorId = 'ivory' | 'blush' | 'champagne' | 'sage' | 'midnight';

/** A color swatch offered in the panel. */
export interface FabricColor {
  readonly id: ColorId;
  readonly name: string;
  readonly hex: string;
}

/** Swatches offered in the panel. */
export const COLORS: readonly FabricColor[] = [
  { id: 'ivory', name: 'Ivory', hex: '#efe7dc' },
  { id: 'blush', name: 'Blush', hex: '#e3b2ab' },
  { id: 'champagne', name: 'Champagne', hex: '#d6bf9b' },
  { id: 'sage', name: 'Sage', hex: '#a7b39b' },
  { id: 'midnight', name: 'Midnight', hex: '#25242b' },
];

/** The swatch with this id (the first one if the id is unknown). */
export function colorById(id: ColorId): FabricColor {
  return COLORS.find((c) => c.id === id) ?? COLORS[0];
}
