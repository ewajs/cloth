import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';

/** Height of the shoulder line (center of the shoulder capsule), meters above the floor. */
export const SHOULDER_Y = 1.5;
const SHOULDER_RADIUS = 0.045;

/** Where strap apexes rest: on top of the shoulder capsule, a few mm above its surface. */
export const FORM_ANCHOR: Vec3 = [0, SHOULDER_Y + SHOULDER_RADIUS + 0.004, 0];

type Capsule = Extract<ColliderSpec, { type: 'capsule' }>;

const capsule = (a: Vec3, b: Vec3, radius: number): Capsule => ({ type: 'capsule', a, b, radius });

/** A vertical capsule pair, mirrored left and right of the center line. */
function pair(x: number, bottom: number, top: number, radius: number): Capsule[] {
  return [
    capsule([-x, SHOULDER_Y - bottom, 0], [-x, SHOULDER_Y - top, 0], radius),
    capsule([x, SHOULDER_Y - bottom, 0], [x, SHOULDER_Y - top, 0], radius),
  ];
}

/**
 * A stylized dress form made of capsules, which every engine supports as a collider and which
 * render exactly as they collide. Offsets are measured down from the shoulder line.
 */
export const DRESS_FORM: readonly Capsule[] = [
  capsule([0, SHOULDER_Y - 0.02, 0], [0, SHOULDER_Y + 0.11, 0], 0.05), // neck
  capsule([-0.12, SHOULDER_Y, 0], [0.12, SHOULDER_Y, 0], SHOULDER_RADIUS), // shoulders
  ...pair(0.06, 0.3, 0.12, 0.095), // bust
  ...pair(0.05, 0.45, 0.3, 0.075), // waist
  ...pair(0.06, 0.68, 0.5, 0.11), // hips
];

/** Visual dress form: the collider capsules in a linen-like finish, on a pole and round base. */
export function createDressForm(): THREE.Group {
  const group = new THREE.Group();
  const linen = new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x3a3a40,
    metalness: 0.8,
    roughness: 0.35,
  });
  const up = new THREE.Vector3(0, 1, 0);
  for (const c of DRESS_FORM) {
    const a = new THREE.Vector3(...c.a);
    const b = new THREE.Vector3(...c.b);
    const axis = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(c.radius, axis.length(), 8, 24), linen);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, axis.normalize());
    group.add(mesh);
  }
  const hipBottom = SHOULDER_Y - 0.68;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, hipBottom, 12), metal);
  pole.position.y = hipBottom / 2;
  group.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.025, 40), metal);
  base.position.y = 0.0125;
  group.add(base);
  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}
