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
      walk(full, changed);
      continue;
    }
    if (!/\.(md|mdc|json)$/i.test(entry.name)) {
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
for (const root of ['docs', '.cursor/rules', '.claude/skills']) {
  const abs = path.join(repoRoot, root);
  if (fs.existsSync(abs)) {
    walk(abs, changed);
  }
}
for (const file of ['AGENTS.md', 'README.md', 'CHANGELOG.md']) {
  const abs = path.join(repoRoot, file);
  if (!fs.existsSync(abs)) continue;
  const before = fs.readFileSync(abs, 'utf8');
  const after = scrub(before);
  if (after !== before) {
    fs.writeFileSync(abs, after);
    changed.push(file);
  }
}
console.log(`Scrubbed ${changed.length} doc/skill file(s).`);