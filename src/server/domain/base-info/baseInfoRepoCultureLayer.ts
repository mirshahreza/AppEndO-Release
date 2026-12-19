import { BASE_INFO_TITLE_TRANSLATION_PREFIX } from '../../../shared/lib/baseInfoCultureTranslations';

/** The repo bundle that holds the English (canonical) Base Info titles. */
export const BASE_INFO_REPO_ENGLISH_BUNDLE_ID = 'us';

/**
 * Base Info titles shipped in the repo culture packs and product overlays (`base_info.title.<id>`)
 * sit under the stored bundle, so existing databases get them without a migration and admin edits
 * still win. A stored value that only echoes the English title (older installs copied the canonical
 * title into every culture) does not hide the repo translation.
 */
export function layerRepoBaseInfoTitles(
  stored: Record<string, string>,
  repo: Record<string, string> | undefined,
  repoEnglish: Record<string, string> | undefined,
): Record<string, string> {
  const merged: Record<string, string> = { ...stored };
  if (!repo) {
    return merged;
  }
  for (const [key, value] of Object.entries(repo)) {
    if (!key.startsWith(BASE_INFO_TITLE_TRANSLATION_PREFIX) || !value?.trim()) {
      continue;
    }
    const current = merged[key]?.trim();
    const english = repoEnglish?.[key]?.trim();
    if (!current || current === key || (english && current === english && value.trim() !== english)) {
      merged[key] = value;
    }
  }
  return merged;
}
