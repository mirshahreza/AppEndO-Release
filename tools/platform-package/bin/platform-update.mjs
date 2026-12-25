/**
 * Check and upgrade a package's @appendo/platform pin.
 * Ships inside the prebuilt tarball. Does not read platform source.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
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

/** The sha256 the publisher wrote into the release text; null for a release made without one. */
export function publishedSha256(releaseBody) {
  return /(?:^|\n)sha256:([0-9a-f]{64})(?:\s|$)/.exec(String(releaseBody ?? ''))?.[1] ?? null;
}

/**
 * Downloads the release file once and compares it with the published sha256, before package.json changes.
 * Returns the npm integrity of those exact bytes, or null (with a warning) when the release names no sha256.
 */
export async function verifyPlatformTarball(version, options = {}) {
  const repo = options.repo ?? PLATFORM_RELEASE_REPO;
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = { 'User-Agent': 'appendo-platform', Accept: 'application/vnd.github+json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const url = platformDependencyUrl(version, repo);
  const release = await fetchImpl(`https://api.github.com/repos/${repo}/releases/tags/v${version}`, { headers });
  if (!release.ok) throw new Error(`Could not read release v${version} of ${repo} (${release.status}). Nothing was changed.`);
  const expected = publishedSha256((await release.json()).body);
  if (!expected) {
    console.warn(`WARNING: release v${version} names no sha256, so the file could not be checked.`);
    return null;
  }
  const file = await fetchImpl(url);
  if (!file.ok) throw new Error(`Could not download ${url} (${file.status}). Nothing was changed.`);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== expected) {
    throw new Error(`${url} is not the file the release names (sha256 differs). Nothing was changed.`);
  }
  return `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`;
}

/** npm downloads the file itself: what it locked must be the file that was checked. */
export function assertInstalledIntegrity(packageDir, integrity) {
  if (!integrity) return;
  const lockFile = path.join(packageDir, 'package-lock.json');
  const lock = fs.existsSync(lockFile) ? JSON.parse(fs.readFileSync(lockFile, 'utf8')) : null;
  const locked = lock?.packages?.[`node_modules/${PLATFORM_PACKAGE_NAME}`]?.integrity;
  if (!locked) {
    console.warn('WARNING: package-lock.json has no integrity for the platform, so the installed file could not be compared.');
    return;
  }
  if (locked !== integrity) throw new Error('npm installed a different platform file than the one that was checked. Do not start it; delete node_modules and package-lock.json changes, then try again.');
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
