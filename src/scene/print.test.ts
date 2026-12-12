import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { COLORS } from '../fabrics';
import { printColor as dotColor } from './print';

const lightness = (c: THREE.Color) => c.getHSL({ h: 0, s: 0, l: 0 }).l;

describe('printColor', () => {
  it('puts darker dots on light fabric', () => {
    const ivory = new THREE.Color('#efe7dc');
    expect(lightness(dotColor('#efe7dc'))).toBeLessThan(lightness(ivory) - 0.2);
  });

  it('puts lighter dots on dark fabric', () => {
    for (const hex of ['#25242b', '#6e2a3a']) {
      expect(lightness(dotColor(hex))).toBeGreaterThan(lightness(new THREE.Color(hex)) + 0.3);
    }
  });

  it.each(COLORS)('contrasts with $id', ({ hex }) => {
    expect(Math.abs(lightness(dotColor(hex)) - lightness(new THREE.Color(hex)))).toBeGreaterThan(
      0.15,
    );
  });
});
