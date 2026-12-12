import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Test helpers that read the installed `nedo-web-sim` package. */
const pkgDir = join(process.cwd(), 'node_modules', 'nedo-web-sim');

/** The FP16 checkpoint shipped in the package: the same bytes the app loads. */
export async function localNedoWeights(): Promise<ArrayBuffer> {
  const buf = await readFile(join(pkgDir, 'assets/weights/nedo-2026-12-05.fp16.nedw'));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}
