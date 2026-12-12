/**
 * Where NeDO's pretrained weights come from.
 *
 * The FP16 checkpoint ships inside the `nedo-web-sim` npm package (integrity checked by the
 * lockfile). Vite emits it as a separate ~227 KB asset, so it is only downloaded when the NeDO
 * engine is picked and never inflates the JS bundle. It is not committed to this repository.
 *
 * The authors ask that this checkpoint be treated as non-commercial / research-only
 * (https://github.com/zhojyu/nedo/issues/3); the UI says so next to the engine switch.
 */
import weightsUrl from 'nedo-web-sim/assets/weights/nedo-2026-12-05.fp16.nedw?url';

export const NEDO_WEIGHTS_URL: string = weightsUrl;

let cached: Promise<ArrayBuffer> | null = null;

/** Downloads the weights once per page load. */
export function fetchNedoWeights(): Promise<ArrayBuffer> {
  cached ??= fetch(NEDO_WEIGHTS_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`Could not load NeDO weights: HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .catch((err: unknown) => {
      cached = null; // allow a retry later
      throw err;
    });
  return cached;
}
