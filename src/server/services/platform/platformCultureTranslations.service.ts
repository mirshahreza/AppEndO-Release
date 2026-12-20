import { gzipSync } from 'node:zlib';
import type {
  PlatformCultureTranslationBundleResponse,
  PlatformCultureTranslationsResponse,
  UpdatePlatformCultureTranslationsPayload,
} from '../../../shared/api/contracts/platform/cultureTranslations';
import { MASTER_TRANSLATION_BUNDLE_ID } from '../../../shared/api/contracts/platform/cultureTranslations';
import {
  bootstrapCultureTranslationRuntime,
  buildCultureTranslationsSavePayload,
  mergeTranslationBundle,
  normalizePlatformCultureTranslationsConfig,
  toCultureTranslationsBootMeta,
  type PlatformCultureTranslationsConfig,
} from '../../../core/culture/CultureTranslationOverrides';
import { SETTINGS_PATH } from '../../config/settingsFile';
import { getPlatformCulturesConfig } from '../../db/platformCultureSettingsStore';
import {
  ensurePlatformCultureTranslationsSettings,
  getPlatformCultureTranslationsConfig,
  savePlatformCultureTranslationsConfig,
} from '../../db/platformCultureTranslationsStore';
import {
  bootstrapServerCultureTranslationsCache,
  getServerCultureTranslationBundle,
  getServerCultureTranslationsConfig,
  getServerCultureTranslationsRevision,
} from './platformCultureTranslationsRuntimeCache';
import { buildSeedCultureTranslationBundles } from './platformCultureTranslationsSeed';
import { upsertDataHelpTranslation } from './dataHelpTranslations.service';
import { mergeRepoProductCultureOverlays } from '../../../core/culture/cultureTranslationLayers';
import {
  mergePackageCultureTranslations,
  packageCultureTranslationsTag,
} from '../package-runtime/packageCultureTranslations.service';
import {
  ensureRepoProductCultureOverlaysLoaded,
  getRepoProductCultureOverlays,
} from '../../../core/culture/repoProductCultureOverlays';

function listCultureTranslationColumns() {
  const culturesConfig = getPlatformCulturesConfig(SETTINGS_PATH);
  return culturesConfig.packs
    .map((pack) => ({
      id: pack.id,
      label: pack.label,
      locale: pack.locale,
      translationBundleId: pack.translationBundleId,
      direction: pack.direction,
    }));
}

function listTranslationKeys(config: PlatformCultureTranslationsConfig): string[] {
  const keys = new Set<string>();
  for (const bundle of Object.values(config.bundles)) {
    for (const key of Object.keys(bundle)) {
      keys.add(key);
    }
  }
  return [...keys].sort((left, right) => left.localeCompare(right));
}

function buildTranslationsResponse(
  config: PlatformCultureTranslationsConfig,
): PlatformCultureTranslationsResponse {
  return {
    success: true,
    revision: config.revision,
    keys: listTranslationKeys(config),
    masterBundle: { ...(config.bundles[MASTER_TRANSLATION_BUNDLE_ID] ?? {}) },
    defaultBundles: Object.fromEntries(
      Object.entries(config.bundles).map(([bundleId, bundle]) => [bundleId, { ...bundle }]),
    ),
    cultureOverrides: config.cultureOverrides,
    cultures: listCultureTranslationColumns(),
  };
}

function applyRuntime(config: PlatformCultureTranslationsConfig): PlatformCultureTranslationsConfig {
  bootstrapServerCultureTranslationsCache(config);
  bootstrapCultureTranslationRuntime(toCultureTranslationsBootMeta(config));
  invalidateCultureTranslationBundleHttpCache();
  return config;
}

export class PlatformCultureTranslationsService {
  constructor(private readonly settingsPath: string = SETTINGS_PATH) {}

  getCultureTranslationBundle(bundleId: string): { body: PlatformCultureTranslationBundleResponse } {
    const config = readStoredCultureTranslationsConfig(this.settingsPath);
    bootstrapServerCultureTranslationsCache(config);

    const normalized = bundleId.trim() || MASTER_TRANSLATION_BUNDLE_ID;
    const seedBundles = buildSeedCultureTranslationBundles();
    const specific = getServerCultureTranslationBundle(normalized)
      ?? seedBundles[normalized]
      ?? {};
    const master = getServerCultureTranslationBundle(MASTER_TRANSLATION_BUNDLE_ID)
      ?? seedBundles[MASTER_TRANSLATION_BUNDLE_ID]
      ?? {};
    const storedBundle = normalized === MASTER_TRANSLATION_BUNDLE_ID
      ? specific
      : { ...master, ...specific };
    // Repo product overlays (primary product, then the vertical) go on top of the
    // stored bundle. Admin overrides (cultureOverrides) are applied by the client after this,
    // so the order is: base -> product overlays -> admin overrides, same as the client.
    // Installed packages' own translations go between the stored bundle and the repo overlays.
    const bundle = mergeRepoProductCultureOverlays(
      normalized,
      mergePackageCultureTranslations(normalized, storedBundle),
      getRepoProductCultureOverlays(),
    );
    if (Object.keys(bundle).length === 0) {
      throw new Error(`Unknown culture translation bundle "${normalized}".`);
    }

    const body: PlatformCultureTranslationBundleResponse = {
      success: true,
      bundleId: normalized,
      revision: getServerCultureTranslationsRevision(),
      bundle,
      fallbackMerged: normalized !== MASTER_TRANSLATION_BUNDLE_ID,
    };
    storeBuiltCultureTranslationBundle(body);
    return { body };
  }

  readOrBuildCultureTranslationBundle(bundleId: string): Promise<BuiltCultureTranslationBundle> {
    return ensureRepoProductCultureOverlaysLoaded().then(() => coalesceCultureTranslationBundleBuild(bundleId, () => {
      const { body } = this.getCultureTranslationBundle(bundleId);
      const stored = readBuiltCultureTranslationBundle(body.bundleId);
      if (!stored) {
        throw new Error(`Culture translation bundle "${body.bundleId}" was not stored.`);
      }
      return stored;
    }));
  }

  getTranslations(): { body: PlatformCultureTranslationsResponse } {
    const config = readStoredCultureTranslationsConfig(this.settingsPath);
    applyRuntime(config);
    return { body: buildTranslationsResponse(config) };
  }

  updateTranslations(input: UpdatePlatformCultureTranslationsPayload): { body: { success: true } } {
    const normalized = normalizePlatformCultureTranslationsConfig(input);
    const saved = savePlatformCultureTranslationsConfig(this.settingsPath, normalized);
    applyRuntime(saved);
    return { body: { success: true } };
  }

  upsertTranslationEntry(input: {
    key: string;
    masterValue: string;
    cultureId?: string;
    cultureValue?: string;
  }): { body: { success: true; revision: number } } {
    const { revision } = upsertDataHelpTranslation(input, this.settingsPath);
    return { body: { success: true, revision } };
  }
}

/** `packagesTag` (installed packages' translations) is left out when no package ships any. */
export function cultureBundleEntityTag(revision: number, bundleId: string, packagesTag = ''): string {
  const merged = bundleId !== MASTER_TRANSLATION_BUNDLE_ID ? '-merged' : '';
  const packages = packagesTag ? `-p${packagesTag}` : '';
  return `"ct-${revision}-${bundleId}${merged}${packages}"`;
}

export function cultureBundleCacheControl(): string {
  return 'private, max-age=86400, must-revalidate';
}

export function cultureBundleEtagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) {
    return false;
  }
  return ifNoneMatch.split(',').some((token) => {
    const trimmed = token.trim();
    return trimmed === etag || trimmed === `W/${etag}`;
  });
}

type BuiltCultureTranslationBundle = {
  revision: number;
  bundleId: string;
  etag: string;
  json: string;
  gzip: Buffer;
};

const builtCultureBundles = new Map<string, BuiltCultureTranslationBundle>();
const inflightCultureBundleBuilds = new Map<string, Promise<BuiltCultureTranslationBundle>>();

function normalizeCultureBundleId(bundleId: string): string {
  return bundleId.trim() || MASTER_TRANSLATION_BUNDLE_ID;
}

function builtCultureBundleCacheKey(revision: number, bundleId: string): string {
  return `${revision}:${normalizeCultureBundleId(bundleId)}:${packageCultureTranslationsTag()}`;
}

/** ETag from the in-memory revision. Does not read settings or rebuild the bundle. */
export function peekCultureTranslationBundleEtag(bundleId: string): string | null {
  const revision = getServerCultureTranslationsRevision();
  if (revision <= 0) {
    return null;
  }
  return cultureBundleEntityTag(revision, normalizeCultureBundleId(bundleId), packageCultureTranslationsTag());
}

export function resetCultureTranslationBundleBuildStateForTests(): void {
  builtCultureBundles.clear();
  inflightCultureBundleBuilds.clear();
}

/**
 * One gzip build per bundle id. Parallel requests (iq + us, or two of the same id)
 * share the in-flight promise instead of each blocking the event loop.
 */
export function coalesceCultureTranslationBundleBuild(
  bundleId: string,
  build: () => BuiltCultureTranslationBundle,
): Promise<BuiltCultureTranslationBundle> {
  const normalized = normalizeCultureBundleId(bundleId);
  const cached = readBuiltCultureTranslationBundle(normalized);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inflightCultureBundleBuilds.get(normalized);
  if (existing) {
    return existing;
  }
  const promise = Promise.resolve().then(() => {
    const again = readBuiltCultureTranslationBundle(normalized);
    if (again) {
      return again;
    }
    return build();
  }).finally(() => {
    if (inflightCultureBundleBuilds.get(normalized) === promise) {
      inflightCultureBundleBuilds.delete(normalized);
    }
  });
  inflightCultureBundleBuilds.set(normalized, promise);
  return promise;
}

export function readBuiltCultureTranslationBundle(bundleId: string): BuiltCultureTranslationBundle | null {
  const revision = getServerCultureTranslationsRevision();
  if (revision <= 0) {
    return null;
  }
  return builtCultureBundles.get(builtCultureBundleCacheKey(revision, bundleId)) ?? null;
}

export function storeBuiltCultureTranslationBundle(
  body: PlatformCultureTranslationBundleResponse,
): BuiltCultureTranslationBundle {
  const json = JSON.stringify(body);
  const built: BuiltCultureTranslationBundle = {
    revision: body.revision,
    bundleId: body.bundleId,
    etag: cultureBundleEntityTag(body.revision, body.bundleId, packageCultureTranslationsTag()),
    json,
    gzip: gzipSync(json),
  };
  builtCultureBundles.set(builtCultureBundleCacheKey(body.revision, body.bundleId), built);
  return built;
}

export function invalidateCultureTranslationBundleHttpCache(): void {
  builtCultureBundles.clear();
  inflightCultureBundleBuilds.clear();
}

/** Gzip every configured culture bundle once so the first pair of requests is a cache hit. */
export async function prebuildPlatformCultureTranslationBundles(
  settingsPath: string = SETTINGS_PATH,
): Promise<void> {
  const config = ensurePlatformCultureTranslationsSettings(settingsPath);
  bootstrapServerCultureTranslationsCache(config);
  const cultures = getPlatformCulturesConfig(settingsPath);
  const bundleIds = new Set<string>([
    MASTER_TRANSLATION_BUNDLE_ID,
    ...Object.keys(config.bundles),
    ...cultures.packs.map((pack) => pack.translationBundleId),
  ]);
  const service = new PlatformCultureTranslationsService(settingsPath);
  for (const bundleId of bundleIds) {
    if (!bundleId.trim()) {
      continue;
    }
    try {
      await service.readOrBuildCultureTranslationBundle(bundleId);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[AppEndO] Culture bundle prebuild skipped for "${bundleId}": ${message}`);
    }
  }
}

export function readCultureTranslationsBootMeta(
  settingsPath: string = SETTINGS_PATH,
): ReturnType<typeof toCultureTranslationsBootMeta> {
  const cached = getServerCultureTranslationsConfig();
  if (cached) {
    return toCultureTranslationsBootMeta(cached);
  }
  return bootstrapPlatformCultureTranslationsFromSettings(settingsPath);
}

export function bootstrapPlatformCultureTranslationsFromSettings(
  settingsPath: string = SETTINGS_PATH,
): ReturnType<typeof toCultureTranslationsBootMeta> {
  const config = getPlatformCultureTranslationsConfig(settingsPath);
  applyRuntime(config);
  return toCultureTranslationsBootMeta(config);
}

/** Read the stored bundles. Seed merge runs at process boot and package install, not here. */
function readStoredCultureTranslationsConfig(settingsPath: string): PlatformCultureTranslationsConfig {
  return getServerCultureTranslationsConfig()
    ?? getPlatformCultureTranslationsConfig(settingsPath);
}

function mergeCultureTranslationDraft(
  current: PlatformCultureTranslationsConfig,
  cultureId: string,
  translationBundleId: string,
  effectiveDraft: Record<string, string>,
  cultures: Array<{ id: string; translationBundleId: string }>,
): PlatformCultureTranslationsConfig {
  const draft = { [cultureId.trim()]: effectiveDraft };
  return buildCultureTranslationsSavePayload(current, draft, cultures);
}

function buildEffectiveTranslationsForCulture(
  cultureId: string,
  translationBundleId: string,
  config: PlatformCultureTranslationsConfig,
): Record<string, string> {
  const bundleId = (translationBundleId || cultureId).trim();
  const base = config.bundles[bundleId] ?? {};
  bootstrapCultureTranslationRuntime(toCultureTranslationsBootMeta(config));
  return mergeTranslationBundle({ ...base }, cultureId);
}

let defaultPlatformCultureTranslationsService: PlatformCultureTranslationsService | null = null;

export function getDefaultPlatformCultureTranslationsService(): PlatformCultureTranslationsService {
  if (!defaultPlatformCultureTranslationsService) {
    defaultPlatformCultureTranslationsService = new PlatformCultureTranslationsService();
  }
  return defaultPlatformCultureTranslationsService;
}
