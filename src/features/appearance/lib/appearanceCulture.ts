import { resolveCultureLabel } from '../../../core/culture/cultureShellKeys';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { THEME_TOKEN_CATEGORIES } from '../../../shared/theme/themeTokenCatalog';

function appearanceKey(suffix: string): string {
  return `appearance.${suffix}`;
}

export function appearanceLabel(
  t: TranslationFn | undefined,
  suffix: string,
  fallback: string,
): string {
  return resolveCultureLabel(t, appearanceKey(suffix), fallback);
}

/** Key suffix of one catalog token: `--app-accent-500` → `tokens.item.app-accent-500`. */
export function themeTokenKeySuffix(tokenKey: string): string {
  return `tokens.item.${tokenKey.replace(/^--/, '')}`;
}

/** The theme token catalog with labels and descriptions in the active culture. */
export function localizeThemeTokenCategories(t: TranslationFn | undefined): typeof THEME_TOKEN_CATEGORIES {
  return THEME_TOKEN_CATEGORIES.map((category) => ({
    ...category,
    label: appearanceLabel(t, `tokens.group.${category.id}.label`, category.label),
    description: appearanceLabel(t, `tokens.group.${category.id}.description`, category.description),
    tokens: category.tokens.map((token) => ({
      ...token,
      label: appearanceLabel(t, `${themeTokenKeySuffix(token.key)}.label`, token.label),
      description: appearanceLabel(t, `${themeTokenKeySuffix(token.key)}.description`, token.description),
    })),
  }));
}
