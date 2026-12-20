import fs from 'node:fs';
import path from 'node:path';

const hasIndexHtml = (dir: string): boolean => fs.existsSync(path.join(dir, 'index.html'));

/**
 * Where the built client (index.html and assets) is served from in production.
 *
 * `<cwd>/dist` when it holds index.html: the repository and the deploy tree run the server from the
 * directory that contains `dist/`. Otherwise the directory of the running server bundle, when it holds
 * index.html: the `@appendo/platform` tarball ships the client next to `dist/server.cjs`, and a package
 * runs that server from its own working directory. `<cwd>/dist` when neither has a client, as before.
 */
export const resolveClientDistPath = (
  cwd: string = process.cwd(),
  entryScript: string | undefined = process.argv[1],
): string => {
  const fromCwd = path.join(cwd, 'dist');
  if (hasIndexHtml(fromCwd)) return fromCwd;
  if (entryScript) {
    const besideServer = path.dirname(path.resolve(entryScript));
    if (hasIndexHtml(besideServer)) return besideServer;
  }
  return fromCwd;
};

/**
 * The platform registry defaults (mounts, shells, page modules, navigation) copied into a fresh
 * workspace. `<cwd>/src/config/platform-registry` in the repository and the deploy tree; in the
 * `@appendo/platform` tarball they ship as `config/platform-registry`, beside `dist/` (#111).
 */
export const resolvePlatformRegistryDefaultsRoot = (
  cwd: string = process.cwd(),
  entryScript: string | undefined = process.argv[1],
): string => {
  const fromCwd = path.join(cwd, 'src', 'config', 'platform-registry');
  if (fs.existsSync(fromCwd)) return fromCwd;
  if (entryScript) {
    const inPackage = path.join(path.dirname(path.resolve(entryScript)), '..', 'config', 'platform-registry');
    if (fs.existsSync(inPackage)) return inPackage;
  }
  return fromCwd;
};
