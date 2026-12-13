import { COLORS, FABRICS } from './fabrics';
import { STYLES } from './garments/styles';
import { PRINTS } from './scene/print';
import type { AppState } from './state';

/** The fields Shuffle picks: what the garment is, not where or how it is shown. */
export type Look = Pick<AppState, 'style' | 'fabric' | 'print' | 'color'>;

/** How often a shuffled look is plain rather than printed: most nightwear is. */
const PLAIN_ODDS = 0.4;

/**
 * A random look for the Shuffle button. Style, fabric and color always change, so every press
 * visibly does something; the color is one of the swatches, which are chosen to look good on every
 * fabric. Some looks are plain, the rest get any print.
 */
export function shuffleLook(current: Look, random: () => number = Math.random): Look {
  const pick = <T>(options: readonly T[]): T => options[Math.floor(random() * options.length)];
  const other = <T>(options: readonly T[], now: T): T => pick(options.filter((o) => o !== now));
  const printed = PRINTS.filter((p) => p !== 'none');
  return {
    style: other(
      STYLES.map((s) => s.id),
      current.style,
    ),
    fabric: other(
      FABRICS.map((f) => f.id),
      current.fabric,
    ),
    print: random() < PLAIN_ODDS ? 'none' : pick(printed),
    color: other(
      COLORS.map((c) => c.id),
      current.color,
    ),
  };
}
