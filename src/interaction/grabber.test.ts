import * as THREE from 'three/webgpu';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClothEngine } from '../engines/types';
import { ClothGrabber } from './grabber';

const SIZE = 100;

/** A canvas with what the grabber uses: events, its place on screen and pointer capture. */
function fakeCanvas(): HTMLCanvasElement {
  return Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: SIZE, height: SIZE }),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    hasPointerCapture: () => true,
  }) as unknown as HTMLCanvasElement;
}

/** `PointerEvent` doesn't exist in node: a plain event with the fields the grabber reads. */
function pointer(type: string, pointerType: string, buttons: number, x: number, y: number): Event {
  const fields = { pointerType, buttons, clientX: x, clientY: y, pointerId: 1, isPrimary: true };
  return Object.assign(new Event(type), fields);
}

describe('ClothGrabber', () => {
  const engine = {
    latestPositions: () => new Float32Array([0, 0, 0]),
    grab: vi.fn(),
    moveGrab: vi.fn(),
    release: vi.fn(),
  };
  let canvas: HTMLCanvasElement;
  let grabber: ClothGrabber;

  beforeEach(() => {
    vi.clearAllMocks();
    canvas = fakeCanvas();
    // One vertex at the origin, seen from 2 m away: it sits at the middle of the canvas.
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
    camera.position.set(0, 0, 2);
    camera.updateMatrixWorld();
    const target = { engine: engine as unknown as ClothEngine, cloth: { id: 0 }, offset: 0 };
    grabber = new ClothGrabber(canvas, camera, { enabled: true } as OrbitControls, () => [target]);
  });

  it.each([
    ['a mouse', 'mouse', 1],
    ['a mouse with the right button', 'mouse', 2],
    ['a finger', 'touch', 1],
    ['a pen', 'pen', 1],
    ['a pen with its side button', 'pen', 2],
  ])('follows a drag with %s', (_, pointerType, buttons) => {
    canvas.dispatchEvent(pointer('pointerdown', pointerType, buttons, 50, 50));
    expect(engine.grab).toHaveBeenCalledOnce();
    canvas.dispatchEvent(pointer('pointermove', pointerType, buttons, 60, 50));
    expect(engine.moveGrab).toHaveBeenCalledOnce();
    canvas.dispatchEvent(pointer('pointerup', pointerType, 0, 60, 50));
    expect(engine.release).toHaveBeenCalledOnce();
    expect(grabber.dragging).toBe(false);
  });

  it('ignores a move with nothing pressed, and keeps holding the cloth', () => {
    canvas.dispatchEvent(pointer('pointerdown', 'mouse', 1, 50, 50));
    canvas.dispatchEvent(pointer('pointermove', 'mouse', 0, 5, 95));
    expect(engine.moveGrab).not.toHaveBeenCalled();
    expect(engine.release).not.toHaveBeenCalled();
    expect(grabber.dragging).toBe(true);
    canvas.dispatchEvent(pointer('pointermove', 'mouse', 1, 60, 50));
    expect(engine.moveGrab).toHaveBeenCalledOnce();
  });
});
