import * as THREE from 'three/webgpu';

/** Shadow map resolution, texels per side. */
const SHADOW_MAP_SIZE = 2048;
/** Shadow camera box around the stage, meters in light space (the garment is ~1.8 m tall). */
const SHADOW_HALF_WIDTH = 1.4;
const SHADOW_TOP = 1.6;
const SHADOW_BOTTOM = -1.6;
/** Offset along the surface normal for shadow lookups, meters; too much detaches contact shadows. */
const SHADOW_NORMAL_BIAS = 0.02;
const SHADOW_BIAS = -0.0005;
/** PCF blur radius, texels. */
const SHADOW_SOFTNESS = 4;

export interface Studio {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
}

/**
 * A minimal dark studio: soft key + rim light and a floor that catches shadows. What the garment
 * hangs on (hanger or dress form) comes from `displays.ts`.
 * Units are meters, Y up, matching the cloth engines.
 */
export function createStudio(aspect: number): Studio {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0d0f);

  const camera = new THREE.PerspectiveCamera(32, aspect, 0.05, 50);
  camera.position.set(0, 1.3, 3.1);
  camera.lookAt(0, 1.2, 0);

  scene.add(new THREE.HemisphereLight(0xfff4ea, 0x1a1a22, 0.6));

  const key = new THREE.DirectionalLight(0xfff1e0, 2.2);
  key.position.set(1.6, 3.2, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  // Fit the shadow camera to the stage (about 1.5 mm per texel instead of three's default 10 m box)
  // and offset lookups along the normal: a single-layer, double-sided cloth that shadows itself
  // otherwise shows moiré stripes along the mesh rows (shadow acne, issue #13).
  const shadowCamera = key.shadow.camera;
  shadowCamera.left = -SHADOW_HALF_WIDTH;
  shadowCamera.right = SHADOW_HALF_WIDTH;
  shadowCamera.top = SHADOW_TOP;
  shadowCamera.bottom = SHADOW_BOTTOM;
  shadowCamera.near = 0.5;
  shadowCamera.far = 8;
  shadowCamera.updateProjectionMatrix();
  key.shadow.normalBias = SHADOW_NORMAL_BIAS;
  key.shadow.bias = SHADOW_BIAS;
  key.shadow.radius = SHADOW_SOFTNESS;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xc9d6ff, 1.1);
  rim.position.set(-2.2, 2.0, -2.5);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4, 64),
    new THREE.MeshStandardMaterial({ color: 0x161619, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  return { scene, camera };
}
