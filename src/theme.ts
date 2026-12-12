/** What the visitor chose; `system` follows the operating system's light or dark setting. */
export type ThemePreference = 'light' | 'dark' | 'system';

/** The theme actually shown. */
export type Theme = 'light' | 'dark';

/** localStorage key for the visitor's choice (kept on this device only). */
const STORAGE_KEY = 'cloth.theme';

/** The theme to show for a preference, given whether the system prefers dark. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

/** Reads a stored preference, accepting only known values (anything else means `system`). */
export function parseThemePreference(stored: string | null): ThemePreference {
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

/**
 * Owns the light/dark theme: the stored preference, the system setting, and telling the page
 * (`<html data-theme>`, which the CSS tokens key off) and the 3D stage when the result changes.
 */
export class ThemeController {
  #preference: ThemePreference;
  #theme: Theme;
  readonly #media = window.matchMedia('(prefers-color-scheme: dark)');
  readonly #listeners: ((theme: Theme) => void)[] = [];

  constructor() {
    this.#preference = parseThemePreference(readStorage());
    this.#theme = resolveTheme(this.#preference, this.#media.matches);
    document.documentElement.dataset.theme = this.#theme;
    this.#media.addEventListener('change', () => this.#update());
  }

  get theme(): Theme {
    return this.#theme;
  }

  get preference(): ThemePreference {
    return this.#preference;
  }

  /** Calls `listener` whenever the shown theme changes (not immediately). */
  onChange(listener: (theme: Theme) => void): void {
    this.#listeners.push(listener);
  }

  /** Stores a new preference and applies it. */
  setPreference(preference: ThemePreference): void {
    this.#preference = preference;
    try {
      if (preference === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Storage can be blocked (private mode, embedded browsers); the choice then lasts the visit.
    }
    this.#update();
  }

  #update(): void {
    const theme = resolveTheme(this.#preference, this.#media.matches);
    if (theme === this.#theme) return;
    this.#theme = theme;
    document.documentElement.dataset.theme = theme;
    for (const listener of this.#listeners) listener(theme);
  }
}

function readStorage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
