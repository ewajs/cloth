import * as THREE from 'three/webgpu';

export interface Studio {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** World-space point where garments hang from (hanger bar center). */
  readonly hangPoint: THREE.Vector3;
}

/**
 * A minimal dark studio: soft key + rim light, a floor that catches shadows and a wire hanger.
 * Units are meters, Y up, matching the cloth engines.
 */
export function createStudio(aspect: number): Studio {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0d0f);

  const camera = new THREE.PerspectiveCamera(32, aspect, 0.05, 50);
  camera.position.set(0, 1.15, 3.1);
  camera.lookAt(0, 1.0, 0);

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

  const hangPoint = new THREE.Vector3(0, 1.75, 0);
  scene.add(createHanger(hangPoint));

  return { scene, camera, hangPoint };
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
