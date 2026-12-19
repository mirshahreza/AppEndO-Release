/**
 * Platform vs vertical-package LOC baseline (Epic #709 · Issue #710).
 * Physical line totals plus approximate SLOC (non-blank minus simple comments).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css', '.sql']);

/** Vertical product shipped as packages — excluded from “platform” counts. */
export const VERTICAL_PRODUCT_PREFIXES = [
  'src/domain/vertical/',
  'src/domain/optional-product/',
  'src/server/domain/vertical/',
  'src/server/domain/optional-product/',
];

export const PACKAGE_SCRIPT_PREFIXES = [
  'scripts/vertical-',
  'scripts/private-vertical-pack/',
  'scripts/optional-product-pack/',
  'scripts/vertical-parity/',
  'scripts/vertical-etl/',
];

/** Phase B2 — vertical modules colocated for pack stubs (still platform LOC until zip hosts real sources). */
export const VERTICAL_PACK_ADJACENT_PREFIXES = ['src/shared/private-vertical/', 'src/shared/optional-product/'];

/** Gitignored pack outputs; counted only when present locally (Epic #787 Phase C acceptance). */
export const VERTICAL_PACK_BUILD_TREE_PREFIXES = [
  'runtime/package-artifacts/',
  'packages-storage/artifacts/',
];

/** Epic #709 measurement baseline (vertical monolith physical lines in `src`). */
export const EPIC_709_VERTICAL_MONOLITH_BASELINE_PHYSICAL = 103_452;

const VERTICAL_SERVER_ROUTE_COLOCATE_PREFIXES = [
  'src/server/domain/vertical/routes/',
  'src/server/domain/optional-product/routes/',
];

function toPosixRel(absPath) {
  return path.relative(repoRoot, absPath).split(path.sep).join('/');
}

export function isVerticalProductPath(relPosix) {
  for (const pre of VERTICAL_PRODUCT_PREFIXES) {
    if (relPosix.startsWith(pre)) return true;
  }
  for (const pre of PACKAGE_SCRIPT_PREFIXES) {
    if (relPosix.startsWith(pre)) return true;
  }
  return false;
}

export function isVerticalPackAdjacentPath(relPosix) {
  for (const pre of VERTICAL_PACK_ADJACENT_PREFIXES) {
    if (relPosix.startsWith(pre)) return true;
  }
  return false;
}

function sumMatchingPrefixes(rootDirs, prefixes) {
  const acc = { files: 0, total: 0, code: 0 };
  for (const root of rootDirs) {
    const abs = path.join(repoRoot, root);
    if (!fs.existsSync(abs)) continue;
    for (const file of walk(abs)) {
      const rel = toPosixRel(file);
      if (!prefixes.some((pre) => rel.startsWith(pre))) continue;
      const c = countFile(file);
      if (!c) continue;
      acc.files++;
      acc.total += c.total;
      acc.code += c.code;
    }
  }
  return acc;
}

function walk(dir, files = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === 'dist' || ent.name === '.git') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function countFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!CODE_EXT.has(ext)) return null;
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/);
  let code = 0;
  let blank = 0;
  let comment = 0;
  let inBlock = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      blank++;
      continue;
    }
    if (inBlock) {
      if (t.includes('*/')) inBlock = false;
      comment++;
      continue;
    }
    if (t.startsWith('/*')) {
      if (!t.includes('*/')) inBlock = true;
      comment++;
      continue;
    }
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('--')) {
      comment++;
      continue;
    }
    code++;
  }
  return { total: lines.length, code, blank, comment, ext };
}

function sumScope(rootDirs, { excludeVerticalProduct = false, onlyUnderPrefix = null } = {}) {
  const acc = { files: 0, total: 0, code: 0, blank: 0, comment: 0, byExt: {} };
  for (const root of rootDirs) {
    const abs = path.join(repoRoot, root);
    if (!fs.existsSync(abs)) continue;
    for (const file of walk(abs)) {
      const rel = toPosixRel(file);
      if (onlyUnderPrefix && !rel.startsWith(onlyUnderPrefix)) continue;
      if (excludeVerticalProduct && isVerticalProductPath(rel)) continue;
      const c = countFile(file);
      if (!c) continue;
      acc.files++;
      acc.total += c.total;
      acc.code += c.code;
      acc.blank += c.blank;
      acc.comment += c.comment;
      acc.byExt[c.ext] = (acc.byExt[c.ext] || 0) + c.code;
    }
  }
  return acc;
}

function diffScope(all, subset) {
  return {
    files: all.files - subset.files,
    total: all.total - subset.total,
    code: all.code - subset.code,
  };
}

const srcAll = sumScope(['src']);
const srcPlatform = sumScope(['src'], { excludeVerticalProduct: true });
const srcVerticalOnly = diffScope(srcAll, srcPlatform);
const srcGenerated = sumScope(['src'], { onlyUnderPrefix: 'src/generated/' });

const scriptsAll = sumScope(['scripts']);
const scriptsPlatform = sumScope(['scripts'], { excludeVerticalProduct: true });
const tools = sumScope(['tools']);

function sumPlatformSrcWithoutGenerated() {
  const acc = { files: 0, total: 0, code: 0 };
  const abs = path.join(repoRoot, 'src');
  for (const file of walk(abs)) {
    const rel = toPosixRel(file);
    if (rel.startsWith('src/generated/')) continue;
    if (isVerticalProductPath(rel)) continue;
    const c = countFile(file);
    if (!c) continue;
    acc.files++;
    acc.total += c.total;
    acc.code += c.code;
  }
  return acc;
}

const srcPlatformNoGenerated = sumPlatformSrcWithoutGenerated();
const verticalPackAdjacent = sumMatchingPrefixes(['src'], VERTICAL_PACK_ADJACENT_PREFIXES);
const verticalServerRoutesColocated = sumMatchingPrefixes(['src'], VERTICAL_SERVER_ROUTE_COLOCATE_PREFIXES);
function sumPackBuildTrees() {
  const acc = { files: 0, total: 0, code: 0 };
  for (const pre of VERTICAL_PACK_BUILD_TREE_PREFIXES) {
    const abs = path.join(repoRoot, pre.replace(/\/$/, ''));
    if (!fs.existsSync(abs)) continue;
    for (const file of walk(abs)) {
      const c = countFile(file);
      if (!c) continue;
      acc.files++;
      acc.total += c.total;
      acc.code += c.code;
    }
  }
  return acc;
}

const verticalPackBuildTrees = sumPackBuildTrees();

const verticalMonolithPhysical = srcVerticalOnly.total;
const verticalPackPathsPhysical =
  verticalMonolithPhysical + verticalPackAdjacent.total + verticalPackBuildTrees.total;
const percentVerticalInMonolithSrc =
  verticalPackPathsPhysical > 0
    ? Math.round((verticalMonolithPhysical / verticalPackPathsPhysical) * 1000) / 10
    : 100;

const out = {
  repoRoot,
  generatedAt: new Date().toISOString(),
  method:
    'Physical line count (total) and approximate SLOC (code): non-blank minus //, --, and block comments.',
  extensions: [...CODE_EXT],
  verticalProductPrefixes: [...VERTICAL_PRODUCT_PREFIXES, ...PACKAGE_SCRIPT_PREFIXES],
  verticalPackAdjacentPrefixes: [...VERTICAL_PACK_ADJACENT_PREFIXES],
  verticalPackBuildTreePrefixes: [...VERTICAL_PACK_BUILD_TREE_PREFIXES],
  src: {
    all: srcAll,
    platform: srcPlatform,
    platformExcludingGenerated: srcPlatformNoGenerated,
    verticalProductOnly: srcVerticalOnly,
    generatedOnly: srcGenerated,
  },
  scripts: { all: scriptsAll, platform: scriptsPlatform },
  tools,
  totals: {
    platformSrcPhysicalLines: srcPlatform.total,
    platformSrcCodeLinesApprox: srcPlatform.code,
    platformSrcWithoutGeneratedPhysicalLines: srcPlatformNoGenerated.total,
    verticalProductSrcPhysicalLines: srcVerticalOnly.total,
    generatedSrcPhysicalLines: srcGenerated.total,
    platformPlusScriptsToolsCodeLinesApprox:
      srcPlatform.code + scriptsPlatform.code + tools.code,
    verticalPackAdjacentPhysicalLines: verticalPackAdjacent.total,
    verticalServerRoutesColocatedPhysicalLines: verticalServerRoutesColocated.total,
    verticalPackBuildTreePhysicalLines: verticalPackBuildTrees.total,
  },
  acceptance: {
    epic709VerticalMonolithBaselinePhysicalLines: EPIC_709_VERTICAL_MONOLITH_BASELINE_PHYSICAL,
    verticalMonolithPhysicalLines: verticalMonolithPhysical,
    verticalMonolithDeltaFromEpic709Baseline: verticalMonolithPhysical - EPIC_709_VERTICAL_MONOLITH_BASELINE_PHYSICAL,
    verticalPackAdjacentPhysicalLines: verticalPackAdjacent.total,
    verticalPackBuildTreePhysicalLines: verticalPackBuildTrees.total,
    verticalServerRoutesColocatedPhysicalLines: verticalServerRoutesColocated.total,
    percentVerticalStillInMonolithSrc: percentVerticalInMonolithSrc,
    targetMaxPercentVerticalInMonolithSrc: 20,
    targetMinPercentVerticalInPackPaths: 80,
    packPathPhysicalLinesApprox: verticalPackAdjacent.total + verticalPackBuildTrees.total,
  },
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  console.log(JSON.stringify(out, null, 2));
}