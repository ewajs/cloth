import * as THREE from 'three/webgpu';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ClothEngine, ClothHandle, Vec3 } from '../engines/types';
import { pickVertex } from './pick';

/** How close (meters) the pointer ray must pass to a vertex to grab it, with a mouse or pen. */
const PICK_RADIUS = 0.03;
/** The same for a finger, which covers more and is less precise than a mouse pointer. */
const TOUCH_PICK_RADIUS = 0.05;

/** A world-space point in the target's engine space. */
function toLocal(point: THREE.Vector3, target: GrabTarget): Vec3 {
  return [point.x - target.offset, point.y, point.z];
}

export interface GrabTarget {
  readonly engine: ClothEngine;
  readonly cloth: ClothHandle;
  /** How far the cloth's stage is shifted along +x: engine space is world space minus this. */
  readonly offset: number;
}

/**
 * Drag the cloth with the mouse or a finger. A press on the cloth grabs the nearest vertex and moves
 * it in the plane facing the camera; a press anywhere else falls through to the orbit controls
 * (one finger orbits, two fingers zoom and pan). A second finger during a grab drops the cloth, so
 * a pinch that happened to start on it does not get stuck pulling.
 */
export class ClothGrabber {
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane();
  private readonly hit = new THREE.Vector3();
  private active: { target: GrabTarget; pointerId: number } | null = null;

  /**
   * `current` lists the cloths on stage (two when comparing engines); the nearest hit is grabbed.
   * Orbiting is off while the cloth is held; on release it goes back to `orbitAllowed()` (false
   * while something else owns the camera, such as a clip recording).
   */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly controls: OrbitControls,
    private readonly current: () => readonly GrabTarget[],
    private readonly orbitAllowed: () => boolean = () => true,
  ) {
    // Capture phase so we decide before OrbitControls' own pointerdown listener runs.
    canvas.addEventListener('pointerdown', this.onDown, { capture: true });
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (this.active && e.pointerId !== this.active.pointerId) {
      this.cancel();
      return;
    }
    if (this.active || !e.isPrimary) return;

    this.setRay(e);
    const { origin, direction } = this.raycaster.ray;
    const radius = e.pointerType === 'touch' ? TOUCH_PICK_RADIUS : PICK_RADIUS;
    let best: { target: GrabTarget; vertex: number; depth: number } | null = null;
    for (const target of this.current()) {
      const positions = target.engine.latestPositions(target.cloth);
      if (!positions) continue;
      const local = [origin.x - target.offset, origin.y, origin.z] as const;
      const pick = pickVertex(positions, local, direction.toArray(), radius);
      if (pick && (!best || pick.depth < best.depth)) best = { target, ...pick };
    }
    if (!best) return;

    this.controls.enabled = false;
    e.stopImmediatePropagation();
    this.canvas.setPointerCapture(e.pointerId);
    const grabPoint = this.raycaster.ray.at(best.depth, new THREE.Vector3());
    this.dragPlane.setFromNormalAndCoplanarPoint(
      this.camera.getWorldDirection(new THREE.Vector3()).negate(),
      grabPoint,
    );
    best.target.engine.grab(best.target.cloth, best.vertex, toLocal(grabPoint, best.target));
    this.active = { target: best.target, pointerId: e.pointerId };
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    // A drag always has something pressed: a mouse button, or a finger or pen touching (which count
    // as one). A move with nothing pressed isn't part of it: in browser tests, the computer's real
    // cursor sends one mid-drag, from wherever it is, and it would yank the cloth there.
    if (e.buttons === 0) return;
    this.setRay(e);
    if (this.raycaster.ray.intersectPlane(this.dragPlane, this.hit)) {
      this.active.target.engine.moveGrab(toLocal(this.hit, this.active.target));
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (!this.active || e.pointerId !== this.active.pointerId) return;
    this.cancel();
  };

  /** Whether the cloth is being held. */
  get dragging(): boolean {
    return this.active !== null;
  }

  /** Drops the current grab, e.g. before switching engines. */
  cancel(): void {
    if (!this.active) return;
    this.active.target.engine.release();
    if (this.canvas.hasPointerCapture(this.active.pointerId)) {
      this.canvas.releasePointerCapture(this.active.pointerId);
    }
    this.active = null;
    this.controls.enabled = this.orbitAllowed();
  }

  private setRay(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
  }
}
