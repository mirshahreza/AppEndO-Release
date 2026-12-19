import fs from 'node:fs';
import path from 'node:path';
import type { DeployPostInstallHook } from '../deploy/bootstrapPlan';
import { RELEASE_CUT_PACKAGE_DEPLOY_LINES } from './releaseCutPackageDeployLines';

/** Snapshot root file. The bootstrap reads this so it does not import release-cut. */
export function deployHooksForPackageIds(packageIds: readonly string[]): DeployPostInstallHook[] {
  const ids = new Set(packageIds);
  const hooks: DeployPostInstallHook[] = [];
  for (const line of RELEASE_CUT_PACKAGE_DEPLOY_LINES) {
    if (!line.postInstallHook) continue;
    if (!line.packageIds.some((packageId) => ids.has(packageId))) continue;
    hooks.push({
      id: line.postInstallHook.id,
      packageIds: [...line.packageIds],
      npmScript: line.postInstallHook.npmScript,
      args: [...line.postInstallHook.args],
      requiresEnv: line.postInstallHook.requiresEnv,
      summary: line.postInstallHook.summary,
    });
  }
  return hooks;
}

export function writeDeployHooksFile(destRoot: string, packageIds: readonly string[]): void {
  const body = {
    schema: 'deploy-hooks',
    hooks: deployHooksForPackageIds(packageIds),
  };
  fs.writeFileSync(path.join(destRoot, 'deploy-hooks.json'), `${JSON.stringify(body, null, 2)}\n`, 'utf8');
}
