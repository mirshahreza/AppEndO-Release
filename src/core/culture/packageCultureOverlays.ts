import {
  mergeRepoProductCultureOverlays,
} from './cultureTranslationLayers';
import {
  ensureRepoProductCultureOverlaysLoaded,
  getRepoProductCultureOverlays,
} from './repoProductCultureOverlays';

/**
 * Product overlay merge (the primary product overlays, then the other vertical's when it is built in).
 * Kept as a lazily loaded chunk so login does not parse the overlays.
 */
export async function loadMergePackageCultureOverlay(): Promise<
  (bundleId: string, base: Record<string, string>) => Record<string, string>
> {
  await ensureRepoProductCultureOverlaysLoaded();
  return (bundleId, base) => mergeRepoProductCultureOverlays(bundleId, base, getRepoProductCultureOverlays());
}
