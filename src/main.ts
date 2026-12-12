import { msg, str } from '@lit/localize';
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { installDebugApi, startDebugOverlay } from './debug';
import { ENGINES, defaultEngine } from './engines/registry';
import type { EngineContext, EngineFactory } from './engines/types';
import { COLORS, FABRICS, colorById } from './fabrics';
import { getLocale, initLocale, setLocale } from './i18n';
import { DEFAULT_SIZE, SIZES, sizeById, type SizeId } from './garments/sizes';
import { STYLES } from './garments/styles';
import { ClothGrabber } from './interaction/grabber';
import { log, setDebugLogging } from './log';
import { createDisplays, type Display } from './scene/displays';
import { AdaptiveResolution } from './scene/resolution';
import { createStudio } from './scene/studio';
import { Showcase } from './showcase';
import { PHOTO_PIXEL_RATIO, canvasToPng, copyText, download, photoFileName } from './share';
import { ThemeController } from './theme';
import { isDebug, readState, stateToSearch, type AppState, type StateOptions } from './state';
import './ui/cloth-panel';
import './ui/stage-overlay';
import { tween } from './ui/motion';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const status = document.getElementById('status') as HTMLDivElement;
const panel = document.querySelector('cloth-panel')!;
const overlay = document.querySelector('stage-overlay')!;

/** Turntable speed for the Spin button (OrbitControls units: 2.0 is one turn per 30 s at 60 fps). */
const SPIN_SPEED = 1.5;
/** Where the camera starts, seen from the focus: in front, a touch above (as in `createStudio`). */
const CAMERA_DIRECTION = new THREE.Vector3(0, 0.1, 3.1).normalize();

/** How long the Copy link button says the link was copied, ms. */
const LINK_COPIED_MS = 1800;
/** How long the first cloth gets to fall before the one-time drag hint appears, ms. */
const DRAG_HINT_DELAY_MS = 1200;

/** How often the fps readout (and the debug overlay) refresh, seconds. */
const READOUT_INTERVAL = 0.5;

/** Puts the page title, canvas label and panel in the current locale. */
function localizeDocument(): void {
  document.title = msg('Cloth: a nightgown on switchable cloth engines');
  canvas.ariaLabel = msg('3D cloth showcase');
  panel.locale = getLocale();
}

async function main(): Promise<void> {
  const debug = isDebug(location.search);
  setDebugLogging(debug);
  // Before the renderer starts, so the page and panel never flash the other theme.
  const theme = new ThemeController();
  panel.themePreference = theme.preference;
  await initLocale();
  localizeDocument();

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  const resolution = new AdaptiveResolution(renderer, window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  // Khronos PBR Neutral keeps fabric colors close to their swatches (ACES shifts and desaturates).
  renderer.toneMapping = THREE.NeutralToneMapping;
  await renderer.init();

  const studio = createStudio(renderer, window.innerWidth / window.innerHeight, theme.theme);
  theme.onChange((t) => studio.setTheme(t));
  const controls = new OrbitControls(studio.camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 1;
  controls.maxDistance = 6;
  controls.maxPolarAngle = Math.PI * 0.55;

  window.addEventListener('resize', () => {
    studio.camera.aspect = window.innerWidth / window.innerHeight;
    studio.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const ctx: EngineContext = { renderer };
  const displays = createDisplays();
  /** Displays graded to each size, built the first time that size is picked. */
  const displaysBySize = new Map<SizeId, readonly Display[]>([[DEFAULT_SIZE, displays]]);
  const displaysFor = (size: SizeId): readonly Display[] => {
    let sized = displaysBySize.get(size);
    if (!sized) {
      sized = createDisplays(sizeById(size).girth);
      displaysBySize.set(size, sized);
    }
    return sized;
  };
  const options: StateOptions = {
    engines: ENGINES.map((f) => f.info.id),
    displays: displays.map((d) => d.id),
    styles: STYLES.map((s) => s.id),
    // The first one is the default: S, the size everything was designed at.
    sizes: [DEFAULT_SIZE, ...SIZES.map((s) => s.id).filter((id) => id !== DEFAULT_SIZE)],
    fabrics: FABRICS.map((f) => f.id),
    colors: COLORS.map((c) => c.id),
  };
  let state: AppState = readState(location.search, options);
  const displayOf = (s: AppState): Display => displaysFor(s.size).find((d) => d.id === s.display)!;
  const factoryOf = (s: AppState): EngineFactory | null => {
    const asked = ENGINES.find((f) => f.info.id === s.engine);
    if (asked?.isSupported(ctx)) return asked;
    if (asked) log.warn('engine', `${asked.info.name} is not supported here; using the default`);
    return defaultEngine(ctx);
  };

  const showcase = new Showcase(
    ctx,
    studio.scene,
    studio.camera,
    displayOf(state),
    state.style,
    state.fabric,
    colorById(state.color).hex,
    tween,
  );
  const grabber = new ClothGrabber(canvas, studio.camera, controls, () => showcase.grabTarget());
  const firstDisplay = displayOf(state);
  controls.target.set(...firstDisplay.focus);
  studio.camera.position
    .copy(controls.target)
    .addScaledVector(CAMERA_DIRECTION, firstDisplay.distance);
  controls.update();

  panel.engines = ENGINES.map((f) => ({ info: f.info, supported: f.isSupported(ctx) }));
  panel.displays = displays.map((d) => d.id);

  /** Mirrors the state in the panel and the URL (without adding history entries). */
  function show(s: AppState): void {
    panel.displayId = s.display;
    panel.garmentStyle = s.style;
    panel.size = s.size;
    panel.fabric = s.fabric;
    panel.color = s.color;
    history.replaceState(null, '', `${location.pathname}${stateToSearch(s, options, debug)}`);
  }

  /** Applies a change to the stage. The one place where the visitor's choices take effect. */
  async function apply(next: AppState): Promise<void> {
    const prev = state;
    state = next;
    show(next);
    if (next.engine !== prev.engine) {
      const factory = factoryOf(next);
      if (factory) await switchEngine(factory);
    } else if (next.display !== prev.display || next.size !== prev.size) {
      // A new size is a new dress form (new colliders) and a regraded garment.
      await setDisplay(displayOf(next));
    } else if (next.style !== prev.style) {
      showcase.setStyle(next.style);
    } else if (next.fabric !== prev.fabric) {
      showcase.setFabric(next.fabric);
    } else if (next.color !== prev.color) {
      showcase.setColor(colorById(next.color).hex);
    }
  }

  /** Starts an engine; if it fails, keeps or starts another one and says so. */
  async function switchEngine(factory: EngineFactory): Promise<void> {
    status.textContent = '';
    if (!(await load(factory))) await recover(factory);
  }

  /** Loads an engine into the showcase. Resolves to whether it started. */
  async function load(factory: EngineFactory): Promise<boolean> {
    grabber.cancel();
    panel.engineId = factory.info.id;
    panel.loading = true;
    overlay.loading = factory.info.name;
    resolution.reset();
    const start = performance.now();
    log.debug('engine', `loading ${factory.info.name}`);
    try {
      await showcase.useEngine(factory);
      log.debug(
        'engine',
        `${factory.info.name} ready in ${Math.round(performance.now() - start)} ms`,
      );
      return true;
    } catch (err) {
      log.error('engine', `could not start ${factory.info.name}`, err);
      return false;
    } finally {
      panel.loading = false;
      overlay.loading = null;
    }
  }

  /**
   * After `failed` could not start: if another engine still runs, the state, panel and URL go back
   * to it. If none does (the first load, or the old engine was already unloaded), the next
   * supported engine starts, so the visitor still sees a cloth.
   */
  async function recover(failed: EngineFactory): Promise<void> {
    const running = showcase.engine;
    const fallback = running ?? ENGINES.find((f) => f !== failed && f.isSupported(ctx)) ?? null;
    state = { ...state, engine: fallback?.info.id ?? null };
    show(state);
    panel.engineId = fallback?.info.id ?? null;
    if (!fallback) {
      status.textContent = msg(str`Could not start ${failed.info.name} on this device.`);
      return;
    }
    status.textContent = msg(
      str`Could not start ${failed.info.name} on this device. Showing ${fallback.info.name} instead.`,
    );
    if (running) return;
    log.warn('engine', `falling back to ${fallback.info.name}`);
    if (!(await load(fallback))) {
      panel.engineId = null;
      status.textContent = msg(
        str`Could not start ${failed.info.name} or ${fallback.info.name} on this device.`,
      );
    }
  }

  /**
   * Eases the orbit target to a display's focus and the camera to its distance, keeping the angle
   * the visitor is looking from.
   */
  function easeView(display: Display): void {
    const from = controls.target.clone();
    const to = new THREE.Vector3(...display.focus);
    const offset = studio.camera.position.clone().sub(from);
    const fromDistance = offset.length();
    offset.normalize();
    void tween(0, 1, (t) => {
      controls.target.lerpVectors(from, to, t);
      const distance = fromDistance + (display.distance - fromDistance) * t;
      studio.camera.position.copy(controls.target).addScaledVector(offset, distance);
    });
  }

  async function setDisplay(display: Display): Promise<void> {
    grabber.cancel();
    easeView(display);
    panel.loading = true;
    try {
      await showcase.setDisplay(display);
      log.debug('state', `display: ${display.id}`);
    } catch (err) {
      log.error('engine', 'could not set up the cloth on this display', err);
      status.textContent = msg('Could not set up the cloth on this display.');
      panel.loading = false;
      // Reloading for the new display failed after the old engine was unloaded: start another.
      const failed = factoryOf(state);
      if (!showcase.engine && failed) await recover(failed);
    } finally {
      panel.loading = false;
    }
  }

  const change = (patch: Partial<AppState>): void => {
    const reloads =
      patch.engine !== undefined || patch.display !== undefined || patch.size !== undefined;
    if (panel.loading && reloads) return;
    grabber.cancel();
    void apply({ ...state, ...patch });
  };
  const detail = <T>(e: Event): T => (e as CustomEvent<T>).detail;
  panel.addEventListener('engine-change', (e) => change({ engine: detail(e) }));
  panel.addEventListener('display-change', (e) => change({ display: detail(e) }));
  panel.addEventListener('style-change', (e) => change({ style: detail(e) }));
  panel.addEventListener('size-change', (e) => change({ size: detail(e) }));
  panel.addEventListener('fabric-change', (e) => change({ fabric: detail(e) }));
  panel.addEventListener('color-change', (e) => change({ color: detail(e) }));
  let linkCopiedTimer = 0;
  panel.addEventListener('copy-link', () => {
    copyText(location.href).then(
      () => {
        panel.linkCopied = true;
        clearTimeout(linkCopiedTimer);
        linkCopiedTimer = window.setTimeout(() => (panel.linkCopied = false), LINK_COPIED_MS);
      },
      (err: unknown) => log.error('share', 'could not copy the link', err),
    );
  });
  let photoRequested = false;
  panel.addEventListener('save-photo', () => (photoRequested = true));
  panel.addEventListener('breeze-toggle', () => {
    panel.breezing = !panel.breezing;
    showcase.setBreeze(panel.breezing);
    log.debug('state', `breeze: ${panel.breezing ? 'on' : 'off'}`);
  });
  panel.addEventListener('spin-toggle', () => {
    controls.autoRotate = !controls.autoRotate;
    controls.autoRotateSpeed = SPIN_SPEED;
    panel.spinning = controls.autoRotate;
  });
  panel.addEventListener('theme-change', (e) => {
    theme.setPreference(detail(e));
    panel.themePreference = theme.preference;
  });
  panel.addEventListener('locale-change', (e) => {
    void setLocale(detail(e), true).then(localizeDocument);
  });
  panel.addEventListener('reset-cloth', () => {
    grabber.cancel();
    showcase.reset();
  });

  show(state);
  const initial = factoryOf(state);
  if (initial) {
    void switchEngine(initial).then(() => {
      if (showcase.engine) setTimeout(() => overlay.offerDragHint(), DRAG_HINT_DELAY_MS);
    });
  }

  const diagnostics = debug ? startDebugOverlay() : null;
  if (debug) installDebugApi(() => state, showcase);
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend
    ? 'WebGPU'
    : 'WebGL 2';

  // Timer (not the deprecated Clock): with the Page Visibility API connected, coming back to a
  // hidden tab does not report the whole time away as one huge frame.
  const timer = new THREE.Timer();
  timer.connect(document);
  const fps = { frames: 0, elapsed: 0 };
  /**
   * Renders one frame at photo resolution and downloads it, then puts the resolution back and
   * renders again in the same task, so the visitor never sees a cleared canvas.
   */
  function takePhoto(): void {
    const ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(PHOTO_PIXEL_RATIO);
    renderer.render(studio.scene, studio.camera);
    const name = photoFileName(state);
    canvasToPng(canvas).then(
      (png) => {
        download(png, name);
        log.debug('share', `photo saved: ${name}`);
      },
      (err: unknown) => log.error('share', 'could not save the photo', err),
    );
    renderer.setPixelRatio(ratio);
    renderer.render(studio.scene, studio.camera);
  }

  void renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp);
    const dt = timer.getDelta();
    resolution.frame(dt);
    showcase.step(dt);
    controls.update();
    renderer.render(studio.scene, studio.camera);
    if (photoRequested) {
      photoRequested = false;
      takePhoto();
    }

    fps.frames++;
    fps.elapsed += dt;
    if (fps.elapsed >= READOUT_INTERVAL) {
      panel.fps = Math.round(fps.frames / fps.elapsed);
      diagnostics?.update(panel.fps, backend, resolution.ratio, showcase.snapshot());
      fps.frames = 0;
      fps.elapsed = 0;
    }
  });
}

main().catch((err: unknown) => {
  log.error('app', 'could not start the 3D view', err);
  // Without a 3D view the controls do nothing (and their lists were never filled), so hide them.
  panel.hidden = true;
  status.textContent = msg(
    'Could not start the 3D view on this device. Try a recent Chrome, Edge or Safari.',
  );
});
