import * as THREE from 'three/webgpu';
import { createStudio } from './scene/studio';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const status = document.getElementById('status') as HTMLDivElement;

async function main(): Promise<void> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  await renderer.init();

  const studio = createStudio(window.innerWidth / window.innerHeight);

  window.addEventListener('resize', () => {
    studio.camera.aspect = window.innerWidth / window.innerHeight;
    studio.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const backendIsWebGPU = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  status.textContent = backendIsWebGPU ? '' : 'WebGPU not available: rendering with WebGL 2.';

  renderer.setAnimationLoop(() => {
    renderer.render(studio.scene, studio.camera);
  });
}

main().catch((err: unknown) => {
  console.error(err);
  status.textContent = 'Could not start the 3D view on this device.';
});
