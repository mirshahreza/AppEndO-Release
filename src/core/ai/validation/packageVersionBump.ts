import fs from 'fs';
import path from 'path';
import type { ChangeSet, ProposalViolation } from '../../../shared/api/contracts/ai/agentTypes';
import { getRepoRoot } from '../tools/pathAllowlist';
import {
  bumpPatchVersion,
  compareVersions,
  PACKAGE_MANIFEST_FILE,
  readManifestVersionFromContent,
  resolveEndoWriteTarget,
} from '../tools/endoWriteScope';

/**
 * #201 — every change to a package must raise that package's version. The proposal builder adds
 * a patch bump to the package manifest when the agent did not; the validator refuses proposals
 * that change a package without a higher version.
 */

type FilePatch = Extract<ChangeSet, { kind: 'file_patch' }>;

const manifestPathFor = (packageId: string): string => `packages/${packageId}/${PACKAGE_MANIFEST_FILE}`;

const readDiskManifest = (packageId: string): string | undefined => {
  const absolute = path.join(path.resolve(getRepoRoot()), manifestPathFor(packageId));
  try {
    return fs.readFileSync(absolute, 'utf8');
  } catch {
    return undefined;
  }
};

const setManifestVersion = (content: string, version: string): string => (
  /"version"\s*:\s*"[^"]*"/.test(content)
    ? content.replace(/"version"\s*:\s*"[^"]*"/, `"version": "${version}"`)
    : content
);

/** Package ids changed by the proposal (manifest-only edits count too). */
const touchedPackageIds = (changeSets: ChangeSet[]): Set<string> => {
  const ids = new Set<string>();
  changeSets.forEach((changeSet) => {
    if (changeSet.kind !== 'file_patch') return;
    const target = resolveEndoWriteTarget(changeSet.path);
    if (target.ok && target.area === 'package' && !target.isManifest) ids.add(target.packageId);
  });
  return ids;
};

const findManifestChangeSet = (changeSets: ChangeSet[], packageId: string): FilePatch | undefined => (
  changeSets.find((changeSet): changeSet is FilePatch => (
    changeSet.kind === 'file_patch' && changeSet.path === manifestPathFor(packageId)
  ))
);

export const addPackageVersionBumps = (changeSets: ChangeSet[]): ChangeSet[] => {
  const result = [...changeSets];
  touchedPackageIds(changeSets).forEach((packageId) => {
    const diskManifest = readDiskManifest(packageId);
    if (diskManifest === undefined) return; // new package — the agent writes its manifest.
    const diskVersion = readManifestVersionFromContent(diskManifest);
    if (!diskVersion) return;
    const bumped = bumpPatchVersion(diskVersion);
    const existing = findManifestChangeSet(result, packageId);
    if (existing) {
      const draftedVersion = readManifestVersionFromContent(existing.content);
      if (draftedVersion && compareVersions(draftedVersion, diskVersion) > 0) return;
      const index = result.indexOf(existing);
      result[index] = { ...existing, content: setManifestVersion(existing.content, bumped) };
      return;
    }
    result.push({
      id: `cs-version-${packageId}`,
      kind: 'file_patch',
      title: `Package version: ${packageId} ${diskVersion} → ${bumped}`,
      path: manifestPathFor(packageId),
      beforeContent: diskManifest,
      content: setManifestVersion(diskManifest, bumped),
    });
  });
  return result;
};

export const validatePackageVersionBumps = (changeSets: ChangeSet[]): ProposalViolation[] => {
  const violations: ProposalViolation[] = [];
  touchedPackageIds(changeSets).forEach((packageId) => {
    const manifest = findManifestChangeSet(changeSets, packageId);
    const diskManifest = readDiskManifest(packageId);
    const draftedVersion = manifest ? readManifestVersionFromContent(manifest.content) : null;
    if (diskManifest === undefined) {
      if (!draftedVersion) {
        violations.push({
          id: `package-manifest-${packageId}`,
          severity: 'error',
          message: `New package "${packageId}" needs ${manifestPathFor(packageId)} with a version.`,
          ruleId: 'endo.package-version-bump',
        });
      }
      return;
    }
    const diskVersion = readManifestVersionFromContent(diskManifest) ?? '0.0.0';
    if (!draftedVersion || compareVersions(draftedVersion, diskVersion) <= 0) {
      violations.push({
        id: `package-version-${packageId}`,
        severity: 'error',
        message: `Package "${packageId}" changes but its version (${diskVersion}) is not raised in ${manifestPathFor(packageId)}.`,
        ruleId: 'endo.package-version-bump',
      });
    }
  });
  return violations;
};
