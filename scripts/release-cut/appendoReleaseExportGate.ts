export type AppEndOReleaseExportReason = 'with-release' | 'default-off' | 'dry-run' | 'skip-oss' | 'missing-dist';

export type AppEndOReleaseExportDecision = {
  run: boolean;
  reason: AppEndOReleaseExportReason;
};

/**
 * The public export rebuilds the scrubbed tree (`npm ci` + `npm run build`).
 * It runs once, and only when the operator passes --with-release.
 * Pushing AppEndO-Release does not start this export.
 */
export function decideAppEndOReleaseExport(input: {
  skipOss: boolean;
  dryRun: boolean;
  withRelease: boolean;
  hasServerBundle: boolean;
}): AppEndOReleaseExportDecision {
  if (!input.withRelease) return { run: false, reason: 'default-off' };
  if (input.dryRun) return { run: false, reason: 'dry-run' };
  if (input.skipOss) return { run: false, reason: 'skip-oss' };
  if (!input.hasServerBundle) return { run: false, reason: 'missing-dist' };
  return { run: true, reason: 'with-release' };
}

export function appEndOReleaseExportSkipLine(reason: AppEndOReleaseExportReason): string | null {
  switch (reason) {
    case 'with-release':
      return null;
    case 'default-off':
      return '- AppEndO-Release export skipped (pass --with-release to build it once)';
    case 'dry-run':
      return '- AppEndO-Release export skipped (dry-run)';
    case 'skip-oss':
      return '- AppEndO-Release export skipped (--skip-oss)';
    case 'missing-dist':
      return '- AppEndO-Release export skipped (missing dist/server.cjs)';
    default:
      return null;
  }
}
