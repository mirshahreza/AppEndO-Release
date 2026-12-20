import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export class CliError extends Error {
  constructor(message: string, readonly exitCode = 1) {
    super(message);
  }
}

export type Args = { positional: string[]; flags: Record<string, string | boolean> };

/** `--x`, `--x=v`, `--x v` (when the next item is not a flag and the flag is listed as taking a value). */
export function parseArgs(argv: readonly string[], valueFlags: readonly string[] = []): Args {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      positional.push(item);
      continue;
    }
    const eq = item.indexOf('=');
    if (eq > 0) {
      flags[item.slice(2, eq)] = item.slice(eq + 1);
      continue;
    }
    const name = item.slice(2);
    if (valueFlags.includes(name) && i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      flags[name] = argv[i + 1];
      i += 1;
    } else {
      flags[name] = true;
    }
  }
  return { positional, flags };
}

/**
 * `appendo etl <product> [args]`: the product is the first item that is not a flag; every other
 * item goes to the ETL script exactly as typed, in order (flags such as --first-time included).
 */
export function splitEtlArgv(argv: readonly string[]): { product: string | undefined; forward: string[] } {
  const index = argv.findIndex((item) => !item.startsWith('--'));
  if (index < 0) return { product: undefined, forward: [...argv] };
  return { product: argv[index], forward: [...argv.slice(0, index), ...argv.slice(index + 1)] };
}

export const flagString = (args: Args, name: string): string | undefined =>
  typeof args.flags[name] === 'string' ? (args.flags[name] as string) : undefined;

export function repoRoot(start = process.cwd()): string {
  const child = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: start, encoding: 'utf8' });
  if (child.status !== 0) throw new CliError('Not inside a git worktree.');
  return child.stdout.trim();
}

/** Large enough for `git ls-tree` and push progress. Avoids ENOBUFS on package trees. */
export const GIT_MAX_BUFFER = 64 * 1024 * 1024;

export function formatGitFailure(command: string, stderr: string, stdout: string): string {
  const clean = (value: string) => value.replace(/x-access-token:[^@\s]+/g, 'x-access-token:***').trim();
  const err = clean(stderr);
  const out = clean(stdout);
  if (/refusing to allow a Personal Access Token to create or update workflow/i.test(`${err}\n${out}`)) {
    return `git ${command} failed: the token cannot update .github/workflows. GitHub requires the workflow scope on this token. Pass that token with --token-env. The workflow file was kept.\n${err}`;
  }
  return `git ${command} failed: ${err || out.slice(-4000)}`;
}

export function git(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env): string {
  const child = spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER });
  if (child.error) throw new CliError(`git ${args[0]} failed: ${child.error.message}`);
  if (child.status !== 0) throw new CliError(formatGitFailure(args[0] ?? 'git', child.stderr || '', child.stdout || ''));
  return (child.stdout ?? '').trim();
}

/** Machine-wide AppEndO folder (`~/.appendo`, or `APPENDO_HOME`). Never inside a repo. */
export function appendoHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.APPENDO_HOME?.trim() || path.join(os.homedir(), '.appendo');
}

export function readJsonFile<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** Write through a temp file in the same folder, then rename (no half-written registry). */
export function writeJsonFile(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

export const slug = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'x';

export function table(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (cells: readonly string[]) => cells.map((c, i) => (c ?? '').padEnd(widths[i])).join('  ').trimEnd();
  return [line(headers), ...rows.map(line)].join('\n');
}

export function isPidAlive(pid: number | null | undefined): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
