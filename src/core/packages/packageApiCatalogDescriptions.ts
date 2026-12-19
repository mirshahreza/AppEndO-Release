import { MASTER_TRANSLATION_BUNDLE_ID } from '../../shared/api/contracts/platform/cultureTranslations';
import {
  checkDescriptionBar,
  DESCRIPTION_BAR_CULTURES,
  operationTextsByCulture,
} from '../../server/services/api-catalog/descriptionBar';
import type { OperationDefinition, OperationInlineTexts } from '../../server/services/api-catalog/operationRegistry';
import {
  validatePackageApiCatalogDocument,
  type PackageApiCatalogDocument,
} from './packageApiCatalogSidecar';

/**
 * #31 Phase 2 (decision 13) — a package operation's chat texts and its description bar.
 *
 * A package ships its operation titles and example prompts in its own culture files
 * (`capabilities.culture_keys`, one JSON object of translation keys per bundle: us, ir, iq). The
 * operation's `titleKey` / `examplesKey` resolve there, and nowhere else, so the bar checks exactly
 * what the package ships and the registered operation carries those texts (`texts`) like a runtime
 * operation does. Install, reinstall, the Studio repack and `npm run package:pack` all refuse a
 * package with an operation that fails the bar, through `checkPackageApiCatalogDescriptions`.
 */

/** Reads one entry of the package ZIP as text; null when the entry is missing. */
export type PackageEntryReader = (entry: string) => string | null;

type PackageCatalogManifest = {
  capabilities: {
    api_catalog?: ReadonlyArray<{ entry: string }>;
    culture_keys?: ReadonlyArray<{ entry: string; bundleId?: string }>;
  };
};

/** Translation keys a package ships, by bundle id (`us`, `ir`, `iq`, …). */
export type PackageCultureKeys = Record<string, Record<string, string>>;

/** A package operation with the texts it ships. */
export type PackageCatalogOperation = OperationDefinition & { texts: OperationInlineTexts };

export type PackageApiCatalogLoad =
  | { ok: true; catalog: PackageApiCatalogDocument['catalog']; operations: PackageCatalogOperation[] }
  | { ok: false; error: string; details: string[] };

/** A culture keys file: a JSON object of non-empty string values. Null when it is not one. */
export function parsePackageCultureKeysJson(raw: string): Record<string, string> | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const keys: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const trimmedKey = key.trim();
      const trimmedValue = typeof value === 'string' ? value.trim() : '';
      if (!trimmedKey || !trimmedValue) continue;
      keys[trimmedKey] = trimmedValue;
    }
    return keys;
  } catch {
    return null;
  }
}

/** Every translation key the package ships, by bundle. Missing or invalid files add nothing. */
export function readPackageCultureKeys(manifest: PackageCatalogManifest, readEntry: PackageEntryReader): PackageCultureKeys {
  const keysByBundle: PackageCultureKeys = {};
  for (const capability of manifest.capabilities.culture_keys ?? []) {
    const bundleId = capability.bundleId?.trim() || MASTER_TRANSLATION_BUNDLE_ID;
    const raw = readEntry(capability.entry);
    const parsed = raw ? parsePackageCultureKeysJson(raw) : null;
    if (!parsed) continue;
    keysByBundle[bundleId] = { ...(keysByBundle[bundleId] ?? {}), ...parsed };
  }
  return keysByBundle;
}

/** The operation's title and examples in each culture, from the package's own culture files. */
export function packageOperationTexts(
  operation: Pick<OperationDefinition, 'titleKey' | 'examplesKey'>,
  keys: PackageCultureKeys,
): OperationInlineTexts {
  const texts = {} as OperationInlineTexts;
  for (const cultureId of DESCRIPTION_BAR_CULTURES) {
    texts[cultureId] = {
      title: keys[cultureId]?.[operation.titleKey] ?? '',
      examples: keys[cultureId]?.[operation.examplesKey] ?? '',
    };
  }
  return texts;
}

/** The api_catalog entry a manifest declares, or null when the package ships no operations. */
export function packageApiCatalogEntry(manifest: PackageCatalogManifest): string | null {
  return manifest.capabilities.api_catalog?.[0]?.entry?.trim() || null;
}

/** Reads and validates the package's operation catalog and attaches each operation's texts. Null without api_catalog. */
export function loadPackageApiCatalog(
  packageId: string,
  manifest: PackageCatalogManifest,
  readEntry: PackageEntryReader,
): PackageApiCatalogLoad | null {
  const entry = packageApiCatalogEntry(manifest);
  if (!entry) return null;
  const raw = readEntry(entry);
  if (raw === null) {
    return { ok: false, error: 'Invalid package API catalog document.', details: [`API catalog file "${entry}" is missing from the package artifact.`] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, error: 'Invalid package API catalog document.', details: [`API catalog file "${entry}" is not valid JSON.`] };
  }
  const validation = validatePackageApiCatalogDocument(packageId, parsed);
  if (!validation.valid) {
    return { ok: false, error: 'Invalid package API catalog document.', details: validation.errors };
  }
  const keys = readPackageCultureKeys(manifest, readEntry);
  return {
    ok: true,
    catalog: validation.document.catalog,
    operations: validation.document.operations.map((operation) => ({
      ...operation,
      texts: packageOperationTexts(operation, keys),
    })),
  };
}

/** `operationId: problem` for every way the package's operations fall short of the description bar. */
export function packageDescriptionBarProblems(operations: readonly PackageCatalogOperation[]): string[] {
  return operations.flatMap((operation) => (
    checkDescriptionBar(operation, operationTextsByCulture(operation, () => undefined))
      .map((item) => `${item.operationId}: ${item.problem}`)
  ));
}

/**
 * The one check install, reinstall, repack and pack run: the catalog must be valid and every
 * operation must meet the description bar with the texts the package ships. A package without
 * api_catalog passes.
 */
export function checkPackageApiCatalogDescriptions(
  packageId: string,
  manifest: PackageCatalogManifest,
  readEntry: PackageEntryReader,
): { ok: true } | { ok: false; error: string; details: string[] } {
  const loaded = loadPackageApiCatalog(packageId, manifest, readEntry);
  if (!loaded) return { ok: true };
  if (!loaded.ok) return loaded;
  const details = packageDescriptionBarProblems(loaded.operations);
  if (details.length === 0) return { ok: true };
  return {
    ok: false,
    error: `Package "${packageId}" has operations without a full chat description (docs/standards/ai-mcp.md §API descriptions for chat matching).`,
    details,
  };
}
