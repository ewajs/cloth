import type * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FABRICS } from '../fabrics';
import { buildSlip } from '../garments/slip';
import { applyLook, createGarmentMesh } from './garmentMesh';

describe('garment mesh', () => {
  const garment = buildSlip([0, 1.75, 0]);

  it.each(FABRICS)('builds a $id mesh with a rest attribute', ({ id }) => {
    const mesh = createGarmentMesh(garment, id, '#efe7dc');
    expect(mesh.geometry.getAttribute('rest').array).toEqual(garment.positions);
    expect(mesh.geometry.getAttribute('position').array).not.toBe(garment.positions);
  });

  it('makes only lace see-through, and undoes it when the fabric changes', () => {
    const mesh = createGarmentMesh(garment, 'lace', '#efe7dc');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    expect(material.opacityNode).not.toBeNull();
    expect(material.transparent).toBe(true);
    expect(material.alphaTest).toBeGreaterThan(0);
    applyLook(mesh, 'satin', '#efe7dc');
    expect(material.opacityNode).toBeNull();
    expect(material.transparent).toBe(false);
    expect(material.alphaTest).toBe(0);
  });

  it('carries where each vertex sits around the garment', () => {
    const mesh = createGarmentMesh(garment, 'satin', '#efe7dc');
    expect(mesh.geometry.getAttribute('around').count).toBe(garment.positions.length / 3);
  });
});
