import { describe, expect, it } from 'vitest';
import { isDesktopLinux } from './labels';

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
