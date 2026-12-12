import * as THREE from 'three/webgpu';
import { attribute, float, floor, fract, length, mod, step, vec2 } from 'three/tsl';
import { fabricById } from '../fabrics';
import type { FabricId } from '../engines/types';
import type { GarmentMesh } from '../garments/slip';

/** Lace net: holes per meter of rest position, and hole radius as a fraction of a cell. */
const LACE_CELLS_PER_METER = 90;
const LACE_HOLE_RADIUS = 0.3;

/**
 * The render mesh for a garment. It shares vertices with the simulation mesh one to one, so engines
 * can write positions straight into it. Both sides are drawn because the tube is a single layer.
 *
 * A `rest` attribute keeps each vertex's rest position, so patterns (lace) stay glued to the fabric
 * while engines move `position`. The lace pattern is projected on the rest x/y plane rather than on
 * the uvs, because the welded tube has no seam vertices and its uvs jump at the back.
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
    material.opacityNode = lace ? laceOpacity() : null;
    material.alphaTest = lace ? 0.5 : 0; // cut the holes out, also in the shadow map
    material.needsUpdate = true;
  }
}

/** 1 on the threads, 0 in the holes: round holes on a staggered (brick) grid. */
function laceOpacity() {
  const rest = attribute('rest', 'vec3');
  const grid = vec2(rest.x, rest.y).mul(LACE_CELLS_PER_METER);
  const stagger = mod(floor(grid.y), 2).mul(0.5);
  const cell = fract(vec2(grid.x.add(stagger), grid.y)).sub(0.5);
  return float(1).sub(step(length(cell), LACE_HOLE_RADIUS));
}

export function disposeMesh(mesh: THREE.Mesh): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
}
