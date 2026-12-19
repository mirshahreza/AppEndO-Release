import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrubLegacyOptionalProductStem } from './legacyOptionalProductScrubPattern.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/core/system-extensions/culture-packs');

function scrub(text) {
  return scrubLegacyOptionalProductStem(text)
    .replace(/\.private-vertical\./g, '.private-vertical.')
    .replace(/\.optional-product\./g, '.optional-product.')
    .replace(/\bverticalProduct\b/gi, 'private-vertical')
    .replace(/محصول-خصوصی/g, 'محصول-خصوصی')
    .replace(/محصول-خصوصی-۲/g, 'محصول-خصوصی-۲');
}

function walk(dir, changed) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, changed);
      continue;
    }
    if (!/\.(ts|json)$/.test(entry.name)) {
      continue;
    }
    const before = fs.readFileSync(full, 'utf8');
    const after = scrub(before);
    if (after !== before) {
      fs.writeFileSync(full, after);
      changed.push(full);
    }
  }
}

const changed = [];
walk(root, changed);
console.log(`Scrubbed ${changed.length} culture pack file(s).`);