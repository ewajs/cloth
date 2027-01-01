import type * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FABRICS } from '../fabrics';
import { buildSlip } from '../garments/slip';
import type { ClothMaterial } from './clothMaterial';
import { applyLook, createGarmentMesh, disposeMesh, setGarmentFade } from './garmentMesh';
import { passesOf } from './sheer';

/** three's `NormalBlending`. */
const NORMAL_BLENDING = 1;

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
    // Blended as usual: lit by its nearest layer alone, its net went plain where layers overlap.
    expect(passesOf(mesh)).toHaveLength(0);
    const laceOpacity = material.opacityNode;
    applyLook(mesh, 'satin', '#efe7dc');
    // Satin keeps only the dissolve mask: opaque, alpha-tested at one half.
    expect(material.opacityNode).not.toBe(laceOpacity);
    expect(material.transparent).toBe(false);
    expect(material.alphaTest).toBe(0.5);
  });

  it.each(['satin', 'lace'] as const)(
    'draws chiffon in three passes that need no sorting, and %s in one again',
    (next) => {
      const mesh = createGarmentMesh(garment, 'chiffon', '#efe7dc');
      const material = mesh.material as THREE.MeshPhysicalNodeMaterial;
      const [dim, depth] = passesOf(mesh);
      const dimMaterial = dim.material as THREE.MeshBasicNodeMaterial;
      const depthMaterial = depth.material as THREE.MeshBasicNodeMaterial;
      // Same vertices, drawn in order: every layer's dimming, the nearest depth, then the color.
      expect(dim.geometry).toBe(mesh.geometry);
      expect(depth.geometry).toBe(mesh.geometry);
      expect(dim.renderOrder).toBeLessThan(depth.renderOrder);
      expect(depth.renderOrder).toBeLessThan(mesh.renderOrder);
      expect(dimMaterial.opacityNode).not.toBeNull();
      expect(dimMaterial.depthWrite).toBe(false);
      expect(depthMaterial.colorWrite).toBe(false);
      // Exactly the same vertex positions, or the color would miss the depth in places.
      expect(material.contextNode).toBe(depthMaterial.contextNode);
      expect(material.contextNode).not.toBeNull();
      // The color leaves the picture opaque, or the page would show through the canvas.
      expect(material.transparent).toBe(true);
      expect(material.opacityNode).toBeNull();
      expect(material.maskNode).not.toBeNull();
      // The passes cast no shadow of their own, and are never culled by bounds the GPU outran.
      expect([dim, depth].some((m) => m.castShadow || m.frustumCulled)).toBe(false);

      let freed = 0;
      for (const m of [dimMaterial, depthMaterial]) m.addEventListener('dispose', () => freed++);
      applyLook(mesh, next, '#efe7dc');
      expect(freed).toBe(2);
      expect(mesh.children).toHaveLength(0);
      expect(mesh.renderOrder).toBe(0);
      expect(material.transparent).toBe(next === 'lace');
      expect(material.blending).toBe(NORMAL_BLENDING);
      expect(material.maskNode).toBeNull();
      expect(material.contextNode).toBeNull();
      expect(material.opacityNode).not.toBeNull();
      expect(material.alphaTest).toBeGreaterThan(0);
    },
  );

  it('frees the extra passes with the garment', () => {
    const mesh = createGarmentMesh(garment, 'chiffon', '#efe7dc');
    let freed = 0;
    for (const pass of passesOf(mesh))
      (pass.material as THREE.Material).addEventListener('dispose', () => freed++);
    disposeMesh(mesh);
    expect(freed).toBe(2);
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

  it.each(FABRICS)(
    'shines $id in its own color, along its threads, only if it is satin',
    ({ id }) => {
      const satin = id === 'satin' || id === 'trim';
      // From satin and from cotton: a fabric's shine must neither stay behind nor go missing.
      for (const before of ['satin', 'cotton'] as const) {
        const mesh = createGarmentMesh(garment, before, '#6e2a3a');
        const material = mesh.material as ClothMaterial;
        applyLook(mesh, id, '#6e2a3a');
        expect(material.anisotropy > 0).toBe(satin);
        expect(material.acrossThreadsNode !== null).toBe(satin);
        expect(material.metalnessNode !== null).toBe(satin);
        expect(material.specularColorNode !== null).toBe(satin);
      }
    },
  );

  it("leaves satin's colored shine off the fit map, whose colors must match its legend", () => {
    const mesh = createGarmentMesh(garment, 'satin', '#6e2a3a');
    const material = mesh.material as ClothMaterial;
    applyLook(mesh, 'satin', '#6e2a3a', 'none', [
      { type: 'capsule', a: [0, 1, 0], b: [0, 1.4, 0], radius: 0.12 },
    ]);
    expect(material.metalnessNode).toBeNull();
    expect(material.specularColorNode).toBeNull();
    applyLook(mesh, 'satin', '#6e2a3a');
    expect(material.metalnessNode).not.toBeNull();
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
