import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Theme } from '../theme';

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

/**
 * The seamless backdrop (a photographer's cyclorama): a floor that curves up into a wall behind the
 * garment, so there is no horizon line. Meters; the garment stands at the origin, the camera at +z.
 */
const CYC = {
  width: 14,
  /** Floor runs from in front of the camera to where the cove starts. */
  floorFront: 5,
  coveStart: -1.4,
  coveRadius: 1.4,
  wallHeight: 7,
  /** Samples along the cove's quarter circle. */
  coveSegments: 24,
} as const;

/** Colors per theme: background, backdrop, and how strongly the soft environment light reflects. */
const PALETTE: Record<Theme, { background: number; backdrop: number; environment: number }> = {
  // A mid warm grey, so ivory and champagne still read as light fabrics against it.
  light: { background: 0xb9b5b0, backdrop: 0xc4c0ba, environment: 0.3 },
  dark: { background: 0x0f0e12, backdrop: 0x1a191e, environment: 0.2 },
};

/** Distance where the fog starts and where it fully hides the backdrop's far edges, meters. */
const FOG_NEAR = 7;
const FOG_FAR = 16;

/** The stage: scene, camera, and a way to switch light and dark looks. */
export interface Studio {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  setTheme(theme: Theme): void;
  /**
   * Turns the backdrop and its lights to face a camera at this angle around the stage (radians
   * about +y, 0 = looking from +z), as if the garment stood on a turntable under fixed studio
   * lights. So every angle, the back included, gets the same studio shot instead of the edge of a
   * backdrop that only stands behind the garment.
   */
  face(azimuth: number): void;
}

/**
 * A soft product-photography studio: a seamless backdrop, a warm key light that casts the only
 * shadow, a cool rim light from behind to separate the garment from the backdrop, a soft pool of
 * light on the wall, and a dim room environment so satin has something to reflect. The backdrop
 * and the three lights turn with the camera (`face`). What the garment
 * hangs on (hanger or dress form) comes from `displays.ts`. Units are meters, Y up.
 */
export function createStudio(renderer: THREE.WebGPURenderer, aspect: number, theme: Theme): Studio {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, aspect, 0.05, 50);
  camera.position.set(0, 1.3, 3.1);
  camera.lookAt(0, 1.2, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xfff6ee, 0x3a342e, 0.25));
  // Everything that has a front and a back turns with the camera (see Studio.face).
  const rig = new THREE.Group();
  scene.add(rig);

  const key = new THREE.DirectionalLight(0xfff0de, 2.1);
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
  // The light's target stays at the origin, outside the rig: it shines from the turned position
  // toward the stage.
  rig.add(key);

  const rim = new THREE.DirectionalLight(0xd6e0ff, 1.4);
  rim.position.set(-2.2, 2.4, -2.5);
  rig.add(rim);

  // A soft pool of light on the backdrop behind the garment, as in a studio portrait.
  const pool = new THREE.SpotLight(0xfff3e6, 9, 9, 0.5, 1, 1.6);
  pool.position.set(0, 3.2, 1.5);
  pool.target.position.set(0, 1.3, CYC.coveStart - CYC.coveRadius);
  rig.add(pool, pool.target);

  const backdropMaterial = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const backdrop = new THREE.Mesh(cycloramaGeometry(), backdropMaterial);
  backdrop.receiveShadow = true;
  rig.add(backdrop);

  const setTheme = (next: Theme): void => {
    const colors = PALETTE[next];
    scene.background = new THREE.Color(colors.background);
    scene.fog = new THREE.Fog(colors.background, FOG_NEAR, FOG_FAR);
    scene.environmentIntensity = colors.environment;
    backdropMaterial.color.set(colors.backdrop);
  };
  setTheme(theme);

  const face = (azimuth: number): void => {
    rig.rotation.y = azimuth;
  };

  return { scene, camera, setTheme, face };
}

/** The backdrop: a profile (floor, quarter-circle cove, wall) swept across the stage's width. */
function cycloramaGeometry(): THREE.BufferGeometry {
  const profile: [number, number][] = [[CYC.floorFront, 0]];
  const center: [number, number] = [CYC.coveStart, CYC.coveRadius];
  for (let i = 0; i <= CYC.coveSegments; i++) {
    const angle = -Math.PI / 2 - (Math.PI / 2) * (i / CYC.coveSegments);
    profile.push([
      center[0] + CYC.coveRadius * Math.cos(angle),
      center[1] + CYC.coveRadius * Math.sin(angle),
    ]);
  }
  profile.push([CYC.coveStart - CYC.coveRadius, CYC.wallHeight]);

  const positions: number[] = [];
  const indices: number[] = [];
  for (const [z, y] of profile) {
    positions.push(-CYC.width / 2, y, z, CYC.width / 2, y, z);
  }
  for (let i = 0; i < profile.length - 1; i++) {
    const a = 2 * i;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
