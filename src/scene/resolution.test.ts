import { describe, expect, it, vi } from 'vitest';
import { AdaptiveResolution } from './resolution';

/** Feeds `seconds` of frames at `fps`. */
function run(resolution: AdaptiveResolution, fps: number, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / fps) resolution.frame(1 / fps);
}

describe('AdaptiveResolution', () => {
  it('starts at the screen ratio, capped at 2', () => {
    const target = { setPixelRatio: vi.fn() };
    expect(new AdaptiveResolution(target, 3).ratio).toBe(2);
    expect(new AdaptiveResolution(target, 1.5).ratio).toBe(1.5);
    expect(target.setPixelRatio).toHaveBeenLastCalledWith(1.5);
  });

  it('keeps the resolution while frames are smooth', () => {
    const resolution = new AdaptiveResolution({ setPixelRatio: vi.fn() }, 2);
    run(resolution, 60, 20);
    expect(resolution.ratio).toBe(2);
  });

  it('ignores the first seconds (loading) and a single slow second', () => {
    const resolution = new AdaptiveResolution({ setPixelRatio: vi.fn() }, 2);
    run(resolution, 10, 1.9);
    run(resolution, 60, 3);
    run(resolution, 30, 1);
    run(resolution, 60, 3);
    expect(resolution.ratio).toBe(2);
  });

  it('steps down while frames stay slow, and stops at 1', () => {
    const target = { setPixelRatio: vi.fn() };
    const resolution = new AdaptiveResolution(target, 2);
    run(resolution, 30, 5);
    expect(resolution.ratio).toBe(1.5);
    run(resolution, 30, 30);
    expect(resolution.ratio).toBe(1);
    expect(target.setPixelRatio.mock.calls.map((c) => c[0] as number)).toEqual([2, 1.5, 1.25, 1]);
  });

  it('never steps back up on its own, but reset() does', () => {
    const resolution = new AdaptiveResolution({ setPixelRatio: vi.fn() }, 2);
    run(resolution, 30, 5);
    run(resolution, 120, 30);
    expect(resolution.ratio).toBe(1.5);
    resolution.reset();
    expect(resolution.ratio).toBe(2);
  });
});
