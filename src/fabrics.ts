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

/** Swatches offered in the panel. */
export const COLORS: readonly { readonly name: string; readonly hex: string }[] = [
  { name: 'Ivory', hex: '#efe7dc' },
  { name: 'Blush', hex: '#e3b2ab' },
  { name: 'Champagne', hex: '#d6bf9b' },
  { name: 'Sage', hex: '#a7b39b' },
  { name: 'Midnight', hex: '#25242b' },
];
