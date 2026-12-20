/**
 * Release-cut package publish defaults: reuse zips already on disk.
 * Rebuild only when the operator passes --build-packages.
 */

export type BuildPackagesSelection = {
  /** True when the operator passed --build-packages. */
  enabled: boolean;
  /** null means every required package. */
  ids: string[] | null;
};

export function parseBuildPackagesFlag(argv: readonly string[], knownIds: readonly string[]): BuildPackagesSelection {
  let enabled = false;
  let raw: string | null = null;
  let sawValue = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--build-packages') {
      enabled = true;
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        raw = next;
        sawValue = true;
        i += 1;
      }
    } else if (arg.startsWith('--build-packages=')) {
      enabled = true;
      raw = arg.slice('--build-packages='.length);
      sawValue = true;
    }
  }

  if (!enabled) return { enabled: false, ids: [] };
  if (!sawValue || raw == null || raw.trim() === '') {
    return { enabled: true, ids: null };
  }

  const ids = raw.split(',').map((item) => item.trim()).filter(Boolean);
  const unknown = ids.filter((id) => !knownIds.includes(id));
  if (unknown.length > 0) {
    throw new Error(
      `Unknown --build-packages id: ${unknown.join(', ')}. Known: ${knownIds.join(', ')}.`,
    );
  }
  return { enabled: true, ids };
}

export function requiredReleasePackageIds(input: {
  publishPackageIds: readonly string[];
  publicOssPackageIds: readonly string[];
  skipOss: boolean;
}): string[] {
  const oss = input.skipOss ? [] : input.publicOssPackageIds;
  return [...new Set([...input.publishPackageIds, ...oss])];
}

export function resolveBuildPackageIds(selection: BuildPackagesSelection, requiredIds: readonly string[]): string[] {
  if (!selection.enabled) return [];
  if (selection.ids == null) return [...requiredIds];
  return selection.ids.filter((id) => requiredIds.includes(id));
}

export function missingPackageArtifactMessage(packageId: string, globs: readonly string[]): string {
  return [
    `Missing package zip for ${packageId} (${globs.join(', ')}).`,
    'Release cut does not rebuild packages unless you pass --build-packages',
    `or --build-packages=${packageId}.`,
  ].join(' ');
}
