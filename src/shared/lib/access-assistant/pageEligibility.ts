import studioNav from '../../../config/platform-registry/navigation/studio.json';
import type { NavigationManifest } from '../../api/contracts/platform/navigation';
import { collectExcludedAccessAssistantPageKeys } from './excludedNavPageKeys';

/** Developer pages that open from a page toolbar instead of the Studio sidebar. */
const OFF_MENU_DEVELOPER_PAGE_KEYS = ['base-components', 'dev-reference'] as const;

const EXCLUDED_PAGE_KEYS = new Set<string>([
  ...collectExcludedAccessAssistantPageKeys(studioNav as NavigationManifest),
  ...OFF_MENU_DEVELOPER_PAGE_KEYS,
]);

export function isAccessAssistantPageEligible(pageKey: string): boolean {
  const key = pageKey.trim();
  return key.length > 0 && !EXCLUDED_PAGE_KEYS.has(key);
}

export function accessAssistantIneligibleReason(pageKey: string): string | undefined {
  if (!pageKey.trim()) {
    return 'No page context.';
  }
  if (!isAccessAssistantPageEligible(pageKey)) {
    return 'Not available on developer or extension admin pages.';
  }
  return undefined;
}
