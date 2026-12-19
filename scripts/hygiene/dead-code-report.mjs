/**
 * Dead-code survey for the whole repo. Report only: never deletes or edits source.
 *
 *   npm run hygiene:dead-code-report
 *
 * Writes workspace/optimization-pass/reports/dead-code-report.{md,json} (gitignored).
 * Three views that plain `npm run hygiene:knip` cannot give:
 *   1. Unused files, with protected paths split out.
 *   2. Production files that only tests import (Knip counts tests as usage).
 *   3. scripts/ files nothing refers to (Knip treats all of scripts/** as entries). A script named in
 *      docs/, .claude/ skills, .cursor rules, README.md or AGENTS.md counts as used (someone is told to run it);
 *      so does a generator a .sql file says it came from.
 * See docs/standards/optimization.md §1.1.
 */
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildNoTestsKnipConfig,
  findOrphanScripts,
  partitionProtected,
  renderDeadCodeReport,
  splitTestOnlyFiles,
  summarizeKnipIssues,
} from './deadCodeReport.lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REPORT_DIR = path.join(ROOT, 'workspace/optimization-pass/reports');
const KNIP_BIN = path.join(ROOT, 'node_modules/knip/bin/knip.js');

function runKnip(extraArgs) {
  const result = spawnSync(process.execPath, [KNIP_BIN, '--reporter', 'json', ...extraArgs], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  // Knip exits 1 when it finds issues. Only a missing or unparsable report is a failure.
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error(`Knip did not return a JSON report (exit ${result.status}).\n${result.stderr}`);
  }
}

function gitLsFiles(...pathspecs) {
  return execFileSync('git', ['ls-files', '-z', '--', ...pathspecs], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0')
    .filter(Boolean);
}

const CORPUS_EXTENSIONS = /\.(ts|tsx|mts|mjs|js|cjs|json|ya?ml|ps1|sh|html|sql|mdc)$/;
/** Operator docs and agent skills that tell someone to run a script keep it alive. */
const DOC_CORPUS = /^(docs\/|\.claude\/|README\.md$|AGENTS\.md$).*\.md$|^(README|AGENTS)\.md$/;
const SCRIPT_EXTENSIONS = /\.(ts|mts|mjs|js|cjs|ps1|sh)$/;

function loadCorpus() {
  const corpus = new Map();
  for (const file of gitLsFiles('.')) {
    if (!CORPUS_EXTENSIONS.test(file) && !DOC_CORPUS.test(file)) continue;
    if (file.startsWith('runtime/') || file.endsWith('package-lock.json')) continue;
    corpus.set(file, readFileSync(path.join(ROOT, file), 'utf8'));
  }
  return corpus;
}

function main() {
  const knipConfig = JSON.parse(readFileSync(path.join(ROOT, 'knip.json'), 'utf8'));
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'appendo-dead-code-'));
  const noTestsConfigPath = path.join(tempDir, 'knip.no-tests.json');
  writeFileSync(noTestsConfigPath, JSON.stringify(buildNoTestsKnipConfig(knipConfig)));

  let withTests;
  let withoutTests;
  try {
    console.log('Knip (default config)…');
    withTests = runKnip([]);
    console.log('Knip (tests hidden)…');
    withoutTests = runKnip(['--config', noTestsConfigPath]);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  const split = splitTestOnlyFiles(withTests.files ?? [], withoutTests.files ?? []);
  const testOnly = { ...partitionProtected(split.testOnly), testInfrastructure: split.testInfrastructure };
  const unused = partitionProtected([...(withTests.files ?? [])].sort());

  console.log('Scripts nothing refers to…');
  const scriptFiles = gitLsFiles('scripts').filter(
    (file) => SCRIPT_EXTENSIONS.test(file) && !file.includes('__tests__') && !/\.(test|spec)\./.test(file),
  );
  const orphanScripts = partitionProtected(findOrphanScripts(scriptFiles, loadCorpus()));

  const issues = summarizeKnipIssues(withTests);
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const date = new Date().toISOString().slice(0, 10);
  const report = { date, commit, unused, testOnly, orphanScripts, issues };

  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(path.join(REPORT_DIR, 'dead-code-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(REPORT_DIR, 'dead-code-report.md'), renderDeadCodeReport(report));

  console.log(
    `Unused files ${unused.candidates.length} (+${unused.protectedFiles.length} protected) · ` +
      `test-only ${testOnly.candidates.length} · orphan scripts ${orphanScripts.candidates.length} · ` +
      `unused exports ${issues.exportCount} · types ${issues.typeCount}`,
  );
  console.log(`Report: ${path.relative(ROOT, path.join(REPORT_DIR, 'dead-code-report.md'))}`);
}

main();
