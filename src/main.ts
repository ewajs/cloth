import { msg, str } from '@lit/localize';
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { installDebugApi, startDebugOverlay } from './debug';
import {
  WEBGL_ONLY_KEY,
  leaveLossNote,
  reloadMode,
  sessionStore,
  takeLossNote,
} from './deviceLoss';
import { embedCode, isEmbed, letPageScroll } from './embed';
import { ENGINES, defaultEngine } from './engines/registry';
import type { EngineContext, EngineFactory, FabricId } from './engines/types';
import { COLORS, colorHex } from './fabrics';
import { getLocale, initLocale, setLocale } from './i18n';
import { bodyToParam, comparedSize, recommendSize, sameBody, type Body } from './garments/body';
import { DEFAULT_SIZE, SIZES, sizeById, type SizeId } from './garments/sizes';
import { GARMENTS, garmentById, type FormKind } from './garments/garments';
import { STYLES, TEE_STYLES } from './garments/styles';
import {
  CLIP_FADE_SECONDS,
  CLIP_LEAD_SECONDS,
  CLIP_SECONDS,
  ClipRecorder,
  clipExtension,
  clipMimeType,
  clipTurn,
} from './clip';
import { ClothGrabber } from './interaction/grabber';
import { dropsIn, GUST_DELAY_S, HINT_DELAY_MS, playsOpening } from './opening';
import { log, setDebugLogging } from './log';
import { Breeze } from './scene/breeze';
import { FormMotion, type MotionId } from './scene/formMotion';
import { COMPARE_OFFSET, compareView, viewWindow, type Framing } from './scene/compareView';
import {
  createDisplays,
  DISPLAY_ORDER,
  isForm,
  type Display,
  type DisplayId,
} from './scene/displays';
import { AdaptiveResolution } from './scene/resolution';
import { createStudio } from './scene/studio';
import { Showcase, type GarmentLook, type Twin } from './showcase';
import {
  PHOTO_ASPECT,
  PHOTO_PIXEL_RATIO,
  canvasToPng,
  copyText,
  download,
  photoFileName,
} from './share';
import { shuffleLook } from './shuffle';
import {
  SlowEngineGuard,
  forgetSlow,
  localStore,
  migrateSlowRecord,
  rememberSlow,
  wasSlow,
} from './slowEngine';
import { ThemeController } from './theme';
import { fabricLabel } from './ui/labels';
import {
  isDebug,
  readState,
  embedState,
  stateToSearch,
  switchGarment,
  withBody,
  withGarment,
  type AppState,
  type StateOptions,
} from './state';
import type { ClothPanel } from './ui/cloth-panel';
import type { TopBar } from './ui/top-bar';
import type { WindChoice } from './ui/wind-levels';
import './ui/cloth-panel';
import './ui/stage-overlay';
import './ui/top-bar';
import { tween } from './ui/motion';
import { isPhone } from './ui/shared';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const status = document.getElementById('status') as HTMLDivElement;
const topBar = document.querySelector('top-bar')!;
const panel = document.querySelector('cloth-panel')!;
const overlay = document.querySelector('stage-overlay')!;

/** What the top bar and the panel both show. */
function tellBoth(patch: Partial<ClothPanel> & Partial<TopBar>): void {
  Object.assign(topBar, patch);
  Object.assign(panel, patch);
}

/**
 * One turn of the orbiting camera, seconds, at any frame rate (the speed it had on a 120 Hz display
 * when OrbitControls still turned a fixed angle per frame).
 */
const SPIN_SECONDS_PER_TURN = 20;
/** The same in OrbitControls units, given a frame time: `speed` turns per minute. */
const SPIN_SPEED = 60 / SPIN_SECONDS_PER_TURN;
/** Where the camera starts, seen from the focus: in front, a touch above (as in `createStudio`). */
const CAMERA_DIRECTION = new THREE.Vector3(0, 0.1, 3.1).normalize();

/** Farthest the visitor can zoom out, meters (comparing engines may need more on a phone). */
const MAX_DISTANCE = 6;
/** How close the camera gets to the point it turns around, meters: threads fill the screen. */
const MIN_DISTANCE = 0.45;
/** How far from the middle of the stage that point can be dragged or zoomed to, meters. */
const MAX_TARGET_RADIUS = 1.2;
/** Height of each engine's name tag when comparing, meters: above the hanger and the form. */
const TAG_HEIGHT = 1.9;
/** How long Copy link says the link was copied, ms. */
const LINK_COPIED_MS = 1800;
/** Least time between URL updates, ms (Safari throws after about 100 in 10 s). */
const URL_WRITE_INTERVAL_MS = 150;
/** How long the first cloth gets to fall before the one-time drag hint appears, ms. */
const DRAG_HINT_DELAY_MS = 1200;

/** How often the fps readout (and the debug overlay) refresh, seconds. */
const READOUT_INTERVAL = 0.5;
/**
 * The engine shown instead when the default one is too slow on this device (see `slowEngine.ts`)
 * or fails to start: Jolt, which runs on the CPU, so it doesn't share the GPU's trouble.
 */
const FALLBACK = 'jolt';
/**
 * `?debug&frameDelay=100` holds every frame of any engine but the fallback this many milliseconds,
 * so browser tests can see the switch to it without a slow device.
 */
const FRAME_DELAY_PARAM = 'frameDelay';

/** Puts the page title, canvas label and menu in the current locale. */
function localizeDocument(): void {
  document.title = msg('Cloth: garments on switchable cloth engines');
  canvas.ariaLabel = msg('3D cloth showcase');
  topBar.locale = getLocale();
}

async function main(): Promise<void> {
  const debug = isDebug(location.search);
  /** Only the garment and its studio, for an iframe (see `embed.ts`): the page's CSS hides the controls. */
  const embed = isEmbed(location.search);
  document.documentElement.toggleAttribute('data-embed', embed);
  overlay.quiet = embed;
  // Read before the first `show`, which rewrites the URL with the state's parameters only.
  const frameDelayMs = debug
    ? Number(new URLSearchParams(location.search).get(FRAME_DELAY_PARAM)) || 0
    : 0;
  const diagnostics = debug ? startDebugOverlay() : null;
  setDebugLogging(debug);
  const session = sessionStore();
  /** Set when this page is a reload after the GPU device was lost (see `deviceLoss.ts`). */
  const lastLoss = takeLossNote(session);
  // Read before the first `show`, like the frame delay.
  const openingSearch = location.search;
  /** WebGPU is off for this tab: the device was lost again right after a reload for a loss. */
  const webglOnly = session.getItem(WEBGL_ONLY_KEY) === '1';
  // Before the renderer starts, so the page and panel never flash the other theme.
  const theme = new ThemeController();
  topBar.themePreference = theme.preference;
  await initLocale();
  localizeDocument();

  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: webglOnly });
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
  controls.minDistance = MIN_DISTANCE;
  // Zooming goes where the pointer (or the pinch) is, so any part can be seen up close; the point
  // the camera turns around never leaves the garment's surroundings.
  controls.zoomToCursor = true;
  controls.maxTargetRadius = MAX_TARGET_RADIUS;
  controls.maxDistance = MAX_DISTANCE;
  controls.maxPolarAngle = Math.PI * 0.55;

  const ctx: EngineContext = { renderer };
  /**
   * Displays graded to each size (and shaped to each try-on body), with or without the form's arms
   * (for tops), built the first time they are picked. Each stage needs its own (a 3D object stands
   * in one place), so comparing engines keeps a second cache. Only the latest try-on body is kept:
   * new measurements drop the displays built for earlier ones (about 10k vertices each), which the
   * garbage collector frees once they are off the stage.
   */
  const displayCache = (): ((
    size: SizeId,
    body: Body | null,
    form: FormKind,
  ) => readonly Display[]) => {
    const built = new Map<string, { body: string; displays: readonly Display[] }>();
    return (size, body, form) => {
      const bodyKey = body ? bodyToParam(body) : '';
      const key = `${size} ${bodyKey} ${form}`;
      let entry = built.get(key);
      if (!entry) {
        if (bodyKey !== '') {
          for (const [k, e] of built) if (e.body !== '' && e.body !== bodyKey) built.delete(k);
        }
        entry = {
          body: bodyKey,
          displays: createDisplays(sizeById(size).girth, body ?? undefined, form),
        };
        built.set(key, entry);
      }
      return entry.displays;
    };
  };
  const displaysFor = displayCache();
  const partnerDisplaysFor = displayCache();
  const options: StateOptions = {
    engines: ENGINES.map((f) => f.info.id),
    garments: GARMENTS,
    styles: STYLES.map((s) => s.id),
    teeStyles: TEE_STYLES.map((s) => s.id),
    // The first one is the default: S, the size everything was designed at.
    sizes: [DEFAULT_SIZE, ...SIZES.map((s) => s.id).filter((id) => id !== DEFAULT_SIZE)],
    colors: COLORS.map((c) => c.id),
  };
  let state: AppState = readState(location.search, options);
  // A link to a moving form: under reduced motion nothing starts moving by itself.
  if (state.motion && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    state = { ...state, motion: null };
  /** What the showcases dress the garment in, from a state. */
  const lookOf = (s: AppState): GarmentLook => ({
    garment: s.garment,
    style: s.style,
    teeStyle: s.teeStyle,
    fabric: s.fabric,
    twinFabric: s.versusFabric ?? undefined,
    robe: s.robe ?? undefined,
    print: s.print,
    color: colorHex(s.color),
  });
  /** The engine shown when the default is too slow or fails here, if it runs here. */
  const slowFallback = ENGINES.find((f) => f.info.id === FALLBACK && f.isSupported(ctx)) ?? null;
  const store = localStore();
  migrateSlowRecord(store);
  /** Whether the best engine was found too slow in this browser (now, or on an earlier visit). */
  let defaultTooSlow =
    slowFallback !== null && wasSlow(store, defaultEngine(ctx)?.info.id ?? '', navigator.userAgent);
  /** The engine to start when the visitor asked for none: the best supported, unless too slow. */
  const automaticEngine = (): EngineFactory | null =>
    defaultTooSlow ? slowFallback : defaultEngine(ctx);
  const askedEngine = (s: AppState) => ENGINES.find((f) => f.info.id === s.engine);
  const engineOf = (s: AppState): EngineFactory | null => {
    const asked = askedEngine(s);
    return asked?.isSupported(ctx) ? asked : automaticEngine();
  };
  /** `engineOf`, for starting it: says so when it isn't the engine asked for. */
  const factoryOf = (s: AppState): EngineFactory | null => {
    const factory = engineOf(s);
    const asked = askedEngine(s);
    if (asked && asked !== factory)
      log.warn('engine', `${asked.info.name} is not supported here; using the default`);
    return factory;
  };
  /** Whether the robe is on: picked, and in an engine that keeps two garments apart. */
  const wearsRobe = (s: AppState): boolean =>
    s.robe !== null && engineOf(s)?.info.capabilities.layers === true;
  /**
   * The form a state's garment is on: under the robe, the one with arms; to walk, a nightgown's
   * dress form is the one on legs (the two never meet, see `withGarment`).
   */
  const formOf = (s: AppState): FormKind => {
    if (s.display === 'mannequin') return 'mannequin';
    if (wearsRobe(s)) return 'robe';
    const { form } = garmentById(s.garment);
    return form === 'torso' && s.motion === 'walk' ? 'walker' : form;
  };
  const displayOf = (s: AppState, cache = displaysFor): Display =>
    cache(s.size, s.body, formOf(s)).find((d) => d.id === s.display)!;

  const showcase = new Showcase(
    ctx,
    studio.scene,
    studio.camera,
    displayOf(state),
    lookOf(state),
    tween,
  );
  showcase.setFit(state.fit);
  /** When comparing engines: the second stage, on the right, running the other engine. */
  let partner: Showcase | null = null;
  /** How the image sits on the screen, beside the panel and above the phone's sheet. */
  let framing: Framing = { shift: 0, sheet: 0 };
  const showcases = (): readonly Showcase[] => (partner ? [showcase, partner] : [showcase]);
  /**
   * The supported engine to compare `engine` with: `versus` (the state's) if it is another one that
   * runs here, otherwise the next one in the engines' order.
   */
  const otherEngine = (
    engine: EngineFactory | null,
    versus: string | null = state.versus,
  ): EngineFactory | null => {
    const others = ENGINES.filter((f) => f !== engine && f.isSupported(ctx));
    return others.find((f) => f.info.id === versus) ?? others[0] ?? null;
  };
  /** The same setup in the size it is compared with (see `comparedSize`). */
  const comparedState = (s: AppState): AppState => ({
    ...s,
    size: comparedSize(s.size, s.body, garmentById(s.garment).sizing) ?? s.size,
  });
  /**
   * The size of the garment beside the picked one on the same stage: the compared one, or the same
   * one comparing fabrics; `null` without such a twin.
   */
  const twinSize = (s: AppState): SizeId | null =>
    s.compare === 'sizes' ? comparedState(s).size : s.compare === 'fabrics' ? s.size : null;
  /**
   * Comparing sizes or fabrics: the other garment and its display, beside the picked one on the
   * same stage and in the same engine (see `Twin`), as far apart as two compared engines' stages.
   */
  const twinOf = (s: AppState): Twin | null => {
    const size = twinSize(s);
    return size === null
      ? null
      : { display: displayOf({ ...s, size }, partnerDisplaysFor), shift: 2 * COMPARE_OFFSET };
  };
  /** Whether two garments stand side by side: in two engines, two sizes or two fabrics. */
  const sideBySide = (): boolean => partner !== null || twinSize(state) !== null;
  /**
   * The clip being recorded: the camera turns once around the stage while it runs, so orbiting by
   * hand is off. `wasSpinning` is what the orbiting camera goes back to afterwards (a press during the clip
   * changes it).
   */
  /**
   * The clip being recorded. `elapsed` starts at `-fade` for a moving form: the camera is already
   * on its turn and those frames are kept, for the clip's end to fade into (`CLIP_FADE_SECONDS`).
   */
  let clip: {
    recorder: ClipRecorder;
    elapsed: number;
    fade: number;
    wasSpinning: boolean;
  } | null = null;
  /**
   * A clip asked for while the form moves waits here, seconds still to go: the motion takes the
   * clip's pace (`FormMotion.loop`) and the cloth settles into it before recording starts. `null`
   * when no clip is waiting.
   */
  let clipLead: number | null = null;
  /** Whether the clip waiting in `clipLead` is of a moving form, whose end fades into its start. */
  let clipFades = false;
  /** The stage's one breeze: every showcase gets the same push each frame. */
  const breeze = new Breeze();
  /** The stage's one motion: every form that can move makes the same move each frame. */
  const formMotion = new FormMotion();
  const grabber = new ClothGrabber(
    canvas,
    studio.camera,
    controls,
    () => showcases().flatMap((s) => s.grabTargets()),
    () => clip === null,
  );
  if (embed) letPageScroll(canvas, () => grabber.dragging);
  const firstDisplay = displayOf(state);
  controls.target.set(...firstDisplay.focus);
  controls.cursor.set(...firstDisplay.focus);
  studio.camera.position
    .copy(controls.target)
    .addScaledVector(CAMERA_DIRECTION, firstDisplay.distance);
  controls.update();

  tellBoth({ engines: ENGINES.map((f) => ({ info: f.info, supported: f.isSupported(ctx) })) });
  topBar.canCompare = ENGINES.filter((f) => f.isSupported(ctx)).length > 1;

  /** Mirrors the state in the controls and the URL (without adding history entries). */
  function show(s: AppState): void {
    panel.garment = s.garment;
    const offered = garmentById(s.garment).displays;
    panel.displays = DISPLAY_ORDER.filter((d) => offered.includes(d));
    panel.displayId = s.display;
    panel.garmentStyle = s.style;
    panel.teeStyle = s.teeStyle;
    panel.size = s.size;
    panel.body = s.body;
    panel.fit = s.fit;
    panel.motion = s.motion;
    panel.fabric = s.fabric;
    panel.robe = s.robe;
    panel.print = s.print;
    panel.color = s.color;
    tellBoth({
      compare: s.compare,
      versusId:
        s.compare === 'engines' ? (otherEngine(factoryOf(s), s.versus)?.info.id ?? null) : null,
    });
    panel.versusFabric = s.versusFabric;
    panel.breezing = s.breeze;
    panel.wind = s.wind;
    breeze.on = s.breeze;
    breeze.wind = s.wind;
    // An embed's address is its host page's business, and nothing in it changes the state.
    if (!embed) writeUrl(`${location.pathname}${stateToSearch(s, options, debug)}`);
  }

  /** The URL waiting for its turn, while writes are held back (see `URL_WRITE_INTERVAL_MS`). */
  let pendingUrl: string | null = null;
  let urlHeld = false;
  /**
   * Replaces the URL at most once per interval, the last one always landing: dragging in the color
   * picker changes the state on every move, and Safari throws after about 100 URL updates in 10 s.
   */
  function writeUrl(url: string): void {
    if (urlHeld) {
      pendingUrl = url;
      return;
    }
    history.replaceState(null, '', url);
    urlHeld = true;
    setTimeout(() => {
      urlHeld = false;
      const next = pendingUrl;
      pendingUrl = null;
      if (next !== null) writeUrl(next);
    }, URL_WRITE_INTERVAL_MS);
  }

  /** Applies a change to the stage. The one place where the visitor's choices take effect. */
  async function apply(next: AppState): Promise<void> {
    const prev = state;
    state = next;
    show(next);
    // The fit map only recolors, and goes along with whatever else changes (it comes with the form).
    if (next.fit !== prev.fit) for (const s of showcases()) s.setFit(next.fit);
    if (next.engine !== prev.engine) {
      const factory = factoryOf(next);
      if (factory) await switchEngine(factory); // a twin moves to the new engine with the garment
      // The partner always runs the other engine, so it may have to swap too.
      if (state.compare === 'engines') await startPartner();
      return;
    }
    if (prev.compare === 'engines' && next.compare !== 'engines') stopPartner();
    if (
      next.display !== prev.display ||
      displayOf(next) !== displayOf(prev) ||
      next.size !== prev.size ||
      !sameBody(next.body, prev.body) ||
      twinSize(next) !== twinSize(prev)
    ) {
      // A new size or body is a new dress form (new colliders) and a regraded garment; so is a
      // twin coming or going (comparing sizes or fabrics).
      await setDisplay(displayOf(next), prev);
    } else {
      // Any of garment, style (or the tee's), fabric, print and color, together (Shuffle) or one at a time.
      const look = lookOf(next);
      for (const s of showcases()) s.setLook(look);
      if (next.compare === 'fabrics') showTags(); // they name the fabrics
    }
    if (next.compare === 'engines' && (prev.compare !== 'engines' || next.versus !== prev.versus))
      await startPartner();
  }

  /**
   * Puts the other engine next to the running one: the running garment slides left, the other
   * weaves in on the right, and the camera backs off to fit both. If the other engine cannot
   * start, comparing turns off again and the visitor is told.
   */
  async function startPartner(): Promise<void> {
    const other = otherEngine(showcase.engine);
    if (!other) {
      stopPartner();
      return;
    }
    const display = displayOf(state, partnerDisplaysFor);
    if (!partner) {
      partner = new Showcase(ctx, studio.scene, studio.camera, display, lookOf(state), tween);
      partner.setFit(state.fit);
      partner.setOffset(COMPARE_OFFSET);
      slideTo(-COMPARE_OFFSET);
      easeView(displayOf(state));
    }
    const starting = partner;
    tellBoth({ loading: true });
    overlay.loading = other.info.name;
    overlay.tags = [];
    try {
      if (starting.engine !== other) await starting.useEngine(other, display);
      log.debug('engine', `comparing with ${other.info.name}`);
    } catch (err) {
      log.error('engine', `could not start ${other.info.name} to compare`, err);
      status.textContent = msg(str`Could not start ${other.info.name} to compare.`);
      stopPartner();
    } finally {
      tellBoth({ loading: false });
      overlay.loading = null;
      showTags();
    }
  }

  /** Takes the second engine away; the remaining garment slides back to the middle. */
  function stopPartner(): void {
    if (state.compare === 'engines') {
      state = { ...state, compare: null };
      show(state);
    }
    if (!partner) return;
    grabber.cancel();
    partner.dispose();
    partner = null;
    overlay.tags = [];
    arrange();
  }

  /** Slides the main stage sideways; the cloth keeps simulating as it moves. */
  function slideTo(x: number): void {
    const from = showcase.offset;
    void tween(from, x, (v) => showcase.setOffset(v));
  }

  /**
   * Moves the main stage to where it stands now: left of center while two garments stand side by
   * side, in the middle otherwise; and eases the camera to fit.
   */
  function arrange(): void {
    const x = sideBySide() ? -COMPARE_OFFSET : 0;
    if (showcase.offset !== x) slideTo(x);
    easeView(displayOf(state));
  }

  /** Names each engine, size or fabric over its garment while comparing. */
  function showTags(): void {
    const names =
      state.compare === 'sizes'
        ? [state, comparedState(state)].map((s) => msg(str`Size ${sizeById(s.size).label}`))
        : state.versusFabric !== null
          ? [state.fabric, state.versusFabric].map(fabricLabel)
          : showcases().map((s) => s.engine?.info.name ?? '');
    const running = showcases().every((s) => s.engine !== null);
    overlay.tags = sideBySide() && running && names.length > 1 && names.every(Boolean) ? names : [];
  }

  /** Starts an engine; if it fails, keeps or starts another one and says so. */
  async function switchEngine(factory: EngineFactory): Promise<void> {
    status.textContent = '';
    if (!(await load(factory))) await recover(factory);
  }

  /** The engine `load` is starting, if any: the likely cause if the GPU device is lost meanwhile. */
  let engineStarting: EngineFactory | null = null;

  /** Loads an engine into the showcase. Resolves to whether it started. */
  async function load(factory: EngineFactory): Promise<boolean> {
    engineStarting = factory;
    grabber.cancel();
    tellBoth({ engineId: factory.info.id });
    tellBoth({ loading: true });
    overlay.loading = factory.info.name;
    resolution.reset();
    slowGuard.reset();
    const start = performance.now();
    log.debug('engine', `loading ${factory.info.name}`);
    try {
      // The robe comes off where it can't be worn, and with it the form's arms.
      await showcase.useEngine(factory, displayOf(state));
      log.debug(
        'engine',
        `${factory.info.name} ready in ${Math.round(performance.now() - start)} ms`,
      );
      return true;
    } catch (err) {
      log.error('engine', `could not start ${factory.info.name}`, err);
      diagnostics?.engineFailed(factory.info.name, err);
      return false;
    } finally {
      engineStarting = null;
      tellBoth({ loading: false });
      overlay.loading = null;
      // Whichever engine runs now (the one asked for, or the one before it): an embed names its
      // license.
      overlay.engine = showcase.engine?.info ?? null;
    }
  }

  /**
   * After `failed` could not start: if another engine still runs, the state, panel and URL go back
   * to it. If none does (the first load, or the old engine was already unloaded), the fallback
   * (Jolt, on the CPU) starts, or else the next supported engine, so the visitor still sees a cloth.
   */
  async function recover(failed: EngineFactory): Promise<void> {
    const running = showcase.engine;
    const fallback =
      running ??
      (slowFallback !== failed ? slowFallback : null) ??
      ENGINES.find((f) => f !== failed && f.isSupported(ctx)) ??
      null;
    state = { ...state, engine: fallback?.info.id ?? null };
    show(state);
    tellBoth({ engineId: fallback?.info.id ?? null });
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
      tellBoth({ engineId: null });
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
    let toDistance = display.distance;
    let toShift = 0;
    if (sideBySide()) {
      const view = comparedView(display);
      toDistance = view.distance;
      toShift = view.shift;
    }
    const fromShift = framing.shift;
    controls.maxDistance = Math.max(MAX_DISTANCE, toDistance * 1.3);
    const offset = studio.camera.position.clone().sub(from);
    const fromDistance = offset.length();
    offset.normalize();
    void tween(0, 1, (t) => {
      controls.target.lerpVectors(from, to, t);
      const distance = fromDistance + (toDistance - fromDistance) * t;
      studio.camera.position.copy(controls.target).addScaledVector(offset, distance);
      frame({ shift: fromShift + (toShift - fromShift) * t });
    });
  }

  /** Fits both garments, centered in the part of the screen the panel leaves free. */
  function comparedView(display: Display): { distance: number; shift: number } {
    return compareView(studio.camera.fov, studio.camera.aspect, display.distance, panelCoverage());
  }

  // Comparing, the framing depends on the screen's shape and the panel's share of it (a phone
  // turned to portrait would leave both garments half off screen), so a resize refits it at once.
  window.addEventListener('resize', () => {
    studio.camera.aspect = window.innerWidth / window.innerHeight;
    studio.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    frame({ sheet: sheetCoverage() });
    if (!sideBySide()) return;
    const view = comparedView(displayOf(state));
    controls.maxDistance = Math.max(MAX_DISTANCE, view.distance * 1.3);
    const offset = studio.camera.position.clone().sub(controls.target);
    studio.camera.position.copy(controls.target).addScaledVector(offset.normalize(), view.distance);
    frame({ shift: view.shift });
  });

  /**
   * Share of the screen's width the panel covers on the right: none on phones, where it is a sheet,
   * or embedded, where it is hidden.
   */
  function panelCoverage(): number {
    if (embed || isPhone()) return 0;
    return Math.max(0, 1 - panel.getBoundingClientRect().left / window.innerWidth);
  }

  /**
   * Share of the screen's height the phone's sheet covers, which the garment is framed above: none
   * for a clip, which records the picture as it is without a sheet.
   */
  function sheetCoverage(): number {
    return embed || panel.recording !== null ? 0 : panel.sheetHeight / window.innerHeight;
  }

  /**
   * Moves the rendered image to its place on the screen, through the lens: the camera, and so the
   * visitor's own orbit and zoom, stay as they are (see `viewWindow`).
   */
  function frame(patch: Partial<Framing>): void {
    framing = { ...framing, ...patch };
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (framing.shift === 0 && framing.sheet === 0) studio.camera.clearViewOffset();
    else studio.camera.setViewOffset(width, height, ...viewWindow(width, height, framing));
  }

  /** Counts the sheet's moves, so one that starts mid-way takes over from the one before. */
  let sheetMoves = 0;
  /** Moves the garment up as the phone's sheet opens under it, and down as it folds. */
  function fitSheet(): void {
    const from = framing.sheet;
    const to = sheetCoverage();
    if (from === to) return;
    const move = ++sheetMoves;
    if (panel.recording !== null) {
      frame({ sheet: to }); // at once: a clip ends on the picture it starts on
      return;
    }
    void tween(from, to, (sheet) => {
      if (move === sheetMoves) frame({ sheet });
    });
  }
  panel.addEventListener('sheet-change', fitSheet);

  /**
   * Moves both stages to a new display (or size). If the new display's engine can't even be
   * created, the old garment keeps running on the old display, so the state goes back to `prev`.
   */
  async function setDisplay(display: Display, prev: AppState): Promise<void> {
    grabber.cancel();
    arrange(); // eases to `display` (the state's), and slides when a twin comes or goes
    tellBoth({ loading: true });
    const [mine, theirs] = await Promise.allSettled([
      showcase.setDisplay(display, twinOf(state), lookOf(state)),
      partner?.setDisplay(displayOf(state, partnerDisplaysFor), undefined, lookOf(state)),
    ]);
    tellBoth({ loading: false });
    if (theirs.status === 'rejected') {
      log.error('engine', 'could not set up the compared cloth on this display', theirs.reason);
      stopPartner();
    }
    if (mine.status === 'fulfilled') {
      log.debug('state', `display: ${display.id}`);
    } else {
      log.error('engine', 'could not set up the cloth on this display', mine.reason);
      status.textContent = msg('Could not set up the cloth on this display.');
      if (showcase.engine) {
        state = {
          ...state,
          garment: prev.garment,
          display: prev.display,
          style: prev.style,
          teeStyle: prev.teeStyle,
          size: prev.size,
          body: prev.body,
          fabric: prev.fabric,
          robe: prev.robe,
          print: prev.print,
          compare: prev.compare,
          versusFabric: prev.versusFabric,
        };
        show(state);
        showcase.setLook(lookOf(state)); // back to the garment still on stage
        // The partner may have moved already; comparing turns off rather than reload it back.
        if (partner) stopPartner();
        else arrange();
      } else {
        // The old engine was unloaded before the new one failed: start another.
        const failed = factoryOf(state);
        if (failed) await recover(failed);
      }
    }
    if (partner && !partner.engine) stopPartner();
    showTags();
  }

  /** Watches the running engine's frame rate (all but the fallback, which has nothing to fall to). */
  const slowGuard = new SlowEngineGuard();
  /**
   * What the stage's notice says, kept as data so it can be put in a new language: `switched` when
   * the default engine was too slow and the fallback took over, `offer` when the visitor asked for
   * the slow engine and is only offered the fallback.
   */
  let slowNotice: {
    readonly kind: 'switched' | 'offer';
    readonly slow: EngineFactory;
    readonly fallback: EngineFactory;
    readonly fps: number;
  } | null = null;

  /** Puts `slowNotice` on the stage, in the current language. */
  function showSlowNotice(): void {
    if (!slowNotice) {
      overlay.notice = null;
      return;
    }
    const { kind, slow, fallback, fps } = slowNotice;
    const slowName = slow.info.name;
    const fallbackName = fallback.info.name;
    overlay.notice =
      kind === 'switched'
        ? {
            text: msg(
              str`${slowName} ran at ${fps} fps on this device, so we switched to ${fallbackName}.`,
            ),
            action: msg(str`Try ${slowName} anyway`),
          }
        : {
            text: msg(str`${slowName} is running at ${fps} fps on this device.`),
            action: msg(str`Switch to ${fallbackName}`),
          };
  }

  function setSlowNotice(notice: typeof slowNotice): void {
    slowNotice = notice;
    showSlowNotice();
  }

  /**
   * The running engine stayed below 15 fps. If it was the automatic choice, the fallback takes over
   * (the state and the URL say so, as when an engine fails to start) and this browser remembers it,
   * so later visits start on the fallback. If the visitor asked for it (`?engine=veil`, or picked
   * it), it keeps running and the switch is only offered.
   */
  function onSlow(measured: number): void {
    const slow = showcase.engine;
    if (!slow || !slowFallback || slow === slowFallback) return;
    const fps = Math.max(1, Math.round(measured));
    log.warn('engine', `${slow.info.name} runs at ${fps} fps here`);
    status.textContent = '';
    if (state.engine !== null) {
      setSlowNotice({ kind: 'offer', slow, fallback: slowFallback, fps });
      return;
    }
    defaultTooSlow = true;
    rememberSlow(store, slow.info.id, navigator.userAgent, measured, Date.now());
    setSlowNotice({ kind: 'switched', slow, fallback: slowFallback, fps });
    change({ engine: slowFallback.info.id });
  }

  overlay.addEventListener('notice-action', () => {
    if (!slowNotice) return;
    const { kind, slow, fallback } = slowNotice;
    setSlowNotice(null);
    if (kind === 'switched') {
      // Asked for by name now, so it is never switched away from on its own again.
      defaultTooSlow = false;
      forgetSlow(store, slow.info.id);
      change({ engine: slow.info.id });
    } else {
      change({ engine: fallback.info.id });
    }
  });
  overlay.addEventListener('notice-dismiss', () => setSlowNotice(null));

  const change = (patch: Partial<AppState>): void => {
    const next = withGarment(withBody({ ...state, ...patch }, options), options);
    const reloads =
      patch.engine !== undefined ||
      next.display !== state.display ||
      next.robe !== state.robe ||
      patch.size !== undefined ||
      patch.body !== undefined ||
      patch.compare !== undefined ||
      patch.versus !== undefined;
    // While a clip records these would move the camera or swap the stage mid-turn.
    if ((panel.loading || clip !== null) && reloads) return;
    grabber.cancel();
    void apply(next);
  };
  const detail = <T>(e: Event): T => (e as CustomEvent<T>).detail;
  topBar.addEventListener('engine-change', (e) => {
    setSlowNotice(null);
    change({ engine: detail(e) });
  });
  panel.addEventListener('display-change', (e) => {
    const display = detail<DisplayId>(e);
    // The fit map measures against the form, so it goes off on the hanger.
    change(isForm(display) ? { display } : { display, fit: false });
  });
  panel.addEventListener('garment-change', (e) => {
    const next = switchGarment(state, detail(e), options);
    change({ garment: next.garment, display: next.display });
  });
  panel.addEventListener('style-change', (e) => change({ style: detail(e) }));
  panel.addEventListener('tee-style-change', (e) => change({ teeStyle: detail(e) }));
  /** The form on show, or the dress form when the garment is on the hanger (the legs form, for a
   * garment that goes on that one: `withGarment`). */
  const aForm = (): DisplayId => (isForm(state.display) ? state.display : 'form');
  panel.addEventListener('size-change', (e) => change({ size: detail(e) }));
  panel.addEventListener('body-change', (e) => {
    const body = detail<Body | null>(e);
    // Trying on shows the form, in the size that fits; the visitor can then pick a larger one.
    // `form` is the dress form; a garment shown on the legs form gets that one (`withGarment`).
    const sizing = garmentById(state.garment).sizing;
    change(body ? { body, display: aForm(), size: recommendSize(body, sizing) } : { body: null });
  });
  panel.addEventListener('fabric-change', (e) => change({ fabric: detail(e) }));
  // The robe is worn on the form with arms, which has no legs to walk on, with the stage to itself.
  panel.addEventListener('robe-change', (e) => {
    const robe = detail<FabricId | null>(e);
    const motion = state.motion === 'walk' ? null : state.motion;
    change(robe ? { robe, display: aForm(), compare: null, motion } : { robe });
  });
  // Picking a print or a color asks to see it, and the fit map would hide it: it goes off.
  panel.addEventListener('print-change', (e) => change({ print: detail(e), fit: false }));
  panel.addEventListener('color-change', (e) => change({ color: detail(e), fit: false }));
  // The menu compares engines; the phone's folded sheet changes the other one, or stops.
  for (const from of [topBar, panel]) {
    from.addEventListener('compare-toggle', () =>
      change({ compare: state.compare === 'engines' ? null : 'engines' }),
    );
    from.addEventListener('versus-change', (e) => change({ versus: detail(e) }));
  }
  // Two garments side by side go on the garment's own form: two whole mannequins are more than one
  // world holds (see `withGarment`).
  const forTwo = (): DisplayId =>
    state.display === 'mannequin'
      ? (garmentById(state.garment).displays.find((d) => isForm(d) && d !== 'mannequin') ??
        state.display)
      : state.display;
  panel.addEventListener('compare-sizes-toggle', () =>
    change(state.compare === 'sizes' ? { compare: null } : { compare: 'sizes', display: forTwo() }),
  );
  panel.addEventListener('compare-fabrics-toggle', () =>
    change(
      state.compare === 'fabrics' ? { compare: null } : { compare: 'fabrics', display: forTwo() },
    ),
  );
  panel.addEventListener('versus-fabric-change', (e) => change({ versusFabric: detail(e) }));
  // The fit map is shown on a form, so turning it on from the hanger brings the form. It measures
  // against a form standing still, so the form stops.
  panel.addEventListener('fit-toggle', () =>
    change(state.fit ? { fit: false } : { fit: true, display: aForm(), motion: null }),
  );
  // Only a form moves, so asking for it from the hanger brings the form (and the fit map goes off).
  panel.addEventListener('motion-change', (e) => {
    const motion = detail<MotionId | null>(e);
    // A garment whose own form has no legs (a top) walks on the mannequin.
    const walker = motion === 'walk' && !garmentById(state.garment).walks;
    change(motion ? { motion, fit: false, display: walker ? 'mannequin' : aForm() } : { motion });
  });
  /** Copies `text` and says how it went on the Share card's `status` button for a moment. */
  const copyTimers = { linkStatus: 0, embedStatus: 0 };
  function copyAndSay(text: string, status: keyof typeof copyTimers): void {
    const said = (how: 'copied' | 'failed') => {
      topBar[status] = how;
      clearTimeout(copyTimers[status]);
      copyTimers[status] = window.setTimeout(() => (topBar[status] = 'idle'), LINK_COPIED_MS);
    };
    copyText(text).then(
      () => said('copied'),
      (err: unknown) => {
        log.error(
          'share',
          `could not copy the ${status === 'linkStatus' ? 'link' : 'embed code'}`,
          err,
        );
        said('failed');
      },
    );
  }
  // From the state, not location.href: the URL may still be waiting for its turn (writeUrl).
  const here = `${location.origin}${location.pathname}`;
  topBar.addEventListener('copy-link', () =>
    copyAndSay(`${here}${stateToSearch(state, options)}`, 'linkStatus'),
  );
  topBar.addEventListener('copy-embed', () =>
    copyAndSay(
      embedCode(
        `${here}${stateToSearch(embedState(state), options, false, true)}`,
        msg('A garment you can move, in 3D', {
          desc: 'Title of the embedded demo in the copied code, read by screen readers',
        }),
      ),
      'embedStatus',
    ),
  );
  let photoRequested = false;
  topBar.addEventListener('save-photo', () => (photoRequested = true));
  const clipType = clipMimeType();
  topBar.canRecord = clipType !== null;
  let clipRequested = false;
  topBar.addEventListener(
    'record-clip',
    () => (clipRequested = clip === null && clipLead === null),
  );
  // A random look; the fit map would hide it, so it goes off.
  panel.addEventListener('shuffle', () => change({ ...shuffleLook(state), fit: false }));
  // The wind touches neither the garment nor the camera, so it never waits for a load or a clip,
  // and a held cloth stays held.
  panel.addEventListener('wind-change', (e) => {
    const { on, wind } = detail<WindChoice>(e);
    state = { ...state, breeze: on, wind };
    show(state);
    log.debug('state', `wind: ${on ? wind.strength : 'off'}`);
  });
  panel.addEventListener('spin-toggle', () => {
    if (clip) {
      // The clip owns the camera; Orbit takes effect when it ends.
      clip.wasSpinning = !clip.wasSpinning;
      panel.spinning = clip.wasSpinning;
      return;
    }
    controls.autoRotate = !controls.autoRotate;
    controls.autoRotateSpeed = SPIN_SPEED;
    panel.spinning = controls.autoRotate;
  });
  topBar.addEventListener('theme-change', (e) => {
    theme.setPreference(detail(e));
    topBar.themePreference = theme.preference;
  });
  topBar.addEventListener('locale-change', (e) => {
    void setLocale(detail(e), true).then(() => {
      localizeDocument();
      showSlowNotice();
      if (overlay.tags.length > 0) showTags();
    });
  });
  panel.addEventListener('reset-cloth', () => {
    grabber.cancel();
    for (const s of showcases()) s.reset();
  });

  /**
   * A lost device takes every engine with it (they all render through it), so the page reloads
   * with a fresh one and the same state: on an engine that simulates on the CPU if one was starting,
   * and with WebGPU off if this page was already a reload for a loss (see `deviceLoss.ts`). three's own handler skips losses whose reason is "destroyed", which is
   * what a software adapter giving up reports, so this listens to the device directly.
   */
  /** Set once the device is lost: a reload is under way, and nothing else should speak. */
  let deviceLost = false;
  function watchDeviceLoss(): void {
    const device = (renderer.backend as { device?: GPUDevice }).device;
    if (!device) return; // the WebGL 2 backend
    let leaving = false;
    addEventListener('pagehide', () => (leaving = true));
    void device.lost.then((info) => {
      if (leaving) return;
      const reason = `${info.reason ?? 'unknown'}: ${info.message}`;
      log.warn('render', `GPU device lost (${reason})`);
      void renderer.setAnimationLoop(null);
      deviceLost = true;
      const now = Date.now();
      const mode = reloadMode(lastLoss, now);
      const cpu = ENGINES.find((f) => f.info.backend !== 'webgpu' && f.isSupported(ctx));
      // The engine that was starting, if the reload swaps it for the CPU one.
      const failed = engineStarting && engineStarting !== cpu ? engineStarting : null;
      if (cpu && (failed || mode === 'webgl')) state = { ...state, engine: cpu.info.id };
      if (mode === 'webgl') session.setItem(WEBGL_ONLY_KEY, '1');
      leaveLossNote(session, {
        at: now,
        failed: failed?.info.name ?? null,
        webgl: mode === 'webgl',
        reason,
      });
      const search = stateToSearch(state, options, debug, embed);
      history.replaceState(null, '', `${location.pathname}${search}`);
      location.reload();
    });
  }
  watchDeviceLoss();

  show(state);
  void panel.updateComplete.then(() => frame({ sheet: sheetCoverage() }));
  // A shared link comparing sizes or fabrics: the twin stands beside the garment from the start.
  if (twinSize(state) !== null) {
    void showcase.setTwin(twinOf(state));
    showcase.setOffset(-COMPARE_OFFSET);
    arrange();
  }
  const initial = factoryOf(state);
  if (initial) {
    const opening =
      lastLoss === null &&
      playsOpening(
        state,
        openingSearch,
        window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
    if (opening && dropsIn(state.garment)) showcase.dropNext();
    // The gust is for whoever is watching: any press, key or scroll calls it off, for good.
    let watching = opening;
    const stopWatching = () => {
      watching = false;
      breeze.calmGust();
    };
    for (const type of ['pointerdown', 'keydown', 'wheel'])
      window.addEventListener(type, stopWatching, { capture: true, once: true, passive: true });
    void switchEngine(initial).then(async () => {
      if (watching) breeze.gust(GUST_DELAY_S);
      if (state.compare === 'engines') await startPartner();
      showTags();
      // An embed says something only when it has nothing to show, not which engine stood in.
      if (embed && showcase.engine) status.textContent = '';
      else if (lastLoss && showcase.engine && !deviceLost) {
        const running = showcase.engine.info.name;
        if (lastLoss.webgl) {
          status.textContent = msg(
            str`The GPU stopped again, so WebGPU is off. Showing ${running}.`,
          );
        } else if (lastLoss.failed) {
          status.textContent = msg(
            str`The GPU stopped while ${lastLoss.failed} was starting. Showing ${running} instead.`,
          );
        }
        diagnostics?.engineFailed(
          lastLoss.failed ?? 'WebGPU',
          new Error(`GPU device lost (${lastLoss.reason})`),
        );
      }
      if (showcase.engine)
        setTimeout(() => overlay.offerDragHint(), watching ? HINT_DELAY_MS : DRAG_HINT_DELAY_MS);
    });
  }

  if (debug)
    installDebugApi(
      () => state,
      showcase,
      () => partner,
      () => controls.getDistance(),
      formMotion,
      () => (clip && clip.elapsed >= 0 ? clip.elapsed : null),
    );
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend
    ? 'WebGPU'
    : 'WebGL 2';

  // Timer (not the deprecated Clock): with the Page Visibility API connected, coming back to a
  // hidden tab does not report the whole time away as one huge frame.
  const timer = new THREE.Timer();
  timer.connect(document);
  const fps = { frames: 0, elapsed: 0 };
  /**
   * Renders one frame at photo resolution and downloads it, then puts everything back and
   * renders again in the same task, so the visitor never sees a cleared canvas.
   */
  function takePhoto(): void {
    const ratio = renderer.getPixelRatio();
    const { sheet } = framing;
    frame({ sheet: 0 }); // the picture the sheet was in front of, not the one squeezed above it
    renderer.setPixelRatio(PHOTO_PIXEL_RATIO);
    renderer.render(studio.scene, studio.camera);
    const name = photoFileName(state);
    canvasToPng(canvas, state.compare ? null : PHOTO_ASPECT).then(
      (png) => {
        download(png, name);
        log.debug('share', `photo saved: ${name}`);
      },
      (err: unknown) => log.error('share', 'could not save the photo', err),
    );
    renderer.setPixelRatio(ratio);
    frame({ sheet });
    renderer.render(studio.scene, studio.camera);
  }

  const up = new THREE.Vector3(0, 1, 0);
  const orbitOffset = new THREE.Vector3();

  // A hidden tab stops rendering (and the clip's clock), so the recorder pauses with it: otherwise
  // the video would hold a frozen stretch and stop looping.
  document.addEventListener('visibilitychange', () => {
    if (!clip) return;
    if (document.hidden) clip.recorder.pause();
    else clip.recorder.resume();
  });

  /**
   * Starts a clip from the frame just rendered (so its first frame is a real one), or, with
   * `fade`, that many seconds from now, keeping the frames until then.
   */
  function startClip(mimeType: string, fade: number): void {
    try {
      const recorder = new ClipRecorder(canvas, state.compare ? null : PHOTO_ASPECT, mimeType);
      if (fade === 0) recorder.start();
      clip = { recorder, elapsed: -fade, fade, wasSpinning: controls.autoRotate };
    } catch (err) {
      log.error('share', 'could not start recording', err);
      tellBoth({ recording: null });
      fitSheet();
      return;
    }
    // The clip drives the camera: no auto-rotate (its speed depends on the frame rate) and no
    // orbiting by hand until it is done. Pulling the cloth still works.
    controls.autoRotate = false;
    controls.enabled = false;
    tellBoth({ recording: CLIP_SECONDS });
    log.debug('share', `recording a clip (${mimeType})`);
  }

  /** Moves the camera along the clip's turn (`clipTurn`) for a frame of `dt` seconds. */
  function turnForClip(dt: number): void {
    if (!clip) return;
    const before = clipTurn(clip.elapsed);
    clip.elapsed = Math.min(CLIP_SECONDS, clip.elapsed + dt);
    orbitOffset.subVectors(studio.camera.position, controls.target);
    orbitOffset.applyAxisAngle(up, clipTurn(clip.elapsed) - before);
    studio.camera.position.copy(controls.target).add(orbitOffset);
    tellBoth({ recording: Math.max(1, Math.ceil(CLIP_SECONDS - Math.max(0, clip.elapsed))) });
  }

  /** Records the frame just rendered; after a full turn, saves the clip. */
  function captureClip(mimeType: string): void {
    if (!clip) return;
    if (clip.elapsed < 0) clip.recorder.keep(clip.elapsed);
    else if (!clip.recorder.started) clip.recorder.start();
    else clip.recorder.capture(clip.elapsed, clip.fade);
    if (clip.elapsed < CLIP_SECONDS) return;
    const { recorder, wasSpinning } = clip;
    clip = null;
    // Orbiting comes back unless the cloth is still held; the grab gives it back on release.
    controls.enabled = !grabber.dragging;
    controls.autoRotate = wasSpinning;
    controls.autoRotateSpeed = SPIN_SPEED;
    tellBoth({ recording: null });
    fitSheet();
    const name = photoFileName(state, clipExtension(mimeType));
    recorder.stop().then(
      (video) => {
        download(video, name);
        log.debug('share', `clip saved: ${name} (${Math.round(video.size / 1024)} kB)`);
      },
      (err: unknown) => log.error('share', 'could not save the clip', err),
    );
  }

  /**
   * Turns the studio (and the hanger's arm with it) to face the camera, wherever it has orbited,
   * as if the garment stood on a turntable under fixed lights (see `Studio.face`).
   */
  function faceCamera(): void {
    const azimuth = Math.atan2(
      studio.camera.position.x - controls.target.x,
      studio.camera.position.z - controls.target.z,
    );
    studio.face(azimuth);
    const twin = twinOf(state);
    const onStage = [
      displayOf(state),
      ...(partner ? [displayOf(state, partnerDisplaysFor)] : []),
      ...(twin ? [twin.display] : []),
    ];
    for (const display of onStage) display.turning?.rotation.set(0, azimuth, 0);
  }

  /** Where each engine's name goes on screen: above its stage, in CSS pixels. */
  const tagPoint = new THREE.Vector3();
  function tagPoints(): [number, number][] {
    // Comparing sizes or fabrics, the twin stands on the main stage, beside its garment.
    const xs =
      twinSize(state) !== null
        ? [showcase.offset, showcase.offset + 2 * COMPARE_OFFSET]
        : showcases().map((s) => s.offset);
    return xs.map((x) => {
      tagPoint.set(x, TAG_HEIGHT, 0).project(studio.camera);
      return [
        ((tagPoint.x + 1) / 2) * window.innerWidth,
        ((1 - tagPoint.y) / 2) * window.innerHeight,
      ];
    });
  }

  void renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp);
    const dt = timer.getDelta();
    resolution.frame(dt);
    const running = showcase.engine;
    if (running && slowFallback && running !== slowFallback) {
      // Anything that changes what the GPU does, or stops rendering, pauses the measurement.
      const paused = document.hidden || panel.loading || clip !== null || sideBySide();
      const slowFps = slowGuard.frame(dt, paused);
      if (slowFps !== null) onSlow(slowFps);
      if (frameDelayMs > 0) {
        const until = performance.now() + frameDelayMs;
        while (performance.now() < until) {
          // ?debug&frameDelay: a slow device, for browser tests.
        }
      }
    }
    const wind = breeze.advance(dt);
    const air = breeze.air;
    // Before the step: colliders and pins travel to the new pose across its substeps.
    // No faster than the slowest engine on stage takes, so compared forms keep turning together.
    const slowest = (speeds: number[]) => Math.min(...speeds.filter((speed) => speed > 0));
    // For a clip, the motion fits whole cycles in it, so the clip loops.
    formMotion.loop = clip || clipLead !== null ? CLIP_SECONDS : null;
    const pose = formMotion.advance(dt, state.motion, {
      turn: slowest(showcases().map((s) => s.maxTurnSpeed)),
      stride: slowest(showcases().map((s) => s.maxStrideSpeed)),
    });
    for (const s of showcases()) {
      s.setPose(pose, dt);
      s.step(dt, wind, air);
    }
    turnForClip(dt);
    // With the frame time, auto-rotate (the Orbit camera) turns at the same speed whatever the frame rate.
    controls.update(dt);
    faceCamera();
    if (overlay.tags.length > 0) overlay.placeTags(tagPoints());
    renderer.render(studio.scene, studio.camera);
    if (clipType) captureClip(clipType);
    if (clipRequested && clipType) {
      clipRequested = false;
      // A standing form is recorded at once; one in motion first settles into the clip's pace.
      clipLead = formMotion.moving ? CLIP_LEAD_SECONDS : 0;
      clipFades = formMotion.moving;
      tellBoth({ recording: CLIP_SECONDS });
    }
    if (clipLead !== null && clipType && formMotion.steady) {
      clipLead -= dt;
      if (clipLead <= 0) {
        clipLead = null;
        startClip(clipType, clipFades ? CLIP_FADE_SECONDS : 0);
      }
    }
    if (photoRequested) {
      photoRequested = false;
      takePhoto();
    }

    fps.frames++;
    fps.elapsed += dt;
    if (fps.elapsed >= READOUT_INTERVAL) {
      topBar.fps = Math.round(fps.frames / fps.elapsed);
      diagnostics?.update(topBar.fps, backend, resolution.ratio, showcase.snapshot());
      fps.frames = 0;
      fps.elapsed = 0;
    }
  });
}

main().catch((err: unknown) => {
  log.error('app', 'could not start the 3D view', err);
  // Without a 3D view the controls do nothing (and their lists were never filled), so hide them.
  tellBoth({ hidden: true });
  status.textContent = msg(
    'Could not start the 3D view on this device. Try a recent Chrome, Edge or Safari.',
  );
});
