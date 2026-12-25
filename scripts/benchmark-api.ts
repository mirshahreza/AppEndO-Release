/**
 * Lightweight API latency smoke for PERF-0 regression checks.
 *
 * Signed-in endpoints need a session: put the Cookie header of a signed-in admin in the environment
 * variable BENCHMARK_COOKIE. It is only sent to the server under test, never printed or written.
 * Any answer other than 2xx counts as a failure.
 *
 * Usage:
 *   npm run benchmark:api
 *   npm run benchmark:api -- http://localhost:3000
 *   npm run benchmark:api -- http://localhost:3000 --runs 20 --warmup 3 --json docs/perf/p-51-baseline-latest.json
 */
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const jsonFlagIndex = args.indexOf('--json');
const jsonOutputPath = jsonFlagIndex >= 0 ? args[jsonFlagIndex + 1] : null;
const runsFlagIndex = args.indexOf('--runs');
const runCount = runsFlagIndex >= 0 ? Math.max(1, Number(args[runsFlagIndex + 1] || 1)) : 1;
const warmupFlagIndex = args.indexOf('--warmup');
const warmupCount = warmupFlagIndex >= 0 ? Math.max(0, Number(args[warmupFlagIndex + 1] || 0)) : 1;
const sessionCookie = process.env.BENCHMARK_COOKIE?.trim() || '';
const positionalArgs = args.filter((arg, index) => {
  if (arg.startsWith('--')) return false;
  if (index > 0 && args[index - 1] === '--json') return false;
  if (index > 0 && args[index - 1] === '--runs') return false;
  if (index > 0 && args[index - 1] === '--warmup') return false;
  return true;
});

const baseUrl = (positionalArgs[0] || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

type BenchmarkTarget = {
  name: string;
  path: string;
};

const TARGETS: BenchmarkTarget[] = [
  { name: 'boot', path: '/api/boot' },
  { name: 'health', path: '/api/health' },
  { name: 'dashboard-summary', path: '/api/dashboard/summary' },
  { name: 'my-chats', path: '/api/ai/chats' },
  { name: 'profile', path: '/api/profile' },
  { name: 'install-status', path: '/api/install/status' },
  { name: 'auth-me', path: '/api/auth/me' },
  { name: 'feedback-mine', path: '/api/feedback/mine' },
  { name: 'personal-inbox', path: '/api/personal-inbox' },
  { name: 'work-items-mine', path: '/api/workflow-work-items/inbox?bucket=MINE_ASSIGNED' },
  { name: 'jobs', path: '/api/jobs' },
  { name: 'users', path: '/api/users' },
  { name: 'notifications', path: '/api/notifications' },
];

type BenchmarkResult = {
  name: string;
  path: string;
  status: number;
  elapsedMs: number;
  bytes: number;
  run: number;
  error?: string;
};

const measure = async (target: BenchmarkTarget, run: number): Promise<BenchmarkResult> => {
  const url = `${baseUrl}${target.path}`;
  const started = performance.now();
  const response = await fetch(url, {
    headers: { Accept: 'application/json', ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
  });
  const body = await response.text();
  const elapsedMs = Math.round(performance.now() - started);

  return {
    name: target.name,
    path: target.path,
    status: response.status,
    run,
    elapsedMs,
    bytes: Buffer.byteLength(body, 'utf8'),
  };
};

/** Nearest-rank percentile of a sorted list; -1 without samples. */
const percentile = (sorted: number[], share: number): number => (
  sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? -1
);

const isFailure = (row: BenchmarkResult): boolean => row.status < 200 || row.status >= 300;

const summarize = (results: BenchmarkResult[]) => {
  const grouped = new Map<string, BenchmarkResult[]>();
  for (const row of results) {
    const bucket = grouped.get(row.name) ?? [];
    bucket.push(row);
    grouped.set(row.name, bucket);
  }

  return Array.from(grouped.entries()).map(([name, rows]) => {
    // A refused request is quick: only good answers count in the times.
    const elapsed = rows.filter((row) => !isFailure(row)).map((row) => row.elapsedMs).sort((a, b) => a - b);
    const bytes = rows.map((row) => row.bytes);
    const avgElapsedMs = elapsed.length > 0
      ? Math.round(elapsed.reduce((sum, value) => sum + value, 0) / elapsed.length)
      : -1;
    const maxBytes = bytes.length > 0 ? Math.max(...bytes) : 0;

    return {
      name,
      path: rows[0]?.path ?? '',
      runs: rows.length,
      status: rows[rows.length - 1]?.status ?? 0,
      failed: rows.filter(isFailure).length,
      avgElapsedMs,
      p50Ms: percentile(elapsed, 0.5),
      p95Ms: percentile(elapsed, 0.95),
      p99Ms: percentile(elapsed, 0.99),
      maxBytes,
    };
  });
};

const main = async () => {
  console.log(`[benchmark-api] Base URL: ${baseUrl} · runs=${runCount}`);
  const results: BenchmarkResult[] = [];
  if (!sessionCookie) {
    console.warn('[benchmark-api] BENCHMARK_COOKIE is not set: signed-in endpoints will fail with 401.');
  }
  for (let round = 0; round < warmupCount; round += 1) {
    for (const target of TARGETS) await measure(target, 0).catch(() => undefined);
  }

  for (let run = 1; run <= runCount; run += 1) {
    for (const target of TARGETS) {
      try {
        results.push(await measure(target, run));
      } catch (error) {
        results.push({
          name: target.name,
          path: target.path,
          status: 0,
          run,
          elapsedMs: -1,
          bytes: 0,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  const summary = summarize(results);
  console.table(summary);

  const payload = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    runCount,
    summary,
    results,
  };

  if (jsonOutputPath) {
    const absolutePath = path.isAbsolute(jsonOutputPath)
      ? jsonOutputPath
      : path.join(process.cwd(), jsonOutputPath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(`[benchmark-api] Wrote ${absolutePath}`);
  }

  const failures = summary.filter((row) => row.failed > 0);
  if (failures.length > 0) {
    console.error(`[benchmark-api] Failed: ${failures.map((row) => `${row.name} (${row.status})`).join(', ')}`);
    process.exitCode = 1;
  }
};

main().catch((error) => {
  console.error('[benchmark-api] failed:', error?.message || error);
  process.exit(1);
});
