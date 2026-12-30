import * as THREE from 'three/webgpu';
import { bool, context } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * Sheer cloth (chiffon) that looks the same whatever order its triangles are drawn in.
 *
 * Blending depends on order, and a garment's triangles come in mesh order, not by depth. Drawn the
 * usual way, where a fold puts two layers of cloth on one pixel, the far one showed through or not
 * depending on which triangle came first: stepped bands along the folds.
 *
 * All layers here are the same fabric, so three passes avoid sorting:
 *
 * 1. **Dim:** every layer dims what is behind the cloth by how much it lets through. Products don't
 *    care about order. The picture's alpha, 1 behind the cloth, keeps the total let through.
 * 2. **Depth:** the nearest layer's depth.
 * 3. **Color:** only that layer is lit, weighted by what the layers together hide (1 - alpha), and
 *    alpha goes back to 1.
 *
 * So folds read denser, as real sheer fabric does, and the shading is the nearest layer's. That is
 * wrong for lace, whose pattern reads by the darker layer behind its net: lace is blended as usual.
 *
 * The garment's own mesh is the third pass; the first two are unlit children sharing its geometry.
 */

/** Draw order of the passes: after everything else see-through in the scene (0). */
const DIM_ORDER = 1;
const DEPTH_ORDER = 2;
const COLOR_ORDER = 3;

/**
 * Makes two shaders give a vertex exactly the same position, so the color pass finds the depth the
 * depth pass wrote. (A depth bias instead put dark specks along edge-on folds: scaled by the slope,
 * it is large there and let the layer behind through.)
 */
const SAME_DEPTH = context({ invariant: true });

/** Draws `mesh` as sheer cloth of this opacity, cut away wherever that is ≤ `cut`. */
export function makeSheer(mesh: THREE.Mesh, opacity: Node<'float'>, cut: number): void {
  undoSheer(mesh);
  const shown = opacity.greaterThan(cut);

  const dim = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  dim.opacityNode = opacity;
  dim.maskNode = bool(shown);

  const depth = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    forceSinglePass: true,
    transparent: true,
    colorWrite: false,
    fog: false,
  });
  depth.maskNode = bool(shown);
  depth.contextNode = SAME_DEPTH;

  const passes = [
    { material: dim, order: DIM_ORDER, name: 'cloth-dim' },
    { material: depth, order: DEPTH_ORDER, name: 'cloth-depth' },
  ].map(({ material, order, name }) => {
    const pass = new THREE.Mesh(mesh.geometry, material);
    pass.name = name;
    pass.renderOrder = order;
    // Engines move the cloth on the GPU, so the geometry's bounds are not where the cloth is.
    pass.frustumCulled = false;
    return pass;
  });
  mesh.add(...passes);
  mesh.userData.passes = passes;
  mesh.renderOrder = COLOR_ORDER;

  const color = mesh.material as THREE.MeshPhysicalNodeMaterial;
  color.opacityNode = null;
  color.maskNode = bool(shown);
  color.contextNode = SAME_DEPTH;
  color.alphaTest = 0;
  color.transparent = true;
  color.forceSinglePass = true;
  color.blending = THREE.CustomBlending;
  color.blendSrc = THREE.OneMinusDstAlphaFactor;
  color.blendDst = THREE.OneFactor;
  color.blendSrcAlpha = THREE.OneFactor;
  color.blendDstAlpha = THREE.ZeroFactor;
}

/** Undoes `makeSheer`: an ordinary opaque mesh again, its extra passes freed. */
export function undoSheer(mesh: THREE.Mesh): void {
  for (const pass of passesOf(mesh)) {
    pass.removeFromParent();
    (pass.material as THREE.Material).dispose();
  }
  mesh.userData.passes = [];
  mesh.renderOrder = 0;
  const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
  material.maskNode = null;
  material.contextNode = null;
  material.transparent = false;
  material.forceSinglePass = false;
  material.blending = THREE.NormalBlending;
  material.blendSrcAlpha = null;
  material.blendDstAlpha = null;
}

/** The extra passes a sheer garment is drawn with; none for any other. */
export function passesOf(mesh: THREE.Mesh): readonly THREE.Mesh[] {
  return (mesh.userData.passes as THREE.Mesh[] | undefined) ?? [];
}
