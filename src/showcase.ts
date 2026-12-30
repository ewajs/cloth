import * as THREE from 'three/webgpu';
import type {
  AirFlow,
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderSpec,
  EngineContext,
  EngineFactory,
  FabricId,
  Vec3,
} from './engines/types';
import type { GarmentId } from './garments/garments';
import { styleById, teeStyleById, type StyleId, type TeeStyleId } from './garments/styles';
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
import { dropHeightAt } from './opening';

/** A garment in the engine, and the mesh it is drawn with. */
interface Garment {
  cloth: ClothHandle;
  spec: ClothSpec;
  mesh: THREE.Mesh;
}

interface Loaded extends Garment {
  readonly factory: EngineFactory;
  readonly engine: ClothEngine;
  /** The twin's garment, while there is a twin (see `Twin`). */
  twin: Garment | null;
  /**
   * Seconds since the garment appeared, while it drops into place (see `dropHeightAt`) and the
   * engine waits; otherwise `null`.
   */
  dropping: number | null;
}

/**
 * A second display and garment on the same stage and in the same engine, `shift` meters along +x
 * (comparing sizes or fabrics: the same body, the garment in another size, or in the look's
 * `twinFabric`). One engine for both costs much
 * less than a second engine: NeDO's solver work per step barely grows with a second cloth, while a
 * second NeDO world doubles it, and two worlds could not keep up in real time.
 */
export interface Twin {
  readonly display: Display;
  readonly shift: number;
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
  /** GPU time of the solver on a recent frame, ms, for engines that measure it; otherwise `null`. */
  readonly gpuStepMs: number | null;
  /** The twin's latest positions (in the engine's space, beside the garment), or `null`. */
  readonly twinPositions: Float32Array | null;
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
/** Longest step of the drop, seconds: the first frames after loading can hitch, and would skip it. */
const MAX_DROP_FRAME_S = 1 / 20;
/** No wind, as moving air. */
const STILL_AIR: AirFlow = { velocity: [0, 0, 0], gustiness: 0 };

/**
 * Owns what is on stage: the display (hanger or dress form), the active engine and the garment it
 * simulates. Switching engines is live: the new engine loads in the background, then the old
 * garment dissolves, the new one weaves in (see `createDissolve`) and the cloth starts from rest.
 */
/**
 * What the garment is: its kind, silhouette (nightgowns only), tee style (tees only), fabric, print
 * and color (`#rrggbb`).
 */
export interface GarmentLook {
  readonly garment: GarmentId;
  readonly style: StyleId;
  readonly teeStyle: TeeStyleId;
  readonly fabric: FabricId;
  /** The twin's fabric, comparing fabrics; unset when it wears the garment's (see `Twin`). */
  readonly twinFabric?: FabricId;
  readonly print: PrintId;
  readonly color: string;
}

export class Showcase {
  private garment: GarmentId;
  private style: StyleId;
  private teeStyle: TeeStyleId;
  private fabric: FabricId;
  private twinFabric: FabricId | undefined;
  private color: string;
  private print: PrintId;
  private loaded: Loaded | null = null;
  /** Bumped on every switch so a slow load that was superseded gets thrown away. */
  private generation = 0;
  private stepMs = 0;
  /** Whether the engine was last told to push the cloth, so a calm stage tells it only once. */
  private windy = false;
  /** Whether the garment shows the fit map (on a display with a body) instead of its colors. */
  private fit = false;
  /** Whether the next garment to appear drops into place (see `dropNext`). */
  private dropsNext = false;
  /** The second display and garment beside the first, if any. */
  private twin: Twin | null = null;
  /**
   * The twin's colliders where they stand in the engine, shifted beside the display's. Kept (not
   * rebuilt per call) so the fit map, which compares them by identity, isn't rebuilt on every color.
   */
  private twinColliders: readonly ColliderSpec[] = [];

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
    look: GarmentLook,
    private readonly transition: Transition = INSTANT,
  ) {
    this.garment = look.garment;
    this.style = look.style;
    this.teeStyle = look.teeStyle;
    this.fabric = look.fabric;
    this.twinFabric = look.twinFabric;
    this.color = look.color;
    this.print = look.print;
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
    this.placeTwin(null);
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
  async useEngine(
    factory: EngineFactory,
    display: Display = this.display,
    twin: Twin | null = this.twin,
  ): Promise<void> {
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
    this.placeTwin(twin);
    let added: ReturnType<Showcase['addGarments']> | null = null;
    // What the garment is built from; the visitor may pick something else while it compiles.
    const built = {
      garment: this.garment,
      style: this.style,
      teeStyle: this.teeStyle,
      fabric: this.fabric,
      twinFabric: this.twinFabric,
      color: this.color,
      print: this.print,
      fit: this.fit,
    };
    try {
      for (const collider of this.colliders()) engine.addCollider(collider);
      added = this.addGarments(engine);
      for (const mesh of meshesOf(added)) setGarmentFade(mesh, 0);
      // Compile the material and allocate GPU buffers before the engine writes to them.
      await this.ctx.renderer.compileAsync(this.scene, this.camera);
    } catch (err) {
      engine.dispose();
      if (added) for (const mesh of meshesOf(added)) disposeMesh(mesh);
      throw err;
    }
    if (generation !== this.generation) {
      engine.dispose();
      for (const mesh of meshesOf(added)) disposeMesh(mesh);
      return;
    }
    this.loaded = { factory, engine, ...added, dropping: null };
    this.stepMs = 0;
    if (
      built.garment !== this.garment ||
      built.style !== this.style ||
      built.teeStyle !== this.teeStyle ||
      built.fabric !== this.fabric ||
      built.twinFabric !== this.twinFabric
    )
      this.rebuildGarment();
    else {
      if (built.color !== this.color || built.print !== this.print || built.fit !== this.fit)
        this.restyle();
      this.appear();
    }
  }

  /**
   * Engines cannot remove colliders, so a new display reloads the current engine with the new
   * display's colliders (the same path as an engine switch).
   */
  async setDisplay(
    display: Display,
    twin: Twin | null = this.twin,
    look?: GarmentLook,
  ): Promise<void> {
    if (display === this.display && sameTwin(twin, this.twin)) {
      if (look) this.setLook(look);
      return;
    }
    // The reload builds the garment anew, so a new look only has to be noted (a new garment may
    // need another display: a tee goes on the form).
    if (look) this.note(look);
    if (this.loaded) {
      await this.useEngine(this.loaded.factory, display, twin);
      return;
    }
    this.display.object.removeFromParent();
    this.display = display;
    this.stage.add(display.object);
    this.placeTwin(twin);
  }

  /**
   * Puts a twin beside the garment (or takes it away). Its colliders are new to the engine, and
   * engines cannot remove colliders, so the engine reloads, as for a new display.
   */
  async setTwin(twin: Twin | null): Promise<void> {
    await this.setDisplay(this.display, twin);
  }

  /** Swaps the twin's display on the stage; its garment comes with the next `addGarments`. */
  private placeTwin(twin: Twin | null): void {
    if (sameTwin(twin, this.twin)) return;
    if (this.twin) {
      this.twin.display.object.removeFromParent();
      this.twin.display.object.position.x = 0; // displays are cached, and may stand alone later
    }
    this.twin = twin;
    this.twinColliders = twin ? shiftColliders(twin.display.colliders, twin.shift) : [];
    if (twin) {
      twin.display.object.position.x = twin.shift;
      this.stage.add(twin.display.object);
    }
  }

  /**
   * Dresses the garment in `look`, any of its fields changed at once (Shuffle changes them all). A
   * new garment or silhouette is a new mesh and a fabric changes how the cloth moves, so any of
   * them rebuilds the garment in the current engine, once; a color or print only gives the running
   * cloth a new look.
   */
  setLook(look: GarmentLook): void {
    const rebuilds =
      look.garment !== this.garment ||
      look.style !== this.style ||
      look.teeStyle !== this.teeStyle ||
      look.fabric !== this.fabric ||
      look.twinFabric !== this.twinFabric;
    const restyles = look.color !== this.color || look.print !== this.print;
    this.note(look);
    if (rebuilds) this.rebuildGarment();
    else if (restyles) this.restyle();
  }

  /** Remembers `look` for the next garment built, leaving the one on stage as it is. */
  private note(look: GarmentLook): void {
    this.garment = look.garment;
    this.style = look.style;
    this.teeStyle = look.teeStyle;
    this.fabric = look.fabric;
    this.twinFabric = look.twinFabric;
    this.color = look.color;
    this.print = look.print;
  }

  /**
   * Shows the fit map (see `fitColor`) instead of the garment's color and print, while the display
   * has a body to measure against; on the hanger the garment keeps its colors.
   */
  setFit(fit: boolean): void {
    this.fit = fit;
    this.restyle();
  }

  /** Applies the current color, print and fit map to the garments (the fabric's look comes too). */
  private restyle(): void {
    const l = this.loaded;
    if (!l) return;
    applyLook(l.mesh, this.fabric, this.color, this.print, this.fitTo(this.display.colliders));
    if (l.twin && this.twin)
      applyLook(
        l.twin.mesh,
        this.twinFabric ?? this.fabric,
        this.color,
        this.print,
        this.fitTo(this.twinColliders),
      );
  }

  /** The body the fit map measures against, or `null` when it is off or there is no body. */
  private fitTo(colliders: readonly ColliderSpec[]): readonly ColliderSpec[] | null {
    return this.fit && hasBody(colliders) ? colliders : null;
  }

  /** Has the next garment that appears drop into place from a little above: the opening. */
  dropNext(): void {
    this.dropsNext = true;
  }

  reset(): void {
    const l = this.loaded;
    if (!l) return;
    this.land(l);
    l.engine.reset(l.cloth);
    if (l.twin) l.engine.reset(l.twin.cloth);
  }

  /**
   * Advances the cloth by `frameDt` seconds, pushed by `wind` (m/s², the stage's `Breeze`, shared
   * by every showcase so compared engines feel the same gusts), or by `air` (the same breeze as
   * moving air) for engines that model air.
   */
  step(frameDt: number, wind: Vec3 = [0, 0, 0], air: AirFlow = STILL_AIR): void {
    if (!this.loaded) return;
    if (this.fall(this.loaded, frameDt)) return;
    this.blow(this.loaded.engine, wind, air);
    const start = performance.now();
    this.loaded.engine.step(frameDt);
    const ms = performance.now() - start;
    this.stepMs += (ms - this.stepMs) * STEP_MS_SMOOTHING;
  }

  /** Moves a dropping garment down for this frame; `false` once it has landed (or never dropped). */
  private fall(l: Loaded, dt: number): boolean {
    if (l.dropping === null) return false;
    l.dropping += Math.min(dt, MAX_DROP_FRAME_S);
    const height = dropHeightAt(l.dropping);
    for (const mesh of meshesOf(l)) mesh.position.y = height;
    if (height > 0) return true;
    this.land(l);
    return false;
  }

  /** Puts the garment in its place at once, where the engine simulates it. */
  private land(l: Loaded): void {
    l.dropping = null;
    for (const mesh of meshesOf(l)) mesh.position.y = 0;
  }

  /** Hands this frame's wind to the engine; once calm, it says so once and then stays quiet. */
  private blow(engine: ClothEngine, wind: Vec3, air: AirFlow): void {
    const windy = wind[0] !== 0 || wind[1] !== 0 || wind[2] !== 0;
    if (windy || this.windy) {
      if (engine.setAirVelocity) engine.setAirVelocity(air);
      else engine.setWind(wind);
    }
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
      gpuStepMs: l.engine.gpuStepMs?.() ?? null,
      twinPositions: l.twin ? l.engine.latestPositions(l.twin.cloth) : null,
    };
  }

  /** The cloths a pointer can pull: the garment, and the twin's. */
  grabTargets(): GrabTarget[] {
    const l = this.loaded;
    if (!l) return [];
    const offset = this.stage.position.x;
    const target = (cloth: ClothHandle): GrabTarget => ({ engine: l.engine, cloth, offset });
    return l.twin ? [target(l.cloth), target(l.twin.cloth)] : [target(l.cloth)];
  }

  private rebuildGarment(): void {
    const l = this.loaded;
    if (!l) return;
    for (const g of garmentsOf(l)) {
      l.engine.removeCloth(g.cloth);
      disposeMesh(g.mesh);
    }
    Object.assign(l, this.addGarments(l.engine));
    this.appear();
  }

  /** Weaves the garments in. */
  private appear(): void {
    const meshes = this.loaded ? meshesOf(this.loaded) : [];
    for (const mesh of meshes) setGarmentFade(mesh, 0);
    if (this.loaded) {
      this.loaded.dropping = this.dropsNext ? 0 : null;
      for (const mesh of meshes) mesh.position.y = this.dropsNext ? dropHeightAt(0) : 0;
      this.dropsNext = false;
    }
    void this.transition(0, 1, (v) => meshes.forEach((m) => setGarmentFade(m, v)), 'slow');
  }

  /** Dissolves the garments on stage, if any and not already gone, before they are unloaded. */
  private async vanish(): Promise<void> {
    const meshes = this.loaded ? meshesOf(this.loaded) : [];
    const from = meshes.length > 0 ? garmentFade(meshes[0]) : 0;
    if (from > 0)
      await this.transition(from, 0, (v) => meshes.forEach((m) => setGarmentFade(m, v)), 'base');
  }

  private colliders(): readonly ColliderSpec[] {
    return [FLOOR, ...this.display.colliders, ...this.twinColliders];
  }

  /** Adds the garment to `engine`, and the twin's beside it while there is a twin. */
  private addGarments(engine: ClothEngine): Garment & { twin: Garment | null } {
    const main = this.addGarment(engine, this.display, this.fabric, 0);
    const twin = this.twin
      ? this.addGarment(engine, this.twin.display, this.twinFabric ?? this.fabric, this.twin.shift)
      : null;
    return { ...main, twin };
  }

  /** Builds the garment for `display` in `fabric` and adds it to `engine`, `shift` m along +x. */
  private addGarment(
    engine: ClothEngine,
    display: Display,
    fabric: FabricId,
    shift: number,
  ): Garment {
    const garment = display.buildGarment(this.garment, styleById(this.style).params, {
      evenEdges: engine.info.capabilities.evenEdges,
      detail: engine.info.capabilities.meshDetail?.[fabric],
      top: this.garment === 'tee' ? teeStyleById(this.teeStyle).params : undefined,
    });
    if (shift !== 0) {
      for (let i = 0; i < garment.positions.length; i += 3) garment.positions[i] += shift;
    }
    const colliders = shift === 0 ? display.colliders : this.twinColliders;
    const mesh = createGarmentMesh(garment, fabric, this.color, this.print, this.fitTo(colliders));
    this.stage.add(mesh);
    const spec: ClothSpec = {
      positions: garment.positions,
      triangles: garment.triangles,
      pinned: garment.pinned,
      fabric,
      stiffness: garment.stiffness,
      shearEdges: garment.shearEdges,
    };
    const cloth = engine.addCloth(spec, mesh);
    return { cloth, spec, mesh };
  }

  private unload(): void {
    if (!this.loaded) return;
    this.loaded.engine.dispose();
    for (const mesh of meshesOf(this.loaded)) disposeMesh(mesh);
    this.loaded = null;
  }
}

/** A garment and its twin's, if any. */
function garmentsOf(g: Garment & { twin: Garment | null }): Garment[] {
  return g.twin ? [g, g.twin] : [g];
}

function meshesOf(g: Garment & { twin: Garment | null }): THREE.Mesh[] {
  return garmentsOf(g).map((x) => x.mesh);
}

function sameTwin(a: Twin | null, b: Twin | null): boolean {
  return a === b || (a !== null && b !== null && a.display === b.display && a.shift === b.shift);
}

/** `colliders` moved `dx` meters along +x. */
function shiftColliders(colliders: readonly ColliderSpec[], dx: number): ColliderSpec[] {
  return colliders.map((c): ColliderSpec => {
    switch (c.type) {
      case 'plane':
        return c; // only the floor is a plane, and it spans the whole stage
      case 'sphere':
        return { ...c, center: [c.center[0] + dx, c.center[1], c.center[2]] };
      case 'capsule':
        return { ...c, a: [c.a[0] + dx, c.a[1], c.a[2]], b: [c.b[0] + dx, c.b[1], c.b[2]] };
    }
  });
}
