import { photoCrop } from './share';

/**
 * A short looping video of the garment, for sharing: while it records, the camera turns once
 * around the stage at a steady speed, ending where it started so the clip loops seamlessly (the
 * studio turns with the camera, so the back gets the same backdrop as the front). Each rendered frame is copied, cropped like the photo, into a 2D
 * canvas whose stream a `MediaRecorder` encodes. MP4 where the browser can encode it (it plays
 * everywhere, social apps included), WebM otherwise.
 */

/** Clip length, seconds: one full turn of the camera. */
export const CLIP_SECONDS = 8;

/**
 * The camera's angle around the stage `t` seconds into the clip, relative to where it started: one
 * turn at a steady speed, so the last frame runs into the first without a bump.
 */
export function clipTurn(t: number): number {
  return (2 * Math.PI * t) / CLIP_SECONDS;
}

/**
 * How long a form in motion keeps its clip's pace before recording starts, seconds (see
 * `FormMotion.loop`): the cloth settles into the new rhythm, so the last frame meets the first.
 */
export const CLIP_LEAD_SECONDS = 1.5;

/** Frames per second of the video; renders in between are skipped by the stream. */
const CLIP_FPS = 30;
/** Height cap of the video, pixels (1080 × 1350 is the usual portrait for social posts). */
const CLIP_MAX_HEIGHT = 1350;
/** Encoder bitrate, bits per second: enough for fine prints and lace without blocking. */
const CLIP_BITRATE = 10_000_000;

/** Formats to try, best first. */
const MIME_TYPES = [
  'video/mp4;codecs=avc1.640028',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm',
];

/** Whether this browser can record a canvas in `type`. */
function canRecord(type: string): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype &&
    MediaRecorder.isTypeSupported(type)
  );
}

/** The first format this browser can record, or `null` when it can't record a canvas at all. */
export function clipMimeType(isSupported: (type: string) => boolean = canRecord): string | null {
  return MIME_TYPES.find(isSupported) ?? null;
}

/** The file extension for a recorded format. */
export function clipExtension(mimeType: string): 'mp4' | 'webm' {
  return mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
}

/** The video size for a `width` × `height` crop: at most `maxHeight` tall, even (encoders need it). */
export function clipSize(
  width: number,
  height: number,
  maxHeight = CLIP_MAX_HEIGHT,
): { width: number; height: number } {
  const scale = Math.min(1, maxHeight / height);
  const even = (n: number) => Math.max(2, 2 * Math.round((n * scale) / 2));
  return { width: even(width), height: even(height) };
}

/** Records frames copied from a canvas into a video. */
export class ClipRecorder {
  readonly #source: HTMLCanvasElement;
  readonly #aspect: number | null;
  readonly #frame: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  readonly #recorder: MediaRecorder;
  readonly #chunks: Blob[] = [];
  readonly #done: Promise<Blob>;

  /**
   * Starts recording. `aspect` is the crop's width / height around the center of the source
   * (`null` keeps the whole frame, e.g. for two garments side by side).
   */
  constructor(source: HTMLCanvasElement, aspect: number | null, mimeType: string) {
    this.#source = source;
    this.#aspect = aspect;
    const crop = this.#crop();
    const size = clipSize(crop.width, crop.height);
    this.#frame = document.createElement('canvas');
    this.#frame.width = size.width;
    this.#frame.height = size.height;
    const context = this.#frame.getContext('2d');
    if (!context) throw new Error('no 2D canvas');
    this.#context = context;
    this.capture();
    this.#recorder = new MediaRecorder(this.#frame.captureStream(CLIP_FPS), {
      mimeType,
      videoBitsPerSecond: CLIP_BITRATE,
    });
    this.#done = new Promise((resolve, reject) => {
      this.#recorder.addEventListener('dataavailable', (e) => this.#chunks.push(e.data));
      this.#recorder.addEventListener('stop', () =>
        resolve(new Blob(this.#chunks, { type: mimeType })),
      );
      this.#recorder.addEventListener('error', () => reject(new Error('the recorder failed')));
    });
    this.#recorder.start();
  }

  /**
   * Copies the frame just rendered. Call it in the same task as the render, like the photo: the
   * browser may discard a WebGPU canvas's contents once it presents them.
   */
  capture(): void {
    const crop = this.#crop();
    this.#context.drawImage(
      this.#source,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      this.#frame.width,
      this.#frame.height,
    );
  }

  /** Pauses recording (while the tab is hidden, frames stop coming). */
  pause(): void {
    if (this.#recorder.state === 'recording') this.#recorder.pause();
  }

  /** Picks up recording after `pause`. */
  resume(): void {
    if (this.#recorder.state === 'paused') this.#recorder.resume();
  }

  /** Stops recording; resolves with the video. */
  stop(): Promise<Blob> {
    if (this.#recorder.state !== 'inactive') this.#recorder.stop();
    return this.#done;
  }

  /** The source region to record (it follows a resize, scaled into the same video size). */
  #crop() {
    const { width, height } = this.#source;
    return this.#aspect === null
      ? { x: 0, y: 0, width, height }
      : photoCrop(width, height, this.#aspect);
  }
}
