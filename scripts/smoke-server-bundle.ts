import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Subpath that crashes a CommonJS server: lucide ships it as ESM only. */
export const FORBIDDEN_SERVER_LUCIDE_DYNAMIC = 'lucide-react/dynamic';

export const SERVER_BUNDLE_SMOKE_ENV = 'APPENDO_SERVER_BUNDLE_SMOKE';

export function serverBundleReferencesLucideDynamic(source: string): boolean {
  return source.includes(FORBIDDEN_SERVER_LUCIDE_DYNAMIC);
}

export function assertServerBundleOmitsLucideDynamic(serverBundlePath: string): void {
  const source = fs.readFileSync(serverBundlePath, 'utf8');
  if (serverBundleReferencesLucideDynamic(source)) {
    throw new Error(
      `${serverBundlePath} references ${FORBIDDEN_SERVER_LUCIDE_DYNAMIC}. `
      + 'The CommonJS server bundle cannot load that ESM-only subpath.',
    );
  }
}

/**
 * Load the built server bundle in Node. Module evaluation runs every top-level
 * require; APPENDO_SERVER_BUNDLE_SMOKE stops index.ts before it listens.
 * A missing native module throws here, which is what rolled back production.
 */
export function loadBuiltServerBundle(repoRoot: string, serverBundlePath?: string): void {
  const bundlePath = serverBundlePath ?? path.join(repoRoot, 'dist', 'server.cjs');
  if (!fs.existsSync(bundlePath)) {
    throw new Error(`Missing ${bundlePath}. Run the server bundle build first.`);
  }
  assertServerBundleOmitsLucideDynamic(bundlePath);
  const result = spawnSync(
    process.execPath,
    ['-e', 'require(process.argv[1])', bundlePath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        [SERVER_BUNDLE_SMOKE_ENV]: '1',
      },
      timeout: 60_000,
    },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    const detail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    throw new Error(
      `dist/server.cjs failed to load (exit ${result.status ?? 'null'}).\n${detail}`,
    );
  }
}
