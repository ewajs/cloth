/**
 * A workaround for a WebKit WGSL-to-Metal compiler bug that keeps NeDO from starting in Safari 26
 * and 27 (every browser on iPhone and iPad, Safari on the Mac), where the demo then falls back to
 * Jolt.
 *
 * NeDO adds floats with compare-and-swap loops:
 *
 * ```wgsl
 * var oldBits = atomicLoad(&gradU32[slot]);
 * loop {
 *   let nextBits = bitcast<u32>(bitcast<f32>(oldBits) + delta);
 *   let res = atomicCompareExchangeWeak(&gradU32[slot], oldBits, nextBits);
 *   ...
 * ```
 *
 * WebKit lowers `atomicCompareExchangeWeak` to a Metal helper that builds its result type from
 * `decltype(compare)`. For a local variable such as `oldBits` that is `thread unsigned int`, and a
 * struct field may not carry an address space, so the whole shader fails to compile (the bug is
 * described in vercel-nedo's `safariWebGpuPatch.ts`, which rewrites these loops in fixed point).
 *
 * This patch passes the compare value as an expression instead (`oldBits + 0u`): its type is a
 * plain `unsigned int`, so the helper's struct compiles. The shader computes exactly the same
 * thing, so the patch is applied in every browser, and Chrome's tests run the same shaders an
 * iPhone compiles. Every NeDO compare-and-swap is on an `array<atomic<u32>>`, which the unit test
 * checks against the pinned nedo-web-sim build, so `+ 0u` always type-checks.
 *
 * Not yet confirmed on an Apple device (see docs/engines.md); if NeDO still falls back there, the
 * next step is vercel-nedo's fixed-point rewrite.
 */

/** A compare-and-swap whose compare value is a bare variable name: what WebKit can't compile. */
const COMPARE_EXCHANGE = /atomicCompareExchangeWeak\(\s*(&[^,]+?)\s*,\s*([A-Za-z_]\w*)\s*,/g;

/** Rewrites each compare-and-swap in `code` to pass its compare value as an expression. */
export function patchCompareExchange(code: string): string {
  if (!code.includes('atomicCompareExchangeWeak')) return code;
  return code.replace(COMPARE_EXCHANGE, 'atomicCompareExchangeWeak($1, $2 + 0u,');
}

const patchedDevices = new WeakSet<GPUDevice>();

/** Patches every shader module `device` compiles from now on (once per device). */
export function installCompareExchangePatch(device: GPUDevice): void {
  if (patchedDevices.has(device)) return;
  patchedDevices.add(device);
  const createShaderModule = device.createShaderModule.bind(device);
  device.createShaderModule = (descriptor) =>
    createShaderModule({ ...descriptor, code: patchCompareExchange(descriptor.code) });
}
