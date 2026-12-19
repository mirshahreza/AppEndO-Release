/**
 * Move how-to files to match scripts/ci/p44-howto-catalog.json (+ folder overrides).
 * Regenerates _inventory.md and README via p44-howto-pack.mjs logic.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const catalogPath = path.join(root, 'scripts', 'ci', 'p44-howto-catalog.json');
const overridesPath = path.join(root, 'scripts', 'ci', 'p44-catalog-folder-overrides.json');

/** @type {{ folder: string; file: string; titleFa: string }[]} */
let catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));

catalog = catalog.map((entry) => {
  const folder = overrides[entry.file] ?? entry.folder;
  return { ...entry, folder };
});
catalog.sort((a, b) => `${a.folder}/${a.file}`.localeCompare(`${b.folder}/${b.file}`));
fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');

const howToRoot = path.join(root, 'docs', 'how-to');

function findExisting(file) {
  let found = null;
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name === file) found = full;
    }
  };
  walk(howToRoot);
  return found;
}

for (const entry of catalog) {
  const destDir = path.join(howToRoot, entry.folder);
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, entry.file);
  const src = findExisting(entry.file);
  if (src && path.resolve(src) !== path.resolve(dest)) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.renameSync(src, dest);
  }
}

const pruneEmpty = (dir) => {
  if (!fs.existsSync(dir) || path.resolve(dir) === path.resolve(howToRoot)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) pruneEmpty(path.join(dir, ent.name));
  }
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
};
for (const name of fs.readdirSync(howToRoot, { withFileTypes: true })) {
  if (name.isDirectory()) pruneEmpty(path.join(howToRoot, name.name));
}

const pack = spawnSync(process.execPath, ['scripts/ci/p44-howto-pack.mjs'], {
  cwd: root,
  stdio: 'inherit',
});
if (pack.status !== 0) process.exit(pack.status ?? 1);
console.log('Catalog folders synced.');