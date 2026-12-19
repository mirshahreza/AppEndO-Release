/**
 * Decide which of the six local merge checks to run from changed paths vs a base ref.
 * Default for `npm run ci:local` — use CI_LOCAL_FULL=1 or `npm run ci:local:full` for every check.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CI_LOCAL_CHECK_KEYS = [
  'typecheck',
  'unit',
  'build',
  'modelColumnsDb',
  'mssqlE2e',
  'prodReady',
] as const;

export type CiLocalCheckKey = (typeof CI_LOCAL_CHECK_KEYS)[number];

/**
 * `pr` (default for `npm run ci:local`): only the light checks (typecheck, unit) — no SQL Server, no lock.
 * `batch` (`npm run ci:local:batch`, on main): every check the diff since the last green batch needs.
 */
export type CiLocalTier = 'pr' | 'batch';

/** Checks that never run per PR: they wait for the next batch run on main. */
export const CI_LOCAL_BATCH_ONLY_KEYS: readonly CiLocalCheckKey[] = ['build', 'modelColumnsDb', 'mssqlE2e', 'prodReady'];

export type CiLocalPlan = {
  mode: 'full' | 'selective' | 'empty';
  tier: CiLocalTier;
  baseRef: string;
  changedFiles: string[];
  checks: Record<CiLocalCheckKey, boolean>;
  skipReasons: Partial<Record<CiLocalCheckKey, string>>;
  runReasons: Partial<Record<CiLocalCheckKey, string>>;
  needsSqlServer: boolean;
  summary: string;
};

export function normalizeRepoPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

type PathRule =
  | { kind: 'prefix'; value: string }
  | { kind: 'exact'; value: string }
  | { kind: 're'; value: RegExp };

function pathMatches(rel: string, rules: readonly PathRule[]): boolean {
  const p = normalizeRepoPath(rel);
  for (const rule of rules) {
    if (rule.kind === 'prefix' && p.startsWith(rule.value)) return true;
    if (rule.kind === 'exact' && p === rule.value) return true;
    if (rule.kind === 're' && rule.value.test(p)) return true;
  }
  return false;
}

/** Any touch forces all six checks (high blast radius). */
const FORCE_ALL_RULES: PathRule[] = [
  { kind: 'exact', value: 'package-lock.json' },
  { kind: 'exact', value: 'package.json' },
  { kind: 'exact', value: 'settings.example.json' },
  { kind: 'exact', value: 'vite.config.ts' },
  { kind: 'exact', value: 'vitest.config.ts' },
  { kind: 'prefix', value: 'changes/baseline/' },
  { kind: 'prefix', value: '.github/workflows/' },
  { kind: 'prefix', value: 'scripts/ci/run-local.sh' },
  { kind: 're', value: /^scripts\/ci\/ciLocalPlan/ },
  { kind: 'prefix', value: 'scripts/build-app' },
  { kind: 'prefix', value: 'scripts/build-server-bundle' },
];

/** Paths that never require Typecheck / unit on their own. */
const TYPECHECK_EXEMPT_RULES: PathRule[] = [
  { kind: 'prefix', value: 'docs/' },
  { kind: 'prefix', value: 'specs/' },
  { kind: 'prefix', value: '.cursor/' },
  { kind: 'prefix', value: '.github/ISSUE_TEMPLATE/' },
  { kind: 're', value: /\.md$/i },
  { kind: 're', value: /\.mdc$/i },
  { kind: 're', value: /\.(png|jpe?g|gif|webp|ico|svg|woff2?|ttf|eot)$/i },
];

const UNIT_EXEMPT_RULES: PathRule[] = [
  ...TYPECHECK_EXEMPT_RULES,
  { kind: 'prefix', value: 'public/' },
  { kind: 're', value: /\.txt$/i },
];

const BUILD_TOUCH_RULES: PathRule[] = [
  { kind: 'prefix', value: 'src/' },
  { kind: 'prefix', value: 'public/' },
  { kind: 'prefix', value: 'culture-packs/' },
  { kind: 'prefix', value: 'page-modules/' },
  { kind: 'prefix', value: 'scripts/build-' },
  { kind: 'prefix', value: 'scripts/codegen-' },
  { kind: 'prefix', value: 'scripts/pwa-' },
  { kind: 'prefix', value: 'scripts/precompress-' },
  { kind: 'prefix', value: 'scripts/release-cut/' },
  { kind: 'prefix', value: 'scripts/server-bundle-' },
  { kind: 'exact', value: 'index.html' },
  { kind: 'exact', value: 'vite.config.ts' },
  { kind: 'exact', value: 'package.json' },
  { kind: 'exact', value: 'package-lock.json' },
];

const MODEL_COLUMNS_DB_TOUCH_RULES: PathRule[] = [
  { kind: 'prefix', value: 'scripts/ci/control-plane-model-columns' },
  { kind: 'prefix', value: 'scripts/ci/model-columns-on-db' },
  { kind: 'prefix', value: 'src/server/db/' },
  { kind: 'prefix', value: 'src/config/controlPlaneSchemaOwnership' },
  { kind: 're', value: /SequelizeModel\.ts$/ },
  { kind: 're', value: /sequelizeModel\.ts$/ },
];

const MSSQL_E2E_TOUCH_RULES: PathRule[] = [
  ...MODEL_COLUMNS_DB_TOUCH_RULES,
  { kind: 'prefix', value: 'changes/baseline/' },
  { kind: 'prefix', value: 'scripts/schema/' },
  { kind: 'prefix', value: 'scripts/ci/mssql-' },
  { kind: 'prefix', value: 'scripts/ci/measure-prod-ready' },
  { kind: 'prefix', value: 'scripts/ci/vertical-etl-' },
  { kind: 'prefix', value: 'scripts/vertical-etl/' },
  { kind: 'prefix', value: 'tools/appendo-cli/' },
  { kind: 'prefix', value: 'packages/' },
  { kind: 'prefix', value: 'products/' },
  { kind: 'prefix', value: 'src/server/' },
  { kind: 'prefix', value: 'src/core/database/' },
  { kind: 'prefix', value: 'src/core/db/' },
  { kind: 'prefix', value: 'src/core/packages/' },
  { kind: 'exact', value: 'settings.example.json' },
];

const PROD_READY_TOUCH_RULES: PathRule[] = [
  { kind: 'prefix', value: 'src/server/' },
  { kind: 'prefix', value: 'src/core/database/' },
  { kind: 'prefix', value: 'src/core/db/' },
  { kind: 'prefix', value: 'scripts/build-server-bundle' },
  { kind: 'prefix', value: 'scripts/ci/measure-prod-ready' },
  { kind: 'prefix', value: 'scripts/server-bundle-' },
  { kind: 'exact', value: 'settings.example.json' },
  ...MODEL_COLUMNS_DB_TOUCH_RULES,
];

function anyFileMatches(files: string[], rules: readonly PathRule[]): string | null {
  for (const f of files) {
    if (pathMatches(f, rules)) return normalizeRepoPath(f);
  }
  return null;
}

function everyFileMatches(files: string[], rules: readonly PathRule[]): boolean {
  return files.every((f) => pathMatches(f, rules));
}

export function planCiLocalFromChangedFiles(
  changedFiles: string[],
  options: { full?: boolean; baseRef?: string; tier?: CiLocalTier } = {},
): CiLocalPlan {
  const plan = planAllChecks(changedFiles, options);
  // --full always means all six, whatever the tier.
  if (options.full || (options.tier ?? 'pr') === 'batch') return plan;
  return deferHeavyChecksToBatch(plan);
}

/** PR tier: drop the heavy checks; they run in the next `npm run ci:local:batch` on main. */
function deferHeavyChecksToBatch(plan: CiLocalPlan): CiLocalPlan {
  const checks = { ...plan.checks };
  const runReasons = { ...plan.runReasons };
  const skipReasons = { ...plan.skipReasons };
  for (const key of CI_LOCAL_BATCH_ONLY_KEYS) {
    if (checks[key]) {
      checks[key] = false;
      delete runReasons[key];
      skipReasons[key] = 'Deferred to the batch run on main (npm run ci:local:batch)';
    }
  }
  const runList = CI_LOCAL_CHECK_KEYS.filter((k) => checks[k]);
  return {
    ...plan,
    tier: 'pr',
    mode: plan.mode === 'full' ? 'selective' : plan.mode,
    checks,
    runReasons,
    skipReasons,
    needsSqlServer: false,
    summary:
      plan.mode === 'empty'
        ? plan.summary
        : `PR tier: running ${runList.length}/6 (${runList.join(', ') || 'none'}); build and SQL Server checks wait for the batch run on main.`,
  };
}

function planAllChecks(
  changedFiles: string[],
  options: { full?: boolean; baseRef?: string; tier?: CiLocalTier },
): CiLocalPlan {
  const tier: CiLocalTier = options.full ? 'batch' : (options.tier ?? 'pr');
  const baseRef = options.baseRef ?? 'origin/main';
  const files = [...new Set(changedFiles.map(normalizeRepoPath))].filter(Boolean).sort();

  const allOn = (): Record<CiLocalCheckKey, boolean> =>
    Object.fromEntries(CI_LOCAL_CHECK_KEYS.map((k) => [k, true])) as Record<CiLocalCheckKey, boolean>;

  if (options.full) {
    return {
      mode: 'full',
      tier,
      baseRef,
      changedFiles: files,
      checks: allOn(),
      skipReasons: {},
      runReasons: Object.fromEntries(CI_LOCAL_CHECK_KEYS.map((k) => [k, 'CI_LOCAL_FULL'])) as Record<
        CiLocalCheckKey,
        string
      >,
      needsSqlServer: true,
      summary: 'Running all six checks (full mode).',
    };
  }

  if (files.length === 0) {
    const off = Object.fromEntries(CI_LOCAL_CHECK_KEYS.map((k) => [k, false])) as Record<CiLocalCheckKey, boolean>;
    return {
      mode: 'empty',
      tier,
      baseRef,
      changedFiles: files,
      checks: off,
      skipReasons: Object.fromEntries(
        CI_LOCAL_CHECK_KEYS.map((k) => [k, 'No changed files vs base ref']),
      ) as Partial<Record<CiLocalCheckKey, string>>,
      runReasons: {},
      needsSqlServer: false,
      summary: 'No changed files — skipping all checks (nothing to merge).',
    };
  }

  const forceHit = anyFileMatches(files, FORCE_ALL_RULES);
  if (forceHit) {
    return {
      mode: 'full',
      tier,
      baseRef,
      changedFiles: files,
      checks: allOn(),
      skipReasons: {},
      runReasons: Object.fromEntries(
        CI_LOCAL_CHECK_KEYS.map((k) => [k, `High-impact path: ${forceHit}`]),
      ) as Record<CiLocalCheckKey, string>,
      needsSqlServer: true,
      summary: `Running all six checks (high-impact change: ${forceHit}).`,
    };
  }

  const checks = Object.fromEntries(CI_LOCAL_CHECK_KEYS.map((k) => [k, false])) as Record<CiLocalCheckKey, boolean>;
  const runReasons: Partial<Record<CiLocalCheckKey, string>> = {};
  const skipReasons: Partial<Record<CiLocalCheckKey, string>> = {};

  const needsTypecheck = files.some((f) => !pathMatches(f, TYPECHECK_EXEMPT_RULES));
  if (needsTypecheck) {
    checks.typecheck = true;
    runReasons.typecheck = 'TypeScript-affecting paths changed';
  } else {
    skipReasons.typecheck = 'Docs/assets only';
  }

  const needsUnit = files.some((f) => !pathMatches(f, UNIT_EXEMPT_RULES));
  if (needsUnit) {
    checks.unit = true;
    runReasons.unit = 'Code or guard inputs changed';
  } else {
    skipReasons.unit = 'Documentation-only diff';
  }

  const buildHit = anyFileMatches(files, BUILD_TOUCH_RULES);
  if (buildHit) {
    checks.build = true;
    runReasons.build = `Build inputs: ${buildHit}`;
  } else {
    skipReasons.build = 'No client/server bundle inputs changed';
  }

  const modelColumnsHit = anyFileMatches(files, MODEL_COLUMNS_DB_TOUCH_RULES);
  if (modelColumnsHit) {
    checks.modelColumnsDb = true;
    checks.unit = true;
    runReasons.modelColumnsDb = `Control-plane model or schema path: ${modelColumnsHit}`;
    runReasons.unit = runReasons.unit ?? 'Model column snapshot required with schema changes';
  } else {
    skipReasons.modelColumnsDb = 'No control-plane model or schema change in diff';
  }

  const e2eHit = anyFileMatches(files, MSSQL_E2E_TOUCH_RULES);
  if (e2eHit) {
    checks.mssqlE2e = true;
    runReasons.mssqlE2e = `Integration surface: ${e2eHit}`;
  } else {
    skipReasons.mssqlE2e = 'No server/schema/package integration paths changed';
  }

  const readyHit = anyFileMatches(files, PROD_READY_TOUCH_RULES);
  if (readyHit) {
    checks.prodReady = true;
    runReasons.prodReady = `Prod boot path: ${readyHit}`;
  } else {
    skipReasons.prodReady = 'No bundled-server boot inputs changed';
  }

  if (checks.mssqlE2e || checks.prodReady) {
    if (!checks.build) {
      checks.build = true;
      runReasons.build = 'E2E/ready needs current dist/server.cjs';
    }
  }

  if (everyFileMatches(files, UNIT_EXEMPT_RULES) && !checks.modelColumnsDb) {
    checks.typecheck = false;
    checks.unit = false;
    skipReasons.typecheck = 'Documentation-only diff';
    skipReasons.unit = 'Documentation-only diff';
  }

  const runCount = CI_LOCAL_CHECK_KEYS.filter((k) => checks[k]).length;
  const needsSqlServer = checks.modelColumnsDb || checks.mssqlE2e || checks.prodReady;
  const runList = CI_LOCAL_CHECK_KEYS.filter((k) => checks[k]).join(', ');
  const skipList = CI_LOCAL_CHECK_KEYS.filter((k) => !checks[k]).join(', ');

  return {
    mode: 'selective',
    tier,
    baseRef,
    changedFiles: files,
    checks,
    skipReasons,
    runReasons,
    needsSqlServer,
    summary:
      runCount === 6
        ? 'Running all six checks.'
        : `Running ${runCount}/6 (${runList || 'none'})${skipList ? `; skipping ${skipList}` : ''}.`,
  };
}

function gitOutput(repoRoot: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
  if (r.status !== 0) return '';
  return (r.stdout ?? '').trim();
}

export function resolveCiLocalBaseRef(repoRoot: string, env: NodeJS.ProcessEnv = process.env): string {
  if (env.CI_LOCAL_BASE_REF?.trim()) return env.CI_LOCAL_BASE_REF.trim();
  for (const candidate of ['origin/main', 'main']) {
    if (gitOutput(repoRoot, ['rev-parse', '--verify', candidate])) return candidate;
  }
  return 'HEAD~1';
}

export function collectChangedFiles(repoRoot: string, baseRef: string): string[] {
  const files = new Set<string>();
  const addLines = (text: string) => {
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (t) files.add(normalizeRepoPath(t));
    }
  };

  addLines(gitOutput(repoRoot, ['diff', '--name-only', `${baseRef}...HEAD`]));
  addLines(gitOutput(repoRoot, ['diff', '--name-only', 'HEAD']));
  addLines(gitOutput(repoRoot, ['diff', '--name-only', '--cached']));
  addLines(gitOutput(repoRoot, ['ls-files', '--others', '--exclude-standard']));

  return [...files].sort();
}

/** `--batch` or CI_LOCAL_TIER=batch selects the batch tier; anything else is the PR tier. */
export function resolveCiLocalTier(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): CiLocalTier {
  if (argv.includes('--batch')) return 'batch';
  return env.CI_LOCAL_TIER?.trim() === 'batch' ? 'batch' : 'pr';
}

export function planCiLocal(
  repoRoot: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): CiLocalPlan {
  const full =
    env.CI_LOCAL_FULL === '1' ||
    env.CI_LOCAL_FULL === 'true' ||
    process.argv.includes('--full');
  const tier = resolveCiLocalTier(env);

  if (env.CI_LOCAL_CHANGED_FILES) {
    const injected = env.CI_LOCAL_CHANGED_FILES.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
    return planCiLocalFromChangedFiles(injected, { full, tier, baseRef: env.CI_LOCAL_BASE_REF ?? 'test' });
  }

  const baseRef = resolveCiLocalBaseRef(repoRoot, env);
  const changedFiles = collectChangedFiles(repoRoot, baseRef);

  if (!full && changedFiles.length === 0 && !gitOutput(repoRoot, ['rev-parse', '--git-dir'])) {
    return planCiLocalFromChangedFiles([], { full: true, tier, baseRef });
  }

  return planCiLocalFromChangedFiles(changedFiles, { full, tier, baseRef });
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function formatShellExports(plan: CiLocalPlan): string {
  const lines = [
    `CI_LOCAL_PLAN_MODE=${plan.mode}`,
    `CI_LOCAL_PLAN_TIER=${plan.tier}`,
    `CI_LOCAL_BASE_REF=${plan.baseRef}`,
    `CI_LOCAL_NEEDS_SQL=${plan.needsSqlServer ? '1' : '0'}`,
    `CI_LOCAL_PLAN_SUMMARY=${shellSingleQuote(plan.summary)}`,
  ];
  for (const key of CI_LOCAL_CHECK_KEYS) {
    lines.push(`CI_LOCAL_RUN_${key.toUpperCase()}=${plan.checks[key] ? '1' : '0'}`);
  }
  return `${lines.join('\n')}\n`;
}

function printHuman(plan: CiLocalPlan): void {
  console.log(plan.summary);
  console.log(`Tier: ${plan.tier} · Base: ${plan.baseRef} · ${plan.changedFiles.length} changed path(s)`);
  for (const key of CI_LOCAL_CHECK_KEYS) {
    const on = plan.checks[key];
    const why = on ? plan.runReasons[key] : plan.skipReasons[key];
    console.log(`  ${on ? 'RUN ' : 'SKIP'} ${key}${why ? ` — ${why}` : ''}`);
  }
  if (plan.changedFiles.length > 0 && plan.changedFiles.length <= 40) {
    console.log('Changed:');
    for (const f of plan.changedFiles) console.log(`  ${f}`);
  } else if (plan.changedFiles.length > 40) {
    console.log(`Changed: ${plan.changedFiles.length} files (set CI_LOCAL_PLAN_JSON=1 for full list)`);
  }
}

const invoked = (): boolean => {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
};

async function main(): Promise<void> {
  const repoRoot = process.cwd();
  const plan = planCiLocal(repoRoot);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  if (process.argv.includes('--shell')) {
    process.stdout.write(formatShellExports(plan));
    return;
  }
  printHuman(plan);
}

if (invoked()) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}