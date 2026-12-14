/*
 * Telling when an engine is too slow to be the default on this device, and remembering it.
 *
 * The default engine on WebGPU (Veil) is the best wherever it runs well, but some devices give it
 * WebGPU and then run it at a few frames per second (Chrome on Linux validates every indirect
 * dispatch on the CPU, about 0.6 ms each: NeDO issues about 530 per frame, docs/verification.md).
 * Below about 15 fps a lower render resolution can't rescue it (AdaptiveResolution handles 15–50),
 * so the demo switches to Jolt instead, says why, and remembers it for this browser and engine.
 */

/** Frame rate below which an engine is too slow to show: the cloth stutters instead of moving. */
const SLOW_FPS = 15;
/** Frames are counted over windows this long, seconds. */
const WINDOW_S = 1;
/** Consecutive slow windows before the guard trips (a hitch or two never does). */
const SLOW_WINDOWS = 3;
/** Time ignored after an engine starts or a pause ends, seconds: loading and compiling hitch. */
const WARM_UP_S = 3;
/**
 * A frame longer than this is a hitch (a shader compiling, a garment rebuilding), not a frame
 * rate, and is skipped. One second, not less: a device that renders at 1–2 fps must still trip.
 */
const HITCH_S = 1;

/**
 * Watches the frame rate of the running engine and trips once when it stays below 15 fps for three
 * consecutive seconds, after a 3 s warm-up. Frames while `paused` (a hidden tab, an engine or
 * display loading, a clip recording, two stages side by side) don't count, and the warm-up starts
 * again when the pause ends, because each of those changes what the GPU is doing.
 *
 * Pure: `main.ts` feeds it every frame's duration and decides what tripping means.
 */
export class SlowEngineGuard {
  #warmUp = WARM_UP_S;
  #frames = 0;
  #elapsed = 0;
  #slow = 0;
  #tripped = false;
  #paused = false;

  /** Starts watching from scratch: call when an engine starts. */
  reset(): void {
    this.#tripped = false;
    this.#restart();
  }

  /**
   * Call once per rendered frame with its duration, seconds. Returns the measured frame rate the
   * one time the guard trips, `null` otherwise.
   */
  frame(dt: number, paused: boolean): number | null {
    if (paused) {
      this.#paused = true;
      return null;
    }
    if (this.#paused) {
      this.#paused = false;
      this.#restart();
    }
    if (this.#tripped || dt > HITCH_S) return null;
    if (this.#warmUp > 0) {
      this.#warmUp -= dt;
      return null;
    }
    this.#frames++;
    this.#elapsed += dt;
    if (this.#elapsed < WINDOW_S) return null;
    const fps = this.#frames / this.#elapsed;
    this.#frames = 0;
    this.#elapsed = 0;
    this.#slow = fps < SLOW_FPS ? this.#slow + 1 : 0;
    if (this.#slow < SLOW_WINDOWS) return null;
    this.#tripped = true;
    return fps;
  }

  #restart(): void {
    this.#warmUp = WARM_UP_S;
    this.#frames = 0;
    this.#elapsed = 0;
    this.#slow = 0;
  }
}

/** localStorage key remembering that engine `id` was too slow in this browser. */
export const slowRecordKey = (id: string): string => `cloth.slow.${id}`;

/** The key used when only NeDO could be the default; `migrateSlowRecord` moves it. */
const LEGACY_SLOW_KEY = 'cloth.nedo-slow';

/** What is remembered: which browser (its user agent), how fast the engine ran, and when. */
export interface SlowRecord {
  readonly ua: string;
  readonly fps: number;
  /** Milliseconds since the epoch. */
  readonly at: number;
}

/** The part of `Storage` this needs (a fake in tests). */
export type RecordStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Moves a record from before Veil (`cloth.nedo-slow`) to NeDO's own key, once. */
export function migrateSlowRecord(storage: RecordStorage | null): void {
  try {
    const raw = storage?.getItem(LEGACY_SLOW_KEY);
    if (!raw) return;
    storage?.setItem(slowRecordKey('nedo'), raw);
    storage?.removeItem(LEGACY_SLOW_KEY);
  } catch {
    // Storage can be blocked: nothing to move.
  }
}

/**
 * Whether engine `id` was found too slow in this browser before: a record exists for exactly this
 * user agent. A new browser version (a new user agent) measures again, since an update may fix it.
 */
export function wasSlow(storage: RecordStorage | null, id: string, ua: string): boolean {
  try {
    const raw = storage?.getItem(slowRecordKey(id));
    if (!raw) return false;
    const record = JSON.parse(raw) as Partial<SlowRecord>;
    return record.ua === ua;
  } catch {
    return false;
  }
}

/** Remembers that engine `id` ran at `fps` in this browser. */
export function rememberSlow(
  storage: RecordStorage | null,
  id: string,
  ua: string,
  fps: number,
  at: number,
): void {
  const record: SlowRecord = { ua, fps: Math.round(fps), at };
  try {
    storage?.setItem(slowRecordKey(id), JSON.stringify(record));
  } catch {
    // Storage can be blocked (private mode, embedded browsers): the next visit measures again.
  }
}

/** Forgets it ("Try Veil anyway"). */
export function forgetSlow(storage: RecordStorage | null, id: string): void {
  try {
    storage?.removeItem(slowRecordKey(id));
  } catch {
    // Nothing to forget where storage is blocked.
  }
}

/** `localStorage`, or `null` where reading it throws (some embedded browsers). */
export function localStore(): RecordStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
