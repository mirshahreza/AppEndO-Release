import fs from 'node:fs';
import path from 'node:path';
import { GIT_PACKAGE_ID, GIT_PACKAGE_VERSION } from '../../src/core/packages/gitPackage';
import { buildGitPackageZip } from '../../src/core/packages/gitPackageZip';

export const GIT_PACK_DIR = path.join(process.cwd(), 'scripts', 'git-pack');

export function gitZipFileName(): string {
  return `${GIT_PACKAGE_ID}-${GIT_PACKAGE_VERSION}.zip`;
}

export function writeGitPackageZip(outDir = GIT_PACK_DIR): string {
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, gitZipFileName());
  fs.writeFileSync(outPath, buildGitPackageZip());
  return outPath;
}

if (process.argv[1] && path.basename(process.argv[1]).includes('build-git-zip')) {
  const outPath = writeGitPackageZip();
  console.log(`Wrote ${outPath}`);
}