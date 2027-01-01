import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import type { Body } from '../garments/body';
import { flatLayerGap, type FormKind, type GarmentId } from '../garments/garments';
import { buildPants, DEFAULT_JEANS, gradePants } from '../garments/pants';
import { buildSkirt, DEFAULT_SKIRT, refineSkirt } from '../garments/skirt';
import { buildSlip, refineSlip, type GarmentMesh, type SlipParams } from '../garments/slip';
import { robeCut } from '../garments/robe';
import { shoulderScale } from '../garments/sizes';
import {
  buildTop,
  DEFAULT_HOODIE,
  DEFAULT_SHIRT,
  DEFAULT_TEE,
  type TopParams,
} from '../garments/top';
import {
  armColliders,
  createDressForm,
  createLegsForm,
  createWalkerForm,
  dressForm,
  flexLegsForm,
  formArms,
  FORM_ANCHOR,
  legsBones,
  legsForm,
  legsJoints,
  LEGS_BASE_TOP,
  pantsFrame,
  STAND_POLE,
  topFrame,
  walkerForm,
} from './dressForm';
import { bendFigure } from './figure';
import { TRUNK, type Rig } from './formRig';
import {
  createMannequin,
  mannequinBones,
  mannequinForm,
  mannequinJoints,
  mannequinPantsFrame,
  mannequinShoulderTop,
  mannequinTopFrame,
} from './mannequin';

/**
 * What a garment is shown on: the hanger, the dress form (with or without arms), the legs form, or
 * the whole mannequin.
 */
export type DisplayId = 'hanger' | 'form' | 'legs' | 'mannequin';

/** Every display, in the order the panel lists them (whatever a garment's default is). */
export const DISPLAY_ORDER: readonly DisplayId[] = ['hanger', 'form', 'legs', 'mannequin'];

/** Whether a display is a body (a form) the garment is fitted to: the fit map measures against it. */
export function isForm(id: DisplayId): boolean {
  return id !== 'hanger';
}

/** What the garment is shown on: the visual, its colliders, and how to build a garment to fit it. */
export interface Display {
  readonly id: DisplayId;
  readonly object: THREE.Object3D;
  /**
   * The part that turns with the studio to face the camera (see `Studio.face`), about its own
   * vertical axis: the hanger's arm, so it always runs back into the backdrop wall.
   */
  readonly turning?: THREE.Object3D;
  /** Colliders besides the floor. */
  readonly colliders: readonly ColliderSpec[];
  /** How the form bends, if it can (the legs form walks): see `flexPoint`. */
  readonly rig?: Rig;
  /** Point the camera orbits around. */
  readonly focus: Vec3;
  /** How far the camera starts from the focus, meters: enough to see the longest style whole. */
  readonly distance: number;
  /**
   * Builds `garment` to fit this display; `style` is the silhouette, for nightgowns, and
   * `hints.top` the pattern, for tops. Tops are built on the form with arms, or on the hanger (see
   * `GarmentKind.displays` and `form`).
   */
  buildGarment(garment: GarmentId, style: SlipParams, hints?: BuildHints): GarmentMesh;
  /** Builds the robe worn over the nightgown; only the form for it can (`FormKind` `robe`). */
  buildRobe?(): GarmentMesh;
}

/** What the engine that will run a garment asks of its mesh, and a top's style. */
export interface BuildHints {
  /** Space columns evenly, with no slivers (`EngineInfo.capabilities.evenEdges`). Default true. */
  readonly evenEdges?: boolean;
  /**
   * How many times finer than usual to build the mesh along each side (see
   * `EngineInfo.capabilities.meshDetail`). For the nightgowns and the skirt; tops and jeans keep
   * their usual mesh. Default 1.
   */
  readonly detail?: number;
  /**
   * A top's pattern before grading, when it isn't its kind's default (the fitted tee, see
   * `TEE_STYLES`). Ignored for the rest.
   */
  readonly top?: TopParams;
}

/** Hanger bar center, and how high strap apexes rest above it (bar radius 5 mm, slightly arched). */
const HANG_POINT: Vec3 = [0, 1.75, 0];
const STRAP_REST_HEIGHT = 0.006;
/**
 * The hanger's shoulder bar, relative to the hang point: a shallow arc through these points, as a
 * tube of this radius.
 */
const BAR_POINTS: readonly Vec3[] = [
  [-0.22, -0.05, 0],
  [0, 0.02, 0],
  [0.22, -0.05, 0],
];
const BAR_RADIUS = 0.005;
/** How far a top's shoulder seams rest above the bar's surface, meters. */
const SEAM_REST_HEIGHT = 0.004;
/**
 * Framing of a top on the hanger: shorter than a nightgown, so closer, centered between the bar
 * and the hem.
 */
const HANGER_TOP_FOCUS: Vec3 = [0, 1.42, 0];
const HANGER_TOP_DISTANCE = 2.5;
/**
 * How deep (front to back) a top is cut for the hanger, as a fraction of its depth on the form: with
 * no body inside it lies nearly flat, and Jolt's bending keeps the shape it starts in, so a top cut
 * round for the form would hang with the form's chest still in it. Flatter than this, Jolt presses
 * the jersey tee's front and back together into folds that pass through each other.
 */
const HANGER_TOP_DEPTH = 0.33;
/**
 * The same for the sleeves and a bare neckline, cut flatter than the body: round sleeves on a flat
 * body stand off it like wings from the side, and the tee's neckline made a cone.
 */
const HANGER_FLAT = 0.25;

/**
 * Top of the slip on the dress form, meters: just clear of the bust and chest (the torso is about
 * 0.16 m to each side and 0.095 m to the front there), so it drapes from the bust instead of
 * standing off it like a box.
 */
const FORM_TOP_HALF_WIDTH = 0.18;
const FORM_TOP_HALF_DEPTH = 0.12;
/** Framing of the form with arms: the middle of a top, and the distance that keeps both wrists in. */
const ARMS_FOCUS: Vec3 = [0, 1.1, 0];
const ARMS_DISTANCE = 3.4;
/** Framing of the legs form: its middle, and the distance that keeps it whole, waist to base. */
const LEGS_FOCUS: Vec3 = [0, 0.62, 0];
const LEGS_DISTANCE = 3.1;

/**
 * Grades a style to a size: around the body it grows with `girth`, the straps move apart with the
 * shoulders, and its length stays the same.
 */
export function gradeStyle(style: SlipParams, girth: number): SlipParams {
  return {
    ...style,
    topHalfWidth: style.topHalfWidth * girth,
    hemHalfWidth: style.hemHalfWidth * girth,
    topHalfDepth: style.topHalfDepth * girth,
    hemHalfDepth: style.hemHalfDepth * girth,
    strapOffsetX: style.strapOffsetX * shoulderScale(girth),
  };
}

/**
 * Grades a top to a size: around the body it grows with `girth`, the neckline, the armholes and the
 * sleeves with the shoulders, and its length stays the same. The armholes deepen because the body
 * widens faster than the shoulders: at one depth, XL's sides started against the arms. Dropped
 * shoulders put the wide body right behind the sleeves, so its armholes deepen as fast as it widens.
 */
export function gradeTop(top: TopParams, girth: number): TopParams {
  const shoulders = shoulderScale(girth);
  return {
    ...top,
    chestHalfWidth: top.chestHalfWidth * girth,
    chestHalfDepth: top.chestHalfDepth * girth,
    hemHalfWidth: top.hemHalfWidth * girth,
    hemHalfDepth: top.hemHalfDepth * girth,
    neckHalfWidth: top.neckHalfWidth * shoulders,
    sleeveRadius: top.sleeveRadius * shoulders,
    armpitDepth: top.armpitDepth * (top.dropped ? girth : shoulders),
  };
}

/** Each top's default pattern, before grading (the tee's other style comes in `BuildHints.top`). */
const TOPS: Record<Exclude<GarmentId, 'nightgown' | 'jeans' | 'skirt'>, TopParams> = {
  tee: DEFAULT_TEE,
  hoodie: DEFAULT_HOODIE,
  shirt: DEFAULT_SHIRT,
};

/**
 * The hanger and a form, with the form and every garment graded by `girth` (see `SIZES`). With a
 * `body` (the try-on), the form takes its shape instead, and the garments keep `girth`. `form` is
 * which form (see `FormKind`): the dress form, with its A-pose arms for tops (see `formArms`), as
 * nightgowns go on the armless one, or the legs form for jeans and the skirt (`legsForm`).
 */
export function createDisplays(
  girth = 1,
  body?: Body,
  form: FormKind = 'torso',
): readonly Display[] {
  return [
    hangerDisplay(girth, form === 'arms'),
    form === 'legs'
      ? legsDisplay(girth, body)
      : form === 'walker'
        ? walkerDisplay(girth, body)
        : form === 'mannequin'
          ? mannequinDisplay(girth, body)
          : formDisplay(girth, body, form),
  ];
}

/** The legs form, for jeans and the skirt. */
function legsDisplay(girth: number, body?: Body): Display {
  const form = legsForm(girth, body);
  const base: ColliderSpec = { type: 'plane', normal: [0, 1, 0], offset: LEGS_BASE_TOP };
  const object = createLegsForm(form, girth, body);
  const joints = legsJoints(girth, body);
  return {
    id: 'legs',
    object,
    colliders: [...form, base],
    rig: {
      joints,
      bones: [...legsBones(form.length), TRUNK],
      draw: (limbs) => flexLegsForm(object, limbs, joints),
    },
    focus: LEGS_FOCUS,
    distance: LEGS_DISTANCE,
    buildGarment: (garment, _style, hints) => {
      // The skirt's waist follows the form of its size, so it needs no grading of its own.
      if (garment === 'skirt')
        return buildSkirt(pantsFrame(girth, body), refineSkirt(DEFAULT_SKIRT, hints?.detail));
      if (garment !== 'jeans') throw new Error(`${garment} is not shown on the legs form`);
      return buildPants(pantsFrame(girth, body), gradePants(DEFAULT_JEANS, girth));
    },
  };
}

/**
 * The hanger, for nightgowns, and for tops (`tops`: framed closer). A top is built as on the form
 * with arms, then its shoulder seams are laid on the bar (see `hangOnBar`): with nothing inside it,
 * it falls flat and its sleeves drop, as a top on a hanger does.
 */
function hangerDisplay(girth: number, tops: boolean): Display {
  const hanger = createHanger(new THREE.Vector3(...HANG_POINT));
  const hangerAnchor: Vec3 = [HANG_POINT[0], HANG_POINT[1] + STRAP_REST_HEIGHT, HANG_POINT[2]];
  return {
    id: 'hanger',
    object: hanger.group,
    turning: hanger.arm,
    colliders: [],
    focus: tops ? HANGER_TOP_FOCUS : [0, 1.2, 0],
    distance: tops ? HANGER_TOP_DISTANCE : 3.1,
    buildGarment: (garment, style, hints) => {
      if (garment === 'nightgown')
        return buildSlip(hangerAnchor, refineSlip(gradeStyle(style, girth), hints?.detail));
      if (garment === 'jeans' || garment === 'skirt')
        throw new Error(`${garment} is only shown on the legs form`);
      // Nothing to clear inside it: no colliders to push the flatter cut back out to the form.
      // The collar is still laid over the form's shoulders, though, as it is shaped on the form.
      const formFrame = topFrame(girth);
      const frame = { ...formFrame, colliders: [], collarForm: formFrame.colliders };
      const graded = {
        ...gradeTop(hints?.top ?? TOPS[garment], girth),
        layerGap: flatLayerGap(garment),
      };
      const top = {
        ...graded,
        chestHalfDepth: graded.chestHalfDepth * HANGER_TOP_DEPTH,
        hemHalfDepth: graded.hemHalfDepth * HANGER_TOP_DEPTH,
        sleeveDepth: HANGER_FLAT,
        // So flat a cut needs its columns spaced along the outline, or its sides get slivers that
        // make Jolt's stretch spike. NeDO handles them and keeps the collar's crisp points with the
        // columns spaced by angle, which crowd where the collar is.
        evenColumns: hints?.evenEdges ?? true,
        // A bare neckline (a tee) flattens with the body; a collar or a hood keeps the neckline it
        // was shaped around, or it loses its shape.
        ...(graded.collar || graded.hood
          ? {}
          : {
              neckReachFront: graded.neckReachFront * HANGER_FLAT,
              neckReachBack: graded.neckReachBack * HANGER_FLAT,
            }),
      };
      // The whole seam, out to the shoulder point: the bar holds nothing else.
      const reach = frame.armJoint[0] + top.shoulderPointOut + 1e-3;
      return hangOnBar(buildTop(frame, top, reach), barTop);
    },
  };
}

/** Height of the top of the hanger's bar at `x` (|x| up to the bar's ends), meters. */
const barTop: (x: number) => number = (() => {
  const curve = new THREE.CatmullRomCurve3(BAR_POINTS.map((p) => new THREE.Vector3(...p)));
  const samples = curve.getSpacedPoints(64);
  return (x: number) => {
    const ax = Math.abs(x);
    let best = samples[0];
    for (const p of samples)
      if (Math.abs(Math.abs(p.x) - ax) < Math.abs(Math.abs(best.x) - ax)) best = p;
    return HANG_POINT[1] + best.y + BAR_RADIUS;
  };
})();

/**
 * Lays a top's pinned shoulder seams on the bar: every vertex moves up or down by what the pinned
 * seam at its |x| needs to rest `SEAM_REST_HEIGHT` above `top(x)` (past the seam's ends, by what its
 * end needs), and back or forth so the seams sit over the bar. The shape bends smoothly, so the
 * rest lengths stay the cut's.
 */
export function hangOnBar(mesh: GarmentMesh, top: (x: number) => number): GarmentMesh {
  const p = mesh.positions.slice();
  const pins = [...mesh.pinned]
    .map((i) => ({ x: Math.abs(p[3 * i]), lift: top(p[3 * i]) + SEAM_REST_HEIGHT - p[3 * i + 1] }))
    .sort((a, b) => a.x - b.x);
  if (pins.length === 0) throw new Error('a top on the hanger needs pinned seams');
  const z = [...mesh.pinned].reduce((sum, i) => sum + p[3 * i + 2], 0) / mesh.pinned.length;
  const liftAt = (x: number): number => {
    if (x <= pins[0].x) return pins[0].lift;
    for (let k = 1; k < pins.length; k++) {
      const [a, b] = [pins[k - 1], pins[k]];
      if (x <= b.x)
        return b.x - a.x < 1e-6 ? b.lift : a.lift + ((x - a.x) / (b.x - a.x)) * (b.lift - a.lift);
    }
    return pins[pins.length - 1].lift;
  };
  for (let i = 0; i < p.length; i += 3) {
    p[i + 1] += liftAt(Math.abs(p[i]));
    p[i + 2] += HANG_POINT[2] - z;
  }
  return { ...mesh, positions: p };
}

/** Framing of the dress form on legs: its middle, and the distance that keeps it whole. */
const WALKER_FOCUS: Vec3 = [0, 0.86, 0];
const WALKER_DISTANCE = 3.9;

/**
 * The dress form on legs, for a nightgown to walk in: the dress form's display with two legs under
 * it and a rig, hanging over its base. Garments are built exactly as for the dress form: the legs
 * start inside its hips, well inside any skirt.
 */
function walkerDisplay(girth: number, body?: Body): Display {
  const form = walkerForm(girth, body);
  const object = createWalkerForm(form, girth, body);
  const joints = legsJoints(girth, body);
  return {
    ...formDisplay(girth, body, 'walker'),
    object,
    colliders: form,
    rig: {
      joints,
      bones: legsBones(form.length),
      draw: (limbs) => flexLegsForm(object, limbs, joints),
    },
    focus: WALKER_FOCUS,
    distance: WALKER_DISTANCE,
  };
}

/** Framing of the mannequin: its middle, and the distance that keeps it whole, hands included. */
const MANNEQUIN_FOCUS: Vec3 = [0, 0.93, 0];
const MANNEQUIN_DISTANCE = 4.4;
/**
 * Height of the jeans' hems on the mannequin, meters: above its feet, which they then break on, as
 * they stack on the legs form's base (`PantsParams.hemY`).
 */
const MANNEQUIN_HEM_Y = 0.08;

/**
 * The whole mannequin (`mannequinForm`), standing on the floor: nightgowns go on it as on the dress
 * form, the skirt and the jeans as on the legs form, whose torso, hips and legs it shares.
 */
function mannequinDisplay(girth: number, body?: Body): Display {
  const form = mannequinForm(girth, body);
  const object = createMannequin(form, girth, body);
  const joints = mannequinJoints(girth, body);
  return {
    id: 'mannequin',
    object,
    colliders: form,
    rig: {
      joints,
      bones: mannequinBones(form.length),
      draw: (limbs) => bendFigure(object, limbs, joints),
    },
    focus: MANNEQUIN_FOCUS,
    distance: MANNEQUIN_DISTANCE,
    buildGarment: (garment, style, hints) => {
      if (garment === 'nightgown')
        return buildFormSlip(style, girth, hints, (x) => mannequinShoulderTop(x, girth, body));
      if (garment === 'skirt')
        return buildSkirt(
          mannequinPantsFrame(girth, body),
          refineSkirt(DEFAULT_SKIRT, hints?.detail),
        );
      if (garment === 'jeans')
        return buildPants(
          mannequinPantsFrame(girth, body),
          gradePants({ ...DEFAULT_JEANS, hemY: MANNEQUIN_HEM_Y }, girth),
        );
      return buildTop(mannequinTopFrame(girth, body), {
        ...gradeTop(hints?.top ?? TOPS[garment], girth),
        layerGap: flatLayerGap(garment),
      });
    },
    buildRobe: () => {
      const cut = robeCut(girth);
      return {
        ...buildTop(mannequinTopFrame(girth, body), gradeTop(cut, girth)),
        contact: cut.layerGap,
      };
    },
  };
}

/** How far above sloping shoulders the top of a strap starts, meters. */
const STRAP_CLEARANCE = 0.005;

/**
 * A nightgown cut for the dress form: rounder around the body than on the hanger. Where the
 * shoulders are higher at the straps (`shoulderTop`), the straps are as much longer, so the rest
 * hangs where it does on the dress form.
 */
function buildFormSlip(
  style: SlipParams,
  girth: number,
  hints?: BuildHints,
  shoulderTop?: (x: number) => number,
): GarmentMesh {
  return buildSlip(
    FORM_ANCHOR,
    refineSlip(
      gradeStyle(
        {
          ...style,
          strapRise: shoulderTop && ((x) => shoulderTop(x) + STRAP_CLEARANCE - FORM_ANCHOR[1]),
          topHalfWidth: FORM_TOP_HALF_WIDTH,
          topHalfDepth: FORM_TOP_HALF_DEPTH,
          hemHalfDepth: style.hemHalfDepth + 0.1,
        },
        girth,
      ),
      hints?.detail,
    ),
  );
}

/** The dress form, with its A-pose arms for tops and the robe. */
function formDisplay(girth: number, body: Body | undefined, kind: FormKind): Display {
  const arms = kind === 'arms' || kind === 'robe';
  const forTops = kind === 'arms';
  const form = dressForm(girth, body);
  const formArmList = arms ? formArms(girth, body) : [];
  return {
    id: 'form',
    object: createDressForm(form, formArmList),
    colliders: [...form, ...formArmList.flatMap(armColliders), STAND_POLE],
    // Lower and farther than the hanger: long styles reach almost to the floor here. With arms
    // (for tops) it frames the upper body, a little closer, the wrists still in on a phone.
    focus: forTops ? ARMS_FOCUS : [0, 0.98, 0],
    distance: forTops ? ARMS_DISTANCE : 3.5,
    // Rounder around the body than on the hanger, so the tube clears the bust and hips.
    buildGarment: (garment, style, hints) => {
      if (garment === 'jeans' || garment === 'skirt')
        throw new Error(`${garment} is only shown on the legs form`);
      return garment !== 'nightgown'
        ? buildTop(topFrame(girth, body), {
            ...gradeTop(hints?.top ?? TOPS[garment], girth),
            layerGap: flatLayerGap(garment),
          })
        : buildFormSlip(style, girth, hints);
    },
    buildRobe:
      kind === 'robe'
        ? () => {
            const cut = robeCut(girth);
            return {
              ...buildTop(topFrame(girth, body), gradeTop(cut, girth)),
              contact: cut.layerGap,
            };
          }
        : undefined,
  };
}

/**
 * The display arm, relative to the hang point: it rests in the top of the hook (hook center 0.07 m
 * up, radius 0.035 m) and runs back into the backdrop wall: past it by 0.7 m, so it still reaches
 * the wall when the studio has turned and the stage stands 0.55 m off center (comparing engines).
 */
const ARM_RADIUS = 0.007;
const ARM_HEIGHT = 0.07 + 0.035 - 0.004 - ARM_RADIUS;
const ARM_FRONT = 0.06;
const ARM_BACK = -3.5;

function createHanger(center: THREE.Vector3): { group: THREE.Group; arm: THREE.Group } {
  const group = new THREE.Group();
  const wire = new THREE.MeshStandardMaterial({ color: 0x9a9aa2, metalness: 0.9, roughness: 0.3 });

  // Shoulder bar as a shallow arc, plus the hook.
  const bar = new THREE.CatmullRomCurve3(BAR_POINTS.map((p) => new THREE.Vector3(...p)));
  group.add(new THREE.Mesh(new THREE.TubeGeometry(bar, 32, BAR_RADIUS, 8, false), wire));

  const hook = new THREE.TorusGeometry(0.035, 0.004, 8, 24, Math.PI * 1.4);
  const hookMesh = new THREE.Mesh(hook, wire);
  hookMesh.position.set(0, 0.07, 0);
  hookMesh.rotation.z = -Math.PI * 0.2;
  group.add(hookMesh);

  // A display arm out of the backdrop wall for the hook to hang on, so the hanger is not floating.
  const arm = new THREE.MeshStandardMaterial({ color: 0x2c2c31, metalness: 0.85, roughness: 0.35 });
  const armLength = ARM_FRONT - ARM_BACK;
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(ARM_RADIUS, ARM_RADIUS, armLength, 16),
    arm,
  );
  rod.rotation.x = Math.PI / 2;
  rod.position.set(0, ARM_HEIGHT, (ARM_FRONT + ARM_BACK) / 2);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(ARM_RADIUS * 1.6, 16, 8), arm);
  cap.position.set(0, ARM_HEIGHT, ARM_FRONT);
  // Its own group, pivoting on the hook's vertical axis, so it can turn with the studio.
  const armGroup = new THREE.Group();
  armGroup.add(rod, cap);
  group.add(armGroup);

  group.position.copy(center);
  group.traverse((o) => {
    o.castShadow = true;
  });
  return { group, arm: armGroup };
}
