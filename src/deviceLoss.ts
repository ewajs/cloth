/*
 * What happens when the GPU device is lost (a driver reset, a software adapter giving up, a phone
 * reclaiming memory). Nothing drawn with a lost device comes back, and every engine renders
 * through the same device, so the only way back is a fresh one: the page reloads with the same
 * state (the URL mirrors it). If an engine was starting when the device went, it is the likely
 * cause, so the reload runs an engine that simulates on the CPU instead. If the device is lost
 * again right after such a reload, WebGPU itself is not working here: the page reloads once more
 * with WebGPU off for the rest of the tab's session, and the CPU engine draws with WebGL 2.
 * A note in session storage carries the reason across each reload.
 */

/** Session storage key of the note a reload after a lost device leaves. */
export const LOSS_NOTE_KEY = 'cloth.device-lost';

/** Session storage key set when WebGPU is off for this tab (`'1'`). */
export const WEBGL_ONLY_KEY = 'cloth.webgl-only';

/** A loss this soon after a reload for the previous one means WebGPU itself isn't working here. */
export const AGAIN_WITHIN_MS = 30_000;

/** What a reload after a lost GPU device leaves for the next page. */
export interface LossNote {
  /** When the device was lost, ms since the epoch. */
  readonly at: number;
  /** The engine that was starting when it happened, if the reload swapped it for another. */
  readonly failed: string | null;
  /** Whether the reload turned WebGPU off (the device was lost again right after a reload). */
  readonly webgl: boolean;
  /** The browser's reason and message, for `?debug`. */
  readonly reason: string;
}

/** Reads the note the last reload left, and removes it, so it is shown once. */
export function takeLossNote(storage: Pick<Storage, 'getItem' | 'removeItem'>): LossNote | null {
  const raw = storage.getItem(LOSS_NOTE_KEY);
  storage.removeItem(LOSS_NOTE_KEY);
  if (!raw) return null;
  try {
    const note = JSON.parse(raw) as Partial<LossNote>;
    if (typeof note.at !== 'number') return null;
    return {
      at: note.at,
      failed: note.failed ?? null,
      webgl: note.webgl === true,
      reason: note.reason ?? '',
    };
  } catch {
    return null;
  }
}

/** Leaves `note` for the page after the reload. */
export function leaveLossNote(storage: Pick<Storage, 'setItem'>, note: LossNote): void {
  storage.setItem(LOSS_NOTE_KEY, JSON.stringify(note));
}

/**
 * How to reload after a loss at `now`: with WebGPU as before, or (lost again right after the
 * previous reload) with WebGPU off.
 */
export function reloadMode(previous: LossNote | null, now: number): 'webgpu' | 'webgl' {
  return previous !== null && now - previous.at <= AGAIN_WITHIN_MS ? 'webgl' : 'webgpu';
}

/**
 * `sessionStorage`, or an empty stand-in that forgets on reload where reading it throws: an iframe
 * on another site, when the browser blocks third-party storage.
 */
export function sessionStore(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    return window.sessionStorage;
  } catch {
    const values = new Map<string, string>();
    return {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
    };
  }
}
