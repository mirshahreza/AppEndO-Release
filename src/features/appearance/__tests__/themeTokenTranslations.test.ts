import { describe, expect, it } from 'vitest';
import { PORTAL_THEME_CONTRAST_PAIRS } from '../../../shared/theme/portalTheme';
import { THEME_TOKEN_CATEGORIES } from '../../../shared/theme/themeTokenCatalog';
import * as iq from '../../../core/system-extensions/culture-packs/iq/bundle';
import * as ir from '../../../core/system-extensions/culture-packs/ir/bundle';
import * as us from '../../../core/system-extensions/culture-packs/us/bundle';
import { localizeThemeTokenCategories, themeTokenKeySuffix } from '../lib/appearanceCulture';

const bundleOf = (pack: object): Record<string, string> => (
  Object.values(pack).find((value) => value && typeof value === 'object' && 'appearance.tokens.intro' in value)
);

const english = new Map<string, string>([
  ...PORTAL_THEME_CONTRAST_PAIRS.map((pair) => [`appearance.portalTheme.contrast.pair.${pair.id}`, pair.label] as const),
  ...THEME_TOKEN_CATEGORIES.flatMap((category) => [
    [`appearance.tokens.group.${category.id}.label`, category.label] as const,
    [`appearance.tokens.group.${category.id}.description`, category.description] as const,
    ...category.tokens.flatMap((token) => [
      [`appearance.${themeTokenKeySuffix(token.key)}.label`, token.label] as const,
      [`appearance.${themeTokenKeySuffix(token.key)}.description`, token.description] as const,
    ]),
  ]),
]);

describe('theme token editor translations', () => {
  it('ships every token, group and contrast label in en, fa and ar', () => {
    const [enBundle, faBundle, arBundle] = [us, ir, iq].map(bundleOf);
    for (const [key, text] of english) {
      expect(enBundle[key], key).toBe(text);
      expect(faBundle[key], key).toMatch(/[\u0600-\u06ff]/);
      expect(arBundle[key], key).toMatch(/[\u0600-\u06ff]/);
    }
  });

  it('keeps the catalog text when no culture is active', () => {
    expect(localizeThemeTokenCategories(undefined)).toEqual(THEME_TOKEN_CATEGORIES);
  });
});
