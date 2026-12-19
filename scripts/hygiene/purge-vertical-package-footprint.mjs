/**
 * One-shot removal of tracked vertical-package workspace/registry residue.
 * Run: node scripts/hygiene/purge-vertical-package-footprint.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bindingVerticalRegExp,
  draftDesignerDirRegExp,
  keyIsVerticalFootprint,
  pageModulesPrefix,
  trackedPathCleanupRegExp,
} from './verticalFootprintTokens.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function listTracked() {
  return execSync('git ls-files -z', { cwd: repoRoot, encoding: 'buffer' })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
}

function rmTracked(rel) {
  const abs = path.join(repoRoot, rel);
  if (!fs.existsSync(abs)) return false;
  fs.rmSync(abs, { force: true, recursive: true });
  return true;
}

function stripObjectKeys(value) {
  if (Array.isArray(value)) {
    return value.map(stripObjectKeys).filter((item) => item !== undefined);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (keyIsVerticalFootprint(key)) continue;
      const next = stripObjectKeys(child);
      if (next !== undefined) out[key] = next;
    }
    return out;
  }
  return value;
}

function stripCultureJsonFile(abs) {
  const before = fs.readFileSync(abs, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(before);
  } catch {
    return false;
  }
  const afterObj = stripObjectKeys(parsed);
  const after = `${JSON.stringify(afterObj, null, 2)}\n`;
  if (after !== before) {
    fs.writeFileSync(abs, after);
    return true;
  }
  return false;
}

function stripCultureBundleTs(abs) {
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  const kept = lines.filter((line) => {
    const m = line.match(/^\s*'([^']+)':/);
    if (!m) return true;
    return !keyIsVerticalFootprint(m[1]);
  });
  const after = kept.join('\n');
  const before = lines.join('\n');
  if (after !== before) {
    fs.writeFileSync(abs, after);
    return true;
  }
  return false;
}

function scrubPublishIndex(abs) {
  if (!fs.existsSync(abs)) return false;
  const before = fs.readFileSync(abs, 'utf8');
  const index = JSON.parse(before);
  const components = index.components ?? {};
  const next = {};
  for (const [componentPath, meta] of Object.entries(components)) {
    if (keyIsVerticalFootprint(componentPath)) continue;
    next[componentPath] = meta;
  }
  index.components = next;
  const after = `${JSON.stringify(index, null, 2)}\n`;
  if (after !== before) {
    fs.writeFileSync(abs, after);
    return true;
  }
  return false;
}

const trackPathRe = trackedPathCleanupRegExp();
const bindingRe = bindingVerticalRegExp();
const draftDirRe = draftDesignerDirRegExp();

let removedPaths = 0;
let scrubbedBindings = 0;
let scrubbedCulture = 0;

for (const rel of listTracked()) {
  const norm = rel.split(path.sep).join('/');
  if (trackPathRe.test(norm)) {
    if (rmTracked(rel)) removedPaths += 1;
    continue;
  }
  if (pageModulesPrefix(norm)) {
    if (rmTracked(rel)) removedPaths += 1;
    continue;
  }
  if (norm.startsWith('workspace/platform-registry/route-bindings/') && norm.endsWith('.json')) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    if (bindingRe.test(text)) {
      if (rmTracked(rel)) scrubbedBindings += 1;
    }
  }
}

const publishIndex = path.join(repoRoot, 'workspace', 'designer', 'publish', 'index.json');
if (scrubPublishIndex(publishIndex)) scrubbedCulture += 1;

const cultureRoot = path.join(repoRoot, 'src', 'core', 'system-extensions', 'culture-packs');
for (const dir of ['overlays', 'ir', 'iq', 'us']) {
  const base = path.join(cultureRoot, dir);
  if (!fs.existsSync(base)) continue;
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (entry.name.endsWith('.json') && stripCultureJsonFile(full)) scrubbedCulture += 1;
      if (entry.name === 'bundle.ts' && stripCultureBundleTs(full)) scrubbedCulture += 1;
    }
  };
  walk(base);
}

const snapshotsGeneral = path.join(repoRoot, 'workspace', 'designer', 'snapshots', 'general');
if (fs.existsSync(snapshotsGeneral)) {
  for (const entry of fs.readdirSync(snapshotsGeneral, { withFileTypes: true })) {
    if (entry.isDirectory() && draftDirRe.test(entry.name)) {
      fs.rmSync(path.join(snapshotsGeneral, entry.name), { recursive: true, force: true });
    }
  }
}

console.log(JSON.stringify({ removedPaths, scrubbedBindings, scrubbedCultureFiles: scrubbedCulture }));