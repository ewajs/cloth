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

  it('cuts lace holes only for lace, and undoes them when the fabric changes', () => {
    const mesh = createGarmentMesh(garment, 'lace', '#efe7dc');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    expect(material.opacityNode).not.toBeNull();
    expect(material.alphaTest).toBe(0.5);
    applyLook(mesh, 'satin', '#efe7dc');
    expect(material.opacityNode).toBeNull();
    expect(material.alphaTest).toBe(0);
  });
});
