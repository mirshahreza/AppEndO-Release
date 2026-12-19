/**
 * Single definition of the culture translation merge order, shared by the server and the client:
 *
 *   1. repo base pack          (culture-packs/{us,ir,iq}/bundle.ts, plus stored keys the repo does not define)
 *   2. repo product overlays   (culture-packs/overlays/<package>.<bundle>.json: the primary product, then the other vertical)
 *   3. admin overrides         (cultureOverrides, stored separately, always last)
 *
 * Admin overrides are applied by `mergeTranslationBundle` in CultureTranslationOverrides.ts after
 * the product overlays, so they always win.
 */

export type CultureTranslationLayer = Readonly<Record<string, string>>;

/** Later layers win. Missing layers are skipped. Always returns a new object. */
export function mergeCultureTranslationLayers(
  ...layers: Array<CultureTranslationLayer | null | undefined>
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const layer of layers) {
    if (!layer) continue;
    Object.assign(merged, layer);
  }
  return merged;
}

export type RepoProductCultureOverlays = {
  /** The primary product package's overlay. */
  primary: Partial<Record<string, CultureTranslationLayer>>;
  /** The other vertical's overlay. Empty where that package is not built in. */
  vertical: Partial<Record<string, CultureTranslationLayer>>;
};

/** Repo product overlays for one bundle, in merge order (primary product, then the other vertical). */
export function listRepoProductCultureOverlayLayers(
  bundleId: string,
  overlays: RepoProductCultureOverlays,
): CultureTranslationLayer[] {
  const normalized = bundleId.trim();
  const layers: CultureTranslationLayer[] = [];
  const primary = overlays.primary[normalized];
  if (primary) layers.push(primary);
  const vertical = overlays.vertical[normalized];
  if (vertical) layers.push(vertical);
  return layers;
}

/** Base (repo pack and stored keys) with the repo product overlays on top. Admin overrides come later. */
export function mergeRepoProductCultureOverlays(
  bundleId: string,
  base: Record<string, string>,
  overlays: RepoProductCultureOverlays,
): Record<string, string> {
  return mergeCultureTranslationLayers(base, ...listRepoProductCultureOverlayLayers(bundleId, overlays));
}

/**
 * Stored bundles synced from the repo: for each bundle the repo defines, repo-defined keys
 * (base pack, then product overlays) replace the stored value; stored keys the repo does not
 * define are kept. Bundles the repo does not define are kept as they are.
 */
export function syncStoredCultureBundlesFromRepo(
  stored: Record<string, Record<string, string>>,
  repoDefined: Record<string, Record<string, string>>,
): Record<string, Record<string, string>> {
  const next: Record<string, Record<string, string>> = {};
  for (const [bundleId, bundle] of Object.entries(stored)) {
    next[bundleId] = { ...bundle };
  }
  for (const [bundleId, repoBundle] of Object.entries(repoDefined)) {
    next[bundleId] = { ...(next[bundleId] ?? {}), ...repoBundle };
  }
  return next;
}
