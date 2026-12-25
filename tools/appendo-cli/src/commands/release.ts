import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { buildArtifact, contentHashes, planVersions, releaseChildEnv, type ReleaseState } from '../artifact';
import { readCheck, type CheckRecord } from '../checks';
import { loadEnvironment } from '../environments';
import { githubActionsApi, openRuns, pushBuilt, waitForRun, type ActionsApi } from '../gitTarget';
import { archiveInfoFromFile, runRelease } from '../localRun';
import { fileSha256 } from '../publishPlatform';
import { loadCatalog, releaseGroup, requireProduct, type Catalog, type ProductFile } from '../products';
import { readSteps } from '../schemaSteps';
import { installServerFiles, isServerScriptPresent, serverRun, serverRunOrThrow, serverTarget, type ServerTarget } from '../serverOps';
import type { Transport } from '../transport';
import { CliError, appendoHome, flagString, git, readJsonFile, repoRoot, writeJsonFile, type Args } from '../util';
import type { ReleasePart } from '../workflows';

export type RunState = {
  product: string;
  env: string;
  via: 'git' | 'ssh';
  parts: ReleasePart[];
  flags: string[];
  version?: string;
  hash?: string;
  archive?: string;
  stageDir?: string;
  done: string[];
  status: 'running' | 'failed' | 'done';
  error?: string;
  startedAt: string;
};

const runFile = (product: string, env: string, e: NodeJS.ProcessEnv) => path.join(appendoHome(e), 'runs', `${product}-${env}.json`);
const ledgerFile = (e: NodeJS.ProcessEnv) => path.join(appendoHome(e), 'ledger.jsonl');

function appendLedger(entry: Record<string, unknown>, e: NodeJS.ProcessEnv) {
  fs.mkdirSync(path.dirname(ledgerFile(e)), { recursive: true });
  fs.appendFileSync(ledgerFile(e), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

export type ReleaseDeps = {
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  log?: (s: string) => void;
  confirm?: (question: string) => Promise<boolean>;
  actions?: ActionsApi | null;
  transport?: (product: ProductFile) => Transport | undefined;
  exportSource?: (catalog: Catalog, product: ProductFile, args: Args) => Promise<number>;
  pollMs?: number;
  /** "Run the released version locally?" (tests inject it; without it a terminal is asked, unless `confirm` is injected). */
  confirmRunLocal?: (question: string) => Promise<boolean>;
  /** Runs the released archive locally (default: `appendo run-release`). */
  runLocal?: (o: { product: ProductFile; archive: string; log: (s: string) => void; env: NodeJS.ProcessEnv }) => Promise<number>;
};

const defaultRunLocal: NonNullable<ReleaseDeps['runLocal']> = (o) => runRelease({ product: o.product, archive: archiveInfoFromFile(o.archive), env: o.env, log: o.log });

/**
 * After a successful app release: offer to run the exact archive that was pushed on this machine.
 * `--run-local` runs it without asking (also with --yes); `--yes` alone and `--no-run-local` never ask;
 * the answer is no by default. A failure here never changes the result of the release.
 */
export async function offerLocalRun(o: { product: ProductFile; archive?: string; parts: readonly string[]; args: Args; deps: ReleaseDeps; log: (s: string) => void; env: NodeJS.ProcessEnv }): Promise<void> {
  const { args, deps } = o;
  if (!o.archive || !o.parts.includes('app') || args.flags['no-run-local'] === true || args.flags.plan === true) return;
  let want = args.flags['run-local'] === true;
  if (!want && args.flags.yes !== true) {
    const ask = deps.confirmRunLocal ?? (deps.confirm ? undefined : ttyConfirm);
    want = ask ? await ask('Run the released version locally?') : false;
  }
  if (!want) return;
  try {
    const code = await (deps.runLocal ?? defaultRunLocal)({ product: o.product, archive: o.archive, log: o.log, env: o.env });
    if (code !== 0) o.log(`The local run did not come up (exit ${code}). The release itself is done.`);
  } catch (error) {
    o.log(`The local run failed: ${(error as Error).message}\nThe release itself is done. Try again with: npm run appendo -- run-release ${o.product.id}`);
  }
}

async function ttyConfirm(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`${question} [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

/**
 * appendo release <product|platform> <env> [db|app] [--plan] [--yes] [--contract] [--maintenance]
 *                [--via ssh] [--resume] [--cancel-git-runs] [--run-local | --no-run-local]
 * appendo release --all <env> ...
 */
export async function releaseCommand(args: Args, deps: ReleaseDeps = {}): Promise<number> {
  const e = deps.env ?? process.env;
  const log = deps.log ?? ((s: string) => console.log(s));
  const repo = repoRoot(deps.cwd);
  const catalog = loadCatalog(repo);
  const all = args.flags.all === true;
  const [first, second, third] = args.positional;
  const target = all ? undefined : first;
  const envName = all ? first : second;
  const partArg = all ? second : third;
  if ((!all && !target) || !envName) throw new CliError('Usage: appendo release <product|platform> <env> [db|app] [--plan]   or   appendo release --all <env>');
  if (partArg && partArg !== 'db' && partArg !== 'app') throw new CliError(`Part must be db or app, not "${partArg}".`);
  const environment = loadEnvironment(repo, envName);
  const ids = all
    ? [...catalog.products.values()].filter((p) => p.target.type !== 'delivery').map((p) => p.id)
    : releaseGroup(catalog, target!).filter((id) => id !== 'platform');
  if (ids.length === 0) throw new CliError(`Nothing follows "${target}".`);
  const via = flagString(args, 'via') === 'ssh' ? 'ssh' : 'git';
  const parts: ReleasePart[] = partArg ? [partArg as ReleasePart] : ['db', 'app'];
  const flags = [args.flags.contract === true ? 'contract' : '', args.flags.maintenance === true ? 'maintenance' : ''].filter(Boolean);
  if (flags.includes('contract') && !parts.includes('db')) throw new CliError('--contract is a db option.');
  if (flags.includes('maintenance') && !parts.includes('app')) throw new CliError('--maintenance is an app option.');

  let code = 0;
  for (const id of ids) {
    const product = requireProduct(catalog, id);
    if (product.target.type === 'source-export') {
      if (!deps.exportSource) throw new CliError(`${id}: source-export is not available.`);
      code = Math.max(code, await deps.exportSource(catalog, product, args));
      continue;
    }
    if (product.target.type === 'delivery') {
      log(`${id}: delivery target has no automated release yet; skipped.`);
      continue;
    }
    if (!environment.server) throw new CliError(`${envName} has no servers.`);
    code = Math.max(code, await releaseOne({ repo, catalog, product, envName, via, parts, flags, args, deps, e, log }));
  }
  return code;
}

type One = { repo: string; catalog: Catalog; product: ProductFile; envName: string; via: 'git' | 'ssh'; parts: ReleasePart[]; flags: string[]; args: Args; deps: ReleaseDeps; e: NodeJS.ProcessEnv; log: (s: string) => void };

async function releaseOne(o: One): Promise<number> {
  const { repo, catalog, product, envName, parts, flags, args, deps, e, log } = o;
  const via = product.target.type === 'ssh' ? 'ssh' : o.via;
  const plan = args.flags.plan === true;
  const resume = args.flags.resume === true;
  const rf = runFile(product.id, envName, e);
  const previous = readJsonFile<RunState | null>(rf, null);
  if (resume && (!previous || previous.status === 'done')) throw new CliError(`Nothing to resume for ${product.id} ${envName}.`);
  if (!resume && previous?.status === 'running' && !args.flags['force-new']) {
    throw new CliError(`A ${product.id} ${envName} release is marked running (${rf}). Use --resume, or --force-new if it is dead.`);
  }

  // ---- preflight (read-only) ----
  const problems: string[] = [];
  const dirty = git(repo, ['status', '--porcelain', '--untracked-files=no']);
  if (dirty && !resume) problems.push('The worktree has uncommitted changes. Commit first; a release is built from a commit.');
  const sha = git(repo, ['rev-parse', 'HEAD']);
  const check = readCheck(sha, e);
  let parentCheck: CheckRecord | null = null;
  try {
    parentCheck = resume ? null : readCheck(git(repo, ['rev-parse', 'HEAD~1']), e);
  } catch {
    parentCheck = null;
  }
  const checkedByBump = Boolean(parentCheck?.ok) && /^release\(/.test(git(repo, ['log', '-1', '--format=%s']));
  if (!resume && !check?.ok && !checkedByBump) problems.push(`No passing \`appendo check\` for ${sha.slice(0, 12)}. Run: npm run appendo -- check`);

  let server: ServerTarget | undefined;
  try {
    server = serverTarget(product, deps.transport?.(product));
  } catch (error) {
    if (via === 'ssh') problems.push((error as Error).message);
  }
  if (server) {
    if (!isServerScriptPresent(server)) problems.push(`${server.host}: ${server.root}/server/appendo-server.sh is missing. Run: npm run appendo -- server setup ${product.id} ${envName}`);
    else {
      const ping = serverRun(server, ['ping']);
      if (ping.code !== 0) problems.push(`${server.host}: not reachable (${ping.stderr.trim().split('\n').pop()})`);
      else {
        const locks = serverRun(server, ['lock-status']).stdout;
        for (const p of parts) if (new RegExp(`^${p} busy`, 'm').test(locks)) problems.push(`${product.id}: another ${p} run holds the server lock.`);
        if (parts.includes('app') && !flags.includes('maintenance')) {
          const missing = serverRun(server, ['setup-check']).stdout.trim();
          if (missing) problems.push(`${product.id}: slots not ready (${missing.split('\n').join(', ')}). Run: appendo server setup ${product.id} ${envName}, or add --maintenance`);
        }
      }
    }
  }
  const actions = deps.actions !== undefined ? deps.actions : githubActionsApi(e);
  if (product.target.type === 'git-push' && actions) {
    const open = openRuns(await actions.listRuns(product.target.repo));
    if (open.length > 0) {
      if (via === 'ssh' && args.flags['cancel-git-runs'] === true && !plan) {
        for (const r of open) await actions.cancel(product.target.repo, r.id);
        log(`cancelled ${open.length} open git run(s)`);
      } else {
        problems.push(`${product.id}: ${open.length} git run(s) still open in ${product.target.repo} (${open.map((r) => r.html_url).join(', ')}).${via === 'ssh' ? ' Add --cancel-git-runs to cancel them.' : ' Wait for them.'}`);
      }
    }
  } else if (product.target.type === 'git-push' && via === 'git' && !plan) {
    problems.push('No GitHub token to follow the workflow run (APPENDO_GITHUB_TOKEN, GH_TOKEN, GITHUB_TOKEN, or a `gh auth login`). Set one, or use --via ssh.');
  }

  // ---- plan ----
  const state = readJsonFile<ReleaseState | null>(path.join(repo, 'release-state', `${product.id}.json`), null);
  const versions = planVersions(catalog, product, state, contentHashes(repo, catalog, product));
  const steps = [...readSteps(path.join(repo, 'changes'), 'change'), ...readSteps(path.join(repo, 'seeds'), 'seed')];
  const path_ = via;
  log(`\n${product.id} → ${envName} (${path_}${server ? ` ${server.host}:${server.root}` : ''})`);
  log(`  version ${versions.productVersion}${versions.changed ? '' : ' (no change since the last release)'}`);
  for (const [id, v] of Object.entries(versions.packages)) log(`  package ${id} ${v.from}${v.to !== v.from ? ` → ${v.to}` : ''}`);
  log(`  parts: ${parts.join(' then ')}${flags.length ? ` (${flags.join(', ')})` : ''}`);
  if (parts.includes('db')) log(`  db steps in the build: ${steps.filter((s) => s.kind === 'change').length} changes (${steps.filter((s) => s.contract).length} contract), ${steps.filter((s) => s.kind === 'seed').length} seeds; the server applies only what it has not`);
  if (server && isServerScriptPresent(server)) {
    const status = serverRun(server, ['status']);
    if (status.code === 0) for (const line of status.stdout.trim().split('\n')) log(`  slot ${line.replace(/\t/g, '  ')}`);
  }
  if (problems.length > 0) {
    log(`\nStopped before anything changed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    return 2;
  }
  if (plan) {
    log('\n(plan only)');
    return 0;
  }
  if (args.flags.yes !== true) {
    const ok = await (deps.confirm ?? ttyConfirm)(`Release ${product.id} ${versions.productVersion} to ${envName}?`);
    if (!ok) {
      log('Not confirmed; nothing changed. (Add --yes when running without a terminal.)');
      return 1;
    }
  }

  // ---- run ----
  const run: RunState = resume && previous ? { ...previous, status: 'running', error: undefined } : { product: product.id, env: envName, via: path_, parts, flags, done: [], status: 'running', startedAt: new Date().toISOString() };
  const save = () => writeJsonFile(rf, run);
  save();
  const step = async (name: string, fn: () => Promise<void> | void) => {
    if (run.done.includes(name)) {
      log(`  ✓ ${name} (done earlier)`);
      return;
    }
    log(`  … ${name}`);
    await fn();
    run.done.push(name);
    save();
    log(`  ✓ ${name}`);
  };
  try {
    await step('build', async () => {
      const out = path.join(appendoHome(e), 'artifacts');
      fs.mkdirSync(out, { recursive: true });
      const built = await buildArtifact({ repo, catalog, productId: product.id, outDir: out, commit: true, env: releaseChildEnv(e), log: (s) => log(`    ${s}`) });
      Object.assign(run, { version: built.info.version, hash: built.info.hash, archive: built.archive, stageDir: built.stageDir });
    });
    if (!run.archive || !fs.existsSync(run.archive)) throw new CliError(`The archive of this run is gone (${run.archive}); start a new release.`);
    let releaseDir = '';
    if (run.via === 'ssh') {
      const s = server!;
      await step('deliver', () => {
        installServerFiles(s);
        const remoteArchive = `${s.root}/artifacts/${path.basename(run.archive!)}`;
        s.transport.upload(run.archive!, remoteArchive);
        releaseDir = serverRunOrThrow(s, ['unpack', remoteArchive, fileSha256(run.archive!)]).split('\n').pop()!;
      });
      if (!releaseDir) releaseDir = `${s.root}/releases/${run.hash!.slice(0, 12)}`;
      for (const part of run.parts) {
        await step(part, () => {
          const extra = part === 'db' ? (run.flags.includes('contract') ? ['--contract'] : []) : run.flags.includes('maintenance') ? ['--maintenance'] : [];
          serverRunOrThrow(s, [part, releaseDir, ...extra, '--by', e.USER || 'appendo', '--via', 'ssh']);
        });
      }
    } else {
      if (product.target.type !== 'git-push') throw new CliError('git path needs a git-push target');
      const t = product.target;
      for (const part of run.parts) {
        await step(part, async () => {
          const partFlags = run.flags.filter((f) => (part === 'db' ? f === 'contract' : f === 'maintenance'));
          const pushed = pushBuilt({ product, stageDir: run.stageDir!, version: run.version!, part, flags: partFlags, env: e, log: (s) => log(`    ${s}`) });
          log(`    pushed ${pushed.tag}; waiting for the workflow (start timeout ${t.startTimeoutMin} min)`);
          if (!actions) throw new CliError('No GitHub token to follow the run.');
          const done = await waitForRun({ api: actions, repo: t.repo, tag: pushed.tag, startTimeoutMin: t.startTimeoutMin, pollMs: deps.pollMs, log });
          if (done.conclusion !== 'success') throw new CliError(`The ${pushed.tag} run ended ${done.conclusion}: ${done.html_url}`);
        });
      }
    }
    run.status = 'done';
    save();
    appendLedger({ product: product.id, env: envName, via: run.via, version: run.version, archive: run.hash?.slice(0, 12), parts: run.parts, flags: run.flags, result: 'ok' }, e);
    log(`\n${product.id} ${run.version} released to ${envName}.`);
    await offerLocalRun({ product, archive: run.archive, parts: run.parts, args, deps, log, env: e });
    return 0;
  } catch (error) {
    run.status = 'failed';
    run.error = (error as Error).message;
    save();
    appendLedger({ product: product.id, env: envName, via: run.via, version: run.version, archive: run.hash?.slice(0, 12), parts: run.parts, result: 'failed', step: run.parts.find((p) => !run.done.includes(p)) }, e);
    log(`\nStopped: ${(error as Error).message}\nNothing was rolled back. Fix forward, or continue with: npm run appendo -- release ${product.id} ${envName} --resume`);
    return 1;
  }
}
