import * as THREE from 'three/webgpu';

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
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 8;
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
