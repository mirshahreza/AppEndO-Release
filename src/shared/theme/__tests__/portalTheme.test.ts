import { describe, expect, it } from 'vitest';
import { ACCENT_MATRIX_SWATCHES } from '../accentPalettes';
import {
  checkPortalThemeContrast,
  isPaletteAccentHex,
  resolvePortalThemeTokens,
  sanitizePortalThemeTokens,
} from '../portalTheme';

describe('portal theme (#116 step 5c-2)', () => {
  it('keeps only catalog tokens as overrides', () => {
    expect(sanitizePortalThemeTokens({
      '--app-shell-bg': '#f7f7f5',
      '--not-a-catalog-token': '#000000',
    })).toEqual({ '--app-shell-bg': '#f7f7f5' });
  });

  it('derives every color from the accent, then applies overrides', () => {
    const tokens = resolvePortalThemeTokens({ accentHex: '#038387', tokens: { '--app-shell-bg': '#f7f7f5' } });
    expect(tokens['--app-shell-bg']).toBe('#f7f7f5');
    expect(tokens['--app-accent-600']).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('passes AA for every palette accent left as derived', () => {
    for (const swatch of ACCENT_MATRIX_SWATCHES) {
      const results = checkPortalThemeContrast(resolvePortalThemeTokens({ accentHex: swatch.hex, tokens: {} }));
      expect(results.length, swatch.id).toBeGreaterThan(0);
      expect(results.filter((pair) => !pair.ok).map((pair) => `${swatch.id}:${pair.id}`)).toEqual([]);
    }
  });

  it('fails a pair whose override makes text unreadable', () => {
    const tokens = resolvePortalThemeTokens({
      accentHex: '#038387',
      tokens: { '--app-accent-600': '#9fe0e0' },
    });
    const button = checkPortalThemeContrast(tokens).find((pair) => pair.id === 'button');
    expect(button?.ok).toBe(false);
    expect(button?.ratio).toBeLessThan(4.5);
  });

  it('accepts only palette swatches as the Studio default accent', () => {
    expect(isPaletteAccentHex(ACCENT_MATRIX_SWATCHES[0].hex.toLowerCase())).toBe(true);
    expect(isPaletteAccentHex('#123456')).toBe(false);
  });
});
