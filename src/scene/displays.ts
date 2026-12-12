import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { buildSlip, type GarmentMesh, type SlipParams } from '../garments/slip';
import { createDressForm, DRESS_FORM, FORM_ANCHOR } from './dressForm';

export type DisplayId = 'hanger' | 'form';

/** What the garment is shown on: the visual, its colliders, and how to build a garment to fit it. */
export interface Display {
  readonly id: DisplayId;
  readonly label: string;
  readonly object: THREE.Object3D;
  /** Colliders besides the floor. */
  readonly colliders: readonly ColliderSpec[];
  /** Point the camera orbits around. */
  readonly focus: Vec3;
  buildGarment(style: SlipParams): GarmentMesh;
}

/** Hanger bar center, and how high strap apexes rest above it (bar radius 5 mm, slightly arched). */
const HANG_POINT: Vec3 = [0, 1.75, 0];
const STRAP_REST_HEIGHT = 0.006;

export function createDisplays(): readonly Display[] {
  const hangerAnchor: Vec3 = [HANG_POINT[0], HANG_POINT[1] + STRAP_REST_HEIGHT, HANG_POINT[2]];
  return [
    {
      id: 'hanger',
      label: 'Hanger',
      object: createHanger(new THREE.Vector3(...HANG_POINT)),
      colliders: [],
      focus: [0, 1.2, 0],
      buildGarment: (style) => buildSlip(hangerAnchor, style),
    },
    {
      id: 'form',
      label: 'Dress form',
      object: createDressForm(),
      colliders: DRESS_FORM,
      focus: [0, 1.05, 0],
      // Rounder around the body than on the hanger, so the tube clears the bust and hips.
      buildGarment: (style) =>
        buildSlip(FORM_ANCHOR, {
          ...style,
          topHalfDepth: 0.13,
          hemHalfDepth: style.hemHalfDepth + 0.1,
        }),
    },
  ];
}

function createHanger(center: THREE.Vector3): THREE.Group {
  const group = new THREE.Group();
  const wire = new THREE.MeshStandardMaterial({ color: 0x9a9aa2, metalness: 0.9, roughness: 0.3 });

  // Shoulder bar as a shallow arc, plus the hook.
  const halfWidth = 0.22;
  const bar = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-halfWidth, -0.05, 0),
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(halfWidth, -0.05, 0),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(bar, 32, 0.005, 8, false), wire));

  const hook = new THREE.TorusGeometry(0.035, 0.004, 8, 24, Math.PI * 1.4);
  const hookMesh = new THREE.Mesh(hook, wire);
  hookMesh.position.set(0, 0.07, 0);
  hookMesh.rotation.z = -Math.PI * 0.2;
  group.add(hookMesh);

  group.position.copy(center);
  group.traverse((o) => {
    o.castShadow = true;
  });
  return group;
}
