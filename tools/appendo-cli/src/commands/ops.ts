import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildArtifact, releaseChildEnv } from '../artifact';
import { findBoundaryViolations, listSourceFiles } from '../boundaries';
import { writeCheck, type CheckRecord } from '../checks';
import { supplyChainSteps } from '../supplyChain';
import { loadEnvironment } from '../environments';
import { loadCatalog, requireProduct, validateCatalog } from '../products';
import { formatSecretHits, scanStaged } from '../secretScan';
import { installServerFiles, isServerScriptPresent, serverEnvFile, serverRun, serverRunOrThrow, serverTarget } from '../serverOps';
import { CliError, appendoHome, flagString, git, repoRoot, splitEtlArgv, type Args } from '../util';

const sh = (cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv) => spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: process.platform === 'win32' }).status ?? 1;

/** Product guards: valid product files, no new package boundary crossings. */
export function productGuards(repo: string): { name: string; ok: boolean; detail: string }[] {
  const catalog = loadCatalog(repo);
  const problems = validateCatalog(catalog);
  const baselineFile = path.join(repo, 'tools', 'appendo-cli', 'boundary-baseline.txt');
  const baseline = new Set(fs.existsSync(baselineFile) ? fs.readFileSync(baselineFile, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')) : []);
  const fresh = findBoundaryViolations(catalog, listSourceFiles(repo, ['src', 'scripts', 'tools'])).filter((v) => !baseline.has(`${v.file} -> ${v.imports}`));
  return [
    { name: 'product files', ok: problems.length === 0, detail: problems.join('\n') },
    { name: 'package boundaries', ok: fresh.length === 0, detail: fresh.slice(0, 20).map((v) => `${v.file} -> ${v.imports} (${v.from} uses ${v.to})`).join('\n') },
  ];
}

/** Last commit that passed all heavy checks on this machine (scripts/ci/ci-batch-state.mjs), or ''. */
function lastGreenBatch(repo: string): string {
  const r = spawnSync('node', ['scripts/ci/ci-batch-state.mjs', 'get'], { cwd: repo, encoding: 'utf8' });
  return r.status === 0 ? (r.stdout ?? '').trim() : '';
}

/**
 * appendo check: all six local CI checks (ci:local:full, incl. build and the SQL Server e2e) + product guards +
 * production dependencies (npm audit, registry signatures, SBOM; an unreachable registry only warns),
 * recorded per commit for `release`. PRs run only the light tier, so this is where the heavy checks gate a release.
 * A commit that already passed a batch or full run on this machine is not run again.
 */
export async function checkCommand(args: Args): Promise<number> {
  const repo = repoRoot();
  if (git(repo, ['status', '--porcelain', '--untracked-files=no'])) throw new CliError('Commit first: a check is recorded for a commit.');
  const sha = git(repo, ['rev-parse', 'HEAD']);
  const steps: CheckRecord['steps'] = [];
  for (const g of productGuards(repo)) {
    steps.push({ name: g.name, ok: g.ok });
    console.log(`${g.ok ? 'ok  ' : 'FAIL'} ${g.name}${g.ok ? '' : `\n${g.detail}`}`);
  }
  if (args.flags['guards-only'] !== true) {
    steps.push(...supplyChainSteps(repo, sha));
    if (lastGreenBatch(repo) === sha) {
      console.log(`ok   ci:local:full (already passed for ${sha.slice(0, 12)} on this machine)`);
      steps.push({ name: 'ci:local:full', ok: true });
    } else {
      const code = sh('npm', ['run', 'ci:local:full'], repo, process.env);
      steps.push({ name: 'ci:local:full', ok: code === 0 });
      if (code === 0) spawnSync('node', ['scripts/ci/ci-batch-state.mjs', 'record', '--sha', sha], { cwd: repo, stdio: 'inherit' });
    }
  }
  const ok = steps.every((s) => s.ok);
  const record: CheckRecord = { sha, ok: ok && args.flags['guards-only'] !== true, at: new Date().toISOString(), steps, products: [...loadCatalog(repo).products.keys()] };
  writeCheck(record);
  console.log(`\ncheck ${ok ? 'passed' : 'FAILED'} for ${sha.slice(0, 12)}${args.flags['guards-only'] === true ? ' (guards only: not enough for a release)' : ''}`);
  return ok ? 0 : 1;
}

/** appendo build <product> [--out dir]: build the archive only (no version commit) to look at it. */
export async function buildCommand(args: Args): Promise<number> {
  const repo = repoRoot();
  const id = args.positional[0];
  if (!id) throw new CliError('Usage: appendo build <product> [--out <dir>]');
  const out = path.resolve(flagString(args, 'out') ?? path.join(appendoHome(), 'artifacts'));
  fs.mkdirSync(out, { recursive: true });
  const built = await buildArtifact({ repo, catalog: loadCatalog(repo), productId: id, outDir: out, commit: false, env: releaseChildEnv(process.env), log: console.log });
  console.log(JSON.stringify({ archive: built.archive, version: built.info.version, hash: built.info.hash.slice(0, 12), packages: built.info.packages }, null, 2));
  return 0;
}

/** npm arguments for the product's ETL: the script, then every arg after the product as typed. */
export function etlNpmArgs(command: string, raw: readonly string[]): string[] {
  const { forward } = splitEtlArgv(raw);
  return ['run', command, ...(forward.length > 0 ? ['--', ...forward] : [])];
}

/** appendo etl <product> [args]: the product's ETL into this worktree's instance database (never a server). */
export async function etlCommand(args: Args, raw: readonly string[] = args.positional): Promise<number> {
  const repo = repoRoot();
  const product = requireProduct(loadCatalog(repo), splitEtlArgv(raw).product ?? '');
  if (!product.etl) throw new CliError(`${product.id} has no etl in its product file.`);
  const instance = path.join(repo, '.appendo', 'settings.json');
  if (!fs.existsSync(instance)) throw new CliError(`No instance in this worktree. First: npm run appendo -- dev ${product.id} --no-start`);
  console.log(`etl ${product.id}: ${product.etl.source} → this instance (npm ${etlNpmArgs(product.etl.command, raw).join(' ')})`);
  const npmArgs = etlNpmArgs(product.etl.command, raw);
  return sh('npm', npmArgs, repo, { ...process.env, APPENDO_SETTINGS_PATH: instance, APPENDO_PRODUCT: product.id });
}

function targetFor(args: Args, usage: string) {
  const repo = repoRoot();
  const [id, envName] = args.positional;
  if (!id || !envName) throw new CliError(usage);
  loadEnvironment(repo, envName);
  return serverTarget(requireProduct(loadCatalog(repo), id));
}

/** appendo status <product> <env>: slots, versions, health, last ledger lines (read-only). */
export async function statusCommand(args: Args): Promise<number> {
  const s = targetFor(args, 'Usage: appendo status <product> <env>');
  if (!isServerScriptPresent(s)) throw new CliError(`${s.host}: not set up (${s.root}/server/appendo-server.sh missing).`);
  console.log(`${s.product.id} on ${s.host}:${s.root}\nslot\tstate\tport\tversion\thealth`);
  console.log(serverRunOrThrow(s, ['status']));
  console.log(`\nlast runs:\n${serverRunOrThrow(s, ['ledger', '5'])}`);
  return 0;
}

/** appendo logs <product> <env> [--lines n]: the live slot's log (read-only). */
export async function logsCommand(args: Args): Promise<number> {
  const s = targetFor(args, 'Usage: appendo logs <product> <env> [--lines n]');
  console.log(serverRunOrThrow(s, ['logs', flagString(args, 'lines') ?? '200']));
  return 0;
}

/** appendo server setup <product> <env> [--apply]: plan by default; --apply creates slots, units, switch, maintenance page. */
export async function serverCommand(args: Args): Promise<number> {
  const [sub, ...rest] = args.positional;
  if (sub !== 'setup') throw new CliError('Usage: appendo server setup <product> <env> [--apply]');
  const s = targetFor({ ...args, positional: rest }, 'Usage: appendo server setup <product> <env> [--apply]');
  const apply = args.flags.apply === true;
  if (!apply) {
    console.log(`plan for ${s.product.id} on ${s.host}:${s.root} (nothing is changed without --apply)`);
    console.log(`  write ${s.root}/server/appendo-server.sh, maintenance page, ${s.root}/appendo-server.env:\n${serverEnvFile(s.product).split('\n').filter(Boolean).map((l) => `    ${l}`).join('\n')}`);
    if (isServerScriptPresent(s)) console.log(serverRunOrThrow(s, ['setup']));
    else console.log('  create slots/a, slots/b, releases, artifacts, persistent, .appendo, maintenance; units and switch per SERVICE_MANAGER/PROXY');
    return 0;
  }
  installServerFiles(s);
  console.log(serverRunOrThrow(s, ['setup', '--apply']));
  return serverRun(s, ['setup-check']).stdout.trim() ? 1 : 0;
}

/** appendo hooks install: pre-commit secret scan for this clone. */
export async function hooksCommand(args: Args): Promise<number> {
  const repo = repoRoot();
  if (args.positional[0] === 'scan-staged') {
    const hits = scanStaged(repo);
    if (hits.length === 0) return 0;
    console.error(`Commit refused: possible secrets (values not shown):\n${formatSecretHits(hits)}\nIf one is a false alarm, add "appendo-secret-scan: allow" on that line.`);
    return 1;
  }
  if (args.positional[0] !== 'install') throw new CliError('Usage: appendo hooks install');
  const hookDir = git(repo, ['rev-parse', '--git-path', 'hooks']);
  const hook = path.resolve(repo, hookDir, 'pre-commit');
  const line = 'npx --no-install tsx tools/appendo-cli/src/main.ts hooks scan-staged || exit 1';
  const body = fs.existsSync(hook) ? fs.readFileSync(hook, 'utf8') : '#!/bin/sh\n';
  if (!body.includes(line)) fs.writeFileSync(hook, `${body.trimEnd()}\n${line}\n`, { mode: 0o755 });
  console.log(`pre-commit secret scan installed in ${hook}`);
  return 0;
}
