import { DEFAULT_SLIP, type SlipParams } from './slip';

export type StyleId = 'slip' | 'long-v' | 'babydoll';

export interface GarmentStyle {
  readonly id: StyleId;
  readonly label: string;
  readonly params: SlipParams;
}

/** Rings per meter of length, so every style keeps about the same cloth resolution. */
const ROWS_PER_METER = 40;

function style(id: StyleId, label: string, overrides: Partial<SlipParams>): GarmentStyle {
  const params = { ...DEFAULT_SLIP, ...overrides };
  return { id, label, params: { ...params, rows: Math.round(params.length * ROWS_PER_METER) } };
}

/** Nightgown silhouettes offered in the panel, all built by `buildSlip`. */
export const STYLES: readonly GarmentStyle[] = [
  style('slip', 'Slip', { neckline: 'scoop', neckDepth: 0.03 }),
  style('long-v', 'Long V', {
    length: 1.3,
    hemHalfWidth: 0.36,
    hemHalfDepth: 0.09,
    neckline: 'v',
    neckDepth: 0.13,
  }),
  style('babydoll', 'Babydoll', {
    length: 0.6,
    hemHalfWidth: 0.4,
    hemHalfDepth: 0.13,
    neckline: 'scoop',
    neckDepth: 0.06,
  }),
];

export function styleById(id: StyleId): GarmentStyle {
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}
