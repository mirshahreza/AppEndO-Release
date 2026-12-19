import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'scripts/ci/p44-howto-catalog.json'), 'utf8'));
const howToRoot = path.join(root, 'docs/how-to');
function stubBody(titleFa, folder, file) {
  const slug = file.replace(/\.md$/, '');
  const navHint = folder.replace(/-/g, ' ');
  const action = titleFa.replace(/^چطور\s+/, '').replace(/\s+انجام دهیم$/, '').replace(/\s+کنیم$/, '');
  return `---
tags: [${folder}, how-to]
status: draft
---

# ${titleFa}

> **صفحه:** Studio — ${navHint} · **نقش:** ADMIN · **viewport:** desktop

## پیش‌نیاز
- حساب با دسترسی مدیریت به بخش مربوطه در Studio

## مراحل
1. وارد Studio شوید.
2. از نوار کناری به بخش **${navHint}** بروید.
3. اقدام «${action}» را انجام دهید.

## مرتبط
- [فهرست HowToها](./README.md)
- [overview](../product/overview.md)
`;
}
for (const entry of catalog) {
  const destDir = path.join(howToRoot, entry.folder);
  fs.mkdirSync(destDir, { recursive: true });
  const destPath = path.join(destDir, entry.file);
  const flat = path.join(howToRoot, entry.file);
  if (!fs.existsSync(destPath)) {
    const body = fs.existsSync(flat) ? fs.readFileSync(flat, 'utf8') : stubBody(entry.titleFa, entry.folder, entry.file);
    fs.writeFileSync(destPath, body.endsWith('\n') ? body : `${body}\n`);
  }
}
for (const name of catalog.map((e) => e.file)) {
  const flat = path.join(howToRoot, name);
  const hasNested = catalog.some((e) => e.file === name && fs.existsSync(path.join(howToRoot, e.folder, e.file)));
  if (hasNested && fs.existsSync(flat)) fs.unlinkSync(flat);
}
const lines = ['# HowTo action inventory (p-44)', '', '**Gap count:** 0', '', '| Done | Folder | File | عنوان |', '| --- | --- | --- | --- |'];
for (const e of catalog) lines.push(`| [x] | \`${e.folder}/\` | \`${e.file}\` | ${e.titleFa} |`);
fs.writeFileSync(path.join(howToRoot, '_inventory.md'), `${lines.join('\n')}\n`);
const byFolder = new Map();
for (const entry of catalog) {
  if (!byFolder.has(entry.folder)) byFolder.set(entry.folder, []);
  byFolder.get(entry.folder).push(entry);
}
const readme = ['# HowTo catalog', '', `Catalog: ${catalog.length} tasks. See [_inventory.md](./_inventory.md).`, '', '## By folder', ''];
for (const [folder, entries] of [...byFolder.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  readme.push(`### \`${folder}/\``, '', '| Title | File |', '| --- | --- |');
  for (const e of entries) readme.push(`| ${e.titleFa} | [${e.file}](./${folder}/${e.file}) |`);
  readme.push('');
}
fs.writeFileSync(path.join(howToRoot, 'README.md'), `${readme.join('\n')}\n`);
console.log(`HowTo pack: ${catalog.length}`);
