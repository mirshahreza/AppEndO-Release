import type { PortalTheme } from '../api/contracts/appearance/portalTheme.schema';
import { contrastRatioHex, DEFAULT_ACCENT_HEX, ensureContrastOnBackground } from './accentColorUtils';
import { ACCENT_MATRIX_SWATCHES } from './accentPalettes';
import { THEME_TOKEN_KEYS } from './themeTokenCatalog';
import { deriveThemeTokensFromBase, sanitizeThemeTokenMap, type ThemeTokenMap } from './themePresetUtils';

/** White label text on a filled button. */
const WHITE_TEXT = `#${'ff'.repeat(3)}`;

/** WCAG 2.2 AA for normal text (ui-design-system §11 R14). */
export const PORTAL_THEME_MIN_CONTRAST = 4.5;

/**
 * Text and fill pairs a portal theme must keep readable. Each side is a catalog token or a fixed
 * color; a pair fails the save below 4.5:1.
 */
export const PORTAL_THEME_CONTRAST_PAIRS: ReadonlyArray<{
  id: string;
  label: string;
  foreground: string;
  background: string;
}> = [
  { id: 'button', label: 'White text on the brand fill (buttons)', foreground: WHITE_TEXT, background: '--app-accent-600' },
  { id: 'ink-on-page', label: 'Brand ink on the page', foreground: '--app-accent-700', background: '--app-shell-bg' },
  { id: 'ink-on-tint', label: 'Brand ink on the brand tint (active row)', foreground: '--app-accent-700', background: '--app-accent-subtle' },
  { id: 'ink-on-active', label: 'Brand ink on the active item fill', foreground: '--app-accent-700', background: '--app-nav-item-active-bg' },
  { id: 'nav-group', label: 'Group header text on its fill', foreground: '--app-nav-group-header-text', background: '--app-nav-group-header-center' },
];

export type PortalThemeContrastResult = {
  id: string;
  label: string;
  foreground: string;
  background: string;
  ratio: number;
  ok: boolean;
};

const CATALOG_KEYS: ReadonlySet<string> = new Set(THEME_TOKEN_KEYS);
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Only catalog tokens, with values that pass the token sanitizer. */
export function sanitizePortalThemeTokens(tokens: ThemeTokenMap | undefined): ThemeTokenMap {
  const clean = sanitizeThemeTokenMap(tokens ?? {});
  return Object.fromEntries(Object.entries(clean).filter(([key]) => CATALOG_KEYS.has(key)));
}

const INK_KEYS = ['--app-accent-700', '--color-primary-700'] as const;
const INK_BACKGROUND_KEYS = ['--app-accent-subtle', '--app-nav-item-active-bg', '--app-shell-bg'] as const;

/**
 * The derived brand ink can land just under 4.5:1 on the light tints of a few palette accents
 * (cyan, light green). Darken it until it reads on every tint, unless the admin set the ink.
 */
const keepDerivedInkReadable = (tokens: ThemeTokenMap): ThemeTokenMap => {
  let ink = tokens[INK_KEYS[0]];
  if (!ink || !HEX.test(ink)) return tokens;
  for (const key of INK_BACKGROUND_KEYS) {
    const background = tokens[key];
    if (background && HEX.test(background)) {
      ink = ensureContrastOnBackground(ink, background, PORTAL_THEME_MIN_CONTRAST);
    }
  }
  return { ...tokens, [INK_KEYS[0]]: ink, [INK_KEYS[1]]: ink };
};

/** The full token map a portal theme paints: what its accent derives, then its overrides. */
export function resolvePortalThemeTokens(theme: Pick<PortalTheme, 'accentHex' | 'tokens'>): ThemeTokenMap {
  const overrides = sanitizePortalThemeTokens(theme.tokens);
  const derived = deriveThemeTokensFromBase(theme.accentHex, 'default');
  const base = INK_KEYS.some((key) => key in overrides) ? derived : keepDerivedInkReadable({ ...derived, ...overrides });
  return { ...base, ...overrides };
}

const colorOf = (tokens: ThemeTokenMap, side: string): string | null => {
  const value = side.startsWith('--') ? tokens[side] : side;
  return value && HEX.test(value.trim()) ? value.trim() : null;
};

/** Every contrast pair the resolved tokens can answer; a pair with a non-hex side is skipped. */
export function checkPortalThemeContrast(tokens: ThemeTokenMap): PortalThemeContrastResult[] {
  const results: PortalThemeContrastResult[] = [];
  for (const pair of PORTAL_THEME_CONTRAST_PAIRS) {
    const foreground = colorOf(tokens, pair.foreground);
    const background = colorOf(tokens, pair.background);
    if (!foreground || !background) continue;
    const ratio = Math.round(contrastRatioHex(foreground, background) * 100) / 100;
    results.push({ ...pair, foreground, background, ratio, ok: ratio >= PORTAL_THEME_MIN_CONTRAST });
  }
  return results;
}

/** Studio default accents come from the vetted palette (owner decision 7). */
export function isPaletteAccentHex(hex: string): boolean {
  const upper = hex.toUpperCase();
  return ACCENT_MATRIX_SWATCHES.some((swatch) => swatch.hex.toUpperCase() === upper);
}

/** A portal that has no theme yet wears the platform default. */
export const DEFAULT_PORTAL_THEME: Pick<PortalTheme, 'accentHex' | 'tokens'> = {
  accentHex: DEFAULT_ACCENT_HEX,
  tokens: {},
};
