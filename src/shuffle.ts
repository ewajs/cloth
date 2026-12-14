import { swatches } from './fabrics';
import { garmentById } from './garments/garments';
import { STYLES, TEE_STYLES } from './garments/styles';
import type { AppState } from './state';

/** The fields Shuffle picks: what the garment is, not where or how it is shown. */
export type Look = Pick<AppState, 'garment' | 'style' | 'teeStyle' | 'fabric' | 'print' | 'color'>;

/** How often a shuffled look is plain rather than printed: most nightwear is. */
const PLAIN_ODDS = 0.4;

/**
 * A random look for the Shuffle button, for the same kind of garment, in the fabrics and prints it
 * is offered in. Style (for nightgowns and the tee), fabric and color change whenever there is another one, so
 * every press visibly does something; the color is one of the garment's swatches, which are chosen
 * to look good on every fabric. Some looks are plain, the rest get any print the garment has.
 */
export function shuffleLook(current: Look, random: () => number = Math.random): Look {
  const pick = <T>(options: readonly T[]): T => options[Math.floor(random() * options.length)];
  const other = <T>(options: readonly T[], now: T): T => {
    const others = options.filter((o) => o !== now);
    return others.length > 0 ? pick(others) : now;
  };
  const kind = garmentById(current.garment);
  const printed = kind.prints.filter((p) => p !== 'none');
  return {
    garment: current.garment,
    style:
      kind.styleKey === 'style'
        ? other(
            STYLES.map((s) => s.id),
            current.style,
          )
        : current.style,
    teeStyle:
      kind.styleKey === 'teeStyle'
        ? other(
            TEE_STYLES.map((s) => s.id),
            current.teeStyle,
          )
        : current.teeStyle,
    fabric: other(kind.fabrics, current.fabric),
    print: printed.length === 0 || random() < PLAIN_ODDS ? 'none' : pick(printed),
    color: other(
      swatches(kind.colors).map((c) => c.id),
      current.color,
    ),
  };
}
