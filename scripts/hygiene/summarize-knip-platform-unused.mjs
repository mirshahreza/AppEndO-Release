/**
 * Epic #709 Wave 4 — list Knip unused files under platform scope (excludes vertical product roots).
 * Survey only: `npm run hygiene:knip` then this script, or `npm run hygiene:knip-platform-unused`.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listPlatformUnusedFiles, parseKnipJsonReport } from './knipPlatformUnused.lib.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const knipBin = path.join(repoRoot, 'node_modules/knip/bin/knip.js');
if (!fs.existsSync(knipBin)) {
  console.error('Knip is not installed. Run `npm ci` in the repo root, then retry.');
  process.exit(1);
}

const result = spawnSync(process.execPath, [knipBin, '--reporter', 'json'], {
  cwd: repoRoot,
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
});

let report;
try {
  report = parseKnipJsonReport(result);
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}

const unused = listPlatformUnusedFiles(report);

console.log(JSON.stringify({ platformUnusedFileCount: unused.length, files: unused }, null, 2));