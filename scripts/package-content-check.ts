/**
 * The manifest and assistant content check install runs, for `appendo-platform pack`. The platform release bundles
 * this file into the tarball as bin/content-check.mjs.
 */
import { checkPackageAssistantContent } from '../src/core/packages/packageAgentContent';
import { validateManifest, type PackageManifest } from '../src/core/packages/PackageManifestValidator';

/** Problems that would make install refuse the package; empty when it is fine. */
export function packageContentProblems(
  manifest: PackageManifest,
  readEntry: (entry: string) => string | null,
): string[] {
  const { valid, errors } = validateManifest(manifest);
  if (!valid) return errors;
  const check = checkPackageAssistantContent(manifest.id, manifest, readEntry);
  return check.ok ? [] : [check.error, ...check.details];
}
