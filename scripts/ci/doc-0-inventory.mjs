import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

function listMarkdownFiles(dir, acc = [], prefix = '') {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      listMarkdownFiles(full, acc, rel);
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.md')) {
      acc.push(rel.replace(/\\/g, '/'));
    }
  }
  return acc;
}

const dispositionPath = path.join(root, 'scripts', 'ci', 'doc-0-disposition.json');
const disposition = JSON.parse(fs.readFileSync(dispositionPath, 'utf8'));

function resolveDisposition(relPath) {
  const rootEntry = disposition.root?.[path.basename(relPath)];
  if (!relPath.includes('/') && rootEntry) {
    return {
      action: rootEntry.action,
      canonical: rootEntry.canonical ?? '—',
      note: rootEntry.note ?? '',
    };
  }
  for (const rule of disposition.prefixRules ?? []) {
    if (relPath.startsWith(rule.prefix) || relPath === rule.prefix.replace(/\/$/, '')) {
      return {
        action: rule.action,
        canonical: rule.canonical ?? '—',
        note: rule.note ?? '',
      };
    }
  }
  const def = disposition.default ?? { action: 'keep', note: '' };
  return { action: def.action, canonical: '—', note: def.note ?? '' };
}

const rootDocs = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
  .map((entry) => entry.name)
  .sort();

const docsTree = listMarkdownFiles(path.join(root, 'docs'), [], 'docs');
const specsTree = listMarkdownFiles(path.join(root, 'specs'), [], 'specs');

const dispositionRows = [
  ...rootDocs.map((file) => ({ path: file, ...resolveDisposition(file) })),
  ...docsTree.map((file) => ({ path: file, ...resolveDisposition(file) })),
  ...specsTree.map((file) => ({ path: file, ...resolveDisposition(file) })),
];

const actionCounts = dispositionRows.reduce((acc, row) => {
  acc[row.action] = (acc[row.action] ?? 0) + 1;
  return acc;
}, {});

const lines = [
  '# DOC-0 — Markdown inventory (generated)',
  '',
  `Generated: ${new Date().toISOString().slice(0, 10)}`,
  '',
  'Run `node scripts/ci/doc-0-inventory.mjs` to refresh. Dispositions: `scripts/ci/doc-0-disposition.json`.',
  '',
  '## Summary',
  '',
  `- Repository root \`.md\` files: **${rootDocs.length}**`,
  `- \`docs/\`: **${docsTree.length}**`,
  `- \`specs/\`: **${specsTree.length}**`,
  `- Disposition — keep: **${actionCounts.keep ?? 0}**, merge: **${actionCounts.merge ?? 0}**, deprecate: **${actionCounts.deprecate ?? 0}**`,
  '',
  '## Disposition table (keep / merge / deprecate)',
  '',
  '| Path | Action | Canonical / target | Note |',
  '| --- | --- | --- | --- |',
  ...dispositionRows.map(
    (row) => `| \`${row.path}\` | ${row.action} | ${row.canonical} | ${row.note.replace(/\|/g, '\\|')} |`,
  ),
  '',
];

const outPath = path.join(root, 'docs', 'DOC-0-inventory.md');
fs.writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${outPath} (${docsTree.length} docs, ${rootDocs.length} root md)`);