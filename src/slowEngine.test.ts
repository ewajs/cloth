import { describe, expect, it } from 'vitest';
import {
  SlowEngineGuard,
  forgetSlow,
  migrateSlowRecord,
  rememberSlow,
  slowRecordKey,
  wasSlow,
  type RecordStorage,
} from './slowEngine';

/** Feeds `seconds` of frames at `fps`; returns what the guard returned when it tripped, if it did. */
function run(guard: SlowEngineGuard, fps: number, seconds: number, paused = false): number | null {
  let tripped: number | null = null;
  for (let t = 0; t < seconds; t += 1 / fps) tripped = guard.frame(1 / fps, paused) ?? tripped;
  return tripped;
}

/** An in-memory `Storage`. */
function memoryStorage(): RecordStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('SlowEngineGuard', () => {
  it('never trips while the engine is fast enough', () => {
    const guard = new SlowEngineGuard();
    expect(run(guard, 60, 30)).toBeNull();
    expect(run(guard, 16, 30)).toBeNull();
  });

  it('trips once, with the measured frame rate, after three slow seconds past the warm-up', () => {
    const guard = new SlowEngineGuard();
    expect(run(guard, 4, 5.4)).toBeNull(); // 3 s warm-up + under 3 s of windows
    const fps = run(guard, 4, 1.1);
    expect(fps).toBeCloseTo(4, 0);
    expect(run(guard, 4, 30)).toBeNull(); // only once
  });

  it('ignores the warm-up, however slow', () => {
    const guard = new SlowEngineGuard();
    expect(run(guard, 2, 2.9)).toBeNull();
    expect(run(guard, 60, 10)).toBeNull();
  });

  it('needs three consecutive slow seconds: a fast one in between starts the count again', () => {
    const guard = new SlowEngineGuard();
    run(guard, 60, 3);
    expect(run(guard, 8, 2)).toBeNull();
    expect(run(guard, 60, 1)).toBeNull();
    expect(run(guard, 8, 2)).toBeNull();
    expect(run(guard, 8, 1.2)).not.toBeNull();
  });

  it('skips hitches longer than a second, but counts genuinely slow frames', () => {
    const guard = new SlowEngineGuard();
    run(guard, 60, 3);
    for (let i = 0; i < 10; i++) {
      expect(guard.frame(2, false)).toBeNull(); // a 2 s compile, ten times
      run(guard, 60, 0.5);
    }
    const slow = new SlowEngineGuard();
    run(slow, 60, 3);
    expect(run(slow, 1.5, 6)).toBeCloseTo(1.5, 1);
  });

  it('pauses (hidden tab, loading, recording, comparing), then warms up again', () => {
    const guard = new SlowEngineGuard();
    run(guard, 60, 3);
    expect(run(guard, 4, 10, true)).toBeNull();
    expect(run(guard, 4, 2.9)).toBeNull(); // the warm-up again
    expect(run(guard, 4, 4)).not.toBeNull();
  });

  it('watches again from scratch after reset()', () => {
    const guard = new SlowEngineGuard();
    expect(run(guard, 4, 7)).not.toBeNull();
    guard.reset();
    expect(run(guard, 4, 2.9)).toBeNull();
    expect(run(guard, 4, 4)).not.toBeNull();
  });
});

describe('the slow record', () => {
  const ua = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/158.0.0.0';

  it('is remembered for this user agent only', () => {
    const storage = memoryStorage();
    expect(wasSlow(storage, 'veil', ua)).toBe(false);
    rememberSlow(storage, 'veil', ua, 3.6, 1000);
    expect(JSON.parse(storage.data.get(slowRecordKey('veil'))!)).toEqual({ ua, fps: 4, at: 1000 });
    expect(wasSlow(storage, 'veil', ua)).toBe(true);
    expect(wasSlow(storage, 'veil', ua.replace('158', '159'))).toBe(false);
  });

  it('is kept per engine', () => {
    const storage = memoryStorage();
    rememberSlow(storage, 'nedo', ua, 3, 1000);
    expect(wasSlow(storage, 'nedo', ua)).toBe(true);
    expect(wasSlow(storage, 'veil', ua)).toBe(false);
  });

  it("moves the record from before Veil to NeDO's key", () => {
    const storage = memoryStorage();
    const record = JSON.stringify({ ua, fps: 4, at: 1000 });
    storage.setItem('cloth.nedo-slow', record);
    migrateSlowRecord(storage);
    expect(storage.data.get('cloth.nedo-slow')).toBeUndefined();
    expect(wasSlow(storage, 'nedo', ua)).toBe(true);
    migrateSlowRecord(storage);
    expect(wasSlow(storage, 'nedo', ua)).toBe(true);
  });

  it('is forgotten on request', () => {
    const storage = memoryStorage();
    rememberSlow(storage, 'veil', ua, 3, 1000);
    forgetSlow(storage, 'veil');
    expect(wasSlow(storage, 'veil', ua)).toBe(false);
  });

  it('survives blocked or broken storage', () => {
    const blocked: RecordStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => rememberSlow(blocked, 'veil', ua, 3, 1)).not.toThrow();
    expect(() => forgetSlow(blocked, 'veil')).not.toThrow();
    expect(wasSlow(blocked, 'veil', ua)).toBe(false);
    expect(wasSlow(null, 'veil', ua)).toBe(false);
    const garbage = memoryStorage();
    garbage.setItem(slowRecordKey('veil'), '{not json');
    expect(wasSlow(garbage, 'veil', ua)).toBe(false);
  });
});
