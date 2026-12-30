import type * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FABRICS } from '../fabrics';
import { buildSlip } from '../garments/slip';
import { applyLook, createGarmentMesh, disposeMesh, setGarmentFade } from './garmentMesh';

describe('garment mesh', () => {
  const garment = buildSlip([0, 1.75, 0]);

  it.each(FABRICS)('builds a $id mesh with a rest attribute', ({ id }) => {
    const mesh = createGarmentMesh(garment, id, '#efe7dc');
    expect(mesh.geometry.getAttribute('rest').array).toEqual(garment.positions);
    expect(mesh.geometry.getAttribute('position').array).not.toBe(garment.positions);
  });

  it('disposes the material even when the geometry dispose throws (a lost GPU device)', () => {
    const mesh = createGarmentMesh(garment, 'satin', '#efe7dc');
    // What three's renderer does with a buffer it never finished making on a lost device.
    mesh.geometry.addEventListener('dispose', () => {
      throw new TypeError("Invalid unregisterToken ('undefined')");
    });
    let materialDisposed = false;
    (mesh.material as THREE.Material).addEventListener('dispose', () => (materialDisposed = true));
    expect(() => disposeMesh(mesh)).not.toThrow();
    expect(materialDisposed).toBe(true);
  });

  it('makes only lace see-through, and undoes it when the fabric changes', () => {
    const mesh = createGarmentMesh(garment, 'lace', '#efe7dc');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    expect(material.opacityNode).not.toBeNull();
    expect(material.transparent).toBe(true);
    expect(material.alphaTest).toBeGreaterThan(0);
    const laceOpacity = material.opacityNode;
    applyLook(mesh, 'satin', '#efe7dc');
    // Satin keeps only the dissolve mask: opaque, alpha-tested at one half.
    expect(material.opacityNode).not.toBe(laceOpacity);
    expect(material.transparent).toBe(false);
    expect(material.alphaTest).toBe(0.5);
  });

  it('makes chiffon sheer: blended, with its own opacity, and opaque again as satin', () => {
    const mesh = createGarmentMesh(garment, 'chiffon', '#efe7dc');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    expect(material.transparent).toBe(true);
    expect(material.userData.pattern).toBe('sheer');
    applyLook(mesh, 'satin', '#efe7dc');
    expect(material.transparent).toBe(false);
    expect(material.userData.pattern).toBe('none');
  });

  it('prints dots through uniforms: a new color keeps the shader, plain drops the print', () => {
    const mesh = createGarmentMesh(garment, 'satin', '#efe7dc', 'dots');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    expect(material.colorNode).not.toBeNull();
    const version = material.version;
    applyLook(mesh, 'satin', '#25242b', 'dots');
    expect(material.version).toBe(version);
    const printed = material.colorNode;
    applyLook(mesh, 'satin', '#25242b');
    // Plain satin still has its weave.
    expect(material.version).toBeGreaterThan(version);
    expect(material.colorNode).not.toBe(printed);
  });

  it("shades velvet's pile, but not under the fit map, whose colors must match its legend", () => {
    const mesh = createGarmentMesh(garment, 'velvet', '#6b2737');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    expect(material.userData.pile).toBe(true);
    applyLook(mesh, 'velvet', '#6b2737', 'none', [
      { type: 'capsule', a: [0, 1, 0], b: [0, 1.4, 0], radius: 0.12 },
    ]);
    expect(material.userData.pile).toBe(false);
    expect(material.colorNode).not.toBeNull();
    applyLook(mesh, 'velvet', '#6b2737');
    expect(material.userData.pile).toBe(true);
  });

  it.each(FABRICS)('gives $id its weave up close, but not under the fit map', ({ id, weave }) => {
    const mesh = createGarmentMesh(garment, id, '#efe7dc');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    // Lace is its own detail: threads and flowers cut out of the opacity.
    if (id === 'lace') expect(weave).toBeUndefined();
    else expect(material.normalNode).not.toBeNull();
    applyLook(mesh, id, '#efe7dc', 'none', [
      { type: 'capsule', a: [0, 1, 0], b: [0, 1.4, 0], radius: 0.12 },
    ]);
    expect(material.normalNode).toBeNull();
  });

  it('swaps one print for another with a new shader', () => {
    const mesh = createGarmentMesh(garment, 'satin', '#efe7dc', 'dots');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    const dots = material.colorNode;
    applyLook(mesh, 'satin', '#efe7dc', 'gingham');
    expect(material.colorNode).not.toBeNull();
    expect(material.colorNode).not.toBe(dots);
  });

  it('fades through a uniform, without touching the material setup', () => {
    const mesh = createGarmentMesh(garment, 'satin', '#efe7dc');
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
    const version = material.version;
    setGarmentFade(mesh, 0.3);
    expect((mesh.userData.dissolve as { fade: { value: number } }).fade.value).toBe(0.3);
    expect(material.version).toBe(version);
  });

  it('carries where each vertex sits around the garment', () => {
    const mesh = createGarmentMesh(garment, 'satin', '#efe7dc');
    expect(mesh.geometry.getAttribute('around').count).toBe(garment.positions.length / 3);
  });
});
