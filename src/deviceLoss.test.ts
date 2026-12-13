import { describe, expect, it } from 'vitest';
import {
  AGAIN_WITHIN_MS,
  LOSS_NOTE_KEY,
  leaveLossNote,
  reloadMode,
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
  const note: LossNote = {
    at: 1000,
    failed: 'NeDO',
    webgl: false,
    reason: 'destroyed: Device was destroyed.',
  };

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

  it('reloads with WebGPU on a first loss, and without it when lost again right after', () => {
    expect(reloadMode(null, 5000)).toBe('webgpu');
    expect(reloadMode(note, note.at + 2000)).toBe('webgl');
    // Much later it is a new, unrelated loss.
    expect(reloadMode(note, note.at + AGAIN_WITHIN_MS + 1)).toBe('webgpu');
  });
});
