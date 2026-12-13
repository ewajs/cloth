import { describe, expect, it } from 'vitest';
import {
  LOOP_GUARD_MS,
  LOSS_NOTE_KEY,
  leaveLossNote,
  shouldReload,
  takeLossNote,
  type LossNote,
} from './deviceLoss';

/** A Map-backed stand-in for session storage. */
function memoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

describe('device loss', () => {
  const note: LossNote = { at: 1000, failed: 'NeDO', reason: 'destroyed: Device was destroyed.' };

  it('carries the note across one reload, then forgets it', () => {
    const storage = memoryStorage();
    leaveLossNote(storage, note);
    expect(takeLossNote(storage)).toEqual(note);
    expect(takeLossNote(storage)).toBeNull();
  });

  it('ignores a note it cannot read', () => {
    const storage = memoryStorage();
    storage.setItem(LOSS_NOTE_KEY, '{not json');
    expect(takeLossNote(storage)).toBeNull();
    storage.setItem(LOSS_NOTE_KEY, '{"failed":"NeDO"}');
    expect(takeLossNote(storage)).toBeNull();
  });

  it('reloads on a first loss, but not again right after a reload (no loop)', () => {
    expect(shouldReload(null, 5000)).toBe(true);
    expect(shouldReload(note, note.at + 2000)).toBe(false);
    expect(shouldReload(note, note.at + LOOP_GUARD_MS + 1)).toBe(true);
  });
});
