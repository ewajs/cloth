import * as THREE from 'three/webgpu';
import { fabricById } from '../fabrics';
import type { FabricId } from '../engines/types';
import type { GarmentMesh } from '../garments/slip';
import { laceOpacity } from './lace';

/**
 * The render mesh for a garment. It shares vertices with the simulation mesh one to one, so engines
 * can write positions straight into it. Both sides are drawn because the tube is a single layer.
 *
 * `rest` (each vertex's rest position) and `around` (its place around the garment, see
 * `GarmentMesh.around`) keep patterns such as lace glued to the fabric while engines move
 * `position`; the uvs are not used for that because the welded tube's uvs jump at the back.
 */
export function createGarmentMesh(
  garment: GarmentMesh,
  fabric: FabricId,
  color: string,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(garment.positions.slice(), 3));
  geometry.setAttribute('rest', new THREE.BufferAttribute(garment.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(garment.uvs, 2));
  geometry.setAttribute('around', new THREE.BufferAttribute(garment.around, 2));
  geometry.setIndex(new THREE.BufferAttribute(garment.triangles, 1));
  geometry.computeVertexNormals();

  const material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  applyLook(mesh, fabric, color);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function applyLook(mesh: THREE.Mesh, fabric: FabricId, color: string): void {
  const look = fabricById(fabric);
  const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
  material.color.set(color);
  material.roughness = look.roughness;
  material.sheen = look.sheen;
  material.sheenRoughness = look.sheenRoughness;
  material.sheenColor.set(color).lerp(new THREE.Color(0xffffff), 0.5);
  const lace = look.lace === true;
  if (lace !== (material.opacityNode !== null)) {
    material.opacityNode = lace ? laceOpacity(hemHeight(mesh)) : null;
    // See-through tulle is blended; three draws a double-sided transparent mesh back faces first,
    // so the far side of the garment shows through the near side. alphaTest drops the cut-away
    // scallops entirely (no depth writes, no shadow).
    material.transparent = lace;
    material.alphaTest = lace ? 0.02 : 0;
    material.needsUpdate = true;
  }
}

/** Rest height of the hem: the lowest rest vertex. */
function hemHeight(mesh: THREE.Mesh): number {
  const rest = mesh.geometry.getAttribute('rest');
  let lowest = Infinity;
  for (let i = 0; i < rest.count; i++) lowest = Math.min(lowest, rest.getY(i));
  return lowest;
}

export function disposeMesh(mesh: THREE.Mesh): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}
