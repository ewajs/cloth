import { describe, expect, it } from 'vitest';
import { CLIP_SECONDS, clipExtension, clipMimeType, clipSize, clipSway } from './clip';

describe('clipMimeType', () => {
  it('prefers MP4, then WebM', () => {
    expect(clipMimeType(() => true)).toMatch(/^video\/mp4/);
    expect(clipMimeType((type) => type.startsWith('video/webm'))).toBe('video/webm;codecs=vp9');
  });

  it('is null when nothing can be recorded', () => {
    expect(clipMimeType(() => false)).toBeNull();
  });
});

describe('clipExtension', () => {
  it('names the file after the container', () => {
    expect(clipExtension('video/mp4;codecs=avc1')).toBe('mp4');
    expect(clipExtension('video/webm;codecs=vp9')).toBe('webm');
  });
});

describe('clipSize', () => {
  it('scales a tall crop down to the height cap, keeping its shape', () => {
    expect(clipSize(1440, 1800)).toEqual({ width: 1080, height: 1350 });
  });

  it('keeps a small crop as it is, rounded to even pixels', () => {
    expect(clipSize(721, 901)).toEqual({ width: 722, height: 902 });
  });
});

describe('clipSway', () => {
  it('starts and ends where the camera was, so the clip loops', () => {
    expect(clipSway(0)).toBe(0);
    expect(clipSway(CLIP_SECONDS)).toBeCloseTo(0, 12);
  });

  it('swings to one side, then the other, within 35°', () => {
    expect(clipSway(CLIP_SECONDS / 4)).toBeCloseTo((35 * Math.PI) / 180);
    expect(clipSway((3 * CLIP_SECONDS) / 4)).toBeCloseTo((-35 * Math.PI) / 180);
  });
});
