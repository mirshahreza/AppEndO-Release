import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFileEnsured } from './artifacts';
import { findForbiddenLexiconMatches } from './ossPublicLexicon';
import { isOssPrivateVerticalPath, scrubOssSnapshotPrivateTerms, writeOssExcludedModuleStubs } from './ossExcludedModuleStubs';
import {
  isOssRuntimeResiduePath,
  isScratchExportRel,
  scrubExportedDocScriptPasswords,
  scrubShippedSettingsSnapshots,
  writeOssRuntimeTemplates,
} from './ossPublicSnapshotGuard';

const RELEASE_CUT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.join(RELEASE_CUT_DIR, 'templates');

export function isExcludedOssSourceRel(rel: string): boolean {
  const norm = rel.replace(/\\/g, '/').toLowerCase();
  if (isOssRuntimeResiduePath(norm)) return true;
  if (norm.endsWith('.log')) return true;
  if (isOssPrivateVerticalPath(norm)) return true;
  if (norm.includes('package-private-vertical')) return true;
  if (norm.endsWith('docs/standards/release-cut.md')) return true;
  if (norm.endsWith('docs/release/local-release-cut.md')) return true;
  if (norm === 'scripts/_test-api-talk-vertical.mts') return true;
  if (isScratchExportRel(norm)) return true;
  return false;
}

function scrubPackageJsonScripts(sourceRoot: string): void {
  const pkgPath = path.join(sourceRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    scripts?: Record<string, string>;
    [key: string]: unknown;
  };
  if (pkg.scripts) {
    for (const key of Object.keys(pkg.scripts)) {
      const k = key.toLowerCase();
      const v = pkg.scripts[key]?.toLowerCase() ?? '';
      const drop =
        k.includes('private-vertical') ||
        k.includes('vertical') ||
        k.startsWith('release:') ||
        k.startsWith('clone:') ||
        v.includes('private-vertical') ||
        v.includes('/vertical-') ||
        v.includes('private-vertical-pack') ||
        v.includes('vertical-phase');
      if (drop) {
        delete pkg.scripts[key];
      }
    }
  }
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
}

function scrubReleaseCutVersionsJson(_sourceRoot: string): void {
  const relPath = path.join(_sourceRoot, 'scripts/release-cut/releaseCutVersions.json');
  if (!fs.existsSync(relPath)) return;
  const raw = JSON.parse(fs.readFileSync(relPath, 'utf8')) as {
    packages?: Record<string, string>;
    defaultPublishPackageIds?: string[];
    [key: string]: unknown;
  };
  if (raw.packages) {
    for (const key of Object.keys(raw.packages)) {
      if (key.toLowerCase().includes('private-vertical')) delete raw.packages[key];
    }
  }
  if (Array.isArray(raw.defaultPublishPackageIds)) {
    raw.defaultPublishPackageIds = raw.defaultPublishPackageIds.filter(
      (id) => !`${id}`.toLowerCase().includes('private-vertical'),
    );
  }
  fs.writeFileSync(relPath, `${JSON.stringify(raw, null, 2)}\n`, 'utf8');
}

function scrubProjectStandards(sourceRoot: string): void {
  const filePath = path.join(sourceRoot, 'src/config/projectStandards.ts');
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  const marker = 'standards: [';
  const start = content.indexOf(marker);
  if (start === -1) return;
  const head = content.slice(0, start + marker.length);
  const tailStart = content.indexOf('\n  ],\n', start);
  if (tailStart === -1) return;
  const middle = content.slice(start + marker.length, tailStart);
  const foot = content.slice(tailStart);

  const blocks = middle.split(/(?=^\s{4}\{)/m);
  const kept = blocks.filter((block) => {
    if (!block.trim()) return true;
    return findForbiddenLexiconMatches(block).length === 0;
  });
  fs.writeFileSync(filePath, head + kept.join('') + foot, 'utf8');
}

function removeOssForbiddenPaths(sourceRoot: string): void {
  const walk = (absDir: string): void => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      const rel = path.relative(sourceRoot, full);
      if (isExcludedOssSourceRel(rel)) {
        fs.rmSync(full, { recursive: true, force: true });
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (findForbiddenLexiconMatches(fs.readFileSync(full, 'utf8')).length > 0) {
        if (rel.replace(/\\/g, '/').startsWith('docs/')) {
          fs.rmSync(full, { force: true });
        }
      }
    }
  };
  walk(sourceRoot);
}

function replaceOssReadme(sourceRoot: string): void {
  const template = path.join(TEMPLATES_DIR, 'OSS_SOURCE_README.md');
  if (!fs.existsSync(template)) {
    throw new Error(`Missing ${template}`);
  }
  copyFileEnsured(template, path.join(sourceRoot, 'README.md'));
}

/** Post-copy scrub for public OSS `source/` tree (paths + known hotspots). */
export function applyOssSourcePostSanitize(sourceRoot: string, repoRoot?: string): void {
  removeOssForbiddenPaths(sourceRoot);
  if (repoRoot) {
    writeOssExcludedModuleStubs(repoRoot, sourceRoot);
  }
  scrubOssSnapshotPrivateTerms(sourceRoot);
  for (const rel of ['stats.html', 'stats-data.json', 'trace-out']) {
    fs.rmSync(path.join(sourceRoot, rel), { recursive: true, force: true });
  }
  replaceOssReadme(sourceRoot);
  scrubPackageJsonScripts(sourceRoot);
  scrubReleaseCutVersionsJson(sourceRoot);
  scrubProjectStandards(sourceRoot);
  scrubShippedSettingsSnapshots(sourceRoot);
  scrubExportedDocScriptPasswords(sourceRoot);
  writeOssRuntimeTemplates(sourceRoot);

  const ossSql = path.join(TEMPLATES_DIR, 'ensure-clone-databases.oss.sqlserver.sql');
  const destSql = path.join(sourceRoot, 'ensure-clone-databases.sqlserver.sql');
  if (fs.existsSync(ossSql)) {
    copyFileEnsured(ossSql, destSql);
  }

  const licenseFaq = path.join(TEMPLATES_DIR, 'oss-public', 'LICENSE-FAQ.md');
  const licenseDest = path.join(sourceRoot, 'docs', 'LICENSE-FAQ.md');
  if (fs.existsSync(licenseFaq)) {
    fs.mkdirSync(path.dirname(licenseDest), { recursive: true });
    copyFileEnsured(licenseFaq, licenseDest);
  }

  const ossChangelog = path.join(TEMPLATES_DIR, 'oss-public', 'CHANGELOG.md');
  if (fs.existsSync(ossChangelog)) {
    copyFileEnsured(ossChangelog, path.join(sourceRoot, 'CHANGELOG.md'));
  }
}