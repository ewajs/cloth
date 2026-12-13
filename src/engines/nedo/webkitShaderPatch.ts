/**
 * A workaround for a WebKit WGSL-to-Metal compiler bug that keeps NeDO from starting in Safari 26
 * (every browser on iPhone and iPad, Safari on the Mac), where the demo then falls back to Jolt.
 *
 * NeDO adds floats with compare-and-swap loops:
 *
 * ```wgsl
 * var oldBits = atomicLoad(&gradU32[slot]);
 * loop {
 *   let nextBits = bitcast<u32>(bitcast<f32>(oldBits) + delta);
 *   let res = atomicCompareExchangeWeak(&gradU32[slot], oldBits, nextBits);
 *   if (res.exchanged) { break; }
 *   oldBits = res.old_value;
 * }
 * ```
 *
 * Any module that uses `atomicCompareExchangeWeak` gets WebKit's Metal helper
 * `__wgslAtomicCompareExchangeWeak(T atomic1, S compare, V value)`, which returns
 * `__atomic_compare_exchange_result<decltype(compare)>`. `compare` there is the helper's own
 * parameter, whose declared type carries Metal's `thread` address space, and a struct field may not
 * be qualified with an address space, so the module fails to compile whatever the call site passes.
 * (WebKit's `Source/WebGPU/WGSL/Metal/MetalFunctionWriter.cpp` on the `safari-7622/7623/7624`
 * branches; WebKit main has since switched to `S`, which a later Safari will ship.) So the only fix
 * on today's iPhones is to not use compare-and-swap at all.
 *
 * This patch rewrites every such loop into a float add built from `atomicExchange`, which WebKit
 * lowers to Metal's own `atomic_exchange_explicit`:
 *
 * ```wgsl
 * var pending = delta;
 * loop {
 *   let taken = bitcast<f32>(atomicExchange(&gradU32[slot], 0u)); // take the running sum
 *   let back = atomicExchange(&gradU32[slot], bitcast<u32>(taken + pending)); // put it back, plus ours
 *   if ((back & 0x7fffffffu) == 0u) { break; } // nobody added in between (0.0 or -0.0)
 *   pending = bitcast<f32>(back); // someone did: add theirs on the next turn
 * }
 * ```
 *
 * Every value that lands in the slot between the two exchanges is picked up and added again, so
 * the total is the same float sum as before (in a different order, as with any atomic add). The
 * buffers keep holding plain `f32` bits, so no reader changes, unlike vercel-nedo's fixed-point
 * rewrite (`safariWebGpuPatch.ts`), which needs every reader patched too and costs precision on
 * small gradients. The one difference: while a lane is between its two exchanges the slot reads
 * low, which only matters to a reader in the same dispatch; NeDO reads these sums in later passes.
 *
 * The patch is applied in every browser, so Chrome's e2e runs the same shaders an iPhone compiles.
 * The unit test checks it against the pinned nedo-web-sim build: no compare-and-swap left.
 */

/** One NeDO compare-and-swap float add loop, in the exact shape the pinned build uses. */
const CAS_ADD_LOOP =
  /var (\w+) = atomicLoad\(&(\w+)\[(\w+)\]\);\s*loop \{\s*let (\w+) = bitcast<u32>\(bitcast<f32>\(\1\) \+ (\w+)\);\s*let (\w+) = atomicCompareExchangeWeak\(&\2\[\3\], \1, \4\);\s*if \(\6\.exchanged\) \{ break; \}\s*\1 = \6\.old_value;\s*\}/g;

/** Rewrites each compare-and-swap float add in `code` into an exchange-based float add. */
export function patchCompareExchange(code: string): string {
  if (!code.includes('atomicCompareExchangeWeak')) return code;
  return code.replace(
    CAS_ADD_LOOP,
    (_match, _old: string, buffer: string, index: string, _next: string, delta: string) =>
      [
        `var _pending = ${delta};`,
        `  loop {`,
        `    let _taken = bitcast<f32>(atomicExchange(&${buffer}[${index}], 0u));`,
        `    let _back = atomicExchange(&${buffer}[${index}], bitcast<u32>(_taken + _pending));`,
        `    if ((_back & 0x7fffffffu) == 0u) { break; }`,
        `    _pending = bitcast<f32>(_back);`,
        `  }`,
      ].join('\n'),
  );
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
