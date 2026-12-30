import type { ColliderSpec } from './engines/types';
import type { FormPose } from './scene/formMotion';
import type { Showcase, ShowcaseSnapshot } from './showcase';
import type { AppState } from './state';
import { failureText } from './failureText';
import './ui/debug-overlay';

/** The overlay's handle: `main.ts` calls `update` whenever the fps readout refreshes. */
export interface DebugOverlayHandle {
  update(fps: number, backend: string, pixelRatio: number, snapshot: ShowcaseSnapshot | null): void;
  /**
   * Shows why an engine failed to start, so it can be read on a phone without a desktop's
   * developer tools (NeDO on iPhone, docs/engines.md).
   */
  engineFailed(name: string, err: unknown): void;
}

/** Adds the `?debug` diagnostics overlay to the page. */
export function startDebugOverlay(): DebugOverlayHandle {
  const overlay = document.createElement('debug-overlay');
  document.body.append(overlay);
  return {
    engineFailed(name, err) {
      const message = err instanceof Error ? err.message : String(err);
      overlay.failure = `${name} failed: ${failureText(message)}`;
    },
    update(fps, backend, pixelRatio, snapshot) {
      overlay.stats = [
        { label: 'engine', value: snapshot?.engineId ?? 'loading' },
        { label: 'renderer', value: backend },
        { label: 'fps', value: String(fps) },
        { label: 'pixel ratio', value: String(pixelRatio) },
        { label: 'step (CPU)', value: snapshot ? `${snapshot.stepMs.toFixed(2)} ms` : '-' },
        ...(snapshot?.gpuStepMs != null
          ? [{ label: 'step (GPU)', value: `${snapshot.gpuStepMs.toFixed(2)} ms` }]
          : []),
        { label: 'vertices', value: snapshot ? String(snapshot.spec.positions.length / 3) : '-' },
        { label: 'triangles', value: snapshot ? String(snapshot.spec.triangles.length / 3) : '-' },
        { label: 'pinned', value: snapshot ? String(snapshot.spec.pinned.length) : '-' },
      ];
    },
  };
}

/**
 * What `window.cloth` offers under `?debug`, so browser tests (and curious developers in the
 * console) can check the cloth itself, not only the panel. Plain arrays, so it crosses
 * Playwright's `page.evaluate` boundary as JSON.
 */
export interface ClothDebugApi {
  state(): AppState;
  /** Active engine id, or `null` while none is loaded. */
  engineId(): string | null;
  /** When comparing, the engine id on the right, or `null` while none is loaded there. */
  partnerEngineId(): string | null;
  /** When comparing, the right cloth's latest positions in its own stage's space, or `null`. */
  partnerPositions(): number[] | null;
  /** Latest cloth positions on the CPU (a few frames old on GPU engines), flat `[x, y, z, ...]`. */
  positions(): number[] | null;
  /** Comparing sizes, the twin cloth's latest positions, in the same space, or `null`. */
  twinPositions(): number[] | null;
  /** The robe's latest positions, rest positions and triangles, or `null` while none is worn. */
  robe(): { positions: number[] | null; rest: number[]; triangles: number[] } | null;
  /** Rest positions the garment was built with, flat `[x, y, z, ...]`. */
  restPositions(): number[] | null;
  triangles(): number[] | null;
  pinned(): number[] | null;
  /** Every collider, where it is now (a moving form's colliders move). */
  colliders(): readonly ColliderSpec[];
  /** How far the camera is from the point it turns around, meters. */
  cameraDistance(): number;
  /** Where the form stands: its turn and lean from rest, radians, or `null` while nothing is loaded. */
  pose(): FormPose | null;
  /**
   * Runs the form's motion at `speed` times the turn's own speed, whatever the engines' limits
   * (`maxTurnSpeed`), to find what an engine takes; `null` goes back to the demo's.
   */
  motionSpeed(speed: number | null): void;
  /** Seconds into the clip being recorded, or `null` while none is (waiting to start, or keeping frames before it, included). */
  clipElapsed(): number | null;
}

declare global {
  interface Window {
    /** Diagnostics API, present only with `?debug`. */
    cloth?: ClothDebugApi;
  }
}

/** Exposes `window.cloth` (only called with `?debug`). */
export function installDebugApi(
  getState: () => AppState,
  showcase: Showcase,
  partner: () => Showcase | null,
  cameraDistance: () => number,
  motion: { speed: number | null },
  clipElapsed: () => number | null,
): void {
  const snap = () => showcase.snapshot();
  window.cloth = {
    state: getState,
    engineId: () => snap()?.engineId ?? null,
    partnerEngineId: () => partner()?.snapshot()?.engineId ?? null,
    partnerPositions: () => {
      const p = partner()?.snapshot()?.positions;
      return p ? Array.from(p) : null;
    },
    positions: () => {
      const p = snap()?.positions;
      return p ? Array.from(p) : null;
    },
    twinPositions: () => {
      const p = snap()?.twinPositions;
      return p ? Array.from(p) : null;
    },
    robe: () => {
      const r = snap()?.robe;
      return r
        ? {
            positions: r.positions && Array.from(r.positions),
            rest: Array.from(r.spec.positions),
            triangles: Array.from(r.spec.triangles),
          }
        : null;
    },
    restPositions: () => {
      const s = snap();
      return s ? Array.from(s.spec.positions) : null;
    },
    triangles: () => {
      const s = snap();
      return s ? Array.from(s.spec.triangles) : null;
    },
    pinned: () => {
      const s = snap();
      return s ? Array.from(s.spec.pinned) : null;
    },
    colliders: () => snap()?.colliders ?? [],
    cameraDistance,
    pose: () => snap()?.pose ?? null,
    motionSpeed: (speed) => {
      motion.speed = speed;
    },
    clipElapsed,
  };
}
