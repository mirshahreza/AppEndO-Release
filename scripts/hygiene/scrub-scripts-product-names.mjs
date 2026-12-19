import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrubLegacyOptionalProductStem } from './legacyOptionalProductScrubPattern.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function scrub(text) {
  return scrubLegacyOptionalProductStem(text)
    .replace(/\bverticalProduct\b/gi, 'private-vertical')
    .replace(/محصول-خصوصی/g, 'محصول-خصوصی')
    .replace(/محصول-خصوصی-۲/g, 'محصول-خصوصی-۲');
}

function walk(dir, changed) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') {
        continue;
      }
      walk(full, changed);
      continue;
    }
    if (!/\.(ts|mjs|js|sh|json|md)$/i.test(entry.name)) {
      continue;
    }
    const before = fs.readFileSync(full, 'utf8');
    const after = scrub(before);
    if (after !== before) {
      fs.writeFileSync(full, after);
      changed.push(path.relative(repoRoot, full));
    }
  }
}

const changed = [];
for (const root of ['scripts', 'products', 'workspace/edge-model-studio-meta', 'workspace/qa-runners']) {
  const abs = path.join(repoRoot, root);
  if (fs.existsSync(abs)) {
    walk(abs, changed);
  }
}
console.log(`Scrubbed ${changed.length} script/product workspace file(s).`);