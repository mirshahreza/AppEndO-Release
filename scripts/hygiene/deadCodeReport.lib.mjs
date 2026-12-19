/**
 * Pure helpers for `npm run hygiene:dead-code-report`.
 * The report never deletes anything. It lists candidates for the dead-code skill.
 * See docs/standards/optimization.md §1.1 and §1.3.
 */
import path from 'node:path';

/** Globs that hide test files from Knip, so test-only usage stops counting. */
export const TEST_FILE_NEGATIONS = [
  '!**/*.test.{ts,tsx}',
  '!**/*.spec.{ts,tsx}',
  '!**/__tests__/**',
  '!tests/**',
];

/**
 * Paths the dead-code skill must never delete on its own, even when unused.
 * The owner decides on these in their own change.
 * - private-vertical ETL and the ETL console (ETL scripts stay; they run only through publish 8).
 * - Legacy MembersV2 readers and legacy-*.sql files.
 * - Rollback scripts (removed only in the triage change, not by a hygiene pass).
 * - scripts/archive.
 */
export const PROTECTED_PATTERNS = [
  { reason: 'private-vertical ETL', test: /(^|[/_.-])etl([/_.-]|$)/i },
  { reason: 'private-vertical ETL', test: /Etl[A-Z]/ },
  { reason: 'legacy MembersV2', test: /membersv2/i },
  { reason: 'legacy reader', test: /(^|\/)legacy-[^/]*$/ },
  { reason: 'legacy reader', test: /(^|\/)verticalLegacy[^/]*$/ },
  { reason: 'rollback', test: /rollback/i },
  { reason: 'archive', test: /(^|\/)archive\// },
];

/** @returns {string | null} the protection reason, or null when the path is not protected. */
export function protectedReason(filePath) {
  const normalized = filePath.replace(/\\/g, '/');
  for (const pattern of PROTECTED_PATTERNS) {
    if (pattern.test.test(normalized)) return pattern.reason;
  }
  return null;
}

/** Test infrastructure that only tests import on purpose. Kept, not dead (shard §1.2b). */
const TEST_INFRA_PATTERN =
  /(^|\/)(testkit|test-support|test|mocks|fixtures|testSupport)\/|TestHarness\.|(^|\/)harness\.|vitest\.setup\./;

export function isTestInfrastructure(filePath) {
  return TEST_INFRA_PATTERN.test(filePath.replace(/\\/g, '/'));
}

/** Copy of a Knip config with test files removed from entry and project. */
export function buildNoTestsKnipConfig(config) {
  return {
    ...config,
    entry: [...(config.entry ?? []), ...TEST_FILE_NEGATIONS],
    project: [...(config.project ?? []), ...TEST_FILE_NEGATIONS],
    vitest: false,
    playwright: false,
  };
}

/**
 * Files Knip reports only when tests are hidden: production code kept alive by tests alone.
 * @param {string[]} unusedWithTests
 * @param {string[]} unusedWithoutTests
 */
export function splitTestOnlyFiles(unusedWithTests, unusedWithoutTests) {
  const known = new Set(unusedWithTests);
  const testOnly = [];
  const testInfrastructure = [];
  for (const file of [...new Set(unusedWithoutTests)].sort()) {
    if (known.has(file)) continue;
    if (isTestInfrastructure(file)) testInfrastructure.push(file);
    else testOnly.push(file);
  }
  return { testOnly, testInfrastructure };
}

const WORD_PATTERN = /[A-Za-z0-9_][A-Za-z0-9_.-]*/g;

/**
 * Scripts under scripts/ that no other tracked file names (package.json, workflows, imports, docs data).
 * Knip treats every scripts/** file as an entry, so it never reports these.
 * @param {string[]} scriptFiles
 * @param {Map<string, string>} corpus tracked file path → text
 */
export function findOrphanScripts(scriptFiles, corpus) {
  /** token → first file that contains it, or '*' when two or more files do */
  const owners = new Map();
  for (const [file, text] of corpus) {
    const seen = new Set();
    for (const match of text.matchAll(WORD_PATTERN)) {
      // A token like "foo.lib.mjs" also counts as "foo", "foo.lib" and "foo.lib.mjs".
      const pieces = match[0].split('.');
      const parts = [match[0], ...pieces, ...pieces.map((_, i) => pieces.slice(0, i + 1).join('.'))];
      for (const token of parts) {
        if (!token || seen.has(token)) continue;
        seen.add(token);
        const owner = owners.get(token);
        if (owner === undefined) owners.set(token, file);
        else if (owner !== file) owners.set(token, '*');
      }
    }
  }
  const orphans = [];
  for (const file of scriptFiles) {
    const stem = path.basename(file).replace(/\.[^.]+$/, '');
    const owner = owners.get(stem);
    if (owner === undefined || owner === file) orphans.push(file);
  }
  return orphans.sort();
}

/** Group paths by their first `depth` segments. */
export function countByArea(files, depth = 2) {
  const counts = new Map();
  for (const file of files) {
    const area = file.split('/').slice(0, depth).join('/');
    counts.set(area, (counts.get(area) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Unused export / type counts per area from a Knip JSON report. */
export function summarizeKnipIssues(report, depth = 3) {
  const areas = new Map();
  let exportCount = 0;
  let typeCount = 0;
  const unusedDependencies = [];
  for (const issue of report.issues ?? []) {
    const exports = issue.exports?.length ?? 0;
    const types = issue.types?.length ?? 0;
    exportCount += exports;
    typeCount += types;
    if (exports || types) {
      const area = issue.file.split('/').slice(0, depth).join('/');
      const entry = areas.get(area) ?? { exports: 0, types: 0 };
      entry.exports += exports;
      entry.types += types;
      areas.set(area, entry);
    }
    for (const kind of ['dependencies', 'devDependencies']) {
      for (const dep of issue[kind] ?? []) unusedDependencies.push(`${dep.name} (${kind})`);
    }
  }
  const topAreas = [...areas.entries()]
    .sort((a, b) => b[1].exports + b[1].types - (a[1].exports + a[1].types))
    .slice(0, 15);
  return { exportCount, typeCount, topAreas, unusedDependencies };
}

/** Split candidates into deletable and protected. */
export function partitionProtected(files) {
  const candidates = [];
  const protectedFiles = [];
  for (const file of files) {
    const reason = protectedReason(file);
    if (reason) protectedFiles.push({ file, reason });
    else candidates.push(file);
  }
  return { candidates, protectedFiles };
}

function bulletList(items, render = (item) => `\`${item}\``) {
  return items.length ? items.map((item) => `- ${render(item)}`).join('\n') : '- none';
}

/** Markdown report. Lists candidates only; the agent still verifies each one (shard §1.3). */
export function renderDeadCodeReport(input) {
  const { date, commit, unused, testOnly, orphanScripts, issues } = input;
  const lines = [
    `# Dead-code report — ${date}`,
    '',
    `Commit: \`${commit}\`. Report only: nothing was deleted.`,
    'Every candidate still needs the checks in docs/standards/optimization.md §1.3 before removal.',
    '',
    '## Summary',
    '',
    `- Unused files (Knip): ${unused.candidates.length} candidates, ${unused.protectedFiles.length} protected`,
    `- Production files used only by tests: ${testOnly.candidates.length} candidates, ${testOnly.protectedFiles.length} protected, ${testOnly.testInfrastructure.length} test infrastructure (kept)`,
    `- Scripts nothing refers to: ${orphanScripts.candidates.length} candidates, ${orphanScripts.protectedFiles.length} protected`,
    `- Unused exports: ${issues.exportCount} · unused types: ${issues.typeCount}`,
    `- Unused dependencies: ${issues.unusedDependencies.length}`,
    '',
    '## Unused files',
    '',
    bulletList(unused.candidates),
    '',
    '## Production files used only by tests',
    '',
    bulletList(testOnly.candidates),
    '',
    '### Test infrastructure (kept)',
    '',
    bulletList(testOnly.testInfrastructure),
    '',
    '## Scripts nothing refers to',
    '',
    ...countByArea(orphanScripts.candidates).map(([area, count]) => `- ${area}: ${count}`),
    '',
    '<details><summary>All orphan scripts</summary>',
    '',
    bulletList(orphanScripts.candidates),
    '',
    '</details>',
    '',
    '## Protected (owner decides, never deleted by this skill)',
    '',
    bulletList(
      [...unused.protectedFiles, ...testOnly.protectedFiles, ...orphanScripts.protectedFiles],
      (item) => `\`${item.file}\` — ${item.reason}`,
    ),
    '',
    '## Unused exports and types by area',
    '',
    '| Area | Exports | Types |',
    '|------|---------|-------|',
    ...issues.topAreas.map(([area, counts]) => `| \`${area}\` | ${counts.exports} | ${counts.types} |`),
    '',
    '## Unused dependencies',
    '',
    bulletList(issues.unusedDependencies),
    '',
  ];
  return lines.join('\n');
}
