import * as THREE from 'three/webgpu';
import {
  alphaT,
  anisotropy,
  anisotropyB,
  anisotropyT,
  luminance,
  mix,
  normalView,
  roughness,
  vec3,
} from 'three/tsl';
import type { Node, NodeBuilder } from 'three/webgpu';

/** How fast the share of light that threads mirror drops as their dye gets paler. */
const PALE_DYE_FALLOFF = 3;

/**
 * How much of the light the threads mirror instead of scattering, for a material's `metalnessNode`
 * (a metal is exactly that: a colored mirror that scatters nothing). `share` is a dark dye's; pale
 * dyes scatter much more inside the thread, so they keep more of their plain color.
 */
export function threadShare(share: number, dye: Node<'vec3'> | Node<'color'>): Node<'float'> {
  return luminance(dye).mul(PALE_DYE_FALLOFF).add(1).reciprocal().mul(share);
}

/** How far the gloss goes from the dye's hue toward white. */
const GLOSS_TINT = 0.35;
/** What three's default refractive index (1.5) mirrors face-on; `specularColorNode` scales it. */
const PLAIN_GLOSS = 0.04;

/** The thread's surface gloss, for a material's `specularColorNode` (see `ThreadShine.gloss`). */
export function threadGloss(gloss: number, dye: Node<'vec3'> | Node<'color'>): Node<'vec3'> {
  const color = vec3(dye as Node<'vec3'>);
  const hue = color.div(color.x.max(color.y).max(color.z).max(1e-3));
  return mix(hue, vec3(1), GLOSS_TINT).mul(gloss / PLAIN_GLOSS);
}

/**
 * The garment's material: three's physical one, with highlights that can stretch along the cloth's
 * threads (`anisotropy` above 0). three stretches them along the uvs, whose direction jumps from
 * triangle to triangle and at the back seam; this takes the direction from the weave. It must not
 * read the uvs at all: a skirt already fills the 8 vertex buffers WebGPU guarantees.
 */
export class ClothMaterial extends THREE.MeshPhysicalNodeMaterial {
  /** The direction across the threads (view space), or `null` for round highlights. */
  acrossThreadsNode: Node<'vec3'> | null = null;
  /** True while three sets up its own variants, which must leave the highlight's direction out. */
  #settingUpBase = false;

  override get useAnisotropy(): boolean {
    return !this.#settingUpBase && this.acrossThreadsNode !== null && this.anisotropy > 0;
  }

  override setupVariants(builder: NodeBuilder): void {
    this.#settingUpBase = true;
    super.setupVariants(builder);
    this.#settingUpBase = false;
    if (this.acrossThreadsNode === null || !this.useAnisotropy) return;
    const n = normalView;
    const flat = this.acrossThreadsNode.sub(n.mul(n.dot(this.acrossThreadsNode)));
    const across = flat.div(flat.length().max(1e-6)).toVar();
    anisotropy.assign(this.anisotropy);
    // Rougher (wider) along the threads, as three does along its tangent; tighter across them.
    alphaT.assign(mix(roughness.pow2(), 1, this.anisotropy ** 2));
    anisotropyT.assign(n.cross(across));
    anisotropyB.assign(across);
  }
}
