import fs from 'node:fs';
import path from 'node:path';
import { copyFileEnsured, sha256File } from './artifacts';

export type DeployZipSpec = {
  packageId: string;
  relativePath: string;
};

export type CopiedDeployZip = {
  packageId: string;
  fileName: string;
  sha256: string;
};

/** Versioned zip paths for one private-vertical-line export. Filenames follow releaseCutVersions. */
export function verticalProductLineZipSpecs(packages: Record<string, string>): DeployZipSpec[] {
  return [
    {
      packageId: 'private-vertical',
      relativePath: `runtime/package-artifacts/private-vertical/private-vertical-${packages['private-vertical']}.zip`,
    },
  ];
}

export function resolveCurrentDeployZips(
  repoRoot: string,
  specs: readonly DeployZipSpec[],
): Array<{ packageId: string; abs: string; fileName: string }> {
  const missing: string[] = [];
  const found: Array<{ packageId: string; abs: string; fileName: string }> = [];
  for (const spec of specs) {
    const abs = path.join(repoRoot, spec.relativePath);
    if (!fs.existsSync(abs)) {
      missing.push(spec.relativePath);
      continue;
    }
    found.push({ packageId: spec.packageId, abs, fileName: path.basename(abs) });
  }
  if (missing.length > 0) {
    throw new Error(
      `Deploy export is missing the current package zip(s):\n${missing.map((item) => `- ${item}`).join('\n')}\nPack those packages so the filename matches releaseCutVersions.json, then export again.`,
    );
  }
  return found;
}

/** Replace packages/*.zip with the current files and return hashes of the copies. */
export function refreshDeployPackageDir(
  packagesDir: string,
  zips: readonly { packageId: string; abs: string; fileName: string }[],
): CopiedDeployZip[] {
  fs.mkdirSync(packagesDir, { recursive: true });
  const keep = new Set(zips.map((zip) => zip.fileName));
  for (const name of fs.readdirSync(packagesDir)) {
    if (!name.endsWith('.zip')) continue;
    if (keep.has(name)) continue;
    fs.rmSync(path.join(packagesDir, name), { force: true });
  }
  return zips.map((zip) => {
    const dest = path.join(packagesDir, zip.fileName);
    copyFileEnsured(zip.abs, dest);
    return {
      packageId: zip.packageId,
      fileName: zip.fileName,
      sha256: sha256File(dest),
    };
  });
}

/** Reused packages must already have a zip whose name matches the planned version. */
export function assertReusablePackageZipsExist(
  repoRoot: string,
  versions: { packages: Record<string, string> },
  buildPackageIds: ReadonlySet<string>,
): void {
  const reused = verticalProductLineZipSpecs(versions.packages).filter((spec) => !buildPackageIds.has(spec.packageId));
  if (reused.length === 0) return;
  resolveCurrentDeployZips(repoRoot, reused);
}
