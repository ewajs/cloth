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

/** The buffers each compare-and-swap in `code` adds into. */
const casBuffers = (code: string) =>
  [...code.matchAll(/atomicCompareExchangeWeak\(\s*&(\w+)\[/g)].map((m) => m[1]);

/** The buffers each exchange-based add in `code` adds into (the "put it back" exchange). */
const exchangeAddBuffers = (code: string) =>
  [...code.matchAll(/atomicExchange\(&(\w+)\[\w+\], bitcast<u32>\(_taken \+ _pending\)\)/g)].map(
    (m) => m[1],
  );

const LOOP = `fn atomic_add_f32(slot: u32, delta: f32) {
  if (delta == 0.0) { return; }
  var oldBits = atomicLoad(&gradU32[slot]);
  loop {
    let nextBits = bitcast<u32>(bitcast<f32>(oldBits) + delta);
    let res = atomicCompareExchangeWeak(&gradU32[slot], oldBits, nextBits);
    if (res.exchanged) { break; }
    oldBits = res.old_value;
  }
}`;

/**
 * The patched loop's algorithm in JS, with lanes interleaved at every step, to check the sum it
 * leaves behind is every lane's delta, whoever wins each exchange.
 */
function simulateExchangeAdd(deltas: number[], schedule: number[]): number {
  const slot = new Float32Array(1);
  const exchange = (value: number) => {
    const old = slot[0];
    slot[0] = value;
    return old;
  };
  type Lane = { pending: number; taken: number; phase: 'take' | 'back' | 'done' };
  const lanes: Lane[] = deltas.map((d) => ({ pending: d, taken: 0, phase: 'take' }));
  let turn = 0;
  for (;;) {
    const active = lanes.filter((l) => l.phase !== 'done');
    if (active.length === 0) break;
    // The schedule picks which unfinished lane takes its next step.
    const lane = active[schedule[turn++ % schedule.length] % active.length];
    if (lane.phase === 'take') {
      lane.taken = exchange(0);
      lane.phase = 'back';
    } else if (lane.phase === 'back') {
      const back = exchange(Math.fround(lane.taken + lane.pending));
      if (back === 0) lane.phase = 'done';
      else {
        lane.pending = back;
        lane.phase = 'take';
      }
    }
  }
  return slot[0];
}

describe('patchCompareExchange', () => {
  it('replaces a compare-and-swap float add with an exchange-based one', () => {
    const patched = patchCompareExchange(LOOP);
    expect(patched).not.toContain('atomicCompareExchangeWeak');
    expect(patched).toContain('var _pending = delta;');
    expect(patched).toContain('atomicExchange(&gradU32[slot], 0u)');
    expect(exchangeAddBuffers(patched)).toEqual(['gradU32']);
    // The early return for a zero delta stays.
    expect(patched).toContain('if (delta == 0.0) { return; }');
  });

  it('is idempotent, and leaves shaders without a compare-and-swap untouched', () => {
    const once = patchCompareExchange(LOOP);
    expect(patchCompareExchange(once)).toBe(once);
    const plain = 'fn main() { atomicAdd(&a[0], 1u); }';
    expect(patchCompareExchange(plain)).toBe(plain);
  });

  it('adds up every lane however their exchanges interleave', () => {
    const deltas = [0.25, -1.5, 3, 0.125, 2];
    const total = deltas.reduce((a, b) => a + b, 0);
    for (const schedule of [
      [0, 1, 2, 3, 4],
      [0, 0, 1, 1],
      [4, 3, 2, 1, 0, 0, 2],
      [1, 0, 1, 2, 0, 3, 4, 2],
    ]) {
      expect(simulateExchangeAdd(deltas, schedule)).toBeCloseTo(total, 6);
    }
  });

  describe('on the pinned nedo-web-sim build', () => {
    const shaders = nedoShadersWithCompareExchange();

    it('finds the cloth path shaders, DAT surface contact included', () => {
      const buffers = new Set(shaders.flatMap(casBuffers));
      for (const name of ['gradU32', 'groupStats', 'poolBuckets', 'packedNormU32', 'surfCorrU32']) {
        expect(buffers).toContain(name);
      }
    });

    it('leaves no compare-and-swap in any shader, cloth or rigid', () => {
      for (const code of shaders) {
        const patched = patchCompareExchange(code);
        expect(patched).not.toContain('atomicCompareExchangeWeak');
        expect(exchangeAddBuffers(patched)).toEqual(casBuffers(code));
      }
    });

    it('only exchanges on u32 atomics, and the new names are free', () => {
      for (const code of shaders) {
        expect(code).not.toMatch(/\b_(pending|taken|back)\b/);
        for (const buffer of casBuffers(code)) {
          expect(code).toMatch(
            new RegExp(`var<storage, read_write> ${buffer}: array<atomic<u32>>`),
          );
        }
      }
    });
  });
});
