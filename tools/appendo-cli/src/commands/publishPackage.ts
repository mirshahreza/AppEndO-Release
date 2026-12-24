import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { satisfiesVersionRange } from '../../../../src/core/packages/DependencyResolver';
import { fieldsPackagePackLeavesOut } from '../../../../scripts/package-pack-fields';
import type { CatalogPackageVersion, PackageCatalog } from '../../../../src/shared/packages/packageCatalog';
import { editCatalog, readCatalogSigner, type CatalogDeps } from '../catalogRepo';
import {
  addPackageVersion,
  assertPublicPackage,
  checkAgainstCatalog,
  copyListingImages,
  findPackageContentProblems,
  inspectPackageZip,
  LISTING_FILE,
  readPackageListing,
} from '../packagePublish';
import { npmSpawnArgs } from '../publishPlatform';
import { CliError, git, GIT_MAX_BUFFER, repoRoot, type Args } from '../util';

export type InstallCheck = { zip: string; previous?: string; dependencies: string[] };

export type PublishPackageDeps = CatalogDeps & {
  repoRoot?: string;
  pack?: (root: string, packageDir: string, env: NodeJS.ProcessEnv) => void;
  /** Installs the package on a throwaway platform; throws when that fails. */
  installCheck?: (root: string, check: InstallCheck, env: NodeJS.ProcessEnv) => Promise<string>;
};

/**
 * The packer that ships everything the package has: `package:pack` of this checkout, or the one of the
 * platform release the package is built on when it has a portal, a culture folder and the like.
 */
export function packCommand(root: string, packageDir: string, env: NodeJS.ProcessEnv): { command: string; args: string[]; cwd: string } {
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'appendo.package.json'), 'utf8')) as object;
  const leftOut = fieldsPackagePackLeavesOut(manifest);
  if (leftOut.length === 0) {
    const [command, args] = npmSpawnArgs(['run', '--silent', 'package:pack', '--', packageDir], env);
    return { command, args, cwd: root };
  }
  const packer = path.join(packageDir, 'node_modules/@appendo/platform/bin/appendo-platform.mjs');
  if (!fs.existsSync(packer)) {
    throw new CliError(`${leftOut.map((field) => `"${field}"`).join(', ')} needs the packer of @appendo/platform, which is not installed in ${packageDir}. Run "npm install" there first.`);
  }
  return { command: process.execPath, args: [packer, 'pack', '--package', '.'], cwd: packageDir };
}

export function packPackage(root: string, packageDir: string, env: NodeJS.ProcessEnv): void {
  const { command, args, cwd } = packCommand(root, packageDir, env);
  const child = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
  if (child.status !== 0) throw new CliError(`Packing failed:\n${(child.stderr || child.stdout || '').slice(-3000)}`);
}

export async function runInstallCheck(root: string, check: InstallCheck, env: NodeJS.ProcessEnv): Promise<string> {
  const args = [
    path.join(root, 'node_modules/tsx/dist/cli.mjs'), '--import', './scripts/tsx-css-register.mjs', 'scripts/ci/package-publish-check.ts',
    '--zip', check.zip,
    ...(check.previous ? ['--previous', check.previous] : []),
    ...check.dependencies.flatMap((zip) => ['--dependency', zip]),
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env });
    let output = '';
    const collect = (chunk: Buffer): void => { output += chunk.toString('utf8'); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', reject);
    child.on('close', (code) => {
      const result = output.split(/\r?\n/).find((line) => line.startsWith('OK '));
      if (code === 0 && result) resolve(result);
      else reject(new CliError(`The ${check.previous ? 'update' : 'install'} test failed:\n${output.trim().slice(-2500)}`));
    });
  });
}

/** ZIPs of what the package needs, each after its own dependencies. */
export function dependencyZips(dir: string, catalog: PackageCatalog, dependencies: CatalogPackageVersion['dependencies']): string[] {
  const zips: string[] = [];
  const seen = new Set<string>();
  const add = (list: CatalogPackageVersion['dependencies']): void => {
    for (const { packageId, versionRange } of list) {
      if (seen.has(packageId)) continue;
      seen.add(packageId);
      const version = catalog.packages.find((item) => item.id === packageId)?.versions
        .find((item) => !item.withdrawn && satisfiesVersionRange(item.version, versionRange));
      if (!version) throw new CliError(`${packageId} ${versionRange} is not public.`);
      add(version.dependencies);
      zips.push(path.join(dir, version.file));
    }
  };
  add(dependencies);
  return zips;
}

export async function publishPackageCommand(args: Args, deps: PublishPackageDeps = {}): Promise<number> {
  const env = deps.env ?? process.env;
  const log = deps.log ?? ((line: string) => console.log(line));
  const root = deps.repoRoot ?? repoRoot();
  const packageDir = path.resolve(args.positional[0] ?? '');
  const manifestFile = path.join(packageDir, 'appendo.package.json');
  if (!args.positional[0] || !fs.existsSync(manifestFile)) throw new CliError('Usage: appendo publish-package <package repo folder> [--push | --dest <dir>]');
  const { id, version } = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as { id: string; version: string };

  // Cheap refusals first: nothing is packed or cloned for a package that cannot be published.
  assertPublicPackage(root, id);
  readCatalogSigner(env);
  if (!deps.installCheck && !env.MSSQL_SA_PASSWORD) {
    throw new CliError('MSSQL_SA_PASSWORD (and MSSQL_HOST) is needed: every package is installed on a throwaway database before it is published.');
  }
  if (git(packageDir, ['status', '--porcelain'])) throw new CliError(`${packageDir} has uncommitted changes. Publish only a committed version.`);
  const listing = readPackageListing(packageDir);
  const change = listing.changes[version];
  if (!change) throw new CliError(`${LISTING_FILE} has no "changes" for version ${version}.`);
  const listingProblems = findPackageContentProblems([{ name: LISTING_FILE, text: fs.readFileSync(path.join(packageDir, LISTING_FILE), 'utf8') }]);
  if (listingProblems.length > 0) throw new CliError(`The listing cannot be public:\n- ${listingProblems.join('\n- ')}`);

  log(`publish-package ${id} ${version} (${git(packageDir, ['rev-parse', '--short', 'HEAD'])})`);
  (deps.pack ?? packPackage)(root, packageDir, env);
  const zipPath = path.join(packageDir, 'dist', `${id}-${version}.zip`);
  const inspected = inspectPackageZip(zipPath);
  if (inspected.manifest.id !== id || inspected.manifest.version !== version) throw new CliError('The packed ZIP is not this package version.');
  log(`ZIP ${(inspected.sizeBytes / 1024).toFixed(0)} KB, sha256 ${inspected.sha256}`);

  await editCatalog(args, deps, async ({ dir, catalog, now }) => {
    const dependencies = checkAgainstCatalog(catalog, inspected.manifest);
    const previous = catalog.packages.find((item) => item.id === id)?.versions.find((item) => !item.withdrawn);
    const base = { zip: zipPath, dependencies: dependencyZips(dir, catalog, dependencies) };
    const checks: InstallCheck[] = [base, ...(previous ? [{ ...base, previous: path.join(dir, previous.file) }] : [])];
    log(`Testing ${previous ? `a fresh install and the update from ${previous.version}` : 'a fresh install'} on throwaway databases.`);
    const results = await Promise.all(checks.map((check) => (deps.installCheck ?? runInstallCheck)(root, check, env)));
    results.forEach((line) => log(line));

    const file = `packages/${id}/${version}/${id}-${version}.zip`;
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.copyFileSync(zipPath, path.join(dir, file));
    return {
      catalog: addPackageVersion(catalog, id, listing, copyListingImages(packageDir, dir, id, listing), {
        version,
        releasedAt: now,
        requiredAppVersion: inspected.manifest.requiredAppVersion,
        dependencies,
        file,
        sizeBytes: inspected.sizeBytes,
        sha256: inspected.sha256,
        security: change.security === true,
        notes: change.notes,
        contents: inspected.contents,
      }),
      message: `${id} ${version}`,
    };
  });
  return 0;
}
