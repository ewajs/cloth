import { describe, expect, it } from 'vitest';
import {
  CLIP_FADE_SECONDS,
  CLIP_SECONDS,
  clipExtension,
  clipFade,
  clipMimeType,
  clipSize,
  clipTurn,
} from './clip';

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

describe('clipTurn', () => {
  it('turns once at a steady speed, so the clip loops', () => {
    expect(clipTurn(0)).toBe(0);
    expect(clipTurn(CLIP_SECONDS / 4)).toBeCloseTo(Math.PI / 2);
    expect(clipTurn(CLIP_SECONDS)).toBeCloseTo(2 * Math.PI);
  });
});

describe('clipFade', () => {
  it('shows only the live frame until the fade starts', () => {
    expect(clipFade(0, CLIP_FADE_SECONDS)).toBe(0);
    expect(clipFade(CLIP_SECONDS - CLIP_FADE_SECONDS, CLIP_FADE_SECONDS)).toBe(0);
  });

  it('ends on the frame kept from before the start, getting there steadily', () => {
    expect(clipFade(CLIP_SECONDS - CLIP_FADE_SECONDS / 2, CLIP_FADE_SECONDS)).toBeCloseTo(0.5);
    expect(clipFade(CLIP_SECONDS, CLIP_FADE_SECONDS)).toBe(1);
  });

  it('never fades a clip without a fade (a standing form)', () => {
    expect(clipFade(CLIP_SECONDS, 0)).toBe(0);
  });
});
