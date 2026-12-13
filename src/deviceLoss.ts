/*
 * What happens when the GPU device is lost (a driver reset, a software adapter giving up halfway
 * through NeDO's start, a phone reclaiming memory). Nothing drawn with a lost device comes back,
 * and every engine renders through the same device, so the only way back is a fresh device: the
 * page reloads with the same state (the URL mirrors it). If an engine was starting when the device
 * went, it is the likely cause, so the reload runs an engine that simulates on the CPU instead.
 * A note in session storage carries the reason across the reload, and stops a reload loop.
 */

/** Session storage key of the note a reload after a lost device leaves. */
export const LOSS_NOTE_KEY = 'cloth.device-lost';

/** Losing the device again this soon after such a reload stops there instead of reloading again. */
export const LOOP_GUARD_MS = 30_000;

/** What a reload after a lost GPU device leaves for the next page. */
export interface LossNote {
  /** When the device was lost, ms since the epoch. */
  readonly at: number;
  /** Name of the engine that was starting when it happened (avoided after the reload), or null. */
  readonly failed: string | null;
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
    return typeof note.at === 'number'
      ? { at: note.at, failed: note.failed ?? null, reason: note.reason ?? '' }
      : null;
  } catch {
    return null;
  }
}

/** Leaves `note` for the page after the reload. */
export function leaveLossNote(storage: Pick<Storage, 'setItem'>, note: LossNote): void {
  storage.setItem(LOSS_NOTE_KEY, JSON.stringify(note));
}

/** Whether to reload after a loss at `now`, given the note the previous reload left (if any). */
export function shouldReload(previous: LossNote | null, now: number): boolean {
  return previous === null || now - previous.at > LOOP_GUARD_MS;
}
