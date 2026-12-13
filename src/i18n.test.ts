import { describe, expect, it } from 'vitest';
import { preferredLocale } from './i18n';

describe('preferredLocale', () => {
  it('uses a valid stored choice first', () => {
    expect(preferredLocale(['en-US'], 'es-AR')).toBe('es-AR');
    expect(preferredLocale(['es-ES'], 'en')).toBe('en');
  });

  it('ignores an unknown stored value', () => {
    expect(preferredLocale(['es-MX'], 'fr')).toBe('es-AR');
  });

  it('starts in Spanish if any browser language is Spanish, wherever it is listed', () => {
    expect(preferredLocale(['es-ES', 'en'], null)).toBe('es-AR');
    expect(preferredLocale(['es'], null)).toBe('es-AR');
    expect(preferredLocale(['en-US', 'es-AR'], null)).toBe('es-AR');
    expect(preferredLocale(['en-GB', 'fr', 'ES-mx'], null)).toBe('es-AR');
    expect(preferredLocale(['en-US', 'en'], null)).toBe('en');
  });

  it('falls back to English', () => {
    expect(preferredLocale(['fr-FR', 'de'], null)).toBe('en');
    expect(preferredLocale([], null)).toBe('en');
  });
});
