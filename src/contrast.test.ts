import { describe, expect, it } from 'vitest';
import { contrastingFabric } from './contrast';
import { garmentById } from './garments/garments';

describe('the fabric to compare with', () => {
  const nightgown = garmentById('nightgown').fabrics;

  it('is the one that moves most differently, of those the garment comes in', () => {
    expect(contrastingFabric('satin', nightgown)).toBe('denim');
    expect(contrastingFabric('denim', nightgown)).toBe('chiffon');
    expect(contrastingFabric('cotton', nightgown)).toBe('chiffon');
    expect(contrastingFabric('satin', garmentById('shirt').fabrics)).toBe('cotton');
    expect(contrastingFabric('jersey', garmentById('tee').fabrics)).toBe('cotton');
  });

  it('is never the same fabric, and null when there is no other', () => {
    for (const id of nightgown) expect(contrastingFabric(id, nightgown)).not.toBe(id);
    expect(contrastingFabric('denim', garmentById('jeans').fabrics)).toBeNull();
  });

  it('is the first one offered on a tie', () => {
    expect(contrastingFabric('chiffon', ['chiffon', 'satin', 'trim'])).toBe('satin');
  });
});
