import { describe, expect, it } from 'vitest';
import { JOLT_INFO as joltInfo } from '../engines/jolt/info';
import { NEDO_INFO as nedoInfo } from '../engines/nedo/info';
import { embedNote, isDesktopLinux } from './labels';

describe('isDesktopLinux', () => {
  it('is true for Chrome on desktop Linux', () => {
    expect(
      isDesktopLinux(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
      ),
    ).toBe(true);
  });

  it('is false for Android, ChromeOS, macOS and Windows', () => {
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (X11; CrOS x86_64 16181.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
    ]) {
      expect(isDesktopLinux(ua)).toBe(false);
    }
  });
});

describe('embedNote', () => {
  it("names NeDO and its weights' license in an embed running it", () => {
    expect(embedNote(true, nedoInfo)).toBe(
      'NeDO · Pretrained weights for non-commercial research use only.',
    );
  });

  it('says nothing for an engine without such weights, as after a fallback to Jolt', () => {
    expect(embedNote(true, joltInfo)).toBeNull();
  });

  it('says nothing before an engine runs, nor outside an embed (the panel has the note)', () => {
    expect(embedNote(true, null)).toBeNull();
    expect(embedNote(false, nedoInfo)).toBeNull();
  });
});
