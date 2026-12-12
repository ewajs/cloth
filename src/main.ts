import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ENGINES, defaultEngine } from './engines/registry';
import type { EngineContext, EngineFactory, FabricId } from './engines/types';
import { COLORS } from './fabrics';
import { STYLES, type StyleId } from './garments/styles';
import { ClothGrabber } from './interaction/grabber';
import { createDisplays, type DisplayId } from './scene/displays';
import { createStudio } from './scene/studio';
import { Showcase } from './showcase';
import './ui/cloth-panel';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const status = document.getElementById('status') as HTMLDivElement;
const panel = document.querySelector('cloth-panel')!;

/** Turntable speed for the Spin button (OrbitControls units: 2.0 is one turn per 30 s at 60 fps). */
const SPIN_SPEED = 1.5;

async function main(): Promise<void> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  await renderer.init();

  const studio = createStudio(window.innerWidth / window.innerHeight);
  const controls = new OrbitControls(studio.camera, canvas);
  controls.target.set(0, 1.2, 0);
  controls.enableDamping = true;
  controls.minDistance = 1;
  controls.maxDistance = 6;
  controls.maxPolarAngle = Math.PI * 0.55;
  controls.update();

  window.addEventListener('resize', () => {
    studio.camera.aspect = window.innerWidth / window.innerHeight;
    studio.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const ctx: EngineContext = { renderer };
  const displays = createDisplays();
  const showcase = new Showcase(
    ctx,
    studio.scene,
    studio.camera,
    displays[0],
    STYLES[0].id,
    'satin',
    COLORS[0].hex,
  );
  const grabber = new ClothGrabber(canvas, studio.camera, controls, () => showcase.grabTarget());

  panel.engines = ENGINES.map((f) => ({ info: f.info, supported: f.isSupported(ctx) }));
  panel.displays = displays.map((d) => ({ id: d.id, label: d.label }));
  panel.displayId = displays[0].id;
  panel.garmentStyle = STYLES[0].id;
  panel.fabric = 'satin';
  panel.color = COLORS[0].hex;

  async function switchTo(factory: EngineFactory): Promise<void> {
    grabber.cancel();
    panel.engineId = factory.info.id;
    panel.loading = true;
    status.textContent = '';
    try {
      await showcase.useEngine(factory);
    } catch (err) {
      console.error(err);
      status.textContent = `Could not start ${factory.info.name} on this device.`;
    } finally {
      panel.loading = false;
    }
  }

  panel.addEventListener('engine-change', (e) => {
    const factory = ENGINES.find((f) => f.info.id === (e as CustomEvent<string>).detail);
    if (factory) void switchTo(factory);
  });
  panel.addEventListener('display-change', (e) => {
    const display = displays.find((d) => d.id === (e as CustomEvent<DisplayId>).detail);
    if (!display || panel.loading) return;
    grabber.cancel();
    panel.displayId = display.id;
    controls.target.set(...display.focus);
    panel.loading = true;
    showcase
      .setDisplay(display)
      .catch((err: unknown) => {
        console.error(err);
        status.textContent = 'Could not set up the cloth on this display.';
      })
      .finally(() => {
        panel.loading = false;
      });
  });
  panel.addEventListener('spin-toggle', () => {
    controls.autoRotate = !controls.autoRotate;
    controls.autoRotateSpeed = SPIN_SPEED;
    panel.spinning = controls.autoRotate;
  });
  panel.addEventListener('style-change', (e) => {
    grabber.cancel();
    const style = (e as CustomEvent<StyleId>).detail;
    panel.garmentStyle = style;
    showcase.setStyle(style);
  });
  panel.addEventListener('fabric-change', (e) => {
    grabber.cancel();
    const fabric = (e as CustomEvent<FabricId>).detail;
    panel.fabric = fabric;
    showcase.setFabric(fabric);
  });
  panel.addEventListener('color-change', (e) => {
    const color = (e as CustomEvent<string>).detail;
    panel.color = color;
    showcase.setColor(color);
  });
  panel.addEventListener('reset-cloth', () => {
    grabber.cancel();
    showcase.reset();
  });

  const initial = defaultEngine(ctx);
  if (initial) void switchTo(initial);

  // Timer (not the deprecated Clock): with the Page Visibility API connected, coming back to a
  // hidden tab does not report the whole time away as one huge frame.
  const timer = new THREE.Timer();
  timer.connect(document);
  const fps = { frames: 0, elapsed: 0 };
  void renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp);
    const dt = timer.getDelta();
    showcase.step(dt);
    controls.update();
    renderer.render(studio.scene, studio.camera);

    fps.frames++;
    fps.elapsed += dt;
    if (fps.elapsed >= 0.5) {
      panel.fps = Math.round(fps.frames / fps.elapsed);
      fps.frames = 0;
      fps.elapsed = 0;
    }
  });
}

main().catch((err: unknown) => {
  console.error(err);
  // Without a 3D view the controls do nothing (and their lists were never filled), so hide them.
  panel.hidden = true;
  status.textContent =
    'Could not start the 3D view on this device. Try a recent Chrome, Edge or Safari.';
});
