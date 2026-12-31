import * as THREE from 'three/webgpu';
import {
  color as colorNode,
  float,
  materialSheen,
  mix,
  normalView,
  positionViewDirection,
  smoothstep,
  uniform,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { fabricById } from '../fabrics';
import { log } from '../log';
import type { ColliderSpec, FabricId } from '../engines/types';
import type { GarmentMesh, PantsDetails, Placket } from '../garments/slip';
import { ClothMaterial, threadGloss, threadShare } from './clothMaterial';
import { createDissolve, type Dissolve } from './dissolve';
import { fitColor } from './fitMap';
import { laceOpacity } from './lace';
import { printColor, printMask, type PrintId } from './print';
import { jeansShade, twillShade } from './denim';
import { placketShade } from './placket';
import { ribShade } from './rib';
import { makeSheer, passesOf, undoSheer } from './sheer';
import { acrossThreads, closeUp, gauzeCover } from './weave';

/**
 * The render mesh for a garment. It shares vertices with the simulation mesh one to one, so engines
 * can write positions straight into it. Both sides are drawn because the tube is a single layer.
 *
 * `rest` (each vertex's rest position) and `around` (its place around the garment, see
 * `GarmentMesh.around`) keep patterns such as lace glued to the fabric while engines move
 * `position`; the uvs are not used for that because the welded tube's uvs jump at the back.
 */
export function createGarmentMesh(
  garment: GarmentMesh,
  fabric: FabricId,
  color: string,
  print: PrintId = 'none',
  fitTo: readonly ColliderSpec[] | null = null,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(garment.positions.slice(), 3));
  geometry.setAttribute('rest', new THREE.BufferAttribute(garment.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(garment.uvs, 2));
  geometry.setAttribute('around', new THREE.BufferAttribute(garment.around, 2));
  geometry.setAttribute('fromHem', new THREE.BufferAttribute(garment.fromHem, 1));
  geometry.setAttribute('upTurns', new THREE.BufferAttribute(garment.upTurns, 1));
  geometry.setAttribute('turnScale', new THREE.BufferAttribute(garment.turnScale, 1));
  if (garment.cut) geometry.setAttribute('cut', new THREE.BufferAttribute(garment.cut, 2));
  geometry.setIndex(new THREE.BufferAttribute(garment.triangles, 1));
  geometry.computeVertexNormals();

  const material = new ClothMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.dissolve = createDissolve();
  const colors: PrintColors = { base: uniform(new THREE.Color()), dot: uniform(new THREE.Color()) };
  mesh.userData.print = colors;
  mesh.userData.ribHeight = garment.ribHeight;
  mesh.userData.placket = garment.placket;
  mesh.userData.pants = garment.pants;
  applyLook(mesh, fabric, color, print, fitTo);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Gives the garment a fabric's look, a color and a print, or with `fitTo` (the colliders of the
 * body it is on) the fit map in place of color and print (see `fitColor`). Rebuilds the shader only
 * when the pattern (lace, trim, sheer), the print or the fit map changes; a new color only updates
 * uniforms.
 */
export function applyLook(
  mesh: THREE.Mesh,
  fabric: FabricId,
  color: string,
  print: PrintId = 'none',
  fitTo: readonly ColliderSpec[] | null = null,
): void {
  const look = fabricById(fabric);
  // Prints and threads run on the flat cut of a garment that has one (the skirt).
  const flatCut = mesh.geometry.hasAttribute('cut');
  const material = mesh.material as ClothMaterial;
  material.color.set(color);
  material.roughness = look.roughness;
  material.anisotropy = look.shine?.stretch ?? 0;
  material.sheen = look.sheen;
  material.sheenRoughness = look.sheenRoughness;
  material.sheenColor.set(color).lerp(new THREE.Color(0xffffff), look.sheenTint ?? 0.5);
  // Lace all over, a lace trim at the hem, sheer, or none: rebuild the opacity only when that
  // changes.
  const pattern =
    look.lace === true
      ? 'lace'
      : look.trim !== undefined
        ? 'trim'
        : look.sheer !== undefined
          ? 'sheer'
          : 'none';
  if (pattern !== material.userData.pattern) {
    const { mask } = dissolveOf(mesh);
    material.userData.pattern = pattern;
    const fabricOpacity =
      pattern === 'sheer'
        ? sheerOpacity(look.sheer ?? 1)
            .mul(look.weave ? gauzeCover(look.weave, flatCut) : 1)
            .min(1)
        : pattern === 'none'
          ? null
          : laceOpacity(look.trim);
    const opacity = fabricOpacity ? fabricOpacity.mul(mask) : mask;
    // What is cut away entirely, depth and all: lace holes and scallops, dissolve cells. An opaque
    // fabric only has the dissolve's cells to cut.
    const cut = fabricOpacity ? CUT_SEE_THROUGH : CUT_OPAQUE;
    if (pattern === 'sheer') makeSheer(mesh, opacity, cut);
    else {
      undoSheer(mesh);
      // Lace is blended; three draws a double-sided transparent mesh back faces first, so the far
      // side of the garment shows through the near side.
      material.transparent = fabricOpacity !== null;
      material.opacityNode = opacity;
      material.alphaTest = cut;
    }
    // The shadow pass builds its own material and ignores opacityNode and alphaTest, so what is cut
    // away would still cast a solid shadow (lace as solid cloth, a garment mid-dissolve whole).
    material.maskShadowNode = opacity.greaterThan(cut);
    material.needsUpdate = true;
  }
  // A print colors the fabric through uniforms, so a new color never rebuilds the shader.
  const colors = mesh.userData.print as PrintColors;
  colors.base.value.set(color);
  colors.dot.value.copy(printColor(color));
  // The fit map's colors must match its legend, so velvet's pile shading stays off while it shows.
  const pile = look.pile === true && fitTo === null;
  const twill = look.twill === true && fitTo === null;
  // Nor may the threads' own shine, which darkens the color they scatter.
  const shine = fitTo === null ? look.shine : undefined;
  // What the fabric shows up close; not on the fit map.
  const weave = fitTo === null ? look.weave : undefined;
  if (
    print !== material.userData.print ||
    fitTo !== material.userData.fitTo ||
    pile !== material.userData.pile ||
    twill !== material.userData.twill ||
    look.shine !== material.userData.shine ||
    look.sheen > 0 !== (material.sheenNode !== null) ||
    weave !== material.userData.weave ||
    look.hem !== material.userData.hem ||
    look.trim !== material.userData.trim
  ) {
    material.userData.print = print;
    material.userData.fitTo = fitTo;
    material.userData.pile = pile;
    material.userData.twill = twill;
    material.userData.shine = look.shine;
    material.userData.weave = weave;
    material.userData.hem = look.hem;
    material.userData.trim = look.trim;
    const base = fitTo
      ? fitColor(fitTo)
      : print === 'none'
        ? null
        : mix(colors.base, colors.dot, printMask(print, flatCut));
    const piled = pile ? pileShade(base ?? colors.base) : base;
    // Denim's twill and slubs, not on the fit map.
    const shaded = twill ? twillShade(piled ?? colors.base) : piled;
    // Rib bands (a hoodie's waistband and cuffs), not on the fit map.
    const ribHeight = mesh.userData.ribHeight as number | undefined;
    const ribbed =
      ribHeight !== undefined && fitTo === null
        ? (shaded ?? colors.base).mul(ribShade(ribHeight))
        : shaded;
    // A shirt's placket and buttons, not on the fit map either.
    const placket = mesh.userData.placket as Placket | undefined;
    const buttoned =
      placket !== undefined && fitTo === null
        ? placketShade(placket, ribbed ?? colors.base)
        : ribbed;
    // A pair of jeans' topstitching, pockets, button and rivets.
    const pants = mesh.userData.pants as PantsDetails | undefined;
    const sewn =
      pants !== undefined && fitTo === null ? jeansShade(pants, buttoned ?? colors.base) : buttoned;
    // Jeans draw their own seams (above); a rib band has a seam along its top instead of a hem.
    const sewing = pants
      ? null
      : { hem: ribHeight === undefined ? look.hem : undefined, ribHeight };
    const detail = weave ? closeUp(weave, { sewing, solidAbove: look.trim, flatCut }) : null;
    // No sheen, no node: with one, three computes the sheen of every light even at 0.
    material.sheenNode = look.sheen > 0 ? sheenOffTheEdge() : null;
    const dye = sewn ?? colors.base;
    material.metalnessNode = shine ? threadShare(shine.share, dye) : null;
    material.specularColorNode = shine ? threadGloss(shine.gloss, dye) : null;
    material.acrossThreadsNode = look.shine ? acrossThreads(flatCut) : null;
    material.colorNode = detail ? detail.shade(dye) : sewn;
    material.normalNode = detail ? detail.normal : null;
    material.needsUpdate = true;
  }
}

/** Opacity below which a see-through fabric is cut away (lace holes, scallops). */
const CUT_SEE_THROUGH = 0.02;
/** Opacity below which an opaque fabric is cut away (only the dissolve goes below 1). */
const CUT_OPAQUE = 0.5;

/** The fabric and print colors a printed garment's shader reads. */
interface PrintColors {
  readonly base: THREE.UniformNode<'color'>;
  readonly dot: THREE.UniformNode<'color'>;
}

/** Opacity rising from `faceOn` seen straight on toward fully opaque at grazing angles. */
function sheerOpacity(faceOn: number) {
  // abs(): both sides are drawn, and the back face's normal points away from the eye.
  const facing = normalView.dot(positionViewDirection).abs();
  const grazing = float(1).sub(facing);
  return mix(float(faceOn), float(1), grazing.pow(1.5));
}

/** How squarely the cloth faces the eye (N·V) where its sheen is whole; it eases to none at 0. */
const SHEEN_FULL_FACING = 0.4;

/**
 * The fabric's sheen, easing out where the cloth turns edge-on to the eye. The normal is smoothed
 * between vertices, so along a fold's crest it can point away from the eye while the triangle still
 * faces it. three's sheen is brightest right there, and the key light drew a thin pale line along
 * every sharp fold of satin.
 */
function sheenOffTheEdge() {
  // Not abs(): here a normal pointing away from the eye is the case to leave dark (three already
  // turns the back face's normal around).
  const facing = normalView.dot(positionViewDirection);
  return materialSheen.mul(smoothstep(0, SHEEN_FULL_FACING, facing));
}

/** How much darker velvet's face is seen straight on. */
const PILE_FACE_DARKEN = 0.35;
/** How far velvet's color goes toward white at grazing angles. */
const PILE_RIM_LIGHTEN = 0.55;
/** How quickly the glow rises toward grazing angles (higher keeps it nearer the silhouette). */
const PILE_RIM_POWER = 1.6;

/**
 * Velvet's look: seen straight on the eye looks into the pile and its shadows, so the color is
 * deeper; toward grazing angles it runs along the fibers, which catch the light, so the color
 * glows lighter. Folds and the silhouette light up and the flat front goes rich and dark, the way
 * velvet reads in a photo. three's sheen alone gave a flat, matte look.
 */
function pileShade(base: Node<'vec3'> | Node<'color'>) {
  // abs(): both sides are drawn, and the back face's normal points away from the eye.
  const facing = normalView.dot(positionViewDirection).abs();
  const rim = float(1).sub(facing).pow(PILE_RIM_POWER);
  return mix(base.mul(1 - PILE_FACE_DARKEN), mix(base, colorNode(0xffffff), PILE_RIM_LIGHTEN), rim);
}

function dissolveOf(mesh: THREE.Mesh): Dissolve {
  return mesh.userData.dissolve as Dissolve;
}

/** How much of the garment shows now. */
export function garmentFade(mesh: THREE.Mesh): number {
  return dissolveOf(mesh).fade.value;
}

/** How much of the garment shows: 0 dissolved, 1 whole (see `createDissolve`). */
export function setGarmentFade(mesh: THREE.Mesh, fade: number): void {
  dissolveOf(mesh).fade.value = fade;
}

/**
 * Takes a garment mesh off the scene and frees its geometry and material. Never throws: after the
 * GPU device is lost, three's renderer can hold half-made buffers whose dispose listener throws
 * ("Invalid unregisterToken"), and that must neither keep the material from being freed nor hide
 * the error that lost the device.
 */
export function disposeMesh(mesh: THREE.Mesh): void {
  mesh.removeFromParent();
  const materials = [mesh, ...passesOf(mesh)].map((m) => m.material as THREE.Material);
  for (const resource of [mesh.geometry, ...materials]) {
    try {
      resource.dispose();
    } catch (err) {
      log.debug('render', 'dispose failed (lost GPU device?)', err);
    }
  }
}
