import * as THREE from 'three/webgpu';
import type {
  AirFlow,
  ClothEngine,
  ClothHandle,
  ClothSpec,
  ColliderHandle,
  ColliderSpec,
  EngineContext,
  EngineFactory,
  FabricId,
  Vec3,
} from './engines/types';
import { garmentById, type GarmentId } from './garments/garments';
import { robeColor } from './garments/robe';
import type { GarmentMesh } from './garments/slip';
import { styleById, teeStyleById, type StyleId, type TeeStyleId } from './garments/styles';
import { isForm, type Display } from './scene/displays';
import type { Rig } from './scene/formRig';
import { BASE_NAME } from './scene/dressForm';
import {
  REST_POSE,
  poseCollider,
  posePoint,
  posePoints,
  samePose,
  sameStand,
  type FormPose,
} from './scene/formMotion';
import { REST_LIMBS, TRUNK, flexCollider, flexPoint, scaleLimbs } from './scene/formRig';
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
  /** Where its pins sit with the form at rest, `[x0, y0, z0, ...]` in the order of `spec.pinned`. */
  restPins: Float32Array;
  /** The same wherever the form is now: what `movePins` is given (reused every frame). */
  pins: Float32Array;
  /** The pose the form was in when the garment was built: where `engine.reset` puts it back. */
  builtIn: FormPose;
  /** How far along +x its form's axis stands (0, or the twin's shift). */
  axisX: number;
  /** The display the garment is on (the twin's, for the twin's garment). */
  display: Display;
}

/** A garment and what goes on stage with it. */
interface Dressed extends Garment {
  /** The twin's garment, while there is a twin (see `Twin`). */
  twin: Garment | null;
  /** The robe over the garment, while it is worn (see `GarmentLook.robe`). */
  robe: Garment | null;
}

interface Loaded extends Dressed {
  readonly factory: EngineFactory;
  readonly engine: ClothEngine;
  /**
   * Seconds since the garment appeared, while it drops into place (see `dropHeightAt`) and the
   * engine waits; otherwise `null`.
   */
  dropping: number | null;
  /** The engine's handle for each of `restColliders()`, in that order. */
  colliderHandles: readonly ColliderHandle[];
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
  /** The robe over the garment: its latest positions and what it was built from, or `null`. */
  readonly robe: { readonly positions: Float32Array | null; readonly spec: ClothSpec } | null;
  /** Where the forms stand (see `Showcase.setPose`). */
  readonly pose: FormPose;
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
/** How long a form takes to ease from standing straight back into its walk, seconds. */
const SUPPLE_SECONDS = 1;
/**
 * A form whose arms come down at rest (`Joints.armsDown`, the mannequin) holds them out, as the
 * garment was built around them, for `ARMS_WAIT_SECONDS` after it is built, while the cloth
 * settles; then lowers them over `ARMS_LOWER_SECONDS`, slowly enough to push the cloth aside
 * rather than trap it, and shifts its weight onto one leg (`Joints.stance`) as it does.
 */
const ARMS_WAIT_SECONDS = 2.5;
const ARMS_LOWER_SECONDS = 3;
/** How far the arms come down in a robe's sleeves (see `GarmentRules.armsDown`). */
const ROBE_ARMS_DOWN = 0.5;
/** The engine step that brings the colliders of a straightened form to where it stands, seconds. */
const STRAIGHTEN_SECONDS = 1 / 60;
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
  /**
   * The fabric of the robe worn over the garment; none if unset. It is put on where it can be: on
   * the form for it (`Display.buildRobe`), in an engine that keeps two cloths apart
   * (`capabilities.layers`). It is plain, in a color that
   * contrasts with the garment's (`robeColor`).
   */
  readonly robe?: FabricId;
  readonly print: PrintId;
  readonly color: string;
}

export class Showcase {
  private garment: GarmentId;
  private style: StyleId;
  private teeStyle: TeeStyleId;
  private fabric: FabricId;
  private twinFabric: FabricId | undefined;
  private robe: FabricId | undefined;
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
   * Where the forms stand (see `setPose`): the display, its colliders and the garment's pins have
   * all made this move from rest.
   */
  private pose: FormPose = REST_POSE;
  /**
   * The pose last asked for, even while the forms couldn't move to it (see `canMove`): the next
   * engine that can move them starts there, rather than sweeping them to it in one frame.
   */
  private wanted: FormPose = REST_POSE;
  /**
   * How much of the pose's bent limbs the forms take, 0 to 1. A garment is always built on a
   * standing form (it can be turned with it, not bent with it), so the limbs straighten for that
   * (`straighten`) and ease back into the walk over `SUPPLE_SECONDS`.
   */
  private supple = 1;
  /** Whether a reload is bringing in another display (see `setLook`). */
  private incoming = false;
  /** Seconds since the garment was built or put back at rest (see `ARMS_WAIT_SECONDS`). */
  private settled = 0;
  /** The display's and the twin's colliders in `pose`, kept until the pose changes (see `twinColliders`). */
  private posed: { display: readonly ColliderSpec[]; twin: readonly ColliderSpec[] } | null = null;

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
    this.robe = look.robe;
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
    this.incoming = display !== this.display;
    let engine: ClothEngine;
    try {
      engine = await factory.create(this.ctx);
    } catch (err) {
      if (generation === this.generation) this.incoming = false;
      throw err;
    }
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
    this.incoming = false;
    if (display !== this.display) this.swapDisplay(display);
    // A new engine's garment is built on a standing form: turned as asked, limbs straight.
    this.supple = 0;
    this.settled = 0;
    this.pose =
      isForm(display.id) && engine.info.capabilities.maxTurnSpeed > 0
        ? { ...this.wanted, limbs: REST_LIMBS }
        : { ...this.pose, limbs: REST_LIMBS };
    this.posed = null;
    this.placeTwin(twin);
    this.poseDisplays();
    let added: ReturnType<Showcase['addGarments']> | null = null;
    // What the garment is built from; the visitor may pick something else while it compiles.
    const built = {
      garment: this.garment,
      style: this.style,
      teeStyle: this.teeStyle,
      fabric: this.fabric,
      twinFabric: this.twinFabric,
      robe: this.robe,
      color: this.color,
      print: this.print,
      fit: this.fit,
    };
    let colliderHandles: ColliderHandle[] = [];
    try {
      // In the pose the forms are in now, so a form that has turned is where its colliders are.
      colliderHandles = this.colliders().map((collider) => engine.addCollider(collider));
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
    this.loaded = { factory, engine, ...added, colliderHandles, dropping: null };
    this.stepMs = 0;
    if (
      built.garment !== this.garment ||
      built.style !== this.style ||
      built.teeStyle !== this.teeStyle ||
      built.fabric !== this.fabric ||
      built.twinFabric !== this.twinFabric ||
      built.robe !== this.robe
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
    this.swapDisplay(display);
    this.placeTwin(twin);
  }

  /**
   * Puts another display on the stage, in the pose the forms are in if it is a form too (a new
   * size mid-turn stays turned); anything else starts from rest. Displays are cached, so the one
   * leaving goes back to rest.
   */
  private swapDisplay(display: Display): void {
    poseDisplay(this.display, REST_POSE);
    this.display.object.removeFromParent();
    if (!isForm(display.id)) this.pose = REST_POSE;
    this.display = display;
    this.posed = null;
    this.stage.add(display.object);
    this.poseDisplays();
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
    if (this.twin) poseDisplay(this.twin.display, REST_POSE);
    this.twin = twin;
    this.twinColliders = twin ? shiftColliders(twin.display.colliders, twin.shift) : [];
    this.posed = null;
    if (twin) {
      twin.display.object.position.x = twin.shift;
      this.stage.add(twin.display.object);
    }
    this.poseDisplays();
  }

  /**
   * Whether the forms on this stage can move: the display is a form (a hanger stays on its arm)
   * and the running engine can move colliders and pins.
   */
  get canMove(): boolean {
    return this.maxTurnSpeed > 0;
  }

  /** How fast the forms on this stage may turn, rad/s (the engine's); 0 where they can't move. */
  get maxTurnSpeed(): number {
    if (!isForm(this.display.id)) return 0;
    return this.loaded?.engine.info.capabilities.maxTurnSpeed ?? 0;
  }

  /** How fast a thigh may swing on this stage, rad/s; 0 where the form can't walk. */
  get maxStrideSpeed(): number {
    if (!this.display.rig) return 0;
    return this.loaded?.engine.info.capabilities.maxStrideSpeed ?? 0;
  }

  /**
   * Moves the form (and the twin's) to `pose`, with everything that goes with it: what is drawn,
   * the engine's colliders and the garments' pins, all by the same move from rest (see
   * `flexPoint` and `posePoint`). Call it every frame before `step`, with the frame's `dt` in
   * seconds; a pose that hasn't changed costs nothing. Where the forms can't move (`canMove`), it
   * does nothing and they stay as they are; one that can't walk only turns.
   */
  setPose(pose: FormPose, dt = 0): void {
    this.wanted = pose;
    const l = this.loaded;
    if (!l || !this.canMove) return;
    this.supple = Math.min(1, this.supple + Math.max(0, dt) / SUPPLE_SECONDS);
    this.settled += Math.max(0, dt);
    const walking = this.maxStrideSpeed > 0 ? scaleLimbs(pose.limbs, this.supple) : REST_LIMBS;
    const atEase = this.atEase;
    const limbs =
      atEase > 0
        ? {
            ...walking,
            armsDown: this.mostArmsDown * atEase,
            // Its weight on one leg only while it stands: a walk takes turns with both.
            stance: atEase * (1 - walking.float),
          }
        : walking;
    this.moveTo({ ...pose, limbs });
  }

  /**
   * How far the form has come to ease by now, 0 to 1 (see `ARMS_WAIT_SECONDS`): its arms down, its
   * weight on one leg, if it is one that does.
   */
  private get atEase(): number {
    if (!this.display.rig?.joints.armsDown || this.maxStrideSpeed === 0) return 0;
    const t = Math.min(1, Math.max(0, (this.settled - ARMS_WAIT_SECONDS) / ARMS_LOWER_SECONDS));
    return t * t * (3 - 2 * t);
  }

  /** How far this garment lets the arms come down, 0 to 1: less far under sleeves, a robe's included. */
  private get mostArmsDown(): number {
    return Math.min(garmentById(this.garment).armsDown ?? 1, this.robe ? ROBE_ARMS_DOWN : 1);
  }

  /** Puts the forms, the engine's colliders and the garments' pins in `pose`. */
  private moveTo(pose: FormPose): void {
    const l = this.loaded;
    if (!l || samePose(pose, this.pose)) return;
    this.pose = pose;
    this.posed = null;
    this.poseDisplays();
    const colliders = this.colliders();
    colliders.forEach((collider, i) => l.engine.moveCollider(l.colliderHandles[i], collider));
    for (const g of garmentsOf(l)) {
      this.posePins(g.display, g.restPins, g.axisX, g.pins);
      l.engine.movePins(g.cloth, g.pins);
    }
  }

  /**
   * Stands the forms up straight where they are (turned as they are), before a garment is built
   * on them: the engine gets one short step to bring its colliders there, with the garment that
   * is leaving, so the new one never has a leg swept through it.
   */
  private straighten(): void {
    this.supple = 0;
    this.settled = 0;
    const l = this.loaded;
    if (!l || this.pose.limbs === REST_LIMBS) return;
    this.moveTo({ ...this.pose, limbs: REST_LIMBS });
    l.engine.step(STRAIGHTEN_SECONDS);
  }

  /** The points `rest` of `display`'s trunk (a garment's pins), where the form is now, into `out`. */
  private posePins(display: Display, rest: Float32Array, axisX: number, out: Float32Array): void {
    const pose = isForm(display.id) ? this.pose : REST_POSE;
    for (let i = 0; i < rest.length; i += 3) {
      let p: Vec3 = [rest[i], rest[i + 1], rest[i + 2]];
      if (display.rig) p = flexPoint(p, TRUNK, pose.limbs, display.rig.joints, axisX);
      out.set(posePoint(p, pose, axisX), i);
    }
  }

  /** Puts the drawn forms in the current pose (a hanger is never posed). */
  private poseDisplays(): void {
    const pose = isForm(this.display.id) ? this.pose : REST_POSE;
    poseDisplay(this.display, pose);
    if (this.twin) poseDisplay(this.twin.display, pose);
  }

  /** The display's colliders and the twin's, where the forms stand now. */
  private posedColliders(): { display: readonly ColliderSpec[]; twin: readonly ColliderSpec[] } {
    if (samePose(this.pose, REST_POSE))
      return { display: this.display.colliders, twin: this.twinColliders };
    const shift = this.twin?.shift ?? 0;
    const { pose } = this;
    const posed = (colliders: readonly ColliderSpec[], rig: Rig | undefined, axisX: number) =>
      colliders.map((c, i) =>
        poseCollider(
          rig ? flexCollider(c, rig.bones[i], pose.limbs, rig.joints, axisX) : c,
          pose,
          axisX,
        ),
      );
    this.posed ??= {
      display: posed(this.display.colliders, this.display.rig, 0),
      twin: posed(this.twinColliders, this.twin?.display.rig, shift),
    };
    return this.posed;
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
      look.twinFabric !== this.twinFabric ||
      look.robe !== this.robe;
    const restyles = look.color !== this.color || look.print !== this.print;
    this.note(look);
    // While another display is on its way the garment is built there, from the look just noted:
    // the one leaving may not take it at all (a tee on the legs form).
    if (rebuilds && this.incoming) return;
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
    this.robe = look.robe;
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
    const colliders = this.posedColliders();
    applyLook(l.mesh, this.fabric, this.color, this.print, this.fitTo(colliders.display));
    if (l.twin && this.twin)
      applyLook(
        l.twin.mesh,
        this.twinFabric ?? this.fabric,
        this.color,
        this.print,
        this.fitTo(colliders.twin),
      );
    if (l.robe)
      applyLook(
        l.robe.mesh,
        l.robe.spec.fabric,
        robeColor(this.color),
        'none',
        this.fitTo(colliders.display),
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

  /**
   * Puts the cloth back at rest on the form as it stands now. An engine's own reset goes back to
   * where the garment was built, so if the form has moved since, the garment is built again here.
   */
  reset(): void {
    const l = this.loaded;
    if (!l) return;
    this.land(l);
    this.straighten();
    if (garmentsOf(l).some((g) => !sameStand(g.builtIn, this.pose))) {
      this.rebuildGarment();
      return;
    }
    for (const g of garmentsOf(l)) l.engine.reset(g.cloth);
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
      robe: l.robe && {
        positions: l.engine.latestPositions(l.robe.cloth),
        spec: l.robe.spec,
      },
      pose: this.pose,
    };
  }

  /** The cloths a pointer can pull: the garment, the twin's and the robe. */
  grabTargets(): GrabTarget[] {
    const l = this.loaded;
    if (!l) return [];
    const offset = this.stage.position.x;
    const target = (cloth: ClothHandle): GrabTarget => ({ engine: l.engine, cloth, offset });
    return garmentsOf(l).map((g) => target(g.cloth));
  }

  private rebuildGarment(): void {
    const l = this.loaded;
    if (!l) return;
    this.straighten();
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

  /** Every collider the engine has, where it is now: the floor, the display's and the twin's. */
  private colliders(): readonly ColliderSpec[] {
    const posed = this.posedColliders();
    return [FLOOR, ...posed.display, ...posed.twin];
  }

  /** Adds the garment to `engine`, the twin's beside it while there is a twin, and the robe over it. */
  private addGarments(engine: ClothEngine): Dressed {
    const main = this.addGarment(engine, this.display, this.fabric, 0);
    const twin = this.twin
      ? this.addGarment(engine, this.twin.display, this.twinFabric ?? this.fabric, this.twin.shift)
      : null;
    return { ...main, twin, robe: this.addRobe(engine) };
  }

  /** Puts the robe on over the garment, if it is worn and can be (see `GarmentLook.robe`). */
  private addRobe(engine: ClothEngine): Garment | null {
    if (!this.robe || !engine.info.capabilities.layers) return null;
    const mesh = this.display.buildRobe?.();
    return mesh
      ? this.addMesh(engine, this.display, mesh, this.robe, robeColor(this.color), 'none', 0)
      : null;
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
    return this.addMesh(engine, display, garment, fabric, this.color, this.print, shift);
  }

  /** Adds a built garment to `engine`, on `display` where it stands now, `shift` m along +x. */
  private addMesh(
    engine: ClothEngine,
    display: Display,
    garment: GarmentMesh,
    fabric: FabricId,
    color: string,
    print: PrintId,
    shift: number,
  ): Garment {
    if (shift !== 0) {
      for (let i = 0; i < garment.positions.length; i += 3) garment.positions[i] += shift;
    }
    const restPins = new Float32Array(3 * garment.pinned.length);
    garment.pinned.forEach((v, k) =>
      restPins.set(garment.positions.subarray(3 * v, 3 * v + 3), 3 * k),
    );
    // Built where the form stands now, its limbs straight (see `straighten`): a rigid move, so the
    // garment's rest lengths are the same.
    const pose = isForm(display.id) ? this.pose : REST_POSE;
    posePoints(garment.positions, pose, shift, garment.positions);
    const posed = this.posedColliders();
    const colliders = shift === 0 ? posed.display : posed.twin;
    const mesh = createGarmentMesh(garment, fabric, color, print, this.fitTo(colliders));
    this.stage.add(mesh);
    const spec: ClothSpec = {
      positions: garment.positions,
      triangles: garment.triangles,
      pinned: garment.pinned,
      fabric,
      stiffness: garment.stiffness,
      shearEdges: garment.shearEdges,
      contact: garment.contact,
    };
    const cloth = engine.addCloth(spec, mesh);
    const pins = posePoints(restPins, pose, shift);
    return { cloth, spec, mesh, restPins, pins, builtIn: pose, axisX: shift, display };
  }

  private unload(): void {
    if (!this.loaded) return;
    this.loaded.engine.dispose();
    for (const mesh of meshesOf(this.loaded)) disposeMesh(mesh);
    this.loaded = null;
  }
}

/**
 * Puts a drawn form in `pose`: its limbs bent (if it has a rig), then turned about where its axis
 * meets the floor (see `posePoint`). Its round base stays flat on the floor when it leans.
 */
function poseDisplay(display: Display, pose: FormPose): void {
  display.rig?.draw(pose.limbs);
  display.object.rotation.set(0, pose.yaw, pose.lean, 'YXZ');
  const base = display.object.getObjectByName(BASE_NAME);
  if (base) base.rotation.z = -pose.lean;
}

/** A garment, its twin's and its robe, if any. */
function garmentsOf(g: Dressed): Garment[] {
  return [g, g.twin, g.robe].filter((x) => x !== null);
}

function meshesOf(g: Dressed): THREE.Mesh[] {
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
