import { resolveInstallDependencies } from '../../../core/packages/DependencyResolver';
import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import type { DependencyGraph } from '../../../core/packages/DependencyResolver';
import {
  detectDependentsRefusing,
  detectReverseDependencies,
  getDependencyGraph as readDependencyGraph,
  getInstalledDependencyInputs,
  writeDependencyGraph,
} from '../../domain/package-domain/dependencyGraphRepository';
import { getInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import type { PackageLifecycleResult } from '../../domain/package-domain/types';

export interface PackageDependencyService {
  /** `planned`: versions that will be installed first, by package id. */
  checkInstallDependencies(packageId: string, manifest: PackageManifest, planned?: ReadonlyMap<string, string>): PackageLifecycleResult | null;
  checkReverseDependencies(packageId: string, installedVersion: string): PackageLifecycleResult | null;
  /** Another version may take the place of an installed one only when every package that needs it accepts it. */
  checkReplacement(packageId: string, nextVersion: string): PackageLifecycleResult | null;
  refreshGraph(): void;
  getGraph(): DependencyGraph;
}

class DefaultPackageDependencyService implements PackageDependencyService {
  checkInstallDependencies(
    packageId: string,
    manifest: PackageManifest,
    planned?: ReadonlyMap<string, string>,
  ): PackageLifecycleResult | null {
    const resolution = resolveInstallDependencies(
      packageId,
      manifest,
      new Map([...getInstalledVersionsMap(), ...(planned ?? [])]),
      getInstalledDependencyInputs(),
    );
    const depIssues = [...resolution.missing, ...resolution.conflicts, ...resolution.cycles];
    if (depIssues.length === 0) {
      return null;
    }

    const msg = resolution.missing.length > 0
      ? 'Dependency requirements were not satisfied.'
      : resolution.conflicts.length > 0
        ? 'Dependency version constraints were not satisfied.'
        : 'Dependency cycle was detected.';

    return {
      success: false,
      error: msg,
      code: resolution.missing.length > 0
        ? 'dependency_missing'
        : resolution.conflicts.length > 0
          ? 'dependency_conflict'
          : 'dependency_cycle',
      details: depIssues,
      operation: 'install',
    };
  }

  checkReverseDependencies(packageId: string, installedVersion: string): PackageLifecycleResult | null {
    const reverseDeps = detectReverseDependencies(packageId, installedVersion);
    if (reverseDeps.length === 0) {
      return null;
    }

    const msg = `Uninstall blocked. Required by: ${reverseDeps.join(', ')}`;
    return {
      success: false,
      error: msg,
      code: 'reverse_dependency_blocked',
      details: reverseDeps,
      operation: 'uninstall',
    };
  }

  checkReplacement(packageId: string, nextVersion: string): PackageLifecycleResult | null {
    const refusing = detectDependentsRefusing(packageId, nextVersion);
    if (refusing.length === 0) return null;
    return {
      success: false,
      error: `Version ${nextVersion} does not fit packages that need this one: ${refusing.join(', ')}`,
      code: 'reverse_dependency_blocked',
      details: refusing,
      operation: 'reinstall',
    };
  }

  refreshGraph(): void {
    writeDependencyGraph();
  }

  getGraph(): DependencyGraph {
    return readDependencyGraph();
  }
}

export const createPackageDependencyService = (): PackageDependencyService =>
  new DefaultPackageDependencyService();
