/** Pixel ratios to fall back through, best first (never above the screen's own, nor above 2). */
const RATIOS = [2, 1.5, 1.25, 1] as const;
/** Frame rate below which the picture is visibly not smooth on any display. */
const LOW_FPS = 50;
/** Frames are averaged over windows this long, seconds. */
const WINDOW_S = 1;
/** Consecutive slow windows before stepping down (so one hitch does not cost resolution). */
const SLOW_WINDOWS = 2;
/** Time ignored after a reset or a step, seconds: loading, compiling and resizing hitch. */
const SETTLE_S = 2;

/** The part of the renderer this needs. */
export interface PixelRatioTarget {
  setPixelRatio(ratio: number): void;
}

/**
 * Keeps the frame rate up by lowering the render resolution when frames are slow: a learned
 * solver and a Retina-sized render share one GPU, and on phones and older laptops they do not
 * both fit. It only ever steps down, from the screen's pixel ratio (at most 2) to 1.5, 1.25 and 1,
 * so it never oscillates; `reset()` (on every engine switch) starts again from the best ratio,
 * because each engine loads the GPU differently.
 */
export class AdaptiveResolution {
  readonly #target: PixelRatioTarget;
  readonly #ratios: readonly number[];
  #index = 0;
  #settle = SETTLE_S;
  #frames = 0;
  #elapsed = 0;
  #slow = 0;

  constructor(target: PixelRatioTarget, screenRatio: number) {
    this.#target = target;
    const best = Math.min(Math.max(screenRatio, 1), RATIOS[0]);
    this.#ratios = [best, ...RATIOS.filter((r) => r < best)];
    target.setPixelRatio(best);
  }

  /** The pixel ratio rendering at now. */
  get ratio(): number {
    return this.#ratios[this.#index];
  }

  /** Goes back to the best ratio and starts measuring again. */
  reset(): void {
    if (this.#index !== 0) {
      this.#index = 0;
      this.#target.setPixelRatio(this.ratio);
    }
    this.#restart();
  }

  /** Call once per rendered frame with its duration, seconds. */
  frame(dt: number): void {
    if (this.#settle > 0) {
      this.#settle -= dt;
      return;
    }
    this.#frames++;
    this.#elapsed += dt;
    if (this.#elapsed < WINDOW_S) return;
    const fps = this.#frames / this.#elapsed;
    this.#frames = 0;
    this.#elapsed = 0;
    this.#slow = fps < LOW_FPS ? this.#slow + 1 : 0;
    if (this.#slow >= SLOW_WINDOWS && this.#index < this.#ratios.length - 1) {
      this.#index++;
      this.#target.setPixelRatio(this.ratio);
      this.#restart();
    }
  }

  #restart(): void {
    this.#settle = SETTLE_S;
    this.#frames = 0;
    this.#elapsed = 0;
    this.#slow = 0;
  }
}
