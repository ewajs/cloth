import * as THREE from 'three/webgpu';
import type { ColliderSpec, Vec3 } from '../engines/types';
import type { Body } from '../garments/body';
import type { FormKind, GarmentId } from '../garments/garments';
import { buildPants, DEFAULT_JEANS, gradePants } from '../garments/pants';
import { buildSlip, type GarmentMesh, type SlipParams } from '../garments/slip';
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
  dressForm,
  formArms,
  FORM_ANCHOR,
  legsForm,
  LEGS_BASE_TOP,
  pantsFrame,
  topFrame,
} from './dressForm';

/** What a garment is shown on: the hanger, the dress form (with or without arms), the legs form. */
export type DisplayId = 'hanger' | 'form' | 'legs';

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
  /** Point the camera orbits around. */
  readonly focus: Vec3;
  /** How far the camera starts from the focus, meters: enough to see the longest style whole. */
  readonly distance: number;
  /**
   * Builds `garment` to fit this display; `style` is the silhouette, for nightgowns. Tops are only
   * built on the form with arms (see `GarmentKind.displays` and `form`).
   */
  buildGarment(garment: GarmentId, style: SlipParams): GarmentMesh;
}

/** Hanger bar center, and how high strap apexes rest above it (bar radius 5 mm, slightly arched). */
const HANG_POINT: Vec3 = [0, 1.75, 0];
const STRAP_REST_HEIGHT = 0.006;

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
 * Grades a top to a size: around the body it grows with `girth`, the neckline and the sleeves with
 * the shoulders, and its length stays the same.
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
  };
}

/** Each top's pattern, before grading. */
const TOPS: Record<Exclude<GarmentId, 'nightgown' | 'jeans'>, TopParams> = {
  tee: DEFAULT_TEE,
  hoodie: DEFAULT_HOODIE,
  shirt: DEFAULT_SHIRT,
};

/**
 * The hanger and a form, with the form and every garment graded by `girth` (see `SIZES`). With a
 * `body` (the try-on), the form takes its shape instead, and the garments keep `girth`. `form` is
 * which form (see `FormKind`): the dress form, with its A-pose arms for tops (see `formArms`), as
 * nightgowns go on the armless one, or the legs form for jeans (`legsForm`).
 */
export function createDisplays(
  girth = 1,
  body?: Body,
  form: FormKind = 'torso',
): readonly Display[] {
  return [
    hangerDisplay(girth),
    form === 'legs' ? legsDisplay(girth, body) : formDisplay(girth, body, form === 'arms'),
  ];
}

/** The legs form, for jeans. */
function legsDisplay(girth: number, body?: Body): Display {
  const form = legsForm(girth, body);
  const base: ColliderSpec = { type: 'plane', normal: [0, 1, 0], offset: LEGS_BASE_TOP };
  return {
    id: 'legs',
    object: createLegsForm(form, girth, body),
    colliders: [...form, base],
    focus: LEGS_FOCUS,
    distance: LEGS_DISTANCE,
    buildGarment: (garment) => {
      if (garment !== 'jeans') throw new Error(`${garment} is not shown on the legs form`);
      return buildPants(pantsFrame(girth, body), gradePants(DEFAULT_JEANS, girth));
    },
  };
}

/** The hanger, for nightgowns. */
function hangerDisplay(girth: number): Display {
  const hanger = createHanger(new THREE.Vector3(...HANG_POINT));
  const hangerAnchor: Vec3 = [HANG_POINT[0], HANG_POINT[1] + STRAP_REST_HEIGHT, HANG_POINT[2]];
  return {
    id: 'hanger',
    object: hanger.group,
    turning: hanger.arm,
    colliders: [],
    focus: [0, 1.2, 0],
    distance: 3.1,
    buildGarment: (garment, style) => {
      if (garment !== 'nightgown') throw new Error(`${garment} is not shown on the hanger`);
      return buildSlip(hangerAnchor, gradeStyle(style, girth));
    },
  };
}

/** The dress form, with its A-pose arms for tops (`arms`). */
function formDisplay(girth: number, body: Body | undefined, arms: boolean): Display {
  const form = dressForm(girth, body);
  const formArmList = arms ? formArms(girth, body) : [];
  return {
    id: 'form',
    object: createDressForm(form, formArmList),
    colliders: [...form, ...formArmList.flatMap(armColliders)],
    // Lower and farther than the hanger: long styles reach almost to the floor here. With arms
    // (for tops) it frames the upper body, a little closer, the wrists still in on a phone.
    focus: arms ? ARMS_FOCUS : [0, 0.98, 0],
    distance: arms ? ARMS_DISTANCE : 3.5,
    // Rounder around the body than on the hanger, so the tube clears the bust and hips.
    buildGarment: (garment, style) => {
      if (garment === 'jeans') throw new Error('jeans are shown on the legs form');
      return garment !== 'nightgown'
        ? buildTop(topFrame(girth, body), gradeTop(TOPS[garment], girth))
        : buildSlip(
            FORM_ANCHOR,
            gradeStyle(
              {
                ...style,
                topHalfWidth: FORM_TOP_HALF_WIDTH,
                topHalfDepth: FORM_TOP_HALF_DEPTH,
                hemHalfDepth: style.hemHalfDepth + 0.1,
              },
              girth,
            ),
          );
    },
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
  const halfWidth = 0.22;
  const bar = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-halfWidth, -0.05, 0),
    new THREE.Vector3(0, 0.02, 0),
    new THREE.Vector3(halfWidth, -0.05, 0),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(bar, 32, 0.005, 8, false), wire));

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
