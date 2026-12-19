import fs from 'node:fs';
import path from 'node:path';
import { wrapPackageUiPrebuiltModule } from '../../src/shared/packages/packageUiPrebuilt';

export type OverlayUiFile = {
  entry: string;
  source: string;
};

export type OverlayPackage = {
  packageId: string;
  version: string;
  files: readonly OverlayUiFile[];
};

export type OverlayCompile = (source: string, entry: string) => Promise<string> | string;

function writeFile(root: string, rel: string, contents: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, contents, 'utf8');
}

function bundleEntry(entry: string): string | null {
  if (!entry.endsWith('.tsx')) return null;
  return entry.replace(/\.tsx$/, '.bundle.js');
}

export async function writePrecompiledPackageOverlay(options: {
  overlayRoot: string;
  packages: readonly OverlayPackage[];
  compile: OverlayCompile;
  updatedAt?: string;
}): Promise<void> {
  const updatedAt = options.updatedAt ?? new Date().toISOString();
  for (const pkg of options.packages) {
    const runtimeRoot = path.join(options.overlayRoot, 'runtimes', pkg.packageId, pkg.version);
    for (const file of pkg.files) {
      const compiled = wrapPackageUiPrebuiltModule(await options.compile(file.source, file.entry));
      writeFile(runtimeRoot, file.entry, compiled);
      const bundled = bundleEntry(file.entry);
      if (bundled) writeFile(runtimeRoot, bundled, compiled);
    }
    writeFile(
      path.join(options.overlayRoot, 'installed'),
      `${pkg.packageId}.install-state.json`,
      `${JSON.stringify({
        schema: 'package-install-state',
        schemaVersion: '1.0.0',
        packageId: pkg.packageId,
        status: 'installed',
        activeVersion: pkg.version,
        enabled: true,
        deploymentStatus: 'applied',
        updatedAt,
      }, null, 2)}\n`,
    );
  }
}
