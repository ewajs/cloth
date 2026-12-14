import {
  createWorld,
  DEFAULT_GRAVITY,
  DEFAULT_MATERIAL,
  DEFAULT_MAX_FRAME_DT,
  DEFAULT_SUBSTEP_DT,
  MAX_COLLIDERS,
  type GpuWorld,
  type ClothHandle as VeilCloth,
  type Material,
} from '@ewajs/veil';
import type * as THREE from 'three/webgpu';
import { contactThickness, fabricById } from '../../fabrics';
import { log } from '../../log';
import type {
  AirFlow,
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderSpec,
  EngineContext,
  FabricId,
  Vec3,
} from '../types';
import {
  bendComplianceFloor,
  cornerUvs,
  medianEdgeLength,
  restBendingMask,
  toVeilCollider,
} from './convert';
import { VEIL_INFO } from './info';

/** A fabric in Veil's terms: its material and how far it may stretch from its pins. */
interface VeilFabric {
  readonly material: Material;
  /** Long-range attachments (see Veil's `ClothSpec.attachments`): `true` is tight. */
  readonly attachments: boolean | number;
}

/**
 * Starting points from the Veil session (SI units, bending in N·m as `1 / bendCompliance`),
 * filled in for our other fabrics, with NeDO's densities so all three engines hang the same mass
 * (the session's were heavier: chiffon 0.03, jersey 0.18, fleece 0.28, denim 0.4; at 0.03 the
 * chiffon maxi flew out level in the breeze). Bending is far softer than NeDO's `edgeKe` for the same fabric
 * (satin 1e-6 against 1e-4): Veil's is calibrated to plate energy, close to measured fabric
 * rigidity. Knits get a little slack in their attachments so they hang with some stretch.
 */
const SATIN: VeilFabric = {
  material: {
    density: 0.09,
    warpCompliance: 1 / 3000,
    weftCompliance: 1 / 3000,
    shearCompliance: 1 / 30,
    bendCompliance: 1 / 1e-6,
    damping: 0.3,
    friction: 0.25,
  },
  attachments: true,
};

const FABRICS: Record<FabricId, VeilFabric> = {
  satin: SATIN,
  trim: SATIN,
  // The lightest and floppiest. Wind push over weight goes with drag / density: 0.5 / 0.05 is about
  // satin's 1 / 0.09, so it sways like a light fabric instead of standing out like a sail (1.2 did).
  chiffon: {
    material: {
      density: 0.05,
      warpCompliance: 1 / 1000,
      weftCompliance: 1 / 1000,
      shearCompliance: 1 / 5,
      bendCompliance: 1 / 1e-7,
      damping: 0.2,
      friction: 0.35,
      drag: 0.5,
      lift: 0.25,
    },
    attachments: true,
  },
  // Modal jersey: a light knit, soft folds.
  modal: {
    material: {
      density: 0.13,
      warpCompliance: 1 / 400,
      weftCompliance: 1 / 400,
      shearCompliance: 1 / 10,
      bendCompliance: 1 / 2e-6,
      damping: 0.4,
      friction: 0.45,
    },
    attachments: 0.1,
  },
  // Cotton shirting: holds its folds.
  cotton: {
    material: {
      density: 0.14,
      warpCompliance: 1 / 2000,
      weftCompliance: 1 / 2000,
      shearCompliance: 1 / 20,
      bendCompliance: 1 / 1e-5,
      damping: 0.4,
      friction: 0.5,
    },
    attachments: true,
  },
  // Lace: a light open net, so less air catches it. Drag / density (0.6 / 0.07) is already below
  // satin's; lift keeps the default half of drag.
  lace: {
    material: {
      density: 0.07,
      warpCompliance: 1 / 1500,
      weftCompliance: 1 / 1500,
      shearCompliance: 1 / 15,
      bendCompliance: 1 / 5e-6,
      damping: 0.3,
      friction: 0.45,
      drag: 0.6,
      lift: 0.3,
    },
    attachments: true,
  },
  // Velvet: heavy, rounded folds, grips.
  velvet: {
    material: {
      density: 0.14,
      warpCompliance: 1 / 2000,
      weftCompliance: 1 / 2000,
      shearCompliance: 1 / 20,
      bendCompliance: 1 / 8e-6,
      damping: 0.6,
      friction: 0.7,
    },
    attachments: true,
  },
  jersey: {
    material: {
      density: 0.14,
      warpCompliance: 1 / 300,
      weftCompliance: 1 / 300,
      shearCompliance: 1 / 10,
      bendCompliance: 1 / 3e-6,
      damping: 0.5,
      friction: 0.5,
    },
    attachments: 0.1,
  },
  fleece: {
    material: {
      density: 0.2,
      warpCompliance: 1 / 500,
      weftCompliance: 1 / 500,
      shearCompliance: 1 / 10,
      bendCompliance: 1 / 2e-5,
      damping: 0.8,
      friction: 0.7,
    },
    attachments: 0.1,
  },
  // Denim: one iteration per substep can't make fine meshes bend stiffer than about 3e-5 N·m, so
  // it reads a little limp (see docs/veil-gate.md).
  denim: {
    material: {
      density: 0.2,
      warpCompliance: 1 / 5000,
      weftCompliance: 1 / 5000,
      shearCompliance: 1 / 50,
      bendCompliance: 1 / 5e-5,
      damping: 1,
      friction: 0.6,
    },
    attachments: true,
  },
};

/**
 * The URL as loaded (`main.ts` keeps it before the app rewrites the URL to its state, which drops
 * the gate's own parameters before this lazily loaded module runs).
 */
function gateSearch(): string {
  return (
    (globalThis as { veilGateSearch?: string }).veilGateSearch ?? globalThis.location?.search ?? ''
  );
}

/**
 * Decision-gate knobs, read from the URL so the owner can try them side by side:
 * `?veilBending=mesh` keeps the whole garment's sewn curvature as its rest shape (by default only
 * the structured parts do, see `addCloth`), `?veilBendScale=10` makes every fabric that much
 * stiffer to bend, `?veilBendIterations=2` runs bending twice per substep, and
 * `?veilThickness=4` sets every fabric's thickness in mm (how far layers stay apart), `?veilSelf=off`
 * turns self-collision off, `?veilStructure=off` treats structured parts as plain cloth (as before Veil had `bendScale`),
 * `?veilUntangle=0` turns off Veil's untangling pass (edges that pierce a triangle pushed back out),
 * `?veilGrabRadius=0.03` sets the grab's radius in m (`GRAB_RADIUS` otherwise), and
 * `?veilBendFloor=0` lets bending go softer than the mesh can show (`bendComplianceFloor`).
 */
function gateKnobs(): {
  allMesh: boolean;
  thickness: number | null;
  selfCollision: boolean;
  structure: boolean;
  bendScale: number;
  bendIterations: number;
  untangle: boolean;
  grabRadius: number;
  bendFloor: boolean;
} {
  const params = new URLSearchParams(gateSearch());
  const scale = Number(params.get('veilBendScale') ?? '1');
  const passes = Number(params.get('veilBendIterations') ?? String(BEND_ITERATIONS));
  return {
    allMesh: params.get('veilBending') === 'mesh',
    structure: params.get('veilStructure') !== 'off',
    thickness: params.has('veilThickness') ? Number(params.get('veilThickness')) / 1000 : null,
    selfCollision: params.get('veilSelf') !== 'off',
    bendScale: Number.isFinite(scale) && scale > 0 ? scale : 1,
    bendIterations: Number.isInteger(passes) && passes >= 1 ? passes : BEND_ITERATIONS,
    untangle: params.get('veilUntangle') !== '0',
    grabRadius: Number(params.get('veilGrabRadius') ?? String(GRAB_RADIUS)),
    bendFloor: params.get('veilBendFloor') !== '0',
  };
}

/**
 * Bending passes per substep. Veil's default, 1: each extra pass costs about 18 dispatches per
 * substep, and 2 didn't make the shirt collar or the hood visibly firmer (docs/veil-gate.md).
 */
const BEND_ITERATIONS = 1;

/**
 * Share of the wind a triangle's back feels (Veil's `innerWind`): air that reaches a garment's
 * inside has come through a panel already. Our meshes wind counter-clockwise seen from outside
 * (`winding.test.ts`), as Veil needs for this.
 */
const INNER_WIND = 0.2;

/**
 * How far a pull reaches along the fabric, m: Veil holds a patch this big around the grabbed vertex
 * (2-3 triangles), firm at the center and soft at the edge, instead of one vertex that tents.
 */
const GRAB_RADIUS = 0.05;

/** Friction of the forms and the floor (Veil multiplies it with the cloth's, under a square root). */
const COLLIDER_FRICTION = 0.5;

/** Frames between CPU position snapshots (used for picking only), as for NeDO. */
const SNAPSHOT_EVERY = 4;

/**
 * Gate-only: under `?dumpVeil` every argument handed to Veil is kept on `window.veilDump` (typed
 * arrays as plain arrays), so a probe can write the exact spec to a file for the Veil session.
 */
const DUMP: Record<string, unknown> | null = new URLSearchParams(gateSearch()).has('dumpVeil')
  ? ((globalThis as unknown as { veilDump: Record<string, unknown> }).veilDump = {
      cloths: [],
      colliders: [],
      wind: null,
    })
  : null;

/** A plain-JSON copy of a value: typed arrays become arrays. */
function plain(value: unknown): unknown {
  if (ArrayBuffer.isView(value)) return Array.from(value as unknown as ArrayLike<number>);
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

/** The parts of three's WebGPU backend the binding reaches into (not in three's public types). */
interface Backend {
  readonly device?: GPUDevice;
  get(attribute: THREE.BufferAttribute): { buffer?: GPUBuffer };
  createAttribute(attribute: THREE.BufferAttribute): void;
}

interface Bound {
  readonly cloth: VeilCloth;
  readonly position: THREE.BufferAttribute;
  readonly normal: THREE.BufferAttribute;
  snapshot: Float32Array | null;
}

export async function createVeilEngine({ renderer }: EngineContext): Promise<ClothEngine> {
  const backend = renderer.backend as unknown as Backend;
  // Simulate on three's own device, so the output copies straight into the vertex buffers.
  if (!backend.device) throw new Error('Veil needs the WebGPU renderer.');
  const knobs = gateKnobs();
  const options = { bendIterations: knobs.bendIterations, untangle: knobs.untangle };
  const world = await createWorld({ device: backend.device, ...options });
  if (DUMP)
    DUMP.world = {
      passed: options,
      resolved: {
        substepDt: DEFAULT_SUBSTEP_DT,
        maxFrameDt: DEFAULT_MAX_FRAME_DT,
        gravity: DEFAULT_GRAVITY,
        ...options,
      },
    };
  return new VeilEngine(world, backend);
}

/**
 * Veil behind `ClothEngine`. Each frame `step` runs the solver (one compute submit) and then copies
 * every cloth's packed positions and normals into its mesh's vertex buffers on the GPU, as Veil's
 * demo binding does; the CPU only sees positions through an occasional readback for picking.
 */
class VeilEngine implements ClothEngine {
  readonly info = VEIL_INFO;
  readonly #world: GpuWorld;
  readonly #backend: Backend;
  readonly #cloths = new Map<number, Bound>();
  #colliders = 0;
  #nextId = 0;
  #frame = 0;

  constructor(world: GpuWorld, backend: Backend) {
    this.#world = world;
    this.#backend = backend;
  }

  addCloth(spec: ClothSpec, mesh: THREE.Mesh): ClothHandle {
    const fabric = FABRICS[spec.fabric];
    const knobs = gateKnobs();
    const structure = knobs.structure ? spec.stiffness : undefined;
    // No softer than the mesh can fold: a fabric already stiffer keeps its own bending.
    const floor = knobs.bendFloor
      ? bendComplianceFloor(
          fabric.material.density ?? 0.1,
          medianEdgeLength(spec.positions, spec.triangles),
        )
      : Infinity;
    const bendCompliance = Math.min((fabric.material.bendCompliance ?? 1) / knobs.bendScale, floor);
    log.debug(
      'engine',
      `veil ${spec.fabric}: bendCompliance ${bendCompliance.toPrecision(3)} (floor ${floor.toPrecision(3)})`,
    );
    const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const veilSpec = {
      positions: spec.positions,
      triangles: spec.triangles,
      pinned: spec.pinned,
      uvs: uv ? cornerUvs(uv.array as Float32Array, spec.triangles) : undefined,
      material: {
        ...fabric.material,
        bendCompliance,
        innerWind: INNER_WIND,
        // Veil's thickness is a contact distance: the fabric's, never under 3 mm (see
        // `contactThickness`), which the flat layers' gaps are sized by too.
        thickness: knobs.thickness ?? contactThickness(fabricById(spec.fabric)),
      },
      selfCollision: knobs.selfCollision,
      // Structured parts are stiffer to bend and keep their sewn shape; the rest is plain cloth.
      bendScale: structure,
      restBending: knobs.allMesh ? 'mesh' : structure ? restBendingMask(structure) : 'flat',
      attachments: fabric.attachments,
    } satisfies Parameters<GpuWorld['addCloth']>[0];
    const cloth = this.#world.addCloth(veilSpec);
    if (DUMP)
      (DUMP.cloths as unknown[]).push({
        spec: plain(veilSpec),
        resolvedMaterial: { ...DEFAULT_MATERIAL, ...veilSpec.material },
      });
    // The CPU never sees the simulated positions, so three can't compute bounds to cull with.
    mesh.frustumCulled = false;
    const id = this.#nextId++;
    this.#cloths.set(id, {
      cloth,
      position: mesh.geometry.getAttribute('position') as THREE.BufferAttribute,
      normal: mesh.geometry.getAttribute('normal') as THREE.BufferAttribute,
      snapshot: null,
    });
    log.debug('engine', `veil cloth: ${spec.positions.length / 3} vertices, ${spec.fabric}`);
    return { id };
  }

  removeCloth(handle: ClothHandle): void {
    const c = this.#cloths.get(handle.id);
    if (!c) return;
    this.release();
    this.#world.removeCloth(c.cloth);
    this.#cloths.delete(handle.id);
  }

  addCollider(spec: ColliderSpec): void {
    // The legs form needs 32; say so plainly rather than let Veil drop one.
    if (++this.#colliders > MAX_COLLIDERS)
      throw new Error(`Veil holds at most ${MAX_COLLIDERS} colliders per world.`);
    const collider = toVeilCollider(spec, COLLIDER_FRICTION);
    this.#world.addCollider(collider);
    if (DUMP) (DUMP.colliders as unknown[]).push(plain(collider));
  }

  step(frameDt: number): void {
    this.#world.step(frameDt);
    this.#sync();
    if (this.#frame++ % SNAPSHOT_EVERY === 0) {
      for (const c of this.#cloths.values()) {
        c.snapshot = this.#world.latestPositions(c.cloth) ?? c.snapshot;
      }
    }
  }

  latestPositions(handle: ClothHandle): Float32Array | null {
    return this.#cloths.get(handle.id)?.snapshot ?? null;
  }

  grab(handle: ClothHandle, vertex: number, target: Vec3): void {
    const c = this.#cloths.get(handle.id);
    if (!c) return;
    const options = { radius: gateKnobs().grabRadius };
    if (DUMP)
      DUMP.grabs = [
        ...((DUMP.grabs as unknown[] | undefined) ?? []),
        { at: performance.now(), call: 'grab', vertex, target: [...target], options },
      ];
    this.#world.grab(c.cloth, vertex, target, options);
  }

  moveGrab(target: Vec3): void {
    if (DUMP)
      DUMP.grabs = [
        ...((DUMP.grabs as unknown[] | undefined) ?? []),
        { at: performance.now(), call: 'moveGrab', target: [...target] },
      ];
    this.#world.moveGrab(target);
  }

  release(): void {
    if (DUMP)
      DUMP.grabs = [
        ...((DUMP.grabs as unknown[] | undefined) ?? []),
        { at: performance.now(), call: 'release' },
      ];
    this.#world.release();
  }

  reset(handle: ClothHandle): void {
    const c = this.#cloths.get(handle.id);
    if (!c) return;
    this.release();
    this.#world.reset(c.cloth);
    c.snapshot = null;
  }

  /** Veil only feels moving air (see `setAirVelocity`); a uniform push has no meaning to it. */
  setWind(): void {}

  setAirVelocity(air: AirFlow): void {
    const wind = { velocity: air.velocity, gustiness: air.gustiness };
    this.#world.setWind(wind);
    if (DUMP) DUMP.wind = plain(wind);
  }

  gpuStepMs(): number | null {
    return this.#world.stats.gpuMs;
  }

  dispose(): void {
    for (const id of [...this.#cloths.keys()]) this.removeCloth({ id });
    this.#world.dispose();
  }

  /** Copies each cloth's output into its mesh's vertex buffers, on the GPU. */
  #sync(): void {
    const device = this.#backend.device;
    if (!device || this.#cloths.size === 0) return;
    const encoder = device.createCommandEncoder({ label: 'veil.sync' });
    for (const c of this.#cloths.values()) {
      const positions = this.#gpuBuffer(c.position);
      const normals = this.#gpuBuffer(c.normal);
      if (!positions || !normals) continue;
      const out = this.#world.output(c.cloth);
      const size = 12 * out.vertexCount;
      encoder.copyBufferToBuffer(out.positions, out.byteOffset, positions, 0, size);
      encoder.copyBufferToBuffer(out.normals, out.byteOffset, normals, 0, size);
    }
    device.queue.submit([encoder.finish()]);
  }

  #gpuBuffer(attribute: THREE.BufferAttribute): GPUBuffer | undefined {
    let buffer = this.#backend.get(attribute).buffer;
    if (!buffer) {
      this.#backend.createAttribute(attribute);
      buffer = this.#backend.get(attribute).buffer;
    }
    return buffer;
  }
}
