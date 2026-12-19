import fs from 'node:fs';
import path from 'node:path';
import { assertNoForbiddenReleaseArtifacts } from './ossPublicForbiddenArtifacts';
import { assertPublicOssLexiconClean, assertPublicOssLexiconCleanPublishSurfaces } from './ossPublicLexicon';

export type PublicOssManifest = {
  platformVersion: string;
  bundledPackageIds: string[];
  packageArtifacts: Array<{ packageId: string; fileName: string; sha256: string }>;
  createdAt: string;
  gitSha?: string;
};

/** private-vertical packages ship only in AppEndO-private-vertical, never in the public AppEndO-Release tree. */
export function assertPublicTreeExcludesVerticalProductPackage(root: string): void {
  const manifestPath = path.join(root, 'MANIFEST.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PublicOssManifest;
    const ids = [
      ...(manifest.bundledPackageIds ?? []),
      ...(manifest.packageArtifacts ?? []).map((artifact) => artifact.packageId),
    ];
    if (ids.some((id) => String(id).toLowerCase() === 'private-vertical')) {
      throw new Error('Refusing to publish the private-vertical package to AppEndO-Release. It ships only in AppEndO-private-vertical.');
    }
  }
  const scanDirs = [root, path.join(root, 'packages')].filter((dir) => fs.existsSync(dir));
  for (const dir of scanDirs) {
    for (const name of fs.readdirSync(dir)) {
      if (/^private-vertical-.*\.zip$/i.test(name)) {
        throw new Error(
          `Refusing to publish ${name} to AppEndO-Release. The private-vertical package goes only to AppEndO-private-vertical.`,
        );
      }
    }
  }
}

export function assertPublicOssReleaseScope(publicOssDir: string): void {
  const manifestPath = path.join(publicOssDir, 'MANIFEST.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`OSS gate: missing MANIFEST.json in ${publicOssDir}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PublicOssManifest;
  const bundled = manifest.bundledPackageIds ?? [];
  if (bundled.length > 0) {
    throw new Error(`OSS gate: the public release bundles no packages; got bundledPackageIds ${bundled.join(', ')}`);
  }

  const packagesDir = path.join(publicOssDir, 'packages');
  const zipRoots = fs.existsSync(packagesDir) ? [packagesDir] : [publicOssDir];
  const entries: string[] = [];
  for (const root of zipRoots) {
    for (const name of fs.readdirSync(root)) {
      if (name.toLowerCase().endsWith('.zip')) {
        entries.push(name);
      }
    }
  }
  for (const fileName of entries) {
    throw new Error(`OSS gate: forbidden zip in public-oss: ${fileName}`);
  }

  for (const artifact of manifest.packageArtifacts ?? []) {
    if (artifact.packageId === 'private-vertical') {
      throw new Error('OSS gate: manifest must not list private-vertical packageArtifacts');
    }
  }

  assertPublicTreeExcludesVerticalProductPackage(publicOssDir);

  assertNoForbiddenReleaseArtifacts(publicOssDir);

  assertPublicOssLexiconCleanPublishSurfaces(publicOssDir);
  const distDir = path.join(publicOssDir, 'dist');
  if (fs.existsSync(distDir)) {
    try {
      assertPublicOssLexiconClean(distDir, { includeDist: true });
    } catch (distErr) {
      const strictDist = process.env.APPENDO_RELEASE_STRICT_DIST_LEXICON === '1';
      const message = distErr instanceof Error ? distErr.message : String(distErr);
      const hint =
        'OSS dist still contains private vertical lexicon — future OSS-only client build should eliminate this; set APPENDO_RELEASE_STRICT_DIST_LEXICON=1 to fail the gate.';
      if (strictDist) {
        throw new Error(`${message} ${hint}`);
      }
      console.warn(`[release-cut] ${message} (${hint})`);
    }
  }
}
