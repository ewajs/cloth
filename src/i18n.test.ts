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

  it('maps any Spanish to es-AR and any English to en, in browser order', () => {
    expect(preferredLocale(['es-ES', 'en'], null)).toBe('es-AR');
    expect(preferredLocale(['es'], null)).toBe('es-AR');
    expect(preferredLocale(['en-GB', 'es-AR'], null)).toBe('en');
    expect(preferredLocale(['fr-FR', 'es-AR'], null)).toBe('es-AR');
  });

  it('falls back to English', () => {
    expect(preferredLocale(['fr-FR', 'de'], null)).toBe('en');
    expect(preferredLocale([], null)).toBe('en');
  });
});
