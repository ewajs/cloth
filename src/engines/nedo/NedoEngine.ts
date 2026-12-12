import {
  ClothPresets,
  createWorld,
  type ClothBody,
  type ClothMaterial,
  type GrabHandle,
  type World,
} from 'nedo-web-sim';
import { createThreeBinding, getWebGPUDevice, type ThreeBinding } from 'nedo-web-sim/three';
import type * as THREE from 'three/webgpu';
import type {
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderSpec,
  EngineContext,
  FabricId,
  Vec3,
} from '../types';
import { NEDO_INFO } from './info';
import { fetchNedoWeights } from './weightsSource';

/**
 * NeDO's own presets per engine-neutral fabric, plus a little strain damping (the guide's suggestion
 * to settle flutter without dragging the drape).
 */
const MATERIALS: Record<FabricId, ClothMaterial> = {
  satin: { ...ClothPresets.silk, strainDamping: 0.001 },
  // Modal jersey: a little heavier than silk and just as soft (first guess, between the presets).
  modal: {
    ...ClothPresets.silk,
    density: 0.16,
    triKe: 6,
    triKa: 12,
    friction: 0.45,
    strainDamping: 0.001,
  },
  cotton: { ...ClothPresets.cotton, strainDamping: 0.001 },
  // Lace: a light open net (first guess: silk, lighter, a bit stiffer to bend).
  lace: { ...ClothPresets.silk, density: 0.08, edgeKe: 0.0002, strainDamping: 0.001 },
};

/** Spring that pulls a small patch of cloth towards the pointer. */
const GRAB = { stiffness: 400, damping: 2, maxForce: 8, radius: 0.03 } as const;

/** Frames between CPU position snapshots (used for picking only). */
const SNAPSHOT_EVERY = 4;

/** Longest frame we simulate in one go; slower frames run in slow motion instead of exploding. */
const MAX_FRAME_DT = 1 / 30;

interface NedoCloth {
  readonly body: ClothBody;
  readonly binding: ThreeBinding;
  snapshot: Float32Array | null;
  reading: boolean;
}

export async function createNedoEngine({ renderer }: EngineContext): Promise<ClothEngine> {
  // Share three's GPUDevice so the binding can copy simulation buffers straight into vertex buffers.
  const device = getWebGPUDevice(renderer);
  if (!device) throw new Error('NeDO needs the WebGPU renderer.');
  const world = await createWorld({
    device,
    weights: await fetchNedoWeights(),
    precision: 'auto', // f16 GNN where the device supports it, fp32 otherwise
  });
  // Compile shaders now instead of stalling the first simulated frame.
  await world.warmPipelines(['cloth', 'selfContact']);
  return new NedoEngine(world, renderer);
}

class NedoEngine implements ClothEngine {
  readonly info = NEDO_INFO;
  private readonly cloths = new Map<number, NedoCloth>();
  private nextId = 0;
  private grabbed: GrabHandle | null = null;
  private frame = 0;

  constructor(
    private readonly world: World,
    private readonly renderer: THREE.WebGPURenderer,
  ) {}

  addCloth(spec: ClothSpec, mesh: THREE.Mesh): ClothHandle {
    const body = this.world.addCloth({
      positions: spec.positions,
      triangles: spec.triangles,
      pinnedVertices: spec.pinned,
      material: MATERIALS[spec.fabric],
    });
    const binding = createThreeBinding({ renderer: this.renderer, world: this.world, body, mesh });
    const id = this.nextId++;
    this.cloths.set(id, { body, binding, snapshot: null, reading: false });
    return { id };
  }

  removeCloth(cloth: ClothHandle): void {
    const c = this.cloths.get(cloth.id);
    if (!c) return;
    this.release();
    c.binding.dispose();
    this.world.removeBody(c.body);
    this.cloths.delete(cloth.id);
  }

  addCollider(spec: ColliderSpec): void {
    switch (spec.type) {
      case 'plane':
        this.world.addCollider({ type: 'plane', normal: [...spec.normal], offset: spec.offset });
        break;
      case 'sphere':
        this.world.addCollider({ type: 'sphere', center: [...spec.center], radius: spec.radius });
        break;
      case 'capsule':
        this.world.addCollider({
          type: 'capsule',
          a: [...spec.a],
          b: [...spec.b],
          radius: spec.radius,
        });
        break;
    }
  }

  step(frameDt: number): void {
    this.world.advance(Math.min(frameDt, MAX_FRAME_DT));
    for (const c of this.cloths.values()) c.binding.update();
    if (this.frame++ % SNAPSHOT_EVERY === 0) this.refreshSnapshots();
  }

  latestPositions(cloth: ClothHandle): Float32Array | null {
    return this.cloths.get(cloth.id)?.snapshot ?? null;
  }

  grab(cloth: ClothHandle, vertex: number, target: Vec3): void {
    const c = this.cloths.get(cloth.id);
    if (!c) return;
    this.release();
    this.grabbed = c.body.grab(vertex, [...target], GRAB);
  }

  moveGrab(target: Vec3): void {
    this.grabbed?.setTarget([...target]);
  }

  release(): void {
    this.grabbed?.release();
    this.grabbed = null;
  }

  reset(cloth: ClothHandle): void {
    const c = this.cloths.get(cloth.id);
    if (!c) return;
    this.release();
    c.body.reset();
    c.snapshot = null;
  }

  dispose(): void {
    for (const id of [...this.cloths.keys()]) this.removeCloth({ id });
    this.world.dispose();
  }

  /** Async GPU readback, at most one in flight per cloth; picking tolerates a few frames of lag. */
  private refreshSnapshots(): void {
    for (const c of this.cloths.values()) {
      if (c.reading) continue;
      c.reading = true;
      c.body
        .readPositions(c.snapshot ?? undefined)
        .then((positions) => {
          c.snapshot = positions;
        })
        .catch(() => {
          // Body removed or world disposed mid-read: nothing to do.
        })
        .finally(() => {
          c.reading = false;
        });
    }
  }
}
