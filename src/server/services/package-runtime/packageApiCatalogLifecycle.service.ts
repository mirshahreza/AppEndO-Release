import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { loadPackageApiCatalog } from '../../../core/packages/packageApiCatalogDescriptions';
import {
  checkPackageAssistantContent,
  loadPackageAgentContent,
  type OperationLookup,
} from '../../../core/packages/packageAgentContent';
import { deletePackageAgentOverrides } from '../ai/agentOverrides.service';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { logger } from '../../../core/logging/Logger';
import { parseManifestFile, resolveVersionForInstall } from '../../domain/package-domain/manifestRepository';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import {
  BUILT_IN_CATALOG_ID,
  PKG_VERTICAL_PRIMARY_CATALOG_ID,
  // private-vertical-product-exclude:start
  PKG_VERTICAL_SECONDARY_CATALOG_ID,
  // private-vertical-product-exclude:end
} from '../../../shared/api/contracts/api-catalog/types';
import { operationRegistry } from '../api-catalog/operationRegistry';
import { ensureBuiltInOperationsRegistered } from '../api-catalog/builtInOperations';
import { readPackageZipTextEntry } from '../package/packageWorkspaceAssetInstall.service';
import { isVerticalAppManifest, type AnyPackageManifest } from '../../../core/packages/PackageManifestValidator';

const PROTECTED_CATALOG_IDS = new Set<string>([
  BUILT_IN_CATALOG_ID,
  PKG_VERTICAL_PRIMARY_CATALOG_ID,
  // private-vertical-product-exclude:start
  PKG_VERTICAL_SECONDARY_CATALOG_ID,
  // private-vertical-product-exclude:end
]);

const zipEntryReader = (packageId: string, version: string) => (
  (entry: string): string | null => readPackageZipTextEntry(packageId, version, entry)
);

const findRegisteredOperation: OperationLookup = (id) => {
  ensureBuiltInOperationsRegistered();
  return operationRegistry.get(id);
};

/**
 * #31 Phase 2 (decision 13) — refuses a package whose operations fall short of the description bar,
 * with the texts the package ships, and (#242) one whose agents or skills are not valid. Install and reinstall run it before anything changes.
 */
export function checkPackageApiCatalogBeforeInstall(
  packageId: string,
  version: string,
  manifest: AnyPackageManifest,
): ReturnType<typeof checkPackageAssistantContent> {
  if (isVerticalAppManifest(manifest)) return { ok: true };
  return checkPackageAssistantContent(packageId, manifest as PackageManifest, zipEntryReader(packageId, version), findRegisteredOperation);
}

const registerCatalog = async (
  packageId: string,
  loaded: Extract<NonNullable<ReturnType<typeof loadPackageApiCatalog>>, { ok: true }>,
): Promise<void> => {
  const { catalog, operations } = loaded;
  await apiCatalogRepository.upsertPackageCatalog({
    packageId,
    slug: catalog.slug?.trim() || packageId,
    titleKey: catalog.titleKey,
    sourceKind: catalog.sourceKind,
    ownerKind: catalog.ownerKind ?? 'system',
  });
  operationRegistry.registerPackage(packageId, operations.map((operation) => ({ ...operation })));
};

/** #242 — the package's agents and skills, replacing what an older version brought. */
const registerAgentContent = (
  packageId: string,
  manifest: PackageManifest,
  readEntry: ReturnType<typeof zipEntryReader>,
): void => {
  const content = loadPackageAgentContent(packageId, manifest, readEntry, findRegisteredOperation);
  if (content && !content.ok) throw new Error(`${content.error} ${content.details.join(' ')}`);
  if (content?.ok) agentRegistry.registerPackage({ packageId, agents: content.agents, skills: content.skills, events: content.events });
  else agentRegistry.unregisterPackage(packageId);
};

export async function syncPackageApiCatalogFromInstall(
  packageId: string,
  version: string,
  manifest: PackageManifest,
): Promise<{ ok: true } | { ok: false; error: string; details?: string[] }> {
  const readEntry = zipEntryReader(packageId, version);
  const check = checkPackageAssistantContent(packageId, manifest, readEntry, findRegisteredOperation);
  if (!check.ok) return check;
  const loaded = loadPackageApiCatalog(packageId, manifest, readEntry);
  if (loaded && !loaded.ok) return loaded;
  const endLoad = agentRegistry.beginPackageLoad();
  try {
    if (loaded?.ok) await registerCatalog(packageId, loaded);
    try {
      registerAgentContent(packageId, manifest, readEntry);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'The package agents could not be registered.' };
    }
    return { ok: true };
  } finally {
    endLoad();
  }
}

export async function removePackageApiCatalog(packageId: string): Promise<void> {
  const endLoad = agentRegistry.beginPackageLoad();
  operationRegistry.unregisterPackage(packageId);
  agentRegistry.unregisterPackage(packageId);
  endLoad();
  await deletePackageAgentOverrides(packageId);
  if (!PROTECTED_CATALOG_IDS.has(packageId)) {
    await apiCatalogRepository.deletePackageCatalog(packageId);
  }
}

/** Reload every enabled package that ships api_catalog (install, enable, cache invalidation). */
export async function reloadAllInstalledPackageApiCatalogOperations(): Promise<void> {
  const endLoad = agentRegistry.beginPackageLoad();
  try {
    await reloadInstalledPackages();
  } finally {
    endLoad();
  }
}

async function reloadInstalledPackages(): Promise<void> {
  const enabled = getEnabledInstalledVersionsMap();
  operationRegistry.retainPackages(new Set(enabled.keys()));
  agentRegistry.retainPackages(new Set(enabled.keys()));
  const described = new Set<string>();
  const installed: Array<{ packageId: string; version: string; manifest: PackageManifest }> = [];
  for (const [packageId, version] of enabled.entries()) {
    const selection = resolveVersionForInstall(packageId, version);
    if (!selection) continue;
    const manifest = parseManifestFile(selection.manifestPath);
    if (!manifest || isVerticalAppManifest(manifest)) continue;
    installed.push({ packageId, version, manifest: manifest as PackageManifest });
    // Already installed: register what it ships even if it predates the description bar.
    const loaded = loadPackageApiCatalog(packageId, manifest, zipEntryReader(packageId, version));
    if (!loaded?.ok) continue;
    await registerCatalog(packageId, loaded);
    described.add(packageId);
  }
  operationRegistry.retainPackages(described);
  // Agents come after every operation: a skill may use one of another package.
  for (const { packageId, version, manifest } of installed) {
    try {
      registerAgentContent(packageId, manifest, zipEntryReader(packageId, version));
    } catch (error) {
      agentRegistry.unregisterPackage(packageId);
      logger.warn('AgentRegistry', `Agents of package "${packageId}" are left out: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}