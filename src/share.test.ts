import { describe, expect, it } from 'vitest';
import { photoCrop, photoFileName } from './share';

describe('photoFileName', () => {
  it('names the photo after what is on stage', () => {
    const setup = { style: 'maxi', fabric: 'trim', color: 'dusty-blue', compare: false } as const;
    expect(photoFileName(setup)).toBe('nightgown-maxi-trim-dusty-blue.png');
    expect(photoFileName({ ...setup, compare: true })).toBe(
      'nightgown-maxi-trim-dusty-blue-compare.png',
    );
  });

  it('names a custom color by its hex digits', () => {
    const setup = { style: 'slip', fabric: 'satin', color: '#c45a3b', compare: false } as const;
    expect(photoFileName(setup)).toBe('nightgown-slip-satin-c45a3b.png');
  });

  it('names a clip with its video extension', () => {
    const setup = { style: 'slip', fabric: 'lace', color: 'wine', compare: false } as const;
    expect(photoFileName(setup, 'mp4')).toBe('nightgown-slip-lace-wine.mp4');
  });
});

describe('photoCrop', () => {
  it('takes a centered portrait from a wide screen', () => {
    expect(photoCrop(2800, 1800)).toEqual({ x: 680, y: 0, width: 1440, height: 1800 });
  });

  it('takes a centered portrait from a tall phone screen', () => {
    expect(photoCrop(1080, 2400)).toEqual({ x: 0, y: 525, width: 1080, height: 1350 });
  });

  it('keeps an exact 4:5 frame whole', () => {
    expect(photoCrop(800, 1000)).toEqual({ x: 0, y: 0, width: 800, height: 1000 });
  });
});
