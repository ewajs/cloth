export interface Pick {
  readonly vertex: number;
  /** Distance along the ray to the picked vertex's projection. */
  readonly depth: number;
}

/**
 * Finds the vertex to grab under a ray: among the vertices within `radius` of the ray, the one
 * nearest to the camera. Works on a CPU snapshot of the cloth, so it does not need an up-to-date
 * render mesh (GPU engines never copy positions back into it).
 */
export function pickVertex(
  positions: Float32Array,
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  radius: number,
): Pick | null {
  const [ox, oy, oz] = origin;
  const len = Math.hypot(direction[0], direction[1], direction[2]);
  const dx = direction[0] / len;
  const dy = direction[1] / len;
  const dz = direction[2] / len;
  const r2 = radius * radius;
  let best: Pick | null = null;
  for (let i = 0, v = 0; i < positions.length; i += 3, v++) {
    const px = positions[i] - ox;
    const py = positions[i + 1] - oy;
    const pz = positions[i + 2] - oz;
    const depth = px * dx + py * dy + pz * dz;
    if (depth <= 0) continue;
    const off2 = px * px + py * py + pz * pz - depth * depth;
    if (off2 > r2) continue;
    if (!best || depth < best.depth) best = { vertex: v, depth };
  }
  return best;
}
