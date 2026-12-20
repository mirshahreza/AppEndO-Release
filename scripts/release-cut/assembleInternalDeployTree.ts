#!/usr/bin/env tsx
/**
 * Private **identity** snapshot: full source + packages (no dist — built on AppEndO-private-vertical, shipped via Built repo).
 */
import fs from 'node:fs';
import path from 'node:path';
import { assertInternalDeployScope } from './assertInternalDeployScope';
import { appendoVerticalProductStagingDir, APPENDO_VERTICAL_PRODUCT_REPO_NAME } from './appendoVerticalProductRepo';
import { verticalProductLineZipSpecs, refreshDeployPackageDir, resolveCurrentDeployZips } from './refreshDeployPackages';
import { renderInternalDeployReadme } from './renderInternalDeployReadme';
import { copyReleaseCutSourceSnapshot } from './releaseCutSourceSnapshot';
import { materializeDeployTargetArtifacts } from './materializeDeployTargetArtifacts';
import { writeDeployHooksFile } from './writeDeployHooksFile';
import { normalizeExportedTreeModes } from './artifacts';
import { materializeVerticalProductDesignerDeploySource } from './materializeVerticalProductDesignerDeploySource';
import { materializeVerticalProductEdgeWorkspaceForDeploy } from './materializeVerticalProductEdgeWorkspaceForDeploy';
import { readReleaseCutVersions, releaseCutRepoRoot } from './versionManifest';
import { ensureVerticalRegistrySnapshotFromWorkspace } from '../../src/server/services/platform-registry-snapshot/ensureFromWorkspace';

const REPO_ROOT = releaseCutRepoRoot();

function copySourceSnapshot(destRoot: string): void {
  copyReleaseCutSourceSnapshot({
    repoRoot: REPO_ROOT,
    destRoot,
    mode: 'full',
    cloneProfileId: 'private-vertical',
    sourceReadmeLines: [
      'AppEndO private deploy source snapshot (includes private-vertical).',
      'private-vertical ZIP was promoted from runtime/package-artifacts — not re-packed during export.',
      'Isolated dev: see CLONE_PROFILE.md and settings.recommended.json (database AppEndOVerticalProduct).',
    ],
  });
}

function main(): void {
  ensureVerticalRegistrySnapshotFromWorkspace();
  const versions = readReleaseCutVersions();
  const version = versions.platform;
  const outDir = appendoVerticalProductStagingDir(REPO_ROOT, version);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const packagesDir = path.join(outDir, 'packages');
  fs.mkdirSync(packagesDir, { recursive: true });

  copySourceSnapshot(outDir);
  materializeVerticalProductDesignerDeploySource(
    REPO_ROOT,
    path.join(outDir, 'source', 'workspace', 'designer'),
  );
  materializeVerticalProductEdgeWorkspaceForDeploy(REPO_ROOT, path.join(outDir, 'source', 'workspace'));

  const manifest = {
    platformVersion: version,
    verticalProductVersion: versions.packages['private-vertical'],
    bundledPackageIds: [] as string[],
    verticalProductPromoteMode: 'reuse-zip' as const,
    packageArtifacts: [] as Array<{ packageId: string; fileName: string; sha256: string }>,
    createdAt: new Date().toISOString(),
    contents: ['source/', 'packages/', 'MANIFEST.json', 'deploy-hooks.json', 'README.md'],
    buildPipeline: 'identity-only' as const,
  };

  const copied = refreshDeployPackageDir(
    packagesDir,
    resolveCurrentDeployZips(REPO_ROOT, verticalProductLineZipSpecs(versions.packages)),
  );
  for (const zip of copied) {
    manifest.bundledPackageIds.push(zip.packageId);
    manifest.packageArtifacts.push(zip);
  }

  fs.writeFileSync(path.join(outDir, 'MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeDeployHooksFile(outDir, manifest.bundledPackageIds);
  materializeDeployTargetArtifacts(outDir, 'private-vertical');
  const gitAttributesTemplate = path.join(
    REPO_ROOT,
    'scripts',
    'release-cut',
    'templates',
    'clone-private-vertical-repo.gitattributes',
  );
  if (fs.existsSync(gitAttributesTemplate)) {
    fs.copyFileSync(gitAttributesTemplate, path.join(outDir, '.gitattributes'));
  }
  assertInternalDeployScope(outDir);

  const readme = renderInternalDeployReadme(version, versions.packages['private-vertical'] ?? '', manifest.bundledPackageIds);
  fs.writeFileSync(path.join(outDir, 'README.md'), readme, 'utf8');
  normalizeExportedTreeModes(outDir);

  console.log(`private-vertical staging (push to ${APPENDO_VERTICAL_PRODUCT_REPO_NAME}): ${outDir}`);
}

main();
