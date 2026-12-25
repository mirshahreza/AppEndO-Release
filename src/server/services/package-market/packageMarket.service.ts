import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteBinary, readPackageIndex, resolvePackageStorageRoot } from '../../../core/packages/PackageFileStore';
import { uploadPackageArtifact } from '../../../core/packages/PackageArtifactService';
import type { PackageCatalog } from '../../../shared/packages/packageCatalog';
import type {
  MarketInstallRequest,
  MarketInstallStep,
  MarketPackage,
  MarketPreparedStep,
  MarketRun,
  MarketSuggestion,
  PackageMarketReport,
} from '../../../shared/api/contracts/package-market/types';
import type { InstallPackageOptions, PackageLifecycleResult } from '../../domain/package-domain/types';
import { HttpError } from '../../errors/HttpError';
import { enrichPackageArtifactBuffer } from '../package/packageComponentExport.service';
import { previewPackageRepackDrift } from '../package/packageRepack.service';
import { getDefaultPackageLifecycleCoordinator } from '../package-runtime/packageLifecycle.service';
import { fetchCatalogBytes } from '../package-updates/catalogFetch';
import { describeCatalogStatus, readCachedCatalog, readCatalogState } from '../package-updates/catalogStore';
import { defaultPackageUpdatesDeps, type PackageUpdatesDeps } from '../package-updates/packageUpdates.service';
import { sha256Of } from './catalogArtifact';
import { describeMarket, findCatalogVersion, rankByNeed } from './marketPlan';

const IMAGE_LIMITS = { maxBytes: 2 * 1024 * 1024, timeoutMs: 15_000 };
const ZIP_TIMEOUT_MS = 5 * 60_000;
const SUGGESTION_LIMIT = 20;
/** Only pictures: anything else in the catalog is never served from this origin. */
const IMAGE_TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};

type Lifecycle = Pick<ReturnType<typeof getDefaultPackageLifecycleCoordinator>, 'install' | 'reinstall' | 'applyDeployment'>;

export type PackageMarketDeps = Pick<PackageUpdatesDeps, 'fetchImpl' | 'trustedKeys' | 'settings' | 'platformVersion' | 'installed'> & {
  lifecycle: () => Lifecycle;
  store: (zip: Buffer, fileName: string, actor: string, catalogSha256: string) => Promise<void>;
  localChanges: (packageId: string) => string[];
};

const defaultDeps: PackageMarketDeps = {
  ...defaultPackageUpdatesDeps,
  lifecycle: getDefaultPackageLifecycleCoordinator,
  store: async (zip, fileName, actor, catalogSha256) => {
    const result = await uploadPackageArtifact(enrichPackageArtifactBuffer(zip), fileName, actor, { catalogSha256 });
    if (result.success === false) throw new HttpError(422, [result.error, ...(result.details ?? [])].join(' '));
  },
  localChanges: (packageId) => {
    const drift = previewPackageRepackDrift(packageId);
    return 'changedItems' in drift ? drift.changedItems.map((item) => item.label) : [];
  },
};

let run: MarketRun | null = null;

const readCatalog = (deps: PackageMarketDeps): PackageCatalog | null => (
  deps.trustedKeys.length > 0 ? readCachedCatalog(deps.trustedKeys) : null
);

const listPackages = (catalog: PackageCatalog, deps: PackageMarketDeps): MarketPackage[] => describeMarket(
  catalog,
  new Map(deps.installed().map(({ packageId, version }) => [packageId, version])),
  deps.platformVersion(),
);

/** From the saved catalog only: opening the page never waits for the internet. */
export function readPackageMarket(deps: PackageMarketDeps = defaultDeps): PackageMarketReport {
  const state = readCatalogState();
  const catalog = readCatalog(deps);
  const supported = deps.trustedKeys.length > 0;
  return {
    status: supported ? describeCatalogStatus(state, catalog) : 'unsupported',
    checkedAt: supported ? state.checkedAt : null,
    platformVersion: deps.platformVersion(),
    packages: catalog ? listPackages(catalog, deps) : [],
    run,
  };
}

export function suggestMarketPackages(need: string, deps: PackageMarketDeps = defaultDeps): MarketSuggestion[] {
  return rankByNeed(readPackageMarket(deps).packages, need).slice(0, SUGGESTION_LIMIT).map((item) => ({
    id: item.id,
    name: item.name,
    summary: item.summary,
    category: item.category,
    version: item.offer.version,
    state: item.state,
    href: `/studio/package-market/view/${item.id}`,
  }));
}

/** One picture of the catalog, downloaded once and kept; its hash is checked before it is stored and served. */
export async function readMarketImage(
  sha256: string,
  deps: PackageMarketDeps = defaultDeps,
): Promise<{ bytes: Buffer; contentType: string }> {
  const listed = readCatalog(deps)?.packages.flatMap((item) => [item.icon, ...item.screenshots]).find((item) => item.sha256 === sha256);
  const contentType = listed ? IMAGE_TYPES[path.extname(listed.path).toLowerCase()] : undefined;
  if (!listed || !contentType) throw new HttpError(404, 'This picture is not in the package catalog.');
  const dir = path.join(resolvePackageStorageRoot(), 'catalog', 'images');
  const file = path.join(dir, sha256);
  if (fs.existsSync(file)) {
    const saved = fs.readFileSync(file);
    if (sha256Of(saved) === sha256) return { bytes: saved, contentType };
  }
  const bytes = await download(listed.path, sha256, IMAGE_LIMITS, deps);
  fs.mkdirSync(dir, { recursive: true });
  atomicWriteBinary(file, bytes);
  return { bytes, contentType };
}

async function download(
  relativePath: string,
  sha256: string,
  limits: { maxBytes: number; timeoutMs: number },
  deps: PackageMarketDeps,
): Promise<Buffer> {
  let bytes: Buffer;
  try {
    bytes = await fetchCatalogBytes(deps.fetchImpl, new URL(relativePath, deps.settings().url).toString(), limits);
  } catch (error) {
    throw new HttpError(502, `The catalog file could not be downloaded: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (sha256Of(bytes) !== sha256) throw new HttpError(502, 'The downloaded file is not the one the publisher signed. Nothing was installed.');
  return bytes;
}

/** Brings the signed ZIP of a step to this server, unless it is already here. */
async function ensureArtifact(catalog: PackageCatalog, step: MarketInstallStep, actor: string, deps: PackageMarketDeps): Promise<string[]> {
  const listed = findCatalogVersion(catalog, step.packageId, step.version);
  if (!listed) throw new HttpError(404, 'This version is not in the package catalog.');
  const local = readPackageIndex().packages.find((item) => item.packageId === step.packageId)
    ?.versions.find((item) => item.version === step.version);
  if (local && local.catalogSha256 !== listed.sha256) {
    throw new HttpError(409, `${step.packageId} ${step.version} is already on this server from another file. Delete that version in Package Manager, then try again.`);
  }
  if (!local) {
    const zip = await download(listed.file, listed.sha256, { maxBytes: listed.sizeBytes, timeoutMs: ZIP_TIMEOUT_MS }, deps);
    await deps.store(zip, `${step.packageId}-${step.version}.zip`, actor, listed.sha256);
  }
  return listed.contents.serverModules;
}

function planFor(packageId: string, deps: PackageMarketDeps): { catalog: PackageCatalog; steps: MarketInstallStep[] } {
  const catalog = readCatalog(deps);
  const item = catalog ? listPackages(catalog, deps).find((entry) => entry.id === packageId) : undefined;
  if (!catalog || !item) throw new HttpError(404, 'This package is not in the package catalog.');
  if (item.steps.length === 0) throw new HttpError(409, 'There is nothing to install for this package on this platform.');
  return { catalog, steps: item.steps };
}

/** Only one market operation at a time; the page shows where it is. */
async function exclusively<T>(packageId: string, steps: MarketInstallStep[], work: (at: (index: number, phase: MarketRun['phase']) => void) => Promise<T>): Promise<T> {
  if (run) throw new HttpError(409, 'Another package is being installed. Try again when it is done.');
  const at = (index: number, phase: MarketRun['phase']): void => {
    const { packageId: id, version } = steps[index]!;
    run = { packageId, step: { packageId: id, version }, position: index + 1, total: steps.length, phase };
  };
  at(0, 'download');
  try {
    return await work(at);
  } finally {
    run = null;
  }
}

/** Downloads and checks every file, installs nothing. */
export async function prepareMarketInstall(
  packageId: string,
  actor: string,
  deps: PackageMarketDeps = defaultDeps,
): Promise<MarketPreparedStep[]> {
  const { catalog, steps } = planFor(packageId, deps);
  return exclusively(packageId, steps, async (at) => {
    const prepared: MarketPreparedStep[] = [];
    for (const [index, step] of steps.entries()) {
      at(index, 'download');
      const serverModules = await ensureArtifact(catalog, step, actor, deps);
      prepared.push({ ...step, serverModules, localChanges: step.installedVersion ? deps.localChanges(step.packageId) : [] });
    }
    return prepared;
  });
}

export type MarketInstallResult =
  | { success: true; steps: MarketInstallStep[]; changedDbScripts: string[] }
  | (Extract<PackageLifecycleResult, { success: false }> & {
    failedPackageId: string;
    /** Installed before the failure; they stay. */
    completed: string[];
  });

const sameSteps = (reviewed: unknown, steps: readonly MarketInstallStep[]): boolean => (
  Array.isArray(reviewed)
  && reviewed.length === steps.length
  && steps.every(({ packageId, version }, index) => reviewed[index]?.packageId === packageId && reviewed[index]?.version === version)
);

/** Installs what the admin reviewed, dependencies first; it stops at the first failure. */
export async function installFromMarket(
  packageId: string,
  actor: string,
  request: Partial<MarketInstallRequest>,
  deps: PackageMarketDeps = defaultDeps,
): Promise<MarketInstallResult> {
  const { catalog, steps } = planFor(packageId, deps);
  if (!sameSteps(request.steps, steps)) {
    throw new HttpError(409, 'What would be installed has changed since you reviewed it. Close this window and review it again.');
  }
  return exclusively(packageId, steps, async (at) => {
    for (const [index, step] of steps.entries()) {
      at(index, 'download');
      await ensureArtifact(catalog, step, actor, deps);
    }
    const lifecycle = deps.lifecycle();
    const changedDbScripts: string[] = [];
    for (const [index, step] of steps.entries()) {
      at(index, 'install');
      const isUpdate = step.installedVersion !== null;
      const options: InstallPackageOptions = {
        version: step.version,
        // An update keeps the database it was installed in.
        targetDataSource: !isUpdate && typeof request.targetDataSource === 'string' ? request.targetDataSource : undefined,
        installOptionalRecords: step.packageId === packageId && typeof request.installOptionalRecords === 'boolean'
          ? request.installOptionalRecords : undefined,
        overridePolicy: typeof request.overridePolicy === 'object' && request.overridePolicy !== null ? request.overridePolicy : undefined,
      };
      let result = await (isUpdate ? lifecycle.reinstall(step.packageId, actor, options) : lifecycle.install(step.packageId, actor, options));
      if (result.success && result.deploymentStatus === 'pending') {
        changedDbScripts.push(...(result.changedDbScripts ?? []));
        result = await lifecycle.applyDeployment(step.packageId, actor, null);
      }
      if (result.success === false) {
        return { ...result, failedPackageId: step.packageId, completed: steps.slice(0, index).map((item) => item.packageId) };
      }
      changedDbScripts.push(...(result.changedDbScripts ?? []));
    }
    return { success: true, steps, changedDbScripts };
  });
}
