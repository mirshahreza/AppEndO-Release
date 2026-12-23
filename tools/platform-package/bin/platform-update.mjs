/**
 * Check and upgrade a package's @appendo/platform pin.
 * Ships inside the prebuilt tarball. Does not read platform source.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const PLATFORM_RELEASE_REPO = 'mirshahreza/AppEndO-Release';
export const PLATFORM_PACKAGE_NAME = '@appendo/platform';

export function parseVersionSpec(spec) {
  if (typeof spec !== 'string' || !spec) return null;
  const named = spec.match(/appendo-platform-(\d+\.\d+\.\d+)\.tgz/);
  if (named) return named[1];
  const tagged = spec.match(/\/v(\d+\.\d+\.\d+)(?:\/|$)/);
  if (tagged) return tagged[1];
  return null;
}

export function compareVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

export function latestVersion(tags) {
  let best = null;
  for (const tag of tags) {
    const match = String(tag).trim().match(/^v?(\d+\.\d+\.\d+)$/);
    if (!match) continue;
    if (!best || compareVersions(best, match[1]) < 0) best = match[1];
  }
  return best;
}

export function platformDependencyUrl(version, repo = PLATFORM_RELEASE_REPO) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Platform version must be X.Y.Z: ${version}`);
  return `https://github.com/${repo}/releases/download/v${version}/appendo-platform-${version}.tgz`;
}

export function readPinnedPlatform(pkg) {
  for (const field of ['devDependencies', 'dependencies']) {
    const spec = pkg?.[field]?.[PLATFORM_PACKAGE_NAME];
    if (typeof spec === 'string' && spec) return { field, spec, version: parseVersionSpec(spec) };
  }
  return null;
}

export function checkPlatformUpdate(pkg, tags) {
  const pinned = readPinnedPlatform(pkg);
  if (!pinned?.version) throw new Error(`This package does not pin ${PLATFORM_PACKAGE_NAME}.`);
  const latest = latestVersion(tags);
  if (!latest) throw new Error(`${PLATFORM_RELEASE_REPO} has no published vX.Y.Z tag.`);
  return { pinned: pinned.version, latest, updateAvailable: compareVersions(pinned.version, latest) < 0 };
}

/** Replace only the @appendo/platform spec. */
export function applyPlatformDependency(pkg, version, repo = PLATFORM_RELEASE_REPO) {
  const url = platformDependencyUrl(version, repo);
  const next = { ...pkg };
  const field = readPinnedPlatform(pkg)?.field ?? 'devDependencies';
  next[field] = { ...(pkg[field] ?? {}), [PLATFORM_PACKAGE_NAME]: url };
  return next;
}

export function formatCheck(report) {
  return `pinned\t${report.pinned}\nlatest\t${report.latest}\n${report.updateAvailable ? 'update available' : 'up to date'}`;
}

export async function listPublishedPlatformVersions(options = {}) {
  const repo = options.repo ?? PLATFORM_RELEASE_REPO;
  const headers = { 'User-Agent': 'appendo-platform', Accept: 'application/vnd.github+json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const response = await fetch(`https://api.github.com/repos/${repo}/tags?per_page=100`, { headers });
  if (!response.ok) throw new Error(`Could not list ${repo} tags (${response.status}).`);
  const tags = await response.json();
  if (!Array.isArray(tags)) throw new Error(`Could not list ${repo} tags.`);
  return tags.map((tag) => tag.name).filter((name) => typeof name === 'string');
}

export function readPackageJson(packageDir) {
  const file = path.join(packageDir, 'package.json');
  if (!fs.existsSync(file)) throw new Error(`No package.json in ${packageDir}.`);
  return { file, pkg: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

export function writePackageJson(file, pkg) {
  fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
}

export function npmInstall(packageDir) {
  // On Windows a bare `npm` is npm.cmd, which spawnSync cannot start without a shell; `npm run` names npm's own script.
  const npmCli = process.env.npm_execpath?.trim();
  const viaNode = npmCli && /\.[cm]?js$/i.test(npmCli);
  const child = viaNode
    ? spawnSync(process.execPath, [npmCli, 'install'], { cwd: packageDir, stdio: 'inherit' })
    : spawnSync('npm install', { cwd: packageDir, stdio: 'inherit', shell: true });
  if (child.status !== 0) throw new Error('npm install failed.');
}
