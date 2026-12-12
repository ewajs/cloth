/**
 * Replaces `nedo-web-sim/dist/weights/index.js` at build time (see `vite.config.ts`).
 *
 * The upstream module inlines every checkpoint as base64 data URLs (~5 MB of JS). We swap it for
 * this stub, which loads only the deformable FP16 checkpoint as a separate asset.
 */
import { parseNedoWeights, type ParsedNedoWeights } from 'nedo-web-sim';
import { NEDO_WEIGHTS_URL, fetchNedoWeights } from './weightsSource';

export const DEFAULT_WEIGHTS_FP16_URL = new URL(NEDO_WEIGHTS_URL, location.href);
export const DEFAULT_WEIGHTS_FP32_URL = DEFAULT_WEIGHTS_FP16_URL;

let parsed: Promise<ParsedNedoWeights> | null = null;

/** The FP16 checkpoint is used for both precisions (the solver upcasts as needed). */
export function loadDefaultWeights(): Promise<ParsedNedoWeights> {
  parsed ??= fetchNedoWeights().then((buf) => parseNedoWeights(buf));
  return parsed;
}

export function loadRigidWeights(): Promise<never> {
  return Promise.reject(new Error('Rigid-body weights are not included in this demo.'));
}

export function loadLocalDeformableWeights(): Promise<never> {
  return Promise.reject(new Error('Local deformable weights are not included in this demo.'));
}
