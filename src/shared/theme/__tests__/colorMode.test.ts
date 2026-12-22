// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyResolvedColorModeToDocument,
  COLOR_MODE_STORAGE_KEY,
  getColorModePreference,
  isColorModePreference,
  resolveColorMode,
  setColorModePreference,
} from '../colorMode';
import { userShellExperienceSchema } from '../../api/contracts/appearance/shellExperience.schema';

afterEach(() => {
  setColorModePreference('light');
  localStorage.clear();
});

describe('color mode (#116 step 7)', () => {
  it('resolves auto from the system setting and keeps explicit modes', () => {
    expect(resolveColorMode('auto', true)).toBe('dark');
    expect(resolveColorMode('auto', false)).toBe('light');
    expect(resolveColorMode('dim', false)).toBe('dim');
    expect(resolveColorMode('dark', false)).toBe('dark');
    expect(resolveColorMode('light', true)).toBe('light');
  });

  it('paints dim and dark with data-color-mode and the HeroUI dark class; light clears both', () => {
    const root = document.documentElement;
    applyResolvedColorModeToDocument('dim');
    expect(root.getAttribute('data-color-mode')).toBe('dim');
    expect(root.classList.contains('dark')).toBe(true);
    applyResolvedColorModeToDocument('light');
    expect(root.hasAttribute('data-color-mode')).toBe(false);
    expect(root.classList.contains('dark')).toBe(false);
  });

  it('remembers the preference on this device under the first-paint key', () => {
    setColorModePreference('dark');
    expect(getColorModePreference()).toBe('dark');
    expect(localStorage.getItem(COLOR_MODE_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-color-mode')).toBe('dark');
  });

  it('accepts only the four modes, in the guard and in the saved shell experience', () => {
    expect(isColorModePreference('dim')).toBe(true);
    expect(isColorModePreference('sepia')).toBe(false);
    expect(userShellExperienceSchema.safeParse({ version: 1, colorMode: 'auto' }).success).toBe(true);
    expect(userShellExperienceSchema.safeParse({ version: 1, colorMode: 'sepia' }).success).toBe(false);
  });
});
