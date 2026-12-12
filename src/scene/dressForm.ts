import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import { formRings, type FormRingOptions, type FormRings } from './formSurface';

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
 * A stylized dress form made of capsules, which every engine supports as a collider. What is drawn
 * is a smooth torso fitted just inside them (`formRings`). Offsets are measured down from the
 * shoulder line.
 */
export const DRESS_FORM: readonly Capsule[] = [
  capsule([0, SHOULDER_Y - 0.02, 0], [0, SHOULDER_Y + 0.11, 0], 0.05), // neck
  capsule([-0.12, SHOULDER_Y, 0], [0.12, SHOULDER_Y, 0], SHOULDER_RADIUS), // shoulders
  // Upper chest: fills the hollow above and between the bust so the yoke reads as one surface.
  capsule([-0.08, SHOULDER_Y - 0.1, 0], [0.08, SHOULDER_Y - 0.1, 0], 0.085),
  ...pair(0.06, 0.3, 0.12, 0.095), // bust
  ...pair(0.05, 0.45, 0.3, 0.075), // waist
  ...pair(0.06, 0.68, 0.5, 0.11), // hips
];

/** Bottom and top of the drawn torso, meters: just inside the hips' and the neck's round ends. */
const TORSO_BOTTOM = SHOULDER_Y - 0.775;
const TORSO_TOP = SHOULDER_Y + 0.155;
/** Torso mesh resolution and how far inside the colliders it sits. */
const TORSO_RINGS = 140;
const TORSO_SEGMENTS = 72;
const TORSO_INSET = 0.003;

/** How the drawn torso is fitted inside the capsules (see `formRings`). */
export const TORSO: FormRingOptions = {
  bottom: TORSO_BOTTOM,
  top: TORSO_TOP,
  rings: TORSO_RINGS,
  segments: TORSO_SEGMENTS,
  inset: TORSO_INSET,
  smoothRings: 3,
  smoothAroundPasses: 4,
  step: 0.0015,
  reach: 0.3,
};

/**
 * The visual dress form: a smooth jersey-covered torso fitted inside the collider capsules, a turned
 * wooden cap on the neck, and a metal pole on a round base.
 */
export function createDressForm(): THREE.Group {
  const group = new THREE.Group();
  const jersey = new THREE.MeshPhysicalMaterial({
    color: 0xd9d0c4,
    roughness: 0.85,
    sheen: 0.6,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(0xffffff),
  });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x2f2f34,
    metalness: 0.85,
    roughness: 0.3,
  });

  const rings = formRings(DRESS_FORM, TORSO);
  group.add(new THREE.Mesh(torsoGeometry(rings), jersey));

  const neckTop = rings.radii[rings.radii.length - 1];
  const capRadius = Math.max(...neckTop) + 0.004;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(capRadius * 0.7, capRadius, 0.018, 40),
    wood,
  );
  cap.position.y = TORSO_TOP + 0.009;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 24, 12), wood);
  knob.position.y = TORSO_TOP + 0.026;
  group.add(cap, knob);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, TORSO_BOTTOM, 16), metal);
  pole.position.y = TORSO_BOTTOM / 2;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.03, 32), metal);
  collar.position.y = TORSO_BOTTOM - 0.012;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.022, 64), metal);
  base.position.y = 0.011;
  group.add(pole, collar, base);

  group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}

/** A closed mesh through the rings, with flat caps at the bottom and the top. */
function torsoGeometry({ heights, radii, segments }: FormRings): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r < heights.length; r++) {
    for (let s = 0; s < segments; s++) {
      const angle = (2 * Math.PI * s) / segments;
      positions.push(radii[r][s] * Math.cos(angle), heights[r], radii[r][s] * Math.sin(angle));
    }
  }
  const at = (r: number, s: number) => r * segments + (s % segments);
  for (let r = 0; r < heights.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      indices.push(
        at(r, s),
        at(r + 1, s),
        at(r + 1, s + 1),
        at(r, s),
        at(r + 1, s + 1),
        at(r, s + 1),
      );
    }
  }
  for (const [ring, up] of [
    [0, false],
    [heights.length - 1, true],
  ] as const) {
    const center = positions.length / 3;
    positions.push(0, heights[ring], 0);
    for (let s = 0; s < segments; s++) {
      if (up) indices.push(center, at(ring, s + 1), at(ring, s));
      else indices.push(center, at(ring, s), at(ring, s + 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
