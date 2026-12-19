import { createHash } from 'crypto';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';
import {
  listPlatformMountRows,
  listPlatformPageModuleRows,
  listPlatformRouteBindingRows,
  listPlatformShellRuleRows,
  listPlatformShellRows,
} from '../../domain/platform';
import { listNavigationFiles, readPlatformRegistryIndex } from '../../../core/platform-registry/PlatformRegistryFileStore';
import { invalidateBootPayloadCache } from '../boot/bootPayloadCache';
import { listDeploymentAppliedRecords } from '../../../core/packages/PackageFileStore';
import {
  deploymentAppliedToPlatformRows,
  mergeDeploymentPlatformRows,
} from './packageDeploymentToPlatformRows';
import {
  applyGitWorkspaceChromeToBindings,
  applyGitWorkspaceChromeToPageModules,
  ensureGitWorkspaceNavigationIfInstalled,
  filterGitWorkspaceHostRowsUnlessInstalled,
  filterGitWorkspaceNavigationUnlessInstalled,
  isGitWorkspaceRuntimeEnabled,
} from '../git-workspace/gitWorkspaceRuntime';
import {
  filterOptionalVerticalHostRows,
  mapOptionalVerticalPageModule,
  optionalVerticalRuntimeStamp,
} from './optionalVerticalHost';
import {
  filterPackageHostRowsUnlessInstalled,
  filterPackageNavigationsUnlessInstalled,
  installedPackageRuntimeFingerprints,
  mapPackagePageModuleWhenInstalled,
} from './installedPackageRuntime';
import { filterPackageOwnedRegistryRows } from './packageOwnedRegistryRows';
import { adaptVerticalRouteBindingsForInstalledPackage } from './adaptVerticalRegistryForInstalledPackage';

let cachedConfig: PlatformRuntimeConfig | null = null;
let cachedConfigIndexUpdatedAt: string | null = null;

/**
 * The in-memory cache below is per-process. Writes made by another process (an install
 * script, a second server instance, etc.) call touchPlatformRegistryIndex() but can't
 * reach this process's `cachedConfig` — without this check, this process would keep
 * serving a stale config until it happened to restart. `readPlatformRegistryIndex()` is
 * one small JSON file read, cheap enough to do on every call.
 */
function isCachedConfigStale(): boolean {
  if (!cachedConfig) return true;
  const currentIndexUpdatedAt = readPlatformRegistryIndex().updatedAt;
  return currentIndexUpdatedAt !== cachedConfigIndexUpdatedAt;
}

/** Package-owned registry rows stay out of core until that package runtime is enabled (package registry publish). */
function filterCoreRows<T extends { ownerPackageId?: string | null }>(rows: T[]): T[] {
  return filterPackageOwnedRegistryRows(rows);
}

/** Registry fields the package host filters read; each registry row type has some of them. */
type PackageHostRow = {
  pageKey?: string | null;
  routePattern?: string | null;
  loaderRef?: string | null;
  id?: string | number | null;
  mountId?: string | null;
  pathPrefix?: string | null;
  navigationRef?: string | null;
  shellKey?: string | null;
};

type PackageNavItem = {
  pageKey?: string | null;
  routePattern?: string | null;
  portalSegment?: string | null;
  children?: PackageNavItem[];
};

type PackageNavigation = {
  id?: string | null;
  portalSegment?: string | null;
  groups?: Array<{ items: PackageNavItem[] }>;
};

type PackagePageModuleRow = {
  pageKey: string;
  loaderKind?: string;
  loaderRef?: string;
  ownerPackageId?: string | null;
};

/** Host-resident package pages take their package loader while that package runtime is enabled. */
function mapPackagePageModule<T extends PackagePageModuleRow>(module: T): T {
  return mapPackagePageModuleWhenInstalled(module);
}

/** Host-resident package rows stay hidden until that package is installed. */
function filterPackageHostRows<T extends PackageHostRow>(rows: T[]): T[] {
  return filterPackageHostRowsUnlessInstalled(rows);
}

/** Host-resident package navigation entries stay hidden until that package is installed. */
function filterPackageNavigations<T extends PackageNavigation>(navigations: T[]): T[] {
  return filterPackageNavigationsUnlessInstalled(navigations);
}

/** On/off stamps of installed package runtimes (part of the config version). */
function packageRuntimeFingerprints(): string[] {
  return installedPackageRuntimeFingerprints();
}

export function computePlatformRuntimeVersion(
  config: Omit<PlatformRuntimeConfig, 'version'>,
  deploymentFingerprints: string[] = [],
): string {
  const maxUpdatedAt = [
    ...config.mounts,
    ...config.shells,
    ...config.shellRules,
    ...config.pageModules,
    ...config.bindings,
    ...config.navigations,
  ]
    // Navigation manifests carry no audit timestamps; every other registry row does.
    .map((item) => ('updatedAt' in item ? item.updatedAt || item.createdAt : undefined) || '')
    .filter(Boolean)
    .sort()
    .at(-1) ?? '';

  const payload = JSON.stringify({
    maxUpdatedAt,
    deploymentFingerprints,
    mounts: config.mounts,
    shells: config.shells,
    shellRules: config.shellRules,
    pageModules: config.pageModules,
    bindings: config.bindings,
    navigations: config.navigations,
  });

  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

function loadDeploymentOverlay() {
  let overlay = {
    mounts: [] as ReturnType<typeof deploymentAppliedToPlatformRows>['mounts'],
    shells: [] as ReturnType<typeof deploymentAppliedToPlatformRows>['shells'],
    shellRules: [] as ReturnType<typeof deploymentAppliedToPlatformRows>['shellRules'],
    pageModules: [] as ReturnType<typeof deploymentAppliedToPlatformRows>['pageModules'],
    bindings: [] as ReturnType<typeof deploymentAppliedToPlatformRows>['bindings'],
  };

  const fingerprints: string[] = [];
  for (const applied of listDeploymentAppliedRecords()) {
    fingerprints.push(`${applied.packageId}@${applied.version}:${applied.appliedAt}`);
    overlay = mergeDeploymentPlatformRows(overlay, deploymentAppliedToPlatformRows(applied));
  }

  return { overlay, fingerprints };
}

export async function loadPlatformRuntimeConfig(): Promise<PlatformRuntimeConfig> {
  const [mounts, shells, shellRules, pageModules, bindings, navigations] = await Promise.all([
    listPlatformMountRows(),
    listPlatformShellRows(),
    listPlatformShellRuleRows(),
    listPlatformPageModuleRows(),
    listPlatformRouteBindingRows(),
    Promise.resolve(listNavigationFiles()),
  ]);

  const core = {
    mounts: filterCoreRows(mounts),
    shells: filterCoreRows(shells),
    shellRules: filterCoreRows(shellRules),
    pageModules: filterCoreRows(pageModules),
    bindings: filterCoreRows(bindings),
    navigations,
  };

  const { overlay, fingerprints } = loadDeploymentOverlay();
  const merged = mergeDeploymentPlatformRows(core, overlay);
  const packageAwarePageModules = merged.pageModules
    .map((module) => mapPackagePageModule(module))
    .map((module) => mapOptionalVerticalPageModule(module));
  const filteredPageModules = applyGitWorkspaceChromeToPageModules(
    filterGitWorkspaceHostRowsUnlessInstalled(
      filterPackageHostRows(filterOptionalVerticalHostRows(packageAwarePageModules)),
    ),
  );
  const filteredBindings = adaptVerticalRouteBindingsForInstalledPackage(
    applyGitWorkspaceChromeToBindings(
      filterGitWorkspaceHostRowsUnlessInstalled(
        filterPackageHostRows(filterOptionalVerticalHostRows(merged.bindings)),
      ),
    ),
  );
  const withNavigations = {
    ...merged,
    mounts: filterOptionalVerticalHostRows(filterPackageHostRows(merged.mounts)),
    shells: filterOptionalVerticalHostRows(filterPackageHostRows(merged.shells)),
    shellRules: filterOptionalVerticalHostRows(
      filterPackageHostRows(merged.shellRules),
    ),
    navigations: filterPackageNavigations(
      core.navigations
        .map(ensureGitWorkspaceNavigationIfInstalled)
        .map(filterGitWorkspaceNavigationUnlessInstalled),
    ),
    pageModules: filteredPageModules,
    bindings: filteredBindings,
  };
  const gatedFingerprints = [
    ...fingerprints,
    `git:${isGitWorkspaceRuntimeEnabled() ? 'on' : 'off'}`,
    ...packageRuntimeFingerprints(),
    `vertical:${optionalVerticalRuntimeStamp()}`,
  ];

  return {
    ...withNavigations,
    version: computePlatformRuntimeVersion(withNavigations, gatedFingerprints),
  };
}

export async function getPlatformRuntimeConfig(): Promise<PlatformRuntimeConfig> {
  if (isCachedConfigStale()) {
    cachedConfigIndexUpdatedAt = readPlatformRegistryIndex().updatedAt;
    cachedConfig = await loadPlatformRuntimeConfig();
  }
  return cachedConfig!;
}

export function invalidatePlatformRuntimeConfig(): void {
  cachedConfig = null;
  cachedConfigIndexUpdatedAt = null;
  // The boot payload embeds the runtime config; drop it too so portal edits apply at once.
  invalidateBootPayloadCache();
}

export function __setPlatformRuntimeConfigCacheForTests(
  config: PlatformRuntimeConfig | null,
): void {
  cachedConfig = config;
  cachedConfigIndexUpdatedAt = config ? readPlatformRegistryIndex().updatedAt : null;
}
