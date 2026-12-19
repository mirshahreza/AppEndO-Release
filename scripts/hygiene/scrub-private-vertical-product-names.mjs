/**
 * One-time / maintenance scrub: replace private-vertical|optional-product product names in tracked text files.
 * Run: node scripts/hygiene/scrub-private-vertical-product-names.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SELF = 'scripts/hygiene/scrub-private-vertical-product-names.mjs';

const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.mdc', '.css', '.html', '.sql', '.txt', '.yml', '.yaml', '.sh']);

function scrub(text) {
  return text
    .replace(/private-vertical-etl/gi, 'vertical-etl')
    .replace(/private-vertical/gi, 'vertical-product')
    .replace(/private-vertical/g, 'Vertical product')
    .replace(/optional-product/gi, 'vertical-product-alt')
    .replace(/optional-product/g, 'Vertical product alt')
    .replace(/محصول-خصوصی/g, 'محصول-عمودی')
    .replace(/محصول-خصوصی-۲/g, 'محصول-عمودی-۲');
}

const files = execSync('git ls-files -z', { cwd: repoRoot, encoding: 'buffer' })
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

let changed = 0;
for (const rel of files) {
  const norm = rel.split(path.sep).join('/');
  if (norm === SELF || norm.includes('node_modules') || norm.startsWith('src/generated/')) {
    continue;
  }
  if (!TEXT_EXT.has(path.extname(norm).toLowerCase())) {
    continue;
  }
  const abs = path.join(repoRoot, rel);
  let text;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch {
    continue;
  }
  const next = scrub(text);
  if (next !== text) {
    fs.writeFileSync(abs, next);
    changed += 1;
  }
}

console.log(`Scrubbed ${changed} file(s).`);