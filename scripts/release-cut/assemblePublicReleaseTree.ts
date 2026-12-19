#!/usr/bin/env tsx
/**
 * Assembles a publishable public tree: scrubbed source + dist build (no bundled packages).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { assertPublicOssReleaseScope } from './assertPublicOssReleaseScope';
import { assertPublicSnapshotExportClean, copyPublicReleaseDist } from './ossPublicSnapshotGuard';
import { normalizeExportedTreeModes } from './artifacts';
import { appendoReleaseStagingDir, APPENDO_RELEASE_REPO_NAME } from './appendoReleaseRepo';
import { renderPublicReleaseReadme } from './renderPublicReleaseReadme';
import { copyReleaseCutSourceSnapshot } from './releaseCutSourceSnapshot';
import { materializeDeployTargetArtifacts } from './materializeDeployTargetArtifacts';
import { writeDeployHooksFile } from './writeDeployHooksFile';
import { copyOssCommunityFiles } from './copyOssCommunityFiles';
import { readReleaseCutVersions, releaseCutRepoRoot } from './versionManifest';

const REPO_ROOT = releaseCutRepoRoot();

function copySourceSnapshot(destRoot: string): void {
  copyReleaseCutSourceSnapshot({
    repoRoot: REPO_ROOT,
    destRoot,
    mode: 'oss',
    cloneProfileId: 'oss',
    sourceReadmeLines: [
      'AppEndO public source snapshot.',
      'Private vertical package paths and pack tooling are excluded.',
      'Isolated dev: see CLONE_PROFILE.md and settings.recommended.json (database AppEndORelease).',
      'Install: npm ci && npm run build',
    ],
  });
}

function rebuildOssDistFromSource(sourceRoot: string, destRoot: string): void {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const run = (args: string[]) => {
    const result = spawnSync(npmCmd, args, {
      cwd: sourceRoot,
      stdio: 'inherit',
      env: process.env,
      shell: process.platform === 'win32',
    });
    if (result.status !== 0) {
      throw new Error(`Public snapshot \`${args.join(' ')}\` failed in ${sourceRoot}`);
    }
  };
  console.log('[release-cut] Installing and building the scrubbed public source so dist/ has no private vertical bundles.');
  run(['ci', '--no-audit', '--no-fund']);
  run(['run', 'build']);
  const built = path.join(sourceRoot, 'dist');
  copyPublicReleaseDist(built, path.join(destRoot, 'dist'));
  fs.rmSync(path.join(sourceRoot, 'node_modules'), { recursive: true, force: true });
  fs.rmSync(built, { recursive: true, force: true });
}

function copyDistBuild(destRoot: string): void {
  const srcDist = path.join(REPO_ROOT, 'dist');
  if (!fs.existsSync(path.join(srcDist, 'server.cjs'))) {
    throw new Error('Missing dist/server.cjs — run npm run build first');
  }
  copyPublicReleaseDist(srcDist, path.join(destRoot, 'dist'));
}

function main(): void {
  const cutVersions = readReleaseCutVersions();
  const version = cutVersions.platform;
  const outDir = appendoReleaseStagingDir(REPO_ROOT, version);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  copyDistBuild(outDir);
  copySourceSnapshot(outDir);

  const manifest = {
    platformVersion: version,
    bundledPackageIds: [] as string[],
    packageArtifacts: [] as Array<{ packageId: string; fileName: string; sha256: string }>,
    createdAt: new Date().toISOString(),
    contents: [
      'source/',
      'dist/',
      'MANIFEST.json',
      'README-PUBLISH.md',
      'CONTRIBUTING.md',
      'SECURITY.md',
      'CODE_OF_CONDUCT.md',
      'CHANGELOG.md',
      '.github/',
      'docs/',
      'Dockerfile',
      'docker-compose.yml',
      'docker/',
      'LICENSE',
    ],
  };

  fs.writeFileSync(path.join(outDir, 'MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeDeployHooksFile(
    outDir,
    manifest.packageArtifacts.map((artifact) => artifact.packageId),
  );
  materializeDeployTargetArtifacts(outDir, 'oss');
  copyOssCommunityFiles(REPO_ROOT, outDir);
  rebuildOssDistFromSource(path.join(outDir, 'source'), outDir);
  assertPublicSnapshotExportClean(outDir);
  assertPublicOssReleaseScope(outDir);

  const readme = renderPublicReleaseReadme(version, cutVersions.publicOssPackageIds);
  fs.writeFileSync(path.join(outDir, 'README.md'), readme, 'utf8');
  fs.writeFileSync(
    path.join(outDir, 'README-PUBLISH.md'),
    [
      `# AppEndO public release v${version}`,
      '',
      'See **README.md** for the full public distribution guide.',
      '',
      `Push target: **${APPENDO_RELEASE_REPO_NAME}** on GitHub.`,
      '',
    ].join('\n'),
    'utf8',
  );

  normalizeExportedTreeModes(outDir);
  console.log(`Release staging (push to ${APPENDO_RELEASE_REPO_NAME}): ${outDir}`);
}

main();
