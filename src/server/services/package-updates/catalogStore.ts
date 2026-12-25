import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText, resolvePackageStorageRoot } from '../../../core/packages/PackageFileStore';
import { openSignedCatalog, type CatalogPublicKey } from '../../../core/packages/packageCatalogSignature';
import {
  PACKAGE_CATALOG_FILE,
  PACKAGE_CATALOG_SIGNATURE_FILE,
  type PackageCatalog,
} from '../../../shared/packages/packageCatalog';
import type { PackageCatalogStatus } from '../../../shared/api/contracts/package-updates/types';

/** The last good catalog and what was already announced, in `packages-storage/catalog/`. */
type CatalogState = {
  checkedAt: string | null;
  status: Extract<PackageCatalogStatus, 'never-checked' | 'ok' | 'unreachable' | 'refused'>;
  /** `platform@0.0.52`, `<package>@1.2.0`: each version is announced once. */
  announced: string[];
};

const EMPTY_STATE: CatalogState = { checkedAt: null, status: 'never-checked', announced: [] };

const catalogDir = (): string => path.join(resolvePackageStorageRoot(), 'catalog');
const statePath = (): string => path.join(catalogDir(), 'state.json');

export function readCatalogState(): CatalogState {
  try {
    return { ...EMPTY_STATE, ...(JSON.parse(fs.readFileSync(statePath(), 'utf8')) as Partial<CatalogState>) };
  } catch {
    return EMPTY_STATE;
  }
}

const DAY_MS = 86_400_000;
const MAX_CHECK_AGE_DAYS = 14;
const MAX_CATALOG_AGE_DAYS = 90;

/** A signature never expires, so a mirror can serve an old catalog forever: say so instead of "up to date". */
export function describeCatalogStatus(state: CatalogState, catalog: PackageCatalog | null, now = Date.now()): PackageCatalogStatus {
  if (state.status !== 'ok' || !catalog) return state.status;
  const olderThan = (at: string | null, days: number): boolean => !at || now - Date.parse(at) > days * DAY_MS;
  return olderThan(state.checkedAt, MAX_CHECK_AGE_DAYS) || olderThan(catalog.publishedAt, MAX_CATALOG_AGE_DAYS) ? 'stale' : 'ok';
}

export function writeCatalogState(patch: Partial<CatalogState>): void {
  fs.mkdirSync(catalogDir(), { recursive: true });
  atomicWriteText(statePath(), JSON.stringify({ ...readCatalogState(), ...patch }, null, 2));
}

/** Catalog and signature live in one file, so a half-written pair is never read. */
const cachePath = (): string => path.join(catalogDir(), 'cache.json');

/** The signature is checked again on every read: the cache is only a file on disk. */
export function readCachedCatalog(trustedKeys: readonly CatalogPublicKey[]): PackageCatalog | null {
  try {
    const cached = JSON.parse(fs.readFileSync(cachePath(), 'utf8')) as Record<string, string>;
    const opened = openSignedCatalog(
      Buffer.from(cached[PACKAGE_CATALOG_FILE] ?? '', 'utf8'),
      cached[PACKAGE_CATALOG_SIGNATURE_FILE] ?? '',
      trustedKeys,
    );
    return opened.ok ? opened.catalog : null;
  } catch {
    return null;
  }
}

export function writeCachedCatalog(catalogText: string, signatureText: string): void {
  fs.mkdirSync(catalogDir(), { recursive: true });
  atomicWriteText(cachePath(), JSON.stringify({
    [PACKAGE_CATALOG_FILE]: catalogText,
    [PACKAGE_CATALOG_SIGNATURE_FILE]: signatureText,
  }));
}
