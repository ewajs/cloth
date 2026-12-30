import type Jolt from 'jolt-physics/wasm';
import type * as THREE from 'three/webgpu';
import {
  GRAVITY,
  type ClothEngine,
  type ClothHandle,
  type ClothSpec,
  type ColliderHandle,
  type ColliderSpec,
  type FabricId,
  type Vec3,
} from '../types';
import { colliderPose, multiply, rotationBetween, type Quat } from '../colliderPose';
import { JOLT_INFO } from './info';
import {
  SELF_COLLISION,
  SELF_COLLISION_DEFAULTS,
  SelfCollision,
  type SelfCollisionOptions,
} from './selfCollision';

/** The loaded Jolt module (any of its builds: the browser uses `wasm`, tests the inlined one). */
export type JoltModule = typeof Jolt;

interface JoltFabric {
  /** XPBD bend compliance (inverse stiffness): higher folds more easily. */
  readonly bendCompliance: number;
  readonly iterations: number;
  readonly linearDamping: number;
  readonly friction: number;
}

/**
 * Per-fabric Jolt parameters, tuned by eye in the browser: satin slides, cotton grips and settles
 * sooner (more friction and damping). Bends pull towards flat, so a stiff bend holds a flared tube
 * open like a lampshade: below 1 the babydoll stood out from the dress form as a bell, and at 1
 * satin, cotton and lace still stood out from the form as A-lines. Satin, the most fluid, now bends
 * as freely as chiffon and modal and falls close to the form; cotton (1.5) and lace (1.2) stay a
 * little crisper, so they hold a slight flare.
 */
const FABRICS: Record<FabricId, JoltFabric> = {
  satin: { bendCompliance: 2.5, iterations: 4, linearDamping: 0.1, friction: 0.2 },
  trim: { bendCompliance: 2.5, iterations: 4, linearDamping: 0.1, friction: 0.2 }, // moves like satin
  modal: { bendCompliance: 3, iterations: 4, linearDamping: 0.15, friction: 0.45 },
  cotton: { bendCompliance: 1.5, iterations: 4, linearDamping: 0.2, friction: 0.6 },
  chiffon: { bendCompliance: 2, iterations: 4, linearDamping: 0.25, friction: 0.3 },
  lace: { bendCompliance: 1.2, iterations: 4, linearDamping: 0.2, friction: 0.4 },
  velvet: { bendCompliance: 1.8, iterations: 4, linearDamping: 0.3, friction: 0.7 },
  jersey: { bendCompliance: 8, iterations: 4, linearDamping: 0.2, friction: 0.5 },
  fleece: { bendCompliance: 0.8, iterations: 4, linearDamping: 0.3, friction: 0.7 },
  // Denim: the stiffest to bend, so the legs hang as tubes with a few broad folds; it grips.
  denim: { bendCompliance: 1, iterations: 4, linearDamping: 0.3, friction: 0.75 },
};

/**
 * Solver timing: more, smaller substeps with fewer iterations each. At 1/60 s with 10 iterations
 * the slip buckled into lumps; at 1/180 s with 4 it drapes smoothly for about the same cost
 * (measured in docs/engines.md).
 */
const FIXED_DT = 1 / 180;
/** Substeps per render frame at most; slower frames run in slow motion instead of piling up work. */
const MAX_SUBSTEPS = 6;
/**
 * Stretch compliance (inverse stiffness). A tiny non-zero value holds better than rigid 0, which
 * fights itself within the iterations: worst edge stretch 1.03 instead of 1.36.
 */
const STRETCH_COMPLIANCE = 1e-6;
/**
 * Shear compliance. Woven fabric shears easily on the bias; with rigid shear the triangle mesh locks
 * and a flared slip hangs as a stiff cone. 1e-3 lets it fall into folds (1e-2 already sags).
 */
const SHEAR_COMPLIANCE = 1e-3;
/** Vertex collision radius, so the cloth rests on the floor instead of on its mid-plane. */
const VERTEX_RADIUS = 0.004;
/** Grabbed patch: vertices this close to the picked one move with it. */
const GRAB_RADIUS = 0.03;
/** Furthest a grabbed vertex moves per substep, so fast drags pull the cloth instead of tearing it. */
const GRAB_MAX_STEP = 0.04;

/**
 * Fold seeding: Jolt starts every vertex exactly on the rest shape, and a perfectly round tube of
 * inextensible cloth has nothing to make it buckle, so a flared slip hung as a smooth cone. A ripple
 * of a few millimetres around the garment (`FOLD_SEED_WAVES` waves) in the starting positions, not
 * in the rest shape, is enough for gravity to turn the flare into vertical folds.
 */
const FOLD_SEED_AMPLITUDE = 0.006;
const FOLD_SEED_WAVES = 9;

const LAYER_STATIC = 0;
const LAYER_MOVING = 1;

interface JoltCloth {
  readonly spec: ClothSpec;
  readonly mesh: THREE.Mesh;
  body: Jolt.Body;
  /** Latest positions on the CPU, read every frame (exact, no lag). */
  readonly positions: Float32Array;
  /** Keeps the cloth from passing through itself, or null when that's off. */
  readonly selfCollision: SelfCollision | null;
  /** Where the pins are going (`movePins`), until they get there; null while they stand still. */
  pinTargets: Float32Array | null;
}

/** A collider's body, and what `moveCollider` needs to move it. */
interface JoltCollider {
  readonly id: Jolt.BodyID;
  /** Whether the body has been made kinematic: it is static until it first moves. */
  kinematic: boolean;
  /** Pose it was last sent to: its center, its capsule's direction, and its rotation. */
  center: Vec3;
  direction: Vec3;
  rotation: Quat;
  /** Whether that pose is still ahead of the body (no substep has run since). */
  pending: boolean;
  /** Whether the body still carries the velocity of its last move. */
  moving: boolean;
}

interface Grab {
  readonly cloth: JoltCloth;
  /** Grabbed vertices, their offset from the target and their inverse mass before the grab. */
  readonly vertices: readonly { index: number; offset: Vec3; invMass: number }[];
  target: Vec3;
}

/** Byte layout of Jolt's soft body vertex array, read once so positions move as raw floats. */
interface VertexLayout {
  readonly stride: number;
  readonly position: number;
  readonly velocity: number;
  readonly invMass: number;
}

/** Options for tests and experiments; the app uses the defaults. */
export interface JoltEngineOptions {
  /** Run the self-collision pass (default `SELF_COLLISION`), optionally with other tuning. */
  readonly selfCollision?: boolean | Partial<SelfCollisionOptions>;
  /** Run it after every substep instead of once per frame. */
  readonly selfCollisionEverySubstep?: boolean;
}

export function createJoltEngine(J: JoltModule, options: JoltEngineOptions = {}): ClothEngine {
  const self = options.selfCollision ?? SELF_COLLISION;
  return new JoltEngine(
    J,
    self === false ? null : { ...SELF_COLLISION_DEFAULTS, ...(self === true ? {} : self) },
    options.selfCollisionEverySubstep ?? false,
  );
}

/**
 * Jolt soft bodies on the main thread. The demo has one cloth of about two thousand vertices, which
 * Jolt steps in a few milliseconds, so a worker would add messaging without buying smoothness yet.
 */
class JoltEngine implements ClothEngine {
  readonly info = JOLT_INFO;
  private readonly jolt: Jolt.JoltInterface;
  private readonly bodies: Jolt.BodyInterface;
  private readonly cloths = new Map<number, JoltCloth>();
  private readonly colliders: JoltCollider[] = [];
  private nextId = 0;
  private grabbed: Grab | null = null;
  private accumulator = 0;
  private layout: VertexLayout | null = null;

  constructor(
    private readonly J: JoltModule,
    private readonly selfCollide: SelfCollisionOptions | null,
    private readonly selfEverySubstep: boolean,
  ) {
    const pairs = new J.ObjectLayerPairFilterTable(2);
    pairs.EnableCollision(LAYER_STATIC, LAYER_MOVING);
    pairs.EnableCollision(LAYER_MOVING, LAYER_MOVING);
    const broadPhase = new J.BroadPhaseLayerInterfaceTable(2, 2);
    broadPhase.MapObjectToBroadPhaseLayer(LAYER_STATIC, new J.BroadPhaseLayer(LAYER_STATIC));
    broadPhase.MapObjectToBroadPhaseLayer(LAYER_MOVING, new J.BroadPhaseLayer(LAYER_MOVING));
    const settings = new J.JoltSettings();
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = broadPhase;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(
      broadPhase,
      2,
      pairs,
      2,
    );
    this.jolt = new J.JoltInterface(settings); // takes ownership of the filters
    J.destroy(settings);
    this.bodies = this.jolt.GetPhysicsSystem().GetBodyInterface();
  }

  addCloth(spec: ClothSpec, mesh: THREE.Mesh): ClothHandle {
    const cloth: JoltCloth = {
      spec,
      mesh,
      body: this.createBody(spec),
      positions: spec.positions.slice(),
      selfCollision: this.selfCollide
        ? new SelfCollision(spec.positions, spec.triangles, this.selfCollide)
        : null,
      pinTargets: null,
    };
    this.seedFolds(cloth);
    this.sync(cloth);
    const id = this.nextId++;
    this.cloths.set(id, cloth);
    return { id };
  }

  removeCloth(handle: ClothHandle): void {
    const cloth = this.cloths.get(handle.id);
    if (!cloth) return;
    if (this.grabbed?.cloth === cloth) this.grabbed = null;
    this.destroyBody(cloth.body);
    this.cloths.delete(handle.id);
  }

  addCollider(spec: ColliderSpec): ColliderHandle {
    const J = this.J;
    const { center, direction } = colliderPose(spec);
    const rotation = rotationBetween([0, 1, 0], direction);
    const position = new J.RVec3(...center);
    const quat = new J.Quat(...rotation);
    const settings = new J.BodyCreationSettings(
      this.colliderShape(spec),
      position,
      quat,
      J.EMotionType_Static,
      LAYER_STATIC,
    );
    // Static until `moveCollider` first moves it, so a form that never moves costs nothing more.
    settings.mAllowDynamicOrKinematic = spec.type !== 'plane';
    // The body's own id: the one `CreateAndAddBody` returns is a temporary the next call reuses.
    const id = this.bodies.CreateBody(settings).GetID();
    this.bodies.AddBody(id, J.EActivation_DontActivate);
    J.destroy(settings);
    J.destroy(position);
    J.destroy(quat);
    this.colliders.push({
      id,
      kinematic: false,
      center,
      direction,
      rotation,
      pending: false,
      moving: false,
    });
    return { id: this.colliders.length - 1 };
  }

  moveCollider(handle: ColliderHandle, spec: ColliderSpec): void {
    const collider = this.colliders.at(handle.id);
    if (!collider || spec.type === 'plane') return; // the floor stays where it is
    const { center, direction } = colliderPose(spec);
    // Turn from the last direction, not from the rest one: the shortest turn between two frames is
    // the turn the form made, while from rest it flips once the capsule points the other way.
    collider.rotation = multiply(rotationBetween(collider.direction, direction), collider.rotation);
    collider.center = center;
    collider.direction = direction;
    collider.pending = true;
  }

  movePins(handle: ClothHandle, positions: Float32Array): void {
    const cloth = this.cloths.get(handle.id);
    if (!cloth) return;
    if (positions.length !== 3 * cloth.spec.pinned.length)
      throw new Error('movePins: one position per pinned vertex');
    cloth.pinTargets = positions.slice();
  }

  step(frameDt: number): void {
    this.accumulator = Math.min(this.accumulator + frameDt, MAX_SUBSTEPS * FIXED_DT);
    const substeps = Math.floor(this.accumulator / FIXED_DT);
    if (substeps > 0) this.driveColliders(substeps * FIXED_DT);
    for (let left = substeps; left > 0; left--) {
      this.drivePins(left);
      this.applyGrab();
      this.jolt.Step(FIXED_DT, 1);
      if (this.selfEverySubstep) this.collideSelf();
      this.accumulator -= FIXED_DT;
    }
    if (!this.selfEverySubstep) this.collideSelf();
    for (const cloth of this.cloths.values()) this.sync(cloth);
  }

  /**
   * Sends every collider that was moved on its way: as a kinematic body it gets the velocity that
   * takes it to its new pose in `seconds` (this frame's substeps), so Jolt moves it a little each
   * substep and the cloth's contacts see a surface in motion (friction drags the cloth along). One
   * that has arrived is stopped, or it would keep that velocity.
   */
  private driveColliders(seconds: number): void {
    const J = this.J;
    for (const collider of this.colliders) {
      if (!collider.pending) {
        if (collider.moving) {
          const zero = new J.Vec3(0, 0, 0);
          this.bodies.SetLinearAndAngularVelocity(collider.id, zero, zero);
          J.destroy(zero);
          collider.moving = false;
        }
        continue;
      }
      if (!collider.kinematic) {
        this.bodies.SetMotionType(collider.id, J.EMotionType_Kinematic, J.EActivation_Activate);
        collider.kinematic = true;
      }
      const position = new J.RVec3(...collider.center);
      const rotation = new J.Quat(...collider.rotation);
      this.bodies.MoveKinematic(collider.id, position, rotation, seconds);
      J.destroy(position);
      J.destroy(rotation);
      collider.pending = false;
      collider.moving = true;
    }
  }

  /**
   * Moves each cloth's pins a step towards where `movePins` sent them, arriving on the frame's last
   * substep (`substepsLeft` counts this one). Pinned vertices have no mass, so Jolt leaves them
   * where they are put, and its long-range attachments measure from wherever that is.
   */
  private drivePins(substepsLeft: number): void {
    for (const cloth of this.cloths.values()) {
      const targets = cloth.pinTargets;
      if (!targets) continue;
      const { base, layout } = this.vertexMemory(cloth);
      const heap = this.J.HEAPF32;
      const pinned = cloth.spec.pinned;
      for (let k = 0; k < pinned.length; k++) {
        const at = (base + pinned[k] * layout.stride + layout.position) >> 2;
        for (let axis = 0; axis < 3; axis++)
          heap[at + axis] += (targets[3 * k + axis] - heap[at + axis]) / substepsLeft;
      }
      if (substepsLeft === 1) cloth.pinTargets = null;
    }
  }

  setWind([x, y, z]: Vec3): void {
    // Soft bodies fall with the physics system's gravity (times their gravity factor, 1 here).
    const gravity = new this.J.Vec3(x, y - GRAVITY, z);
    this.jolt.GetPhysicsSystem().SetGravity(gravity);
    this.J.destroy(gravity);
  }

  latestPositions(handle: ClothHandle): Float32Array | null {
    return this.cloths.get(handle.id)?.positions ?? null;
  }

  grab(handle: ClothHandle, vertex: number, target: Vec3): void {
    const cloth = this.cloths.get(handle.id);
    if (!cloth) return;
    this.release();
    const p = cloth.positions;
    const [cx, cy, cz] = [p[3 * vertex], p[3 * vertex + 1], p[3 * vertex + 2]];
    const softVertices = this.motion(cloth).GetVertices();
    const vertices: { index: number; offset: Vec3; invMass: number }[] = [];
    for (let i = 0; i < p.length / 3; i++) {
      const offset: Vec3 = [p[3 * i] - cx, p[3 * i + 1] - cy, p[3 * i + 2] - cz];
      if (Math.hypot(...offset) > GRAB_RADIUS) continue;
      const v = softVertices.at(i);
      if (v.mInvMass === 0) continue; // pinned: stays on the hanger
      vertices.push({ index: i, offset, invMass: v.mInvMass });
      v.mInvMass = 0; // driven by the pointer while grabbed
    }
    if (vertices.length === 0) return;
    this.grabbed = { cloth, vertices, target };
    this.bodies.ActivateBody(cloth.body.GetID());
  }

  moveGrab(target: Vec3): void {
    if (this.grabbed) this.grabbed.target = target;
  }

  release(): void {
    const grab = this.grabbed;
    if (!grab) return;
    this.grabbed = null;
    const softVertices = this.motion(grab.cloth).GetVertices();
    for (const { index, invMass } of grab.vertices) softVertices.at(index).mInvMass = invMass;
  }

  reset(handle: ClothHandle): void {
    const cloth = this.cloths.get(handle.id);
    if (!cloth) return;
    if (this.grabbed?.cloth === cloth) this.grabbed = null;
    // Recreating the body is the simplest exact reset: rest pose, zero velocity, original masses.
    this.destroyBody(cloth.body);
    cloth.body = this.createBody(cloth.spec);
    cloth.pinTargets = null;
    this.seedFolds(cloth);
    this.sync(cloth);
  }

  dispose(): void {
    for (const id of [...this.cloths.keys()]) this.removeCloth({ id });
    for (const { id } of this.colliders) {
      this.bodies.RemoveBody(id);
      this.bodies.DestroyBody(id);
    }
    this.colliders.length = 0;
    this.J.destroy(this.jolt);
  }

  /** Jolt shape for a collider, around its own center. Capsules run along Jolt's Y. */
  private colliderShape(spec: ColliderSpec): Jolt.Shape {
    const J = this.J;
    switch (spec.type) {
      case 'plane': {
        const normal = new J.Vec3(...spec.normal);
        const plane = new J.Plane(normal, -spec.offset);
        const shape = new J.PlaneShape(plane, undefined, 50);
        J.destroy(normal);
        J.destroy(plane);
        return shape;
      }
      case 'sphere':
        return new J.SphereShape(spec.radius);
      case 'capsule': {
        const [a, b] = [spec.a, spec.b];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        return new J.CapsuleShape(len / 2, spec.radius);
      }
    }
  }

  private createBody(spec: ClothSpec): Jolt.Body {
    const J = this.J;
    const fabric = FABRICS[spec.fabric];
    const shared = new J.SoftBodySharedSettings();
    const pinned = new Set(spec.pinned);
    const { positions, triangles } = spec;
    const vertex = new J.SoftBodySharedSettingsVertex();
    for (let i = 0; i < positions.length / 3; i++) {
      const position = new J.Float3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
      vertex.mPosition = position;
      vertex.mInvMass = pinned.has(i) ? 0 : 1;
      shared.mVertices.push_back(vertex); // copied by value
      J.destroy(position);
    }
    J.destroy(vertex);
    for (let t = 0; t < triangles.length; t += 3) {
      const face = new J.SoftBodySharedSettingsFace(
        triangles[t],
        triangles[t + 1],
        triangles[t + 2],
        0,
      );
      shared.AddFace(face);
      J.destroy(face);
    }
    const attributes = new J.SoftBodySharedSettingsVertexAttributes();
    attributes.mCompliance = STRETCH_COMPLIANCE;
    attributes.mShearCompliance = SHEAR_COMPLIANCE;
    attributes.mBendCompliance = fabric.bendCompliance;
    // Long-range attachments to the pins stop the slip from slowly stretching under its own weight.
    attributes.mLRAType = J.SoftBodySharedSettings_ELRAType_EuclideanDistance;
    shared.CreateConstraints(attributes, 1, J.SoftBodySharedSettings_EBendType_Dihedral);
    J.destroy(attributes);
    if (spec.shearEdges) holdThreads(shared, spec.triangles, spec.shearEdges, positions.length / 3);
    // Jolt takes each bend's rest angle from the initial shape, so the slip "remembered" being a
    // flared tube and held it like a lampshade. Bend towards flat instead, as NeDO does by default.
    // Stiffer, structured parts (a hood's shell) keep their sewn shape and bend less: see
    // `ClothSpec.stiffness`.
    const bends = shared.mDihedralBendConstraints;
    const stiffness = spec.stiffness;
    for (let i = 0; i < bends.size(); i++) {
      const bend = bends.at(i);
      let s = 1;
      if (stiffness) {
        s = 0;
        for (let k = 0; k < 4; k++) s += stiffness[bend.get_mVertex(k)] / 4;
      }
      if (s > 1) bend.mCompliance = fabric.bendCompliance / s;
      else bend.mInitialAngle = 0;
    }
    shared.Optimize(); // reorders constraints for speed, keeps vertex order

    const origin = new J.RVec3(0, 0, 0);
    const rotation = new J.Quat(0, 0, 0, 1);
    const settings = new J.SoftBodyCreationSettings(shared, origin, rotation, LAYER_MOVING);
    settings.mUpdatePosition = false; // keep the body at the origin so vertex space is world space
    settings.mNumIterations = fabric.iterations;
    settings.mLinearDamping = fabric.linearDamping;
    settings.mFriction = fabric.friction;
    settings.mVertexRadius = VERTEX_RADIUS;
    settings.mAllowSleeping = false;
    const body = this.bodies.CreateSoftBody(settings);
    this.bodies.AddBody(body.GetID(), J.EActivation_Activate);
    J.destroy(settings);
    J.destroy(origin);
    J.destroy(rotation);
    return body;
  }

  private destroyBody(body: Jolt.Body): void {
    const id = body.GetID();
    this.bodies.RemoveBody(id);
    this.bodies.DestroyBody(id);
  }

  private motion(cloth: JoltCloth): Jolt.SoftBodyMotionProperties {
    return this.J.castObject(cloth.body.GetMotionProperties(), this.J.SoftBodyMotionProperties);
  }

  /** Address of vertex 0 and the array layout (measured once from the WebIDL wrappers). */
  private vertexMemory(cloth: JoltCloth): { base: number; layout: VertexLayout } {
    const J = this.J;
    const vertices = this.motion(cloth).GetVertices();
    const first = vertices.at(0);
    const base = J.getPointer(first);
    this.layout ??= {
      stride: J.getPointer(vertices.at(1)) - base,
      position: J.getPointer(first.mPosition) - base,
      velocity: J.getPointer(first.mVelocity) - base,
      invMass: invMassOffset(J, first, base, J.getPointer(vertices.at(1)) - base),
    };
    return { base, layout: this.layout };
  }

  /**
   * Moves the grabbed patch towards the pointer, a bounded distance per substep. A target further
   * from the straps than the fabric reaches is not met: the long-range constraints keep the patch
   * on the sphere it can reach, so the slip swings towards the pointer instead of stretching.
   */
  private applyGrab(): void {
    const grab = this.grabbed;
    if (!grab) return;
    const { base, layout } = this.vertexMemory(grab.cloth);
    const heap = this.J.HEAPF32; // re-read: the view changes when WASM memory grows
    for (const { index, offset } of grab.vertices) {
      const at = (base + index * layout.stride + layout.position) >> 2;
      const dx = grab.target[0] + offset[0] - heap[at];
      const dy = grab.target[1] + offset[1] - heap[at + 1];
      const dz = grab.target[2] + offset[2] - heap[at + 2];
      const scale = Math.min(1, GRAB_MAX_STEP / (Math.hypot(dx, dy, dz) || 1));
      heap[at] += dx * scale;
      heap[at + 1] += dy * scale;
      heap[at + 2] += dz * scale;
      const vel = (base + index * layout.stride + layout.velocity) >> 2;
      heap[vel] = heap[vel + 1] = heap[vel + 2] = 0;
    }
  }

  /** Runs each cloth's self-collision pass on Jolt's vertex array. */
  private collideSelf(): void {
    for (const cloth of this.cloths.values()) {
      if (!cloth.selfCollision) continue;
      const { base, layout } = this.vertexMemory(cloth);
      cloth.selfCollision.apply(this.J.HEAPF32, {
        base: base >> 2,
        stride: layout.stride >> 2,
        position: layout.position >> 2,
        velocity: layout.velocity >> 2,
        invMass: layout.invMass >> 2,
      });
    }
  }

  /** Nudges free vertices out or in around the garment's axis (see `FOLD_SEED_AMPLITUDE`). */
  private seedFolds(cloth: JoltCloth): void {
    const { base, layout } = this.vertexMemory(cloth);
    const heap = this.J.HEAPF32;
    const rest = cloth.spec.positions;
    const pinned = new Set(cloth.spec.pinned);
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < rest.length / 3; i++) {
      cx += rest[3 * i];
      cz += rest[3 * i + 2];
    }
    cx /= rest.length / 3;
    cz /= rest.length / 3;
    for (let i = 0; i < rest.length / 3; i++) {
      if (pinned.has(i)) continue;
      const dx = rest[3 * i] - cx;
      const dz = rest[3 * i + 2] - cz;
      const r = Math.hypot(dx, dz) || 1;
      const push = FOLD_SEED_AMPLITUDE * Math.sin(FOLD_SEED_WAVES * Math.atan2(dz, dx));
      const at = (base + i * layout.stride + layout.position) >> 2;
      heap[at] += (dx / r) * push;
      heap[at + 2] += (dz / r) * push;
    }
  }

  /** Copies Jolt's vertex positions into the CPU snapshot and the bound mesh. */
  private sync(cloth: JoltCloth): void {
    const { base, layout } = this.vertexMemory(cloth);
    const heap = this.J.HEAPF32;
    const out = cloth.positions;
    for (let i = 0; i < out.length / 3; i++) {
      const at = (base + i * layout.stride + layout.position) >> 2;
      out[3 * i] = heap[at];
      out[3 * i + 1] = heap[at + 1];
      out[3 * i + 2] = heap[at + 2];
    }
    this.writeMesh(cloth);
  }

  private writeMesh(cloth: JoltCloth): void {
    const geometry = cloth.mesh.geometry;
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    (attribute.array as Float32Array).set(cloth.positions);
    attribute.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
}

/**
 * Byte offset of `mInvMass` in a soft body vertex. It is a plain number in the bindings, so
 * `getPointer` can't measure it: write a value no vertex has, find it in the vertex's floats, and
 * put the real one back.
 */
function invMassOffset(
  J: JoltModule,
  vertex: Jolt.SoftBodyVertex,
  base: number,
  stride: number,
): number {
  const SENTINEL = 12345.5;
  const saved = vertex.mInvMass;
  vertex.mInvMass = SENTINEL;
  let offset = -1;
  for (let at = 0; at < stride; at += 4) {
    if (J.HEAPF32[(base + at) >> 2] === SENTINEL) {
      offset = at;
      break;
    }
  }
  vertex.mInvMass = saved;
  if (offset < 0) throw new Error('Jolt soft body vertex: mInvMass not found');
  return offset;
}

/**
 * Gives back their stretch stiffness to the threads Jolt took for shear edges. Jolt guesses from the
 * rest shape which edges are the diagonals of quads, which shear softly (`SHEAR_COMPLIANCE`). On a
 * garment's skewed cells (around the armholes, along a gathered rib band) it takes rows and columns
 * for diagonals too: about 500 of the hoodie's 7000 edges went soft, and its rib rows stretched to
 * twice their length in the breeze. Where the mesh says which edges are its diagonals
 * (`ClothSpec.shearEdges`), every other edge of its triangles gets the stretch compliance; the
 * diagonals, and the extra edges Jolt adds across quads, keep what Jolt gave them.
 */
function holdThreads(
  shared: Jolt.SoftBodySharedSettings,
  triangles: Uint32Array,
  shearEdges: Uint32Array,
  vertexCount: number,
): void {
  const key = (a: number, b: number) => Math.min(a, b) * vertexCount + Math.max(a, b);
  const diagonals = new Set<number>();
  for (let i = 0; i < shearEdges.length; i += 2)
    diagonals.add(key(shearEdges[i], shearEdges[i + 1]));
  const threads = new Set<number>();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const edge = key(triangles[t + k], triangles[t + ((k + 1) % 3)]);
      if (!diagonals.has(edge)) threads.add(edge);
    }
  }
  const edges = shared.mEdgeConstraints;
  for (let i = 0; i < edges.size(); i++) {
    const edge = edges.at(i);
    if (threads.has(key(edge.get_mVertex(0), edge.get_mVertex(1)))) {
      edge.mCompliance = STRETCH_COMPLIANCE;
    }
  }
}
