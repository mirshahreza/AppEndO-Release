import type { ReleaseCutCloneProfileId } from './releaseCutCloneProfiles';
import type { ReleaseCutServerDeployTargetId } from './releaseCutServerDeployTargets';

/**
 * Opt-in data step after package install. Never runs unless the operator
 * passes `--post-install` / `APPENDO_DEPLOY_RUN_POST_INSTALL=1` and the
 * hook's required env var is set.
 */
export type ReleaseCutPostInstallHook = {
  id: string;
  /** npm script in the snapshot `source/package.json`. */
  npmScript: string;
  args: string[];
  /** Env var that must be non-empty before the hook is allowed to run. */
  requiresEnv: string;
  summary: string;
};

/**
 * Private full-source deploy git lines (one row per vertical / package family).
 * Wire new rows when RCUT adds export/push for another AppEndO-<Name> repo.
 */
export type ReleaseCutPackageDeployLine = {
  lineId: string;
  packageIds: string[];
  cloneProfileId: ReleaseCutCloneProfileId;
  privateRepoName: string;
  repoPathEnvVar: string;
  exportNpmScript: string;
  /** Built snapshot push (private-vertical line only). */
  /** RCUT-9 server deploy target (separate deploy root + URL). */
  serverDeployTargetId: ReleaseCutServerDeployTargetId;
  /** Absent for packages that have no legacy data import. */
  postInstallHook?: ReleaseCutPostInstallHook;
};

export const RELEASE_CUT_PACKAGE_DEPLOY_LINES: ReleaseCutPackageDeployLine[] = [
  {
    lineId: 'private-vertical',
    packageIds: ['private-vertical'],
    cloneProfileId: 'private-vertical',
    privateRepoName: 'AppEndO-private-vertical',
    repoPathEnvVar: 'APPENDO_VERTICAL_PRODUCT_REPO_PATH',
    exportNpmScript: 'release:export-appendo-private-vertical',
    serverDeployTargetId: 'private-vertical',
    postInstallHook: {
      id: 'private-vertical-legacy-etl',
      npmScript: 'vertical:etl:all',
      args: ['--first-time'],
      requiresEnv: 'VERTICAL_LEGACY_APPSETTINGS',
      summary:
        'Import legacy private-vertical member data. Runs only with --post-install (or APPENDO_DEPLOY_RUN_POST_INSTALL=1) and VERTICAL_LEGACY_APPSETTINGS pointing at the legacy appsettings.json. A rerun does not import again unless --force-post-install is set.',
    },
  },
];

export function deployLineForPackageId(packageId: string): ReleaseCutPackageDeployLine | undefined {
  return RELEASE_CUT_PACKAGE_DEPLOY_LINES.find((line) => line.packageIds.includes(packageId));
}

/** First declared hook whose package id is in this snapshot's bundle. */
export function postInstallHookForBundledPackages(
  packageIds: readonly string[],
): ReleaseCutPostInstallHook | undefined {
  const ids = new Set(packageIds);
  for (const line of RELEASE_CUT_PACKAGE_DEPLOY_LINES) {
    if (!line.postInstallHook) continue;
    if (line.packageIds.some((id) => ids.has(id))) {
      return line.postInstallHook;
    }
  }
  return undefined;
}
