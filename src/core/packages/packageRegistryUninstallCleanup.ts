import { readDeploymentApplied } from './PackageFileStore';

/** Navigation file id for a vertical-app deployment (shell key), when recorded. */
export function resolvePackageNavigationFileId(packageId: string): string | null {
  const applied = readDeploymentApplied(packageId);
  if (!applied || applied.kind !== 'vertical-app') {
    return null;
  }
  const shellKey = applied.capabilities.shell.key?.trim();
  return shellKey || null;
}