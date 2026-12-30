import {
  ClothPresets,
  createWorld,
  type ClothBody,
  type ClothMaterial,
  type Collider,
  type GrabHandle,
  type World,
} from 'nedo-web-sim';
import { createThreeBinding, getWebGPUDevice, type ThreeBinding } from 'nedo-web-sim/three';
import type * as THREE from 'three/webgpu';
import type {
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderHandle,
  ColliderSpec,
  EngineContext,
  FabricId,
  Vec3,
} from '../types';
import { GRAVITY } from '../types';
import { colliderPose, multiply, rotationBetween, type Quat } from '../colliderPose';
import { NEDO_INFO } from './info';
import { fetchNedoWeights } from './weightsSource';
import { installCompareExchangePatch } from './webkitShaderPatch';

/**
 * Membrane stiffness (`triKe`, `triKa`, N/m) sits at the top of NeDO's real-time range (5-50) for
 * every fabric. Real fabric barely stretches in its own plane, and a nightgown hangs its whole weight
 * from two narrow straps: with the presets' 8 N/m the straps stretched 33-70% and the slip sank
 * 18-33 cm. Static sag scales with density / stiffness, so the fabrics are also on the light side.
 * How the fabric folds is `edgeKe` (bending), which is what tells the fabrics apart.
 * Strain damping is the guide's suggestion to settle flutter without dragging the drape.
 */
const SATIN: ClothMaterial = {
  ...ClothPresets.silk,
  density: 0.09,
  triKe: 50,
  triKa: 100,
  strainDamping: 0.001,
};

const FABRIC_MATERIALS: Record<FabricId, ClothMaterial> = {
  // Satin: light, slippery, folds freely.
  satin: SATIN,
  // Satin with a lace hem band: the band is too narrow to change how it moves.
  trim: SATIN,
  // Modal jersey: heavier and a little stretchy, soft folds, grips more.
  modal: {
    ...ClothPresets.silk,
    density: 0.13,
    triKe: 35,
    triKa: 70,
    edgeKe: 1.5e-4,
    friction: 0.45,
    strainDamping: 0.001,
  },
  // Cotton: holds its folds (three times silk's bending stiffness).
  cotton: { ...ClothPresets.cotton, density: 0.14, triKe: 50, triKa: 100, strainDamping: 0.001 },
  // Chiffon: the lightest and floppiest, a fine sheer weave that falls in soft, quick folds.
  chiffon: { ...SATIN, density: 0.05, triKe: 45, triKa: 90, edgeKe: 5e-5, friction: 0.3 },
  // Lace: a light open net, a bit stiffer to bend than silk.
  lace: {
    ...ClothPresets.silk,
    density: 0.07,
    triKe: 45,
    triKa: 90,
    edgeKe: 2e-4,
    strainDamping: 0.001,
  },
  // Velvet: as heavy as cotton (at 0.17 its worst edge stretched 95%), softer to bend, so it
  // falls in rounded folds, and it grips what it rests on.
  velvet: {
    ...ClothPresets.cotton,
    density: 0.14,
    triKe: 50,
    triKa: 100,
    edgeKe: 2.5e-4,
    friction: 0.7,
    clothFriction: 0.7,
    strainDamping: 0.001,
  },
  // Cotton jersey (tees): a knit, as heavy as woven cotton but stretchier in plane and far softer to
  // bend (at cotton's 3e-4 the tee stood as a stiff tube), and it grips a little less.
  jersey: {
    ...ClothPresets.silk,
    density: 0.14,
    triKe: 40,
    triKa: 80,
    edgeKe: 8e-5,
    friction: 0.5,
    strainDamping: 0.001,
  },
  // Fleece (hoodies): a heavy brushed knit, thicker so a little harder to bend than jersey, and it
  // grips like velvet.
  fleece: {
    ...ClothPresets.silk,
    density: 0.2,
    triKe: 50,
    triKa: 100,
    edgeKe: 1.2e-4,
    friction: 0.7,
    strainDamping: 0.001,
  },
  // Denim (jeans): NeDO's denim preset bends ten times stiffer than silk and grips; lighter than its
  // 0.4 kg/m² and stiffer in plane, like the others, so the legs don't sag from the waistband.
  denim: {
    ...ClothPresets.denim,
    density: 0.2,
    triKe: 50,
    triKa: 100,
    edgeKe: 1e-3,
    strainDamping: 0.001,
  },
};

/**
 * Air drag for every fabric, 1/s (`v *= exp(-rate * dt)`): the top of NeDO's typical range. With
 * the presets' 0.2 the cloth never came to rest at our 1/120 s substeps: a slip on the hanger kept
 * swinging and twisting at a mean 3-8 cm/s (rising, not dying away) half a minute after it was
 * hung. At 1.0 it calms to about 1 cm/s, and a breeze or a pull still swings it freely. Most of
 * that motion turned out to come from the first guess (see `INITIAL_GUESS`); with it fixed, 1.0
 * still settles faster than 0.4 for about the same sway, so it stays.
 */
const AIR_DRAG = 1;

/**
 * How much harder NeDO takes the stage's breeze than Jolt does. Both engines get the same push,
 * added to gravity, but NeDO's air drag (`AIR_DRAG`, which it needs to come to rest) damps
 * velocity, so the cloth only follows part of each gust. At gain 1 it swayed 55–65% as far as
 * Jolt's (slip, centroid in 8 s: hanger 11 vs 17 cm, form 4.8 vs 7.9). At 1.8 both read alike,
 * and the cloth still settles once the breeze stops. 2.0 overshoots satin on the hanger by 23%.
 */
const WIND_GAIN = 1.8;

const MATERIALS: Record<FabricId, ClothMaterial> = Object.fromEntries(
  Object.entries(FABRIC_MATERIALS).map(([id, material]) => [
    id,
    { ...material, dampingRate: AIR_DRAG },
  ]),
) as Record<FabricId, ClothMaterial>;

/**
 * Solver timing. NeDO's default is 1/300 s substeps, up to 6 per frame: about 6 ms of GPU work each
 * on an Apple Silicon Mac, so a frame took ~37 ms (27 fps) and the cloth ran at half speed. At
 * 1/120 s the drape and swing look the same by eye, a 120 Hz display needs one substep per frame
 * and a 60 Hz one two. 1/100 s already made the slip sag oddly. Measured in docs/engines.md.
 */
const FIXED_DT = 1 / 120;
const MAX_SUBSTEPS = 3;
const SOLVER_ITERATIONS = 5;

/**
 * Where each substep's solve starts. NeDO's default, 'adaptive' (VBD's gravity-based guess), feeds
 * energy back at our 1/120 s step: the slip bounced up and down by ~12 cm forever on the hanger
 * (period ~0.65 s, mean vertex speed ~34 cm/s) and the breeze was lost in it. Starting from the
 * inertial prediction (where each vertex would go with its velocity and gravity alone), the same
 * slip comes to rest within 8 s and the frame is cheaper. Measured in docs/engines.md.
 */
const INITIAL_GUESS = 'inertial';

/** Spring that pulls a small patch of cloth towards the pointer. */
const GRAB = { stiffness: 400, damping: 2, maxForce: 8, radius: 0.03 } as const;

/** Frames between CPU position snapshots (used for picking only). */
const SNAPSHOT_EVERY = 4;

/** Longest frame we simulate in one go; slower frames run in slow motion instead of exploding. */
const MAX_FRAME_DT = 1 / 30;

/** A collider in NeDO's world, and the pose `moveCollider` last sent it to. */
interface NedoCollider {
  readonly collider: Collider;
  /** Unit direction its capsule runs along now. */
  direction: Vec3;
  /** Its turn since it was added, which is what NeDO takes for a capsule. */
  rotation: Quat;
}

interface NedoCloth {
  readonly body: ClothBody;
  readonly pinned: Uint32Array;
  readonly binding: ThreeBinding;
  snapshot: Float32Array | null;
  reading: boolean;
}

export async function createNedoEngine({ renderer }: EngineContext): Promise<ClothEngine> {
  // Share three's GPUDevice so the binding can copy simulation buffers straight into vertex buffers.
  const device = getWebGPUDevice(renderer);
  if (!device) throw new Error('NeDO needs the WebGPU renderer.');
  // Before any NeDO shader compiles: Safari can't compile NeDO's compare-and-swap loops as written.
  installCompareExchangePatch(device);
  const world = await createWorld({
    device,
    weights: await fetchNedoWeights(),
    precision: 'auto', // f16 GNN where the device supports it, fp32 otherwise
    fixedDt: FIXED_DT,
    maxSubsteps: MAX_SUBSTEPS,
    solverIterations: SOLVER_ITERATIONS,
    initialization: INITIAL_GUESS,
    // Moved colliders and pins travel across a frame's substeps instead of jumping on the first.
    kinematicInterpolation: true,
  });
  // Compile shaders now instead of stalling the first simulated frame.
  await world.warmPipelines(['cloth', 'selfContact']);
  return new NedoEngine(world, renderer);
}

class NedoEngine implements ClothEngine {
  readonly info = NEDO_INFO;
  private readonly cloths = new Map<number, NedoCloth>();
  private readonly colliders: NedoCollider[] = [];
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
    this.cloths.set(id, { body, binding, pinned: spec.pinned, snapshot: null, reading: false });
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

  addCollider(spec: ColliderSpec): ColliderHandle {
    const collider = this.world.addCollider(
      spec.type === 'plane'
        ? { type: 'plane', normal: [...spec.normal], offset: spec.offset }
        : spec.type === 'sphere'
          ? { type: 'sphere', center: [...spec.center], radius: spec.radius }
          : { type: 'capsule', a: [...spec.a], b: [...spec.b], radius: spec.radius },
    );
    this.colliders.push({
      collider,
      direction: colliderPose(spec).direction,
      rotation: [0, 0, 0, 1],
    });
    return { id: this.colliders.length - 1 };
  }

  moveCollider(handle: ColliderHandle, spec: ColliderSpec): void {
    const c = this.colliders.at(handle.id);
    if (!c || spec.type === 'plane') return; // the floor stays where it is
    const { center, direction } = colliderPose(spec);
    // NeDO poses a capsule by its midpoint and its turn since it was added. The turn is built up
    // frame by frame: straight from the rest direction it flips once the capsule points the other
    // way, and the cloth would see the capsule whip round.
    c.rotation = multiply(rotationBetween(c.direction, direction), c.rotation);
    c.direction = direction;
    c.collider.setTransform([...center], spec.type === 'capsule' ? [...c.rotation] : undefined);
  }

  movePins(cloth: ClothHandle, positions: Float32Array): void {
    const c = this.cloths.get(cloth.id);
    if (!c) return;
    if (positions.length !== 3 * c.pinned.length)
      throw new Error('movePins: one position per pinned vertex');
    c.body.setPinTargets(c.pinned, positions);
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

  setWind([x, y, z]: Vec3): void {
    // NeDO only stores the vector (and wakes sleeping bodies), so this is cheap per frame.
    const k = WIND_GAIN;
    this.world.setGravity([k * x, k * y - GRAVITY, k * z]);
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
