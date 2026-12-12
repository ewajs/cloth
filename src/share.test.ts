import { describe, expect, it } from 'vitest';
import { photoCrop, photoFileName } from './share';

describe('photoFileName', () => {
  it('names the photo after what is on stage', () => {
    expect(photoFileName({ style: 'maxi', fabric: 'trim', color: 'dusty-blue' })).toBe(
      'nightgown-maxi-trim-dusty-blue.png',
    );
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
