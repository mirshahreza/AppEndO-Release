import { BUILTIN_CULTURE_PACK_IDS } from '../../shared/api/contracts/platform/cultures';
import irBundle from '../system-extensions/culture-packs/ir/bundle.ts';
import iqBundle from '../system-extensions/culture-packs/iq/bundle.ts';
import usBundle from '../system-extensions/culture-packs/us/bundle.ts';
import { mergeRepoProductCultureOverlays } from './cultureTranslationLayers';
import { getRepoProductCultureOverlays } from './repoProductCultureOverlays';

const REPO_BASE_PACKS: Record<string, Record<string, string>> = {
  us: usBundle,
  ir: irBundle,
  iq: iqBundle,
};

/**
 * Keys the repo defines per built-in bundle: repo base pack, then repo product overlays
 * (primary product, then the other vertical when it is built in). Admin overrides are not included.
 */
export function buildRepoDefinedCultureBundles(): Record<string, Record<string, string>> {
  const overlays = getRepoProductCultureOverlays();
  const next: Record<string, Record<string, string>> = {};
  for (const bundleId of BUILTIN_CULTURE_PACK_IDS) {
    next[bundleId] = mergeRepoProductCultureOverlays(bundleId, REPO_BASE_PACKS[bundleId] ?? {}, overlays);
  }
  return next;
}
