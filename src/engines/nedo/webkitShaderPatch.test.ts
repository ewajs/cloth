import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { patchCompareExchange } from './webkitShaderPatch';

/** Every WGSL source in the installed nedo-web-sim build that uses a compare-and-swap. */
function nedoShadersWithCompareExchange(): string[] {
  const bundle = readFileSync(
    new URL('../../../node_modules/nedo-web-sim/dist/index.js', import.meta.url),
    'utf8',
  );
  const shaders: string[] = [];
  // The shaders are JS string literals in the bundle.
  for (const [, literal] of bundle.matchAll(/\w+ = ("(?:[^"\\]|\\.)*")/g)) {
    let code: string;
    try {
      code = JSON.parse(literal) as string;
    } catch {
      continue;
    }
    if (code.includes('@group') && code.includes('atomicCompareExchangeWeak')) shaders.push(code);
  }
  return shaders;
}

const calls = (code: string) => [
  ...code.matchAll(/atomicCompareExchangeWeak\(\s*&(\w+)\[[^,]*\]\s*,\s*([^,]+?)\s*,/g),
];

describe('patchCompareExchange', () => {
  it('rewrites a bare compare variable into an expression and leaves the rest alone', () => {
    const code =
      'let res = atomicCompareExchangeWeak(&gradU32[slot], oldBits, nextBits);\nlet x = 1;';
    expect(patchCompareExchange(code)).toBe(
      'let res = atomicCompareExchangeWeak(&gradU32[slot], oldBits + 0u, nextBits);\nlet x = 1;',
    );
  });

  it('is idempotent, and leaves shaders without a compare-and-swap untouched', () => {
    const code = 'atomicCompareExchangeWeak(&a[i], old, next)';
    const once = patchCompareExchange(code);
    expect(patchCompareExchange(once)).toBe(once);
    const plain = 'fn main() { atomicAdd(&a[0], 1u); }';
    expect(patchCompareExchange(plain)).toBe(plain);
  });

  describe('on the pinned nedo-web-sim build', () => {
    const shaders = nedoShadersWithCompareExchange();

    it('finds the cloth path shaders, DAT surface contact included', () => {
      const buffers = new Set(shaders.flatMap((code) => calls(code).map((c) => c[1])));
      for (const name of ['gradU32', 'groupStats', 'poolBuckets', 'packedNormU32', 'surfCorrU32']) {
        expect(buffers).toContain(name);
      }
    });

    it('leaves no compare-and-swap with a bare compare variable', () => {
      for (const code of shaders) {
        const patched = patchCompareExchange(code);
        expect(calls(patched).length).toBe(calls(code).length);
        for (const [, , compare] of calls(patched)) expect(compare).toMatch(/^\w+ \+ 0u$/);
      }
    });

    it('only adds 0u to u32 atomics, so every patched shader still type-checks', () => {
      for (const code of shaders) {
        for (const [, buffer] of calls(code)) {
          expect(code).toMatch(
            new RegExp(`var<storage, read_write> ${buffer}: array<atomic<u32>>`),
          );
        }
      }
    });
  });
});
