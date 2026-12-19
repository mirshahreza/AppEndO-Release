/**
 * One-shot: rebrand assistant EndO → EndO and rename endo/Endo/ENDO identifiers to endo/Endo/ENDO.
 * Run from repo root: node scripts/hygiene/rename-assistant-endo-to-endo.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const REPO = path.resolve(import.meta.dirname, '../..');
const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'runtime',
  '.appendo-tsc-cache',
  'agent-transcripts',
]);
const SKIP_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.ttf', '.eot', '.zip', '.pdf']);

function shouldSkipDir(name) {
  return SKIP_DIRS.has(name);
}

function walkAll(root, onFile, onDir) {
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    if (ent.isDirectory()) {
      if (shouldSkipDir(ent.name)) continue;
      const full = path.join(root, ent.name);
      onDir?.(full, ent.name);
      walkAll(full, onFile, onDir);
    } else if (ent.isFile()) {
      onFile(path.join(root, ent.name), ent.name);
    }
  }
}

function mapPathSegment(segment) {
  if (segment.includes('endo') || segment.includes('Endo') || segment.includes('ENDO') || segment.includes('EndO')) {
    return segment
      .replaceAll('EndO', 'EndO')
      .replaceAll('Endo', 'Endo')
      .replaceAll('ENDO', 'ENDO')
      .replaceAll('endo', 'endo');
  }
  return segment;
}

function renamePathIfNeeded(absPath) {
  const rel = path.relative(REPO, absPath);
  const parts = rel.split(/[/\\]/);
  const mapped = parts.map(mapPathSegment);
  const newRel = mapped.join(path.sep);
  if (newRel === rel) return absPath;
  const newAbs = path.join(REPO, newRel);
  fs.mkdirSync(path.dirname(newAbs), { recursive: true });
  try {
    execSync(`git mv "${absPath.replace(/"/g, '\\"')}" "${newAbs.replace(/"/g, '\\"')}"`, {
      cwd: REPO,
      stdio: 'pipe',
    });
  } catch {
    fs.renameSync(absPath, newAbs);
  }
  return newAbs;
}

function transformContent(text) {
  return text
    .replaceAll('EndO', 'EndO')
    .replaceAll('Endo', 'Endo')
    .replaceAll('ENDO', 'ENDO')
    .replaceAll('endo', 'endo');
}

function isTextCandidate(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (SKIP_EXT.has(ext)) return false;
  if (filePath.endsWith('.mjs') && filePath.includes('rename-assistant-endo-to-endo')) return false;
  return true;
}

// 1) Collect paths whose final name contains endo (any case)
const pathsToRename = [];
walkAll(REPO, (file) => {
  const base = path.basename(file);
  if (/endo/i.test(base)) pathsToRename.push(file);
}, (dir) => {
  const base = path.basename(dir);
  if (/endo/i.test(base)) pathsToRename.push(dir);
});

// Deepest paths first
pathsToRename.sort((a, b) => b.length - a.length);

console.log(`Renaming ${pathsToRename.length} paths…`);
for (const p of pathsToRename) {
  if (!fs.existsSync(p)) continue;
  renamePathIfNeeded(p);
}

// 2) Content pass
let filesTouched = 0;
walkAll(REPO, (file) => {
  if (!isTextCandidate(file)) return;
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  if (!/endo|Endo|ENDO|EndO/.test(raw)) return;
  const next = transformContent(raw);
  if (next !== raw) {
    fs.writeFileSync(file, next, 'utf8');
    filesTouched += 1;
  }
});

console.log(`Updated content in ${filesTouched} files.`);
console.log('Done. Run tests and fix any missed edge cases.');