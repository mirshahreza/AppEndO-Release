#!/usr/bin/env tsx
/**
 * Precompile package UI into `<built>/packages-storage-overlay` so the server never runs esbuild.
 * private-vertical's directory version is the content hash.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IS_APPENDO_PLATFORM_REPO } from '../../src/config/appEndoPlatformRepo';
import {
  compilePackageUiModuleSourceDetailed,
  resolvePackageUiSrcRoot,
  usePackageUiSrcRoot,
} from '../../src/server/services/package-runtime/packageUiModuleCompile.service';
import { writePrecompiledPackageOverlay, type OverlayPackage } from './writePrecompiledPackageOverlay';

type VersionsFile = {
  packages: Record<string, string>;
};

async function compileStub(repoRoot: string, source: string, entry: string): Promise<string> {
  const staging = path.join(os.tmpdir(), 'appendo-pkg-ui-overlay');
  const entryPath = path.join(staging, entry);
  fs.mkdirSync(path.dirname(entryPath), { recursive: true });
  fs.writeFileSync(entryPath, source, 'utf8');
  usePackageUiSrcRoot(resolvePackageUiSrcRoot(repoRoot));
  const compiled = await compilePackageUiModuleSourceDetailed(source, {
    entryPath,
    resolveDir: path.dirname(entryPath),
  });
  return compiled.code;
}

export async function materializeDeployPackageOverlay(overlayRoot: string, repoRoot: string): Promise<void> {
  const versions = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'scripts', 'release-cut', 'releaseCutVersions.json'), 'utf8'),
  ) as VersionsFile;
  const packages: OverlayPackage[] = [];
  if (!IS_APPENDO_PLATFORM_REPO && versions.packages['private-vertical']) {
    const privateVerticalBase = versions.packages['private-vertical'] ?? '0.0.0';
    const [{ buildVerticalProductUiSourceFiles }, { verticalProductContentPackageVersion }] = await Promise.all([
      import('../../src/core/packages/verticalProductPackagePackRecipe'),
      import('./verticalProductContentVersion'),
    ]);
    packages.push({
      packageId: 'private-vertical',
      version: verticalProductContentPackageVersion(repoRoot, privateVerticalBase),
      files: buildVerticalProductUiSourceFiles(),
    });
  }
  fs.rmSync(overlayRoot, { recursive: true, force: true });
  await writePrecompiledPackageOverlay({
    overlayRoot,
    packages,
    compile: (source, entry) => compileStub(repoRoot, source, entry),
  });
  console.log(`Precompiled package UI overlay: ${overlayRoot}`);
}

export function assertPublish3ArtifactReady(builtDir: string): void {
  const problems: string[] = [];
  const serverBundle = path.join(builtDir, 'dist', 'server.cjs');
  if (!fs.existsSync(serverBundle)) problems.push('dist/server.cjs');

  if (!IS_APPENDO_PLATFORM_REPO) {
    const verticalProductRuntime = path.join(builtDir, 'packages-storage-overlay', 'runtimes', 'private-vertical');
    if (!fs.existsSync(verticalProductRuntime)) {
      problems.push('packages-storage-overlay/runtimes/private-vertical');
    } else {
      const verticalProductVersions = fs.readdirSync(verticalProductRuntime);
      const hashed = verticalProductVersions.find((name) => /^\d+\.\d+\.\d+\+[0-9a-f]{12}$/.test(name));
      if (!hashed) problems.push('private-vertical runtime directory is not a content-hash version');
    }
  }

  if (!IS_APPENDO_PLATFORM_REPO) {
    const statePath = path.join(builtDir, 'packages-storage-overlay', 'installed', 'private-vertical.install-state.json');
    if (!fs.existsSync(statePath)) {
      problems.push('private-vertical.install-state.json');
    } else {
      const state = JSON.parse(fs.readFileSync(statePath, 'utf8')) as { activeVersion?: string };
      if (!state.activeVersion || !/^\d+\.\d+\.\d+\+[0-9a-f]{12}$/.test(state.activeVersion)) {
        problems.push('private-vertical install state activeVersion is not a content hash');
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`Publish 3 artifact is incomplete:\n- ${problems.join('\n- ')}`);
  }
}

const isMainModule =
  process.argv[1] != null &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMainModule) {
  const overlayRoot = process.argv[2];
  const repoRoot = process.argv[3];
  if (!overlayRoot || !repoRoot) {
    throw new Error('Usage: materializeDeployPackageOverlay.ts <overlayRoot> <repoRoot>');
  }
  materializeDeployPackageOverlay(overlayRoot, repoRoot).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exit(1);
  });
}
