import * as THREE from 'three/webgpu';
import { fabricById } from '../fabrics';
import type { FabricId } from '../engines/types';
import type { GarmentMesh } from '../garments/slip';

/**
 * The render mesh for a garment. It shares vertices with the simulation mesh one to one, so engines
 * can write positions straight into it. Both sides are drawn because the tube is a single layer.
 */
export function createGarmentMesh(garment: GarmentMesh, fabric: FabricId, color: string): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(garment.positions.slice(), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(garment.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(garment.triangles, 1));
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide }));
  applyLook(mesh, fabric, color);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function applyLook(mesh: THREE.Mesh, fabric: FabricId, color: string): void {
  const look = fabricById(fabric);
  const material = mesh.material as THREE.MeshPhysicalMaterial;
  material.color.set(color);
  material.roughness = look.roughness;
  material.sheen = look.sheen;
  material.sheenRoughness = look.sheenRoughness;
  material.sheenColor.set(color).lerp(new THREE.Color(0xffffff), 0.5);
}

export function disposeMesh(mesh: THREE.Mesh): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}
