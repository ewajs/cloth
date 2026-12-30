import { garmentById } from './garments/garments';
import { log } from './log';
import type { AppState } from './state';

/** Pixel ratio photos are rendered at, whatever the adaptive resolution is running at. */
export const PHOTO_PIXEL_RATIO = 2;

/**
 * A descriptive file name for a photo or clip of the current setup, e.g.
 * `nightgown-maxi-satin-wine.png`, `nightgown-slip-cotton-gingham-sage.mp4`,
 * `tee-fitted-jersey-dots-sage.png` (the style only for garments that have styles) or, comparing
 * fabrics, `nightgown-slip-satin-vs-denim-ivory.png`.
 */
export function photoFileName(
  state: Pick<
    AppState,
    'garment' | 'style' | 'teeStyle' | 'fabric' | 'print' | 'color' | 'compare' | 'versusFabric'
  >,
  extension = 'png',
): string {
  const key = garmentById(state.garment).styleKey;
  const garment = key ? `${state.garment}-${state[key]}` : state.garment;
  const print = state.print === 'none' ? '' : `-${state.print}`;
  const compare =
    state.compare === 'engines' ? '-compare' : state.compare === 'sizes' ? '-sizes' : '';
  const color = state.color.replace('#', '');
  const versus = state.compare === 'fabrics' ? `-vs-${state.versusFabric}` : '';
  return `${garment}-${state.fabric}${versus}${print}-${color}${compare}.${extension}`;
}

/** Photo shape, width / height: a portrait 4:5, the usual product-photo crop. */
export const PHOTO_ASPECT = 4 / 5;

/** The centered region of a `width` × `height` frame with the photo's aspect, in pixels. */
export function photoCrop(
  width: number,
  height: number,
  aspect = PHOTO_ASPECT,
): { x: number; y: number; width: number; height: number } {
  const w = Math.min(width, Math.round(height * aspect));
  const h = Math.min(height, Math.round(w / aspect));
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), width: w, height: h };
}

/**
 * Snapshots the center of the canvas, where the garment stands, as a PNG of the given `aspect`
 * (`null` keeps the whole frame, e.g. for two garments side by side). Call it in the same task as
 * the render it should capture: the copy is taken synchronously, before the browser presents (and
 * may discard) the frame.
 */
export function canvasToPng(
  canvas: HTMLCanvasElement,
  aspect: number | null = PHOTO_ASPECT,
): Promise<Blob> {
  const crop =
    aspect === null
      ? { x: 0, y: 0, width: canvas.width, height: canvas.height }
      : photoCrop(canvas.width, canvas.height, aspect);
  const photo = document.createElement('canvas');
  photo.width = crop.width;
  photo.height = crop.height;
  const context = photo.getContext('2d');
  if (!context) return Promise.reject(new Error('no 2D canvas'));
  context.drawImage(canvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
  return new Promise((resolve, reject) => {
    photo.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty photo'))), 'image/png');
  });
}

/** Saves `blob` as a download named `name`. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The click starts the download synchronously; the URL is not needed after this task.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Copies `text` to the clipboard. The Clipboard API only exists on secure pages (https or
 * localhost); elsewhere this falls back to a hidden text field and the legacy copy command.
 */
export async function copyText(text: string): Promise<void> {
  if (window.isSecureContext && 'clipboard' in navigator) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch (err) {
      // A permissions policy or an unfocused document can refuse; the copy command may still work.
      log.debug('share', 'clipboard refused, trying the copy command', err);
    }
  }
  // Selecting the hidden field takes focus from the button; it goes back afterwards.
  const focused = deepActiveElement();
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  // Deprecated, but the only way to copy on a page served over plain http.
  const copied = document.execCommand('copy');
  field.remove();
  if (focused instanceof HTMLElement) focused.focus();
  if (!copied) throw new Error('copy command refused');
}

/** The focused element, looking inside shadow roots (the panel's buttons live in one). */
function deepActiveElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}
