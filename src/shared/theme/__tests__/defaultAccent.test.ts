import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCENT_HEX, contrastRatioHex } from '../accentColorUtils';
import { DEFAULT_APPEARANCE_SWATCH_ID, getAccentMatrixSwatch } from '../accentPalettes';
import { LOGIN_ACCENT_THEME } from '../accentThemePreference';
import { DEFAULT_PWA_SETTINGS } from '../../api/contracts/settings/pwa';

const repoRoot = path.resolve(__dirname, '../../../..');

describe('one default teal (#116 step 5c)', () => {
  it('is the palette default swatch and reads on white at AA', () => {
    expect(getAccentMatrixSwatch(DEFAULT_APPEARANCE_SWATCH_ID)?.hex).toBe(DEFAULT_ACCENT_HEX);
    expect(contrastRatioHex(DEFAULT_ACCENT_HEX, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('is what login, the PWA splash and the first paint use', () => {
    expect(LOGIN_ACCENT_THEME.hex).toBe(DEFAULT_ACCENT_HEX);
    expect(DEFAULT_PWA_SETTINGS.themeColor.toLowerCase()).toBe(DEFAULT_ACCENT_HEX.toLowerCase());
    const indexHtml = readFileSync(path.join(repoRoot, 'index.html'), 'utf8').toLowerCase();
    expect(indexHtml).toContain(`<meta name="theme-color" content="${DEFAULT_ACCENT_HEX.toLowerCase()}" />`);
    expect(indexHtml).toContain(`--app-accent-500: ${DEFAULT_ACCENT_HEX.toLowerCase()};`);
    expect(readFileSync(path.join(repoRoot, 'src/index.css'), 'utf8').toLowerCase())
      .toContain(`--app-accent-500: ${DEFAULT_ACCENT_HEX.toLowerCase()};`);
  });
});
