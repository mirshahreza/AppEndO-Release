/**
 * Writes dist/package-ui-internal-exports.json: the export names of every module on the package UI
 * surface, read from the platform source. The package UI compiler reads it in a platform installed
 * from the `@appendo/platform` tarball, which has no src/ (#111).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  collectPackageUiInternalExportNames,
  PACKAGE_UI_INTERNAL_EXPORTS_FILE,
} from '../src/server/services/package-runtime/packageUiModuleCompile.service';

const names = collectPackageUiInternalExportNames();
const empty = Object.entries(names).filter(([, list]) => list.length === 0).map(([specifier]) => specifier);
if (empty.length > 0) {
  // A types-only module has no runtime exports; imports of its types are erased.
  console.warn(`[package-ui-exports] No runtime exports (types only?): ${empty.join(', ')}`);
}
const outFile = path.join(process.cwd(), 'dist', PACKAGE_UI_INTERNAL_EXPORTS_FILE);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `${JSON.stringify(names, null, 1)}\n`);
console.log(`[package-ui-exports] ${Object.keys(names).length} modules → ${path.relative(process.cwd(), outFile)}`);
