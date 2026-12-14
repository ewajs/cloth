import { DEFAULT_SLIP, type SlipParams } from './slip';
import { DEFAULT_TEE, FITTED_TEE, type TopParams } from './top';

export type StyleId = 'slip' | 'long-v' | 'babydoll' | 'maxi' | 'chemise' | 'tank';

export interface GarmentStyle {
  readonly id: StyleId;
  readonly params: SlipParams;
}

/** Rings per meter of length, so every style keeps about the same cloth resolution. */
const ROWS_PER_METER = 40;

function style(id: StyleId, overrides: Partial<SlipParams>): GarmentStyle {
  const params = { ...DEFAULT_SLIP, ...overrides };
  return { id, params: { ...params, rows: Math.round(params.length * ROWS_PER_METER) } };
}

/** Nightgown silhouettes offered in the panel, all built by `buildSlip` (names: src/ui/labels.ts). */
export const STYLES: readonly GarmentStyle[] = [
  style('slip', { neckline: 'scoop', neckDepth: 0.03 }),
  style('long-v', {
    length: 1.3,
    hemHalfWidth: 0.36,
    hemHalfDepth: 0.09,
    neckline: 'v',
    neckDepth: 0.13,
  }),
  style('babydoll', {
    length: 0.6,
    hemHalfWidth: 0.4,
    hemHalfDepth: 0.13,
    neckline: 'scoop',
    neckDepth: 0.06,
  }),
  // A long, flowing gown whose back falls lower than the front (a high-low hem).
  style('maxi', {
    length: 1.18,
    hemHalfWidth: 0.42,
    hemHalfDepth: 0.14,
    neckline: 'v',
    neckDepth: 0.09,
    hemDrop: 0.09,
  }),
  // A short chemise with side slits that open as it moves.
  style('chemise', {
    length: 0.78,
    hemHalfWidth: 0.35,
    hemHalfDepth: 0.1,
    neckline: 'scoop',
    neckDepth: 0.05,
    slitHeight: 0.24,
  }),
  // The classic cotton nightgown: wide straps, a higher scoop and deeper armholes.
  style('tank', {
    length: 1.02,
    hemHalfWidth: 0.34,
    hemHalfDepth: 0.1,
    neckline: 'scoop',
    neckDepth: 0.07,
    strapColumns: 4,
    armholeDepth: 0.08,
  }),
];

export function styleById(id: StyleId): GarmentStyle {
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}

/** Id of a tee style, as it appears in the URL (`?garment=tee&style=fitted`). */
export type TeeStyleId = 'oversized' | 'fitted';

export interface TeeStyle {
  readonly id: TeeStyleId;
  readonly params: TopParams;
}

/**
 * Tee styles offered in the panel, the first the default, both built by `buildTop` (names:
 * src/ui/labels.ts): the relaxed drop-shoulder tee and a fitted one with set-in shoulders.
 */
export const TEE_STYLES: readonly TeeStyle[] = [
  { id: 'oversized', params: DEFAULT_TEE },
  { id: 'fitted', params: FITTED_TEE },
];

export function teeStyleById(id: TeeStyleId): TeeStyle {
  return TEE_STYLES.find((s) => s.id === id) ?? TEE_STYLES[0];
}
