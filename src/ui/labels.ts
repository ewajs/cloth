import { msg } from '@lit/localize';
import type { EngineInfo, FabricId } from '../engines/types';
import type { GarmentId } from '../garments/garments';
import type { ColorId } from '../fabrics';
import type { PrintId } from '../scene/print';
import type { StyleId, TeeStyleId } from '../garments/styles';
import type { DisplayId } from '../scene/displays';

/*
 * Every name the visitor reads for something defined as data elsewhere (displays, styles, fabrics,
 * colors, engine notes). The data modules keep only ids, so a name exists once, here, and each
 * call to `msg()` returns it in the current locale. Call these at render time, never at import.
 */

export function displayLabel(id: DisplayId): string {
  switch (id) {
    case 'hanger':
      return msg('Hanger');
    case 'form':
      return msg('Dress form');
    case 'legs':
      return msg('Legs form', { desc: 'Display: a mannequin of the lower body, for trousers' });
    case 'mannequin':
      return msg('Mannequin', {
        desc: 'Display: a whole-body mannequin, with a head, arms and legs',
      });
  }
}

export function garmentLabel(id: GarmentId): string {
  switch (id) {
    case 'nightgown':
      return msg('Nightgown');
    case 'tee':
      return msg('T-shirt', { desc: 'Kind of garment; in Argentina, remera' });
    case 'hoodie':
      return msg('Hoodie', {
        desc: 'Kind of garment: a sweatshirt with a hood; in Argentina, buzo con capucha',
      });
    case 'shirt':
      return msg('Shirt', { desc: 'Kind of garment: a button-up shirt; in Argentina, camisa' });
    case 'jeans':
      return msg('Jeans', { desc: 'Kind of garment: denim trousers; in Argentina, jean' });
    case 'skirt':
      return msg('Skirt', {
        desc: 'Kind of garment: a flared circle skirt; in Argentina, pollera',
      });
  }
}

export function styleLabel(id: StyleId): string {
  switch (id) {
    case 'slip':
      return msg('Slip', { desc: 'Nightgown style: a simple slip dress' });
    case 'long-v':
      return msg('Long V', { desc: 'Nightgown style: long, with a V neckline' });
    case 'babydoll':
      return msg('Babydoll', { desc: 'Nightgown style: short and flared' });
    case 'maxi':
      return msg('Maxi', { desc: 'Nightgown style: long and flowing, back longer than the front' });
    case 'chemise':
      return msg('Chemise', { desc: 'Nightgown style: short, with side slits' });
    case 'tank':
      return msg('Tank', { desc: 'Nightgown style: wide straps, like a tank top' });
  }
}

/** A tee style's name in the Style row. */
export function teeStyleLabel(id: TeeStyleId): string {
  switch (id) {
    case 'oversized':
      return msg('Oversized', {
        desc: 'T-shirt style: loose, with dropped shoulders; in Argentina, oversize',
      });
    case 'fitted':
      return msg('Fitted', {
        desc: 'T-shirt style: close to the body, set-in shoulders; in Argentina, entallada (remera)',
      });
  }
}

/** A nightgown in a style, as the panel's title names it ("Maxi nightgown"). */
export function nightgownName(id: StyleId): string {
  switch (id) {
    case 'slip':
      return msg('Slip nightgown', { desc: 'Title of the panel: the garment on show' });
    case 'long-v':
      return msg('Long V nightgown', {
        desc: 'Title of the panel: a long nightgown with a V neckline',
      });
    case 'babydoll':
      return msg('Babydoll nightgown', { desc: 'Title of the panel: a short, flared nightgown' });
    case 'maxi':
      return msg('Maxi nightgown', { desc: 'Title of the panel: a long, flowing nightgown' });
    case 'chemise':
      return msg('Chemise nightgown', {
        desc: 'Title of the panel: a short nightgown with side slits; in Argentina, camisola',
      });
    case 'tank':
      return msg('Tank nightgown', {
        desc: 'Title of the panel: a nightgown with wide straps; in Argentina, camisón musculosa',
      });
  }
}

/** The tee in a style, as the panel's title names it ("Fitted T-shirt"). */
export function teeStyleName(id: TeeStyleId): string {
  switch (id) {
    case 'oversized':
      return msg('Oversized T-shirt', { desc: 'In Argentina, remera oversize' });
    case 'fitted':
      return msg('Fitted T-shirt', { desc: 'In Argentina, remera entallada' });
  }
}

export function fabricLabel(id: FabricId): string {
  switch (id) {
    case 'satin':
      return msg('Satin');
    case 'trim':
      return msg('Lace trim', { desc: 'Fabric: satin with a band of lace at the hem' });
    case 'chiffon':
      return msg('Chiffon', { desc: 'Fabric: a light, sheer, see-through fabric' });
    case 'modal':
      return msg('Modal', { desc: 'The fabric (a soft viscose jersey)' });
    case 'cotton':
      return msg('Cotton');
    case 'lace':
      return msg('Lace');
    case 'velvet':
      return msg('Velvet', { desc: 'Fabric: a heavy fabric with a soft, short pile' });
    case 'jersey':
      return msg('Jersey', { desc: 'Fabric: the cotton knit tees are made of' });
    case 'fleece':
      return msg('Fleece', {
        desc: 'Fabric: the brushed knit hoodies are made of; in Argentina, frisa',
      });
    case 'denim':
      return msg('Denim', {
        desc: 'Fabric: the sturdy cotton twill jeans are made of; in Argentina, denim or jean',
      });
  }
}

export function printLabel(id: PrintId): string {
  switch (id) {
    case 'none':
      return msg('Plain', { desc: 'Print: no print, a solid color' });
    case 'dots':
      return msg('Dots', { desc: 'Print: small round polka dots' });
    case 'stripes':
      return msg('Stripes', { desc: 'Print: thin vertical stripes, as on pyjamas' });
    case 'gingham':
      return msg('Gingham', { desc: 'Print: a small two-tone woven check' });
    case 'floral':
      return msg('Floral', { desc: 'Print: small scattered flowers' });
    case 'leopard':
      return msg('Leopard', { desc: 'Print: leopard rosettes (an animal print)' });
  }
}

export function colorLabel(id: ColorId): string {
  switch (id) {
    case 'ivory':
      return msg('Ivory');
    case 'blush':
      return msg('Blush', { desc: 'Color: a pale pink' });
    case 'champagne':
      return msg('Champagne', { desc: 'Color: a pale golden beige' });
    case 'sage':
      return msg('Sage', { desc: 'Color: a grey green' });
    case 'dusty-blue':
      return msg('Dusty blue', { desc: 'Color: a muted grey blue' });
    case 'indigo':
      return msg('Indigo', { desc: 'Color: the deep blue of raw denim' });
    case 'wine':
      return msg('Wine', { desc: 'Color: a deep red, like red wine' });
    case 'midnight':
      return msg('Midnight', { desc: 'Color: a very dark blue-black' });
  }
}

/**
 * Whether this is a desktop Linux browser. Chrome there still keeps WebGPU behind flags (Chrome 158,
 * NVIDIA: no adapter without them), so "try a recent Chrome" is no help. Android and ChromeOS say
 * Linux too, or nothing at all, and ship WebGPU, so they don't count.
 */
export function isDesktopLinux(userAgent: string = navigator.userAgent): boolean {
  return /Linux/.test(userAgent) && !/Android|CrOS/.test(userAgent);
}

/** How to get a browser feature an engine requires, for this browser's platform. */
export function requirementHelp(
  requirement: NonNullable<EngineInfo['requires']>,
  linux: boolean = isDesktopLinux(),
): string {
  switch (requirement) {
    case 'webgpu':
      if (linux) {
        return msg(
          'Needs WebGPU, which Chrome on Linux keeps behind flags: open chrome://flags, turn on "Unsafe WebGPU Support" and "Vulkan", restart Chrome and reload. Or open this link on a Mac, Windows, Android or iPhone.',
        );
      }
      return msg(
        'Needs WebGPU. Try a recent Chrome or Edge on a computer, Chrome on Android, or Safari 26+ on iPhone, iPad or Mac. If you opened this link inside Instagram or another app, open it in your browser.',
      );
  }
}

/** What an engine is, in a few words for its card in the menu; null for an unknown engine. */
export function engineDescription(info: EngineInfo): string | null {
  switch (info.id) {
    case 'veil':
      return msg('Our own cloth solver (XPBD): folds, sways in the air, holds its layers apart.');
    case 'nedo':
      return msg('A learned solver: a neural network predicts how the fabric moves.');
    case 'jolt':
      return msg('A game physics engine on the processor: quick, and runs everywhere.');
    default:
      return null;
  }
}

/**
 * An engine's weights license in one line, or null if it has no pretrained weights. Only NeDO has
 * them; an engine added later shows its own (English) text until it gets a translation here.
 */
export function weightsNote(info: EngineInfo): string | null {
  if (!info.license.weights) return null;
  if (info.id === 'nedo') return msg('Pretrained weights for non-commercial research use only.');
  return `${info.license.weights}.`;
}

/**
 * The line an embed shows over its stage about the engine running in it (`running`, or `null`
 * while none is): the engine's name and its weights' license. Only an embed needs it (the demo
 * says it next to the engine switch, which an embed doesn't have), and only for an engine with
 * such a note, which is NeDO: `null` otherwise.
 */
export function embedNote(embed: boolean, running: EngineInfo | null): string | null {
  const note = embed && running ? weightsNote(running) : null;
  return note && running ? `${running.name} · ${note}` : null;
}

/** Why NeDO's weights are non-commercial, in one sentence for the credits. */
export function nedoWeightsReason(): string {
  return msg(
    "NeDO's code is Apache-2.0, but its authors ask that the released pretrained weights be used for non-commercial research only, because their training data is not cleared for commercial use.",
  );
}
