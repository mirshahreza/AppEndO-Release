import { invalidateApiCatalogCache } from '../../domain/api-catalog/apiCatalogRepository';
import { reloadAllInstalledPackageApiCatalogOperations } from '../package-runtime/packageApiCatalogLifecycle.service';
import { invalidateHelpDocumentIndex } from './helpDocumentIndex';

/** #321 phase 4 — refresh catalog and help indexes after package install, uninstall or runtime toggle. */
export const invalidateApiCatalogRuntimeCaches = (): void => {
  invalidateApiCatalogCache();
  invalidateHelpDocumentIndex();
  void reloadAllInstalledPackageApiCatalogOperations().catch(() => {
    // Best-effort reload; install/uninstall paths await a full sync when they ship api_catalog.
  });
};