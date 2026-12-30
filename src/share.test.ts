import { describe, expect, it } from 'vitest';
import { photoCrop, photoFileName } from './share';

describe('photoFileName', () => {
  it('names the photo after what is on stage', () => {
    const setup = {
      garment: 'nightgown',
      style: 'maxi',
      teeStyle: 'oversized',
      fabric: 'trim',
      color: 'dusty-blue',
      print: 'none',
      compare: null,
      versusFabric: null,
    } as const;
    expect(photoFileName(setup)).toBe('nightgown-maxi-trim-dusty-blue.png');
    expect(photoFileName({ ...setup, compare: 'sizes' })).toBe(
      'nightgown-maxi-trim-dusty-blue-sizes.png',
    );
    expect(photoFileName({ ...setup, compare: 'engines' })).toBe(
      'nightgown-maxi-trim-dusty-blue-compare.png',
    );
    expect(photoFileName({ ...setup, compare: 'fabrics', versusFabric: 'denim' })).toBe(
      'nightgown-maxi-trim-vs-denim-dusty-blue.png',
    );
  });

  it('names a custom color by its hex digits', () => {
    const setup = {
      garment: 'nightgown',
      style: 'slip',
      teeStyle: 'oversized',
      fabric: 'satin',
      color: '#c45a3b',
      print: 'none',
      compare: null,
      versusFabric: null,
    } as const;
    expect(photoFileName(setup)).toBe('nightgown-slip-satin-c45a3b.png');
  });

  it('names the print when there is one', () => {
    const setup = {
      garment: 'nightgown',
      style: 'slip',
      teeStyle: 'oversized',
      fabric: 'cotton',
      print: 'gingham',
      color: 'sage',
      compare: null,
      versusFabric: null,
    } as const;
    expect(photoFileName(setup, 'mp4')).toBe('nightgown-slip-cotton-gingham-sage.mp4');
  });

  it('names a clip with its video extension', () => {
    const setup = {
      garment: 'nightgown',
      style: 'slip',
      teeStyle: 'oversized',
      fabric: 'lace',
      color: 'wine',
      print: 'none',
      compare: null,
      versusFabric: null,
    } as const;
    expect(photoFileName(setup, 'mp4')).toBe('nightgown-slip-lace-wine.mp4');
  });

  it("names the tee's style", () => {
    const setup = {
      garment: 'tee',
      style: 'slip',
      teeStyle: 'fitted',
      fabric: 'jersey',
      color: 'sage',
      print: 'dots',
      compare: null,
      versusFabric: null,
    } as const;
    expect(photoFileName(setup)).toBe('tee-fitted-jersey-dots-sage.png');
  });

  it('leaves the style out for a garment without styles', () => {
    const setup = {
      garment: 'hoodie',
      style: 'slip',
      teeStyle: 'fitted',
      fabric: 'fleece',
      color: 'sage',
      print: 'none',
      compare: null,
      versusFabric: null,
    } as const;
    expect(photoFileName(setup)).toBe('hoodie-fleece-sage.png');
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
