import crypto from 'node:crypto';
import type { CatalogPublicKey } from '../../../core/packages/packageCatalogSignature';
import { TRUSTED_CATALOG_KEYS } from '../../../core/packages/packageCatalogTrustedKeys';
import { readCachedCatalog } from '../package-updates/catalogStore';

export const sha256Of = (bytes: Buffer): string => crypto.createHash('sha256').update(bytes).digest('hex');

/** The hash when these exact bytes are a ZIP of the signed catalog, also when an admin uploads it by hand. */
export function findCatalogSha256(
  bytes: Buffer,
  trustedKeys: readonly CatalogPublicKey[] = TRUSTED_CATALOG_KEYS,
): string | null {
  const catalog = trustedKeys.length > 0 ? readCachedCatalog(trustedKeys) : null;
  if (!catalog) return null;
  const sha256 = sha256Of(bytes);
  return catalog.packages.some((item) => item.versions.some((entry) => entry.sha256 === sha256)) ? sha256 : null;
}
