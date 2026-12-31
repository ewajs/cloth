import type { FabricId } from '../engines/types';
import { garmentById, type GarmentId } from '../garments/garments';
import type { ChipOption } from './chip-group';
import type { EngineOption } from './engine-picker';
import { fabricLabel } from './labels';

/*
 * What can stand on the right while comparing, for the menu (engines), the Fabric tab (fabrics) and
 * the phone's folded sheet (either).
 */

/** The other engines this browser runs. */
export function otherEngines(engines: readonly EngineOption[], id: string | null): ChipOption[] {
  return engines
    .filter((e) => e.supported && e.info.id !== id)
    .map((e) => ({ id: e.info.id, label: e.info.name }));
}

/** The other fabrics the garment is made in. */
export function otherFabrics(garment: GarmentId, fabric: FabricId): ChipOption[] {
  return garmentById(garment)
    .fabrics.filter((id) => id !== fabric)
    .map((id) => ({ id, label: fabricLabel(id) }));
}
