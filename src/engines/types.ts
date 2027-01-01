import type * as THREE from 'three/webgpu';

export type Vec3 = readonly [number, number, number];

/** Engine-neutral fabric ids, each mapped by every engine to its own parameters. `trim` is satin with a lace band at the hem (it moves like satin). */
export type FabricId =
  | 'satin'
  | 'trim'
  | 'chiffon'
  | 'modal'
  | 'cotton'
  | 'lace'
  | 'velvet'
  | 'jersey'
  | 'fleece'
  | 'denim';

/** A cloth to simulate, described independently of any engine. Units: meters. */
export interface ClothSpec {
  /** Rest positions [x0, y0, z0, ...] of a welded, manifold simulation mesh. */
  readonly positions: Float32Array;
  /** Triangle vertex indices [i0, j0, k0, ...]. */
  readonly triangles: Uint32Array;
  /** Vertices held in place (e.g. where the straps sit on the hanger). */
  readonly pinned: Uint32Array;
  readonly fabric: FabricId;
  /**
   * Optional per-vertex bending stiffness, a multiplier on the fabric's (1 = the fabric's own).
   * Over 1 marks a stiffer, structured part (a hood's shell, a collar, a cuff) that also holds its
   * sewn shape instead of relaxing flat. A hint: engines that can't vary bending within one cloth
   * ignore it (NeDO sets it per body).
   */
  readonly stiffness?: Float32Array;
  /**
   * Optional diagonals of a mesh built from quads, as vertex pairs [a0, b0, a1, b1, ...]: the edges
   * that give way when the cloth shears on the bias. Every other edge runs along a row or a column
   * (a thread) and keeps its length. A hint for engines that otherwise guess which edges shear
   * from the rest shape (Jolt), which goes wrong on skewed cells.
   */
  readonly shearEdges?: Uint32Array;
  /**
   * How far to keep the cloth from others and from itself, meters, where the fabric's own contact
   * thickness isn't enough (a robe over a slip). A hint for engines with `capabilities.layers`.
   */
  readonly contact?: number;
}

export type ColliderSpec =
  /** Static plane: the points p with dot(normal, p) = offset. The cloth stays on the normal's side. */
  | { readonly type: 'plane'; readonly normal: Vec3; readonly offset: number }
  | { readonly type: 'sphere'; readonly center: Vec3; readonly radius: number }
  /** Static capsule: the segment a-b inflated by radius. */
  | {
      readonly type: 'capsule';
      readonly a: Vec3;
      readonly b: Vec3;
      readonly radius: number;
      /** Part of a form's stand, not of its body: the fit map leaves it out. Engines ignore this. */
      readonly stand?: true;
      /**
       * A point on the capsule's surface that moves with it. `a` and `b` don't show a turn about the
       * capsule's own axis (a turning neck, a thigh under a turning form); this does (see
       * `twistBetween`). Default: `markOf`. Veil drags the cloth by it; the others ignore it.
       */
      readonly mark?: Vec3;
    };

export interface EngineInfo {
  readonly id: string;
  readonly name: string;
  readonly backend: 'webgpu' | 'wasm' | 'js';
  /** Browser feature the engine cannot run without; the UI explains how to get it. */
  readonly requires: 'webgpu' | null;
  readonly capabilities: {
    /** Whether the cloth collides with itself (front panel vs back panel). */
    readonly selfCollision: boolean;
    /**
     * Whether two cloths in the engine keep each other out, each in its own fabric, so one garment
     * can be worn over another (the robe over a slip). The panel offers the robe only where it is.
     */
    readonly layers: boolean;
    /**
     * Whether the engine needs evenly sized edges: slivers (a few millimetres next to centimetres)
     * make Jolt's stretch spike, while NeDO handles them and keeps sharper detail where columns
     * crowd (a shirt collar on the hanger). Builders space columns evenly when this is true.
     */
    readonly evenEdges: boolean;
    /**
     * Fabrics to give this engine on a finer mesh, and how many times finer along each side (2 is
     * four times the vertices), where the engine is fast enough and the fabric's folds are smaller
     * than the usual mesh can show. None: every fabric on the usual mesh.
     */
    readonly meshDetail?: Partial<Record<FabricId, number>>;
    /**
     * How fast what the cloth hangs on may turn while it runs, rad/s: the fastest the form turned
     * in our measurements with the cloth staying out of it and not tangling (docs/engines.md, "A
     * form that moves"). The stage never turns a form faster than its engine's. 0 where the engine
     * can't move colliders and pins at all: `moveCollider` and `movePins` are accepted and do
     * nothing, and the panel says the form stands still on this engine.
     */
    readonly maxTurnSpeed: number;
    /**
     * How fast a walking form's thigh may swing, rad/s, before the cloth between and around its
     * legs is passed through or tangles (measured: docs/engines.md, "A form that walks"). The walk
     * runs slower for an engine that takes less than its own pace; 0 means the engine can't have a
     * form walk at a pace worth watching, and the panel says so.
     */
    readonly maxStrideSpeed: number;
  };
  /** Project page, linked from the credits. */
  readonly homepage: string;
  readonly license: {
    readonly code: string;
    /** License or terms of pretrained weights, for learned engines. */
    readonly weights?: string;
    readonly commercialUse: boolean;
  };
}

/** Opaque handle to a collider inside an engine. */
export interface ColliderHandle {
  readonly id: number;
}

/** Opaque handle to a cloth inside an engine. */
export interface ClothHandle {
  readonly id: number;
}

/**
 * The contract every cloth engine implements. The scene, garments and UI only talk to this.
 *
 * Output goes through the mesh bound in `addCloth` instead of a positions array, so GPU engines can
 * copy buffer to buffer and CPU engines can upload from wherever they run.
 */
export interface ClothEngine {
  readonly info: EngineInfo;
  /** Adds a cloth and binds `mesh` so its geometry follows the simulation. */
  addCloth(spec: ClothSpec, mesh: THREE.Mesh): ClothHandle;
  /** Removes a cloth and unbinds its mesh (the caller owns and disposes the mesh). */
  removeCloth(cloth: ClothHandle): void;
  addCollider(spec: ColliderSpec): ColliderHandle;
  /**
   * Moves a collider to `spec`'s pose: the same shape and radius it was added with, somewhere else.
   * Call it before `step`, every frame while it moves; within that step the collider travels from
   * where it was to here, blended across the engine's substeps, so the cloth is pushed and dragged
   * along instead of finding the collider inside it. Does nothing where `capabilities.maxTurnSpeed`
   * is 0.
   */
  moveCollider(collider: ColliderHandle, spec: ColliderSpec): void;
  /**
   * Moves a cloth's pinned vertices: `positions` is `[x0, y0, z0, ...]`, one point per entry of
   * `ClothSpec.pinned`, in that order. Call it before `step`, as `moveCollider`; the pins travel
   * there across the substeps and the cloth follows. `reset` puts them back where the cloth was
   * built. Does nothing where `capabilities.maxTurnSpeed` is 0.
   */
  movePins(cloth: ClothHandle, positions: Float32Array): void;
  /** Advances by one render frame; the engine picks its own substeps. Also syncs bound meshes. */
  step(frameDt: number): void;
  /**
   * Latest positions known on the CPU (may lag a few frames behind), for picking.
   * `null` until the first snapshot arrives.
   */
  latestPositions(cloth: ClothHandle): Float32Array | null;
  /** Starts dragging `vertex` towards `target`. Only one grab at a time; a new grab replaces it. */
  grab(cloth: ClothHandle, vertex: number, target: Vec3): void;
  moveGrab(target: Vec3): void;
  release(): void;
  /** Puts the cloth back in its rest pose. */
  reset(cloth: ClothHandle): void;
  /**
   * Sets a wind push, m/s², applied to every point alike on top of gravity (`[0, 0, 0]` for none).
   * Cheap enough to call every frame.
   */
  setWind(acceleration: Vec3): void;
  /**
   * Optional, for engines that model air: the wind as moving air, pushing harder on faces turned
   * into it. When an engine has it, the stage calls this instead of `setWind`. Cheap per frame.
   */
  setAirVelocity?(air: AirFlow): void;
  /**
   * Optional: GPU time the solver took on a recent frame, ms, or `null` while unmeasured (the device
   * lacks timestamp queries, or no frame has been timed yet). For the `?debug` overlay.
   */
  gpuStepMs?(): number | null;
  dispose(): void;
}

/** Wind as moving air (see `ClothEngine.setAirVelocity`). */
export interface AirFlow {
  /** Mean air velocity, m/s (`[0, 0, 0]` for calm air). */
  readonly velocity: Vec3;
  /**
   * How much it gusts, 0 to 1: 0 is steady, 1 swings between calm and twice the mean. The engine
   * makes the gusts, so they can travel downwind across the cloth.
   */
  readonly gustiness: number;
}

/** Standard gravity, m/s², pointing down (-Y). Engines add the wind to it. */
export const GRAVITY = 9.81;

export interface EngineContext {
  readonly renderer: THREE.WebGPURenderer;
}

export interface EngineFactory {
  readonly info: EngineInfo;
  /** Cheap capability check (e.g. WebGPU present) before loading anything heavy. */
  isSupported(ctx: EngineContext): boolean;
  /** Loads the engine (code split: nothing heavy is fetched before this is called). */
  create(ctx: EngineContext): Promise<ClothEngine>;
}
