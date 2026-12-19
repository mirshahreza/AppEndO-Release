import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const fixes = [
  [/^(\s+)private-vertical:/gm, "$1'private-vertical':"],
  [/^(\s+)optional-product:/gm, "$1'optional-product':"],
  [/\['private-vertical']\b/g, "['private-vertical']"],
  [/\['private-vertical']-alt\b/g, "['optional-product']"],
  [/versions\.packages\['private-vertical']/g, "versions.packages['private-vertical']"],
  [/packages\['private-vertical']/g, "packages['private-vertical']"],
];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'generated') {
        continue;
      }
      walk(full);
      continue;
    }
    if (!/\.(ts|tsx|mjs)$/.test(entry.name)) {
      continue;
    }
    let text = fs.readFileSync(full, 'utf8');
    const before = text;
    for (const [re, rep] of fixes) {
      text = text.replace(re, rep);
    }
    if (text !== before) {
      fs.writeFileSync(full, text);
    }
  }
}

for (const root of ['src', 'scripts', 'tools']) {
  walk(path.join(repoRoot, root));
}
console.log('fixed private-vertical TS keys');