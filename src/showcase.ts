import * as THREE from 'three/webgpu';
import type {
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderSpec,
  EngineContext,
  EngineFactory,
  FabricId,
  Vec3,
} from './engines/types';
import { styleById, type StyleId } from './garments/styles';
import type { Display } from './scene/displays';
import { hasBody } from './scene/fitMap';
import {
  applyLook,
  createGarmentMesh,
  disposeMesh,
  garmentFade,
  setGarmentFade,
} from './scene/garmentMesh';
import type { PrintId } from './scene/print';
import type { GrabTarget } from './interaction/grabber';

interface Loaded {
  readonly factory: EngineFactory;
  readonly engine: ClothEngine;
  cloth: ClothHandle;
  spec: ClothSpec;
  mesh: THREE.Mesh;
}

/** What is on stage right now, for the `?debug` overlay and browser tests. */
export interface ShowcaseSnapshot {
  readonly engineId: string;
  /** Latest cloth positions known on the CPU (a few frames old on GPU engines), or `null`. */
  readonly positions: Float32Array | null;
  readonly spec: ClothSpec;
  /** Every collider the engine got, the floor included. */
  readonly colliders: readonly ColliderSpec[];
  /** Mean CPU time of `engine.step` over the last frames, ms (GPU work is not included). */
  readonly stepMs: number;
}

/**
 * Animates a number (0..1 here) and resolves when done. `length` is a duration token: a quick fade
 * out, a slower fade in. The default jumps straight to the end (used in unit tests).
 */
export type Transition = (
  from: number,
  to: number,
  onUpdate: (value: number) => void,
  length: 'base' | 'slow',
) => Promise<void>;

const INSTANT: Transition = (_from, to, onUpdate) => {
  onUpdate(to);
  return Promise.resolve();
};

/** The floor every engine gets, besides the display's colliders. */
const FLOOR: ColliderSpec = { type: 'plane', normal: [0, 1, 0], offset: 0 };

/** Weight of the newest frame in the running mean of step time. */
const STEP_MS_SMOOTHING = 0.05;

/**
 * Owns what is on stage: the display (hanger or dress form), the active engine and the garment it
 * simulates. Switching engines is live: the new engine loads in the background, then the old
 * garment dissolves, the new one weaves in (see `createDissolve`) and the cloth starts from rest.
 */
export class Showcase {
  private loaded: Loaded | null = null;
  /** Bumped on every switch so a slow load that was superseded gets thrown away. */
  private generation = 0;
  private stepMs = 0;
  /** Whether the engine was last told to push the cloth, so a calm stage tells it only once. */
  private windy = false;
  /** Whether the garment shows the fit map (on a display with a body) instead of its colors. */
  private fit = false;

  /**
   * Holds the display and the garment, shifted sideways by the stage offset. Engines simulate in
   * this group's space, so a second showcase can stand next to the first (comparing engines).
   */
  private readonly stage = new THREE.Group();

  constructor(
    private readonly ctx: EngineContext,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private display: Display,
    private style: StyleId,
    private fabric: FabricId,
    private color: string,
    private print: PrintId,
    private readonly transition: Transition = INSTANT,
  ) {
    scene.add(this.stage);
    this.stage.add(display.object);
  }

  /** How far the stage stands to the side of the center, meters (+x is to the right). */
  get offset(): number {
    return this.stage.position.x;
  }

  /** Moves the stage sideways, with the display and the garment on it; the cloth keeps moving. */
  setOffset(x: number): void {
    this.stage.position.x = x;
  }

  /** Unloads the engine and takes everything off the scene, for good. */
  dispose(): void {
    ++this.generation; // a load still in flight is thrown away when it lands
    this.unload();
    this.stage.removeFromParent();
    this.display.object.removeFromParent();
  }

  /** The engine running now, or `null` before the first one loads (or after a failed load). */
  get engine(): EngineFactory | null {
    return this.loaded?.factory ?? null;
  }

  /**
   * Loads `factory`'s engine and moves the garment to it, on `display` (the current one unless a
   * new display is going up). If `create` fails, the old engine keeps running on the old display.
   * The display changes only once the new engine exists and the old garment is gone. If the new
   * engine fails after that, nothing runs (`engine` is `null`) and the caller decides what to fall
   * back to. Either way the error is rethrown.
   */
  async useEngine(factory: EngineFactory, display: Display = this.display): Promise<void> {
    const generation = ++this.generation;
    const engine = await factory.create(this.ctx);
    if (generation !== this.generation) {
      engine.dispose();
      return;
    }
    await this.vanish();
    if (generation !== this.generation) {
      engine.dispose();
      return;
    }
    this.unload();
    if (display !== this.display) {
      this.display.object.removeFromParent();
      this.display = display;
      this.stage.add(display.object);
    }
    let added: ReturnType<Showcase['addGarment']> | null = null;
    // What the garment is built from; the visitor may pick something else while it compiles.
    const built = {
      style: this.style,
      fabric: this.fabric,
      color: this.color,
      print: this.print,
      fit: this.fit,
    };
    try {
      for (const collider of this.colliders()) engine.addCollider(collider);
      added = this.addGarment(engine);
      setGarmentFade(added.mesh, 0);
      // Compile the material and allocate GPU buffers before the engine writes to them.
      await this.ctx.renderer.compileAsync(this.scene, this.camera);
    } catch (err) {
      engine.dispose();
      if (added) disposeMesh(added.mesh);
      throw err;
    }
    if (generation !== this.generation) {
      engine.dispose();
      disposeMesh(added.mesh);
      return;
    }
    this.loaded = { factory, engine, ...added };
    this.stepMs = 0;
    if (built.style !== this.style || built.fabric !== this.fabric) this.rebuildGarment();
    else {
      if (built.color !== this.color || built.print !== this.print || built.fit !== this.fit)
        this.restyle(added.mesh);
      this.appear(added.mesh);
    }
  }

  /**
   * Engines cannot remove colliders, so a new display reloads the current engine with the new
   * display's colliders (the same path as an engine switch).
   */
  async setDisplay(display: Display): Promise<void> {
    if (display === this.display) return;
    if (this.loaded) {
      await this.useEngine(this.loaded.factory, display);
      return;
    }
    this.display.object.removeFromParent();
    this.display = display;
    this.stage.add(display.object);
  }

  /** A new silhouette is a new mesh, so the garment is rebuilt in the current engine. */
  setStyle(style: StyleId): void {
    this.style = style;
    this.rebuildGarment();
  }

  /** Fabric changes how the cloth moves, so the garment is rebuilt in the current engine. */
  setFabric(fabric: FabricId): void {
    this.fabric = fabric;
    this.rebuildGarment();
  }

  setColor(color: string): void {
    this.color = color;
    if (this.loaded) this.restyle(this.loaded.mesh);
  }

  /** A print changes only how the fabric looks, so the running cloth just gets a new shader. */
  setPrint(print: PrintId): void {
    this.print = print;
    if (this.loaded) this.restyle(this.loaded.mesh);
  }

  /**
   * Shows the fit map (see `fitColor`) instead of the garment's color and print, while the display
   * has a body to measure against; on the hanger the garment keeps its colors.
   */
  setFit(fit: boolean): void {
    this.fit = fit;
    if (this.loaded) this.restyle(this.loaded.mesh);
  }

  /** Applies the current color, print and fit map to `mesh` (the fabric's look comes with it). */
  private restyle(mesh: THREE.Mesh): void {
    applyLook(mesh, this.fabric, this.color, this.print, this.fitTo());
  }

  /** The body the fit map measures against, or `null` when it is off or there is no body. */
  private fitTo(): readonly ColliderSpec[] | null {
    return this.fit && hasBody(this.display.colliders) ? this.display.colliders : null;
  }

  reset(): void {
    if (this.loaded) this.loaded.engine.reset(this.loaded.cloth);
  }

  /**
   * Advances the cloth by `frameDt` seconds, pushed by `wind` (m/s², the stage's `Breeze`, shared
   * by every showcase so compared engines feel the same gusts).
   */
  step(frameDt: number, wind: Vec3 = [0, 0, 0]): void {
    if (!this.loaded) return;
    this.blow(this.loaded.engine, wind);
    const start = performance.now();
    this.loaded.engine.step(frameDt);
    const ms = performance.now() - start;
    this.stepMs += (ms - this.stepMs) * STEP_MS_SMOOTHING;
  }

  /** Hands this frame's wind to the engine; once calm, it says so once and then stays quiet. */
  private blow(engine: ClothEngine, wind: Vec3): void {
    const windy = wind[0] !== 0 || wind[1] !== 0 || wind[2] !== 0;
    if (windy || this.windy) engine.setWind(wind);
    this.windy = windy;
  }

  /** What is on stage, for diagnostics; `null` while no engine is loaded. */
  snapshot(): ShowcaseSnapshot | null {
    const l = this.loaded;
    if (!l) return null;
    return {
      engineId: l.engine.info.id,
      positions: l.engine.latestPositions(l.cloth),
      spec: l.spec,
      colliders: this.colliders(),
      stepMs: this.stepMs,
    };
  }

  grabTarget(): GrabTarget | null {
    return this.loaded
      ? { engine: this.loaded.engine, cloth: this.loaded.cloth, offset: this.stage.position.x }
      : null;
  }

  private rebuildGarment(): void {
    const l = this.loaded;
    if (!l) return;
    l.engine.removeCloth(l.cloth);
    disposeMesh(l.mesh);
    Object.assign(l, this.addGarment(l.engine));
    this.appear(l.mesh);
  }

  /** Weaves a new garment in. */
  private appear(mesh: THREE.Mesh): void {
    setGarmentFade(mesh, 0);
    void this.transition(0, 1, (v) => setGarmentFade(mesh, v), 'slow');
  }

  /** Dissolves the garment on stage, if any and not already gone, before it is unloaded. */
  private async vanish(): Promise<void> {
    const mesh = this.loaded?.mesh;
    const from = mesh ? garmentFade(mesh) : 0;
    if (mesh && from > 0) await this.transition(from, 0, (v) => setGarmentFade(mesh, v), 'base');
  }

  private colliders(): readonly ColliderSpec[] {
    return [FLOOR, ...this.display.colliders];
  }

  private addGarment(engine: ClothEngine): {
    cloth: ClothHandle;
    spec: ClothSpec;
    mesh: THREE.Mesh;
  } {
    const garment = this.display.buildGarment(styleById(this.style).params);
    const mesh = createGarmentMesh(garment, this.fabric, this.color, this.print, this.fitTo());
    this.stage.add(mesh);
    const spec: ClothSpec = {
      positions: garment.positions,
      triangles: garment.triangles,
      pinned: garment.pinned,
      fabric: this.fabric,
    };
    const cloth = engine.addCloth(spec, mesh);
    return { cloth, spec, mesh };
  }

  private unload(): void {
    if (!this.loaded) return;
    this.loaded.engine.dispose();
    disposeMesh(this.loaded.mesh);
    this.loaded = null;
  }
}
