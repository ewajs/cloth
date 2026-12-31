import { describe, expect, it } from 'vitest';
import { COMPARE_OFFSET, compareView, viewWindow } from './compareView';

describe('compareView', () => {
  it('keeps the display distance when the pair already fits a wide screen', () => {
    expect(compareView(32, 2.5, 3.5).distance).toBe(3.5);
  });

  it('backs off on a narrow screen until the pair fits', () => {
    const { distance } = compareView(32, 0.45, 3.5);
    const halfWidthSeen = distance * Math.tan((16 * Math.PI) / 180) * 0.45;
    expect(distance).toBeGreaterThan(3.5);
    expect(halfWidthSeen).toBeGreaterThan(COMPARE_OFFSET + 0.5);
  });

  it('shifts the image left by half the panel, and fits the pair in what is left', () => {
    const none = compareView(32, 1.55, 3.5);
    const covered = compareView(32, 1.55, 3.5, 0.24);
    expect(none.shift).toBe(0);
    expect(covered.shift).toBeCloseTo(0.12);
    expect(covered.distance).toBeGreaterThanOrEqual(none.distance);
  });
});

describe('viewWindow', () => {
  const [width, height] = [390, 844];
  /** Where a point of the whole picture lands on screen, both in pixels. */
  const onScreen = (px: number, py: number, framing: { shift: number; sheet: number }) => {
    const [x, y, w, h] = viewWindow(width, height, framing);
    return [((px - x) / w) * width, ((py - y) / h) * height];
  };

  it('is the whole picture with nothing in the way', () => {
    expect(viewWindow(width, height, { shift: 0, sheet: 0 })).toEqual([0, 0, width, height]);
  });

  it('shifts the image left by a fraction of the width', () => {
    expect(onScreen(195, 422, { shift: 0.1, sheet: 0 })[0]).toBeCloseTo(195 - 39);
  });

  it('centers the picture above the sheet, smaller, and never larger than it was', () => {
    const framing = { shift: 0, sheet: 0.45 };
    const [x, y] = onScreen(195, 422, framing);
    expect(x).toBeCloseTo(195);
    expect(y).toBeCloseTo((0.55 * 844) / 2);
    // A garment that filled the middle 80% of the height still fits above the sheet.
    expect(onScreen(195, 0.9 * 844, framing)[1]).toBeLessThan(0.55 * 844);
    expect(viewWindow(width, height, { shift: 0, sheet: 0.02 })[2]).toBe(width);
  });
});
