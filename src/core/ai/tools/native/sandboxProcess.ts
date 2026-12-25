import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { currentRunAbortSignal } from '../../agent/runAbort';
import { resolveJailedSubprocessEnv } from '../subprocessEnvJail';

/**
 * #327 P2 — how the assistant's checks run as processes. Each gets the few environment variables it
 * needs and an empty home and temp folder of its own, so no secret or credential file of the server's
 * account is within easy reach, and it ends with every process it started: at its time limit, when
 * the run is stopped, and when it is done.
 *
 * Tests may be code the assistant has just written. `restrictedVitestArgs` runs them under Node's
 * permission model: they read the sandbox and the installed packages, write to their temp folder only,
 * and start no process. It is a barrier and not a virtual machine: the network stays open, and native
 * modules, which many tests need, are allowed (docs/endo/decision-log.md, D-008).
 */

export type SandboxProcessResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
  /** Ended by its time limit or by the user's Stop. */
  timedOut: boolean;
  /** Set when the program did not start at all. */
  startError?: string;
};

const MAX_OUTPUT_CHARS = 32_000_000;
const OUTPUT_GRACE_MS = 3_000;

const killTree = (child: ChildProcess): void => {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    // The whole group is gone already.
  }
};

const sandboxEnv = (home: string): NodeJS.ProcessEnv => {
  const env = Object.fromEntries(Object.entries(resolveJailedSubprocessEnv())
    .filter(([key]) => !/^(GIT_|HOMEDRIVE$|HOMEPATH$)/i.test(key)));
  for (const key of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'TMPDIR']) env[key] = home;
  return { ...env, NODE_OPTIONS: '--max-old-space-size=6144', CI: '1' };
};

export const restrictedVitestArgs = (cwd: string, home: string): string[] => {
  const nodeModules = path.join(cwd, 'node_modules');
  const readable = [fs.realpathSync.native(cwd), cwd, home];
  // In a sandbox it is a link to the packages of the live checkout.
  if (fs.existsSync(nodeModules)) readable.push(fs.realpathSync.native(nodeModules));
  return [
    '--pool=forks',
    '--no-cache',
    ...['--permission', '--allow-addons', ...[...new Set(readable)].map((dir) => `--allow-fs-read=${dir}`), `--allow-fs-write=${home}`]
      .map((flag) => `--execArgv=${flag}`),
  ];
};

export const runSandboxProcess = async (input: {
  cwd: string;
  file: string;
  /** Gets the process's own home folder, for arguments that name it. */
  args: string[] | ((home: string) => string[]);
  timeoutMs: number;
}): Promise<SandboxProcessResult> => {
  const signal = currentRunAbortSignal();
  if (signal?.aborted) return { exitCode: 1, stdout: '', stderr: '', timedOut: true };
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-check-')));
  try {
    return await new Promise<SandboxProcessResult>((resolve) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      const child = spawn(input.file, typeof input.args === 'function' ? input.args(home) : input.args, {
        cwd: input.cwd,
        env: sandboxEnv(home),
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        // Its own process group, so that all of it can be ended at once.
        detached: process.platform !== 'win32',
      });
      const stop = () => {
        timedOut = true;
        killTree(child);
      };
      const timer = setTimeout(stop, input.timeoutMs);
      signal?.addEventListener('abort', stop, { once: true });
      const finish = (result: Pick<SandboxProcessResult, 'exitCode' | 'startError'>) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
        resolve({ ...result, stdout, stderr, timedOut });
      };
      child.stdout.setEncoding('utf8').on('data', (text: string) => { if (stdout.length < MAX_OUTPUT_CHARS) stdout += text; });
      child.stderr.setEncoding('utf8').on('data', (text: string) => { if (stderr.length < MAX_OUTPUT_CHARS) stderr += text; });
      child.on('error', (error: NodeJS.ErrnoException) => finish({ exitCode: 1, startError: error.code ?? error.message }));
      child.on('exit', (code) => {
        if (process.platform !== 'win32') killTree(child);
        // Something it left running may hold its output open, and then `close` does not come.
        setTimeout(() => {
          child.stdout.destroy();
          child.stderr.destroy();
          finish({ exitCode: code ?? 1 });
        }, OUTPUT_GRACE_MS).unref();
      });
      child.on('close', (code) => finish({ exitCode: code ?? 1 }));
    });
  } finally {
    try {
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // A file is still held for a moment; the system's temp cleanup takes the folder.
    }
  }
};
