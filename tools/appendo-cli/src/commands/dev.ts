import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { claimSlot, isPortFree, readRegistry, registryPath, resolveChatSlot, writeInstanceFiles, writeRegistry } from '../instances';
import { CliError, flagString, git, repoRoot, type Args } from '../util';

/**
 * `appendo dev <product> [--database <name>] [--take-over] [--no-start]`
 * Fixed chat-slot port (busy = refuse), own database and settings, central registry entry.
 */
export async function devCommand(args: Args, env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const product = args.positional[0];
  if (!product) throw new CliError('Usage: appendo dev <product> [--database <name>] [--take-over] [--no-start]');
  const worktree = repoRoot();
  if (!fs.existsSync(path.join(worktree, 'products', `${product}.product.json`))) {
    console.warn(`[appendo] products/${product}.product.json not found; continuing with the platform defaults.`);
  }
  const branch = git(worktree, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const slot = resolveChatSlot(env);
  const file = registryPath(env);
  const { registry, entry } = claimSlot(readRegistry(file), {
    slot,
    product,
    branch,
    worktree,
    database: flagString(args, 'database'),
    takeOver: args.flags['take-over'] === true,
  });
  for (const port of [entry.port, entry.hmrPort]) {
    if (!(await isPortFree(port))) {
      throw new CliError(`Port ${port} is busy. Stop what uses it (or restart it with PORT=${entry.port} npm run dev:ready); no other port is picked.`);
    }
  }
  const { settingsFile } = writeInstanceFiles(worktree, entry);
  console.log(`[appendo] instance ${entry.instance}: port ${entry.port} (HMR ${entry.hmrPort}), database ${entry.database}`);
  if (!settingsFile) console.warn('[appendo] No settings.json in this worktree; the app will start its install wizard.');
  if (args.flags['no-start'] === true) {
    writeRegistry(file, registry);
    return 0;
  }
  const childEnv = {
    ...env,
    PORT: String(entry.port),
    APPENDO_INSTANCE: entry.instance,
    APPENDO_PRODUCT: product,
    APPENDO_CONNECTION_ROLE: 'dev',
    ...(settingsFile ? { APPENDO_SETTINGS_PATH: settingsFile } : {}),
  };
  const child = spawn('npm', ['run', 'dev:ready'], { cwd: worktree, env: childEnv, stdio: 'inherit', shell: process.platform === 'win32' });
  entry.pid = child.pid ?? null;
  writeRegistry(file, registry);
  return await new Promise<number>((resolve) => child.on('exit', (code) => resolve(code ?? 1)));
}
