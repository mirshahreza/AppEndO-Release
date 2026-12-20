import fs from 'node:fs';
import path from 'node:path';

/** Top-level files a complete private-vertical (internal) deploy export must ship. */
export const INTERNAL_DEPLOY_REQUIRED_FILES = [
  'DEPLOY.md',
  'MANIFEST.json',
  'README.md',
  'deploy-hooks.json',
  'deploy.target.example.json',
] as const;

/**
 * Refuse to sync a partial staging tree into a publish clone.
 * Incremental sync deletes clone files that are missing from staging, so an
 * incomplete export would strip packages/ and deploy metadata.
 */
export function assertStagingContains(stagingDir: string, requiredRelPaths: readonly string[]): void {
  const missing: string[] = [];
  for (const rel of requiredRelPaths) {
    const abs = path.join(stagingDir, rel);
    if (rel.endsWith('/')) {
      if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
        missing.push(rel);
        continue;
      }
      const hasFile = fs.readdirSync(abs).some((name) => fs.statSync(path.join(abs, name)).isFile());
      if (!hasFile) missing.push(`${rel} (empty)`);
      continue;
    }
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      missing.push(rel);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Incomplete deploy staging at ${stagingDir}; missing: ${missing.join(', ')}. Refusing to sync so the clone is not stripped.`,
    );
  }
}

export function assertInternalDeployStagingComplete(
  stagingDir: string,
  expectedPackageZipNames: readonly string[] = [],
): void {
  const required = [
    ...INTERNAL_DEPLOY_REQUIRED_FILES,
    'packages/',
    ...expectedPackageZipNames.map((name) => `packages/${name}`),
  ];
  assertStagingContains(stagingDir, required);
}
