/**
 * Lists tracked paths whose file or directory names still carry vertical-package tokens.
 * Run: node scripts/hygiene/list-forbidden-filename-tokens.mjs
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { forbiddenExtensionFilenameReason } from './extensionFootprintTokens.mjs';
import { filenameTokenViolationReason } from './verticalFootprintTokens.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const files = execSync('git ls-files', { cwd: repoRoot, encoding: 'utf8' })
  .trim()
  .split(/\r?\n/)
  .filter(Boolean);

const hits = [];
for (const rel of files) {
  const norm = rel.split(path.sep).join('/');
  for (const part of norm.split('/')) {
    const reason = filenameTokenViolationReason(part) ?? forbiddenExtensionFilenameReason(part);
    if (reason) {
      hits.push({ rel: norm, reason });
      break;
    }
  }
}

if (hits.length === 0) {
  console.log('OK: no forbidden tokens in tracked path names.');
  process.exit(0);
}

console.error(`Forbidden filename tokens: ${hits.length}`);
for (const { rel, reason } of hits) {
  console.error(`  ${rel} — ${reason}`);
}
process.exit(1);