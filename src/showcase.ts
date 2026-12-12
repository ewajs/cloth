import type * as THREE from 'three/webgpu';
import type {
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderSpec,
  EngineContext,
  EngineFactory,
  FabricId,
} from './engines/types';
import { styleById, type StyleId } from './garments/styles';
import type { Display } from './scene/displays';
import { applyLook, createGarmentMesh, disposeMesh } from './scene/garmentMesh';
import type { GrabTarget } from './interaction/grabber';

interface Loaded {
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

/** The floor every engine gets, besides the display's colliders. */
const FLOOR: ColliderSpec = { type: 'plane', normal: [0, 1, 0], offset: 0 };

/** Weight of the newest frame in the running mean of step time. */
const STEP_MS_SMOOTHING = 0.05;

/**
 * Owns what is on stage: the display (hanger or dress form), the active engine and the garment it
 * simulates. Switching engines is live: the new engine loads in the background, then replaces the
 * old one and the cloth starts from rest.
 */
export class Showcase {
  private loaded: Loaded | null = null;
  private factory: EngineFactory | null = null;
  /** Bumped on every switch so a slow load that was superseded gets thrown away. */
  private generation = 0;
  private stepMs = 0;

  constructor(
    private readonly ctx: EngineContext,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private display: Display,
    private style: StyleId,
    private fabric: FabricId,
    private color: string,
  ) {
    scene.add(display.object);
  }

  async useEngine(factory: EngineFactory): Promise<void> {
    this.factory = factory;
    const generation = ++this.generation;
    const engine = await factory.create(this.ctx);
    if (generation !== this.generation) {
      engine.dispose();
      return;
    }
    this.unload();
    for (const collider of this.colliders()) engine.addCollider(collider);
    const { cloth, spec, mesh } = this.addGarment(engine);
    // Compile the garment's material and allocate its GPU buffers before the engine writes to them.
    await this.ctx.renderer.compileAsync(this.scene, this.camera);
    if (generation !== this.generation) {
      engine.dispose();
      disposeMesh(mesh);
      return;
    }
    this.loaded = { engine, cloth, spec, mesh };
    this.stepMs = 0;
  }

  /**
   * Engines cannot remove colliders, so a new display reloads the current engine with the new
   * display's colliders (the same path as an engine switch).
   */
  async setDisplay(display: Display): Promise<void> {
    if (display === this.display) return;
    this.display.object.removeFromParent();
    this.display = display;
    this.scene.add(display.object);
    if (this.factory) await this.useEngine(this.factory);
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
    if (this.loaded) applyLook(this.loaded.mesh, this.fabric, color);
  }

  reset(): void {
    if (this.loaded) this.loaded.engine.reset(this.loaded.cloth);
  }

  step(frameDt: number): void {
    if (!this.loaded) return;
    const start = performance.now();
    this.loaded.engine.step(frameDt);
    const ms = performance.now() - start;
    this.stepMs += (ms - this.stepMs) * STEP_MS_SMOOTHING;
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
    return this.loaded ? { engine: this.loaded.engine, cloth: this.loaded.cloth } : null;
  }

  private rebuildGarment(): void {
    const l = this.loaded;
    if (!l) return;
    l.engine.removeCloth(l.cloth);
    disposeMesh(l.mesh);
    Object.assign(l, this.addGarment(l.engine));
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
    const mesh = createGarmentMesh(garment, this.fabric, this.color);
    this.scene.add(mesh);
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
