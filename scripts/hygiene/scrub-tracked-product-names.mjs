import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrubLegacyOptionalProductStem } from './legacyOptionalProductScrubPattern.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const ALLOWLIST = new Set([
  'scripts/hygiene/no-private-vertical-keywords.mjs',
  'scripts/hygiene/scrub-tracked-product-names.mjs',
  'scripts/hygiene/scrub-docs-product-names.mjs',
  'scripts/hygiene/scrub-scripts-product-names.mjs',
  'scripts/hygiene/scrub-private-vertical-product-names.mjs',
  'src/server/verticals/platformServerVerticalStub.ts',
  'src/app/platform/platformClientVerticalStub.ts',
]);

const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.mdc', '.css', '.html', '.sql', '.txt', '.yml', '.yaml', '.sh']);

function scrub(text) {
  return scrubLegacyOptionalProductStem(text)
    .replace(/\bverticalProduct\b/gi, 'private-vertical')
    .replace(/محصول-خصوصی/g, 'محصول-خصوصی')
    .replace(/محصول-خصوصی-۲/g, 'محصول-خصوصی-۲');
}

const files = execSync('git ls-files -z', { cwd: repoRoot, encoding: 'buffer' })
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

let changed = 0;
for (const rel of files) {
  const norm = rel.split(path.sep).join('/');
  if (ALLOWLIST.has(norm) || norm.startsWith('src/generated/')) {
    continue;
  }
  if (!TEXT_EXT.has(path.extname(norm).toLowerCase())) {
    continue;
  }
  const abs = path.join(repoRoot, rel);
  if (!fs.existsSync(abs)) {
    continue;
  }
  const before = fs.readFileSync(abs, 'utf8');
  const after = scrub(before);
  if (after !== before) {
    fs.writeFileSync(abs, after);
    changed += 1;
  }
}
console.log(`Scrubbed ${changed} tracked file(s).`);