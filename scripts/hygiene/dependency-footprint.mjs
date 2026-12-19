/**
 * Dependency / node_modules footprint survey (report only).
 *
 *   npm run hygiene:dependency-footprint
 *
 * Writes workspace/optimization-pass/reports/dependency-footprint.{md,json} (gitignored).
 * See docs/standards/optimization.md §1.1b.
 */
import { createRequire } from 'node:module';
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizeKnipIssues } from './deadCodeReport.lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REPORT_DIR = path.join(ROOT, 'workspace/optimization-pass/reports');
const KNIP_BIN = path.join(ROOT, 'node_modules/knip/bin/knip.js');
const NODE_MODULES = path.join(ROOT, 'node_modules');
const require = createRequire(import.meta.url);

function dirSizeBytes(target) {
  if (!existsSync(target)) return 0;
  let total = 0;
  const stack = [target];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) stack.push(full);
      else {
        try {
          total += statSync(full).size;
        } catch {
          /* skip */
        }
      }
    }
  }
  return total;
}

function topLevelPackageSizes(limit = 20) {
  if (!existsSync(NODE_MODULES)) return [];
  const sizes = [];
  for (const name of readdirSync(NODE_MODULES)) {
    if (name === '.bin') continue;
    if (name.startsWith('@')) {
      const scopeDir = path.join(NODE_MODULES, name);
      for (const pkg of readdirSync(scopeDir)) {
        const full = path.join(scopeDir, pkg);
        sizes.push({ name: `${name}/${pkg}`, bytes: dirSizeBytes(full) });
      }
    } else {
      sizes.push({ name, bytes: dirSizeBytes(path.join(NODE_MODULES, name)) });
    }
  }
  return sizes.sort((a, b) => b.bytes - a.bytes).slice(0, limit);
}

function formatGiB(bytes) {
  return `${(bytes / 1024 ** 3).toFixed(2)} GiB`;
}

function runKnipJson() {
  const result = spawnSync(process.execPath, [KNIP_BIN, '--reporter', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`Knip JSON failed (exit ${result.status}).\n${result.stderr}`);
  }
}

function npmAuditSummary() {
  const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  if (result.status !== 0 && !result.stdout) {
    return { error: result.stderr?.trim() || `exit ${result.status}` };
  }
  try {
    const json = JSON.parse(result.stdout || '{}');
    const meta = json.metadata?.vulnerabilities ?? {};
    return {
      total: meta.total ?? 0,
      high: meta.high ?? 0,
      critical: meta.critical ?? 0,
      moderate: meta.moderate ?? 0,
      low: meta.low ?? 0,
    };
  } catch {
    return { error: 'Could not parse npm audit JSON' };
  }
}

function nativeBindingHealth() {
  const checks = [
    { label: 'rollup native', module: '@rollup/rollup-win32-x64-msvc', platform: 'win32' },
    { label: 'esbuild native', module: '@esbuild/win32-x64', platform: 'win32' },
    { label: 'oxc-resolver native', module: '@oxc-resolver/binding-win32-x64-msvc', platform: 'win32' },
  ];
  const out = [];
  for (const check of checks) {
    if (process.platform !== check.platform) {
      out.push({ ...check, status: 'skipped', detail: `not ${check.platform}` });
      continue;
    }
    try {
      require.resolve(check.module, { paths: [ROOT] });
      out.push({ ...check, status: 'ok' });
    } catch (err) {
      out.push({ ...check, status: 'missing', detail: String(err.message ?? err) });
    }
  }
  return out;
}

function countPackageJsonDeps() {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  return {
    dependencies: Object.keys(pkg.dependencies ?? {}).length,
    devDependencies: Object.keys(pkg.devDependencies ?? {}).length,
    optionalDependencies: Object.keys(pkg.optionalDependencies ?? {}).length,
  };
}

function renderMarkdown(report) {
  const lines = [
    `# Dependency footprint — ${report.date}`,
    '',
    `Commit: \`${report.commit}\`. Report only.`,
    '',
    '## Summary',
    '',
    `- \`node_modules\` disk: **${formatGiB(report.nodeModulesBytes)}**`,
    `- Declared: ${report.depCounts.dependencies} prod · ${report.depCounts.devDependencies} dev · ${report.depCounts.optionalDependencies} optional`,
    `- Knip unused dependencies: ${report.unusedDependencies.length}`,
    `- npm audit (prod, omit dev): ${report.audit.error ? `error — ${report.audit.error}` : `total ${report.audit.total} (critical ${report.audit.critical}, high ${report.audit.high})`}`,
    '',
    '## Largest top-level packages',
    '',
    '| Package | Size |',
    '|---------|------|',
    ...report.largestPackages.map((row) => `| \`${row.name}\` | ${formatGiB(row.bytes)} |`),
    '',
    '## Unused dependencies (Knip)',
    '',
    ...(report.unusedDependencies.length
      ? report.unusedDependencies.map((d) => `- ${d}`)
      : ['- none']),
    '',
    '## Native optional bindings (local tooling)',
    '',
    ...report.nativeBindings.map((row) =>
      `- ${row.label}: **${row.status}**${row.detail ? ` — ${row.detail}` : ''}`,
    ),
    '',
    '## Remediation hints',
    '',
    '- Remove unused deps only after Knip + manual check (`ignoreDependencies` in `knip.json` for dynamic/icon/font loads).',
    '- Bloated install: prefer `npm ci` on a clean tree; on Windows fix missing optional natives with full reinstall (not `--omit=optional`).',
    '- Do not commit `node_modules`; track footprint over time via this report, not folder size in git.',
    '',
  ];
  return lines.join('\n');
}

function main() {
  console.log('Measuring node_modules…');
  const nodeModulesBytes = dirSizeBytes(NODE_MODULES);
  const largestPackages = topLevelPackageSizes(20);
  const depCounts = countPackageJsonDeps();

  console.log('Knip (dependencies)…');
  const knip = runKnipJson();
  const { unusedDependencies } = summarizeKnipIssues(knip);

  console.log('npm audit (prod)…');
  const audit = npmAuditSummary();
  const nativeBindings = nativeBindingHealth();

  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const date = new Date().toISOString().slice(0, 10);
  const report = {
    date,
    commit,
    nodeModulesBytes,
    largestPackages,
    depCounts,
    unusedDependencies,
    audit,
    nativeBindings,
  };

  mkdirSync(REPORT_DIR, { recursive: true });
  const jsonPath = path.join(REPORT_DIR, 'dependency-footprint.json');
  const mdPath = path.join(REPORT_DIR, 'dependency-footprint.md');
  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(mdPath, renderMarkdown(report));

  console.log(
    `node_modules ${formatGiB(nodeModulesBytes)} · unused deps ${unusedDependencies.length} · ` +
      `report: ${path.relative(ROOT, mdPath)}`,
  );
}

main();