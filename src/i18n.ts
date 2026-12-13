import { configureLocalization } from '@lit/localize';
import { allLocales, sourceLocale, targetLocales } from './generated/locale-codes';

/** Every UI locale: `en` (the source strings) and `es-AR` (Buenos Aires Spanish, with voseo). */
export const LOCALES = allLocales;

/** A UI locale, one of {@link LOCALES}. */
export type Locale = (typeof LOCALES)[number];

/** localStorage key for the visitor's choice (kept on this device only). */
const STORAGE_KEY = 'cloth.locale';

/**
 * The locale to start in: the stored choice if valid, else Spanish (`es-AR`, the only Spanish
 * here) if any of the browser's languages is Spanish, wherever it is in the list, else English.
 * Spanish is the demo's first audience (the owner's decision), so an English-first browser that
 * also lists Spanish gets Spanish.
 */
export function preferredLocale(languages: readonly string[], stored: string | null): Locale {
  if (isLocale(stored)) return stored;
  const spanish = languages.some((language) => language.toLowerCase().split('-')[0] === 'es');
  return spanish ? 'es-AR' : sourceLocale;
}

function isLocale(value: string | null): value is Locale {
  return (LOCALES as readonly string[]).includes(value ?? '');
}

// Static imports per locale so Vite splits each one into its own chunk.
const loaders = {
  'es-AR': () => import('./generated/locales/es-AR'),
} satisfies Record<(typeof targetLocales)[number], unknown>;

const localization = configureLocalization({
  sourceLocale,
  targetLocales,
  loadLocale: (locale) => loaders[locale as keyof typeof loaders](),
});

/** The page-wide UI locale right now. */
export const getLocale = (): Locale => localization.getLocale() as Locale;

/**
 * Switches the page-wide UI locale and sets `<html lang>`. With `remember`, stores the choice.
 * Resolves when the translations are loaded and every localized element has re-rendered.
 */
export async function setLocale(locale: Locale, remember = false): Promise<void> {
  document.documentElement.lang = locale;
  if (remember) {
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Storage can be blocked (private mode, embedded browsers); the choice then lasts the visit.
    }
  }
  await localization.setLocale(locale);
}

/** Starts in the visitor's stored or browser language. */
export function initLocale(): Promise<void> {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // See setLocale.
  }
  return setLocale(preferredLocale(navigator.languages, stored));
}
