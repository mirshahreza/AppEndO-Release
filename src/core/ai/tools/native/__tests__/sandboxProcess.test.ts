import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runWithRunAbortSignal } from '../../../agent/runAbort';
import { resolveNodePackageBin } from '../../nodePackageBin';
import { restrictedVitestArgs, runSandboxProcess } from '../sandboxProcess';

/** #327 P2 — the assistant's checks run apart from the server, with real processes here. */
let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-process-')); });
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const node = (code: string, timeoutMs = 30_000) => runSandboxProcess({ cwd: dir, file: process.execPath, args: ['-e', code], timeoutMs });
const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** Starts a child of its own, writes the child's pid, and never ends. */
const FAMILY = `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });
require('fs').writeFileSync('pid', String(c.pid)); setInterval(() => {}, 1000);`;
const childPid = async (): Promise<number> => vi.waitFor(() => {
  const pid = Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8'));
  if (!pid) throw new Error('not yet');
  return pid;
}, { timeout: 20_000 });

describe('runSandboxProcess', () => {
  it('gives no secret of the server and an empty home that is gone afterwards', async () => {
    vi.stubEnv('JWT_SECRET', 'server-secret');
    vi.stubEnv('GIT_ASKPASS', 'helper');
    const result = await node('console.log(JSON.stringify({ env: process.env, home: os.homedir(), tmp: os.tmpdir(), files: fs.readdirSync(os.homedir()) }))');
    const seen = JSON.parse(result.stdout) as { env: Record<string, string>; home: string; tmp: string; files: string[] };
    expect(result).toMatchObject({ exitCode: 0, timedOut: false });
    expect(seen.env).not.toHaveProperty('JWT_SECRET');
    expect(seen.env).not.toHaveProperty('GIT_ASKPASS');
    expect(seen.home).not.toBe(os.homedir());
    expect(seen.tmp).toBe(seen.home);
    expect(seen.files).toEqual([]);
    expect(fs.existsSync(seen.home)).toBe(false);
  });

  it('ends everything it started when the user stops the run', async () => {
    const stop = new AbortController();
    const running = runWithRunAbortSignal(stop.signal, () => node(FAMILY));
    const pid = await childPid();
    expect(isAlive(pid)).toBe(true);
    stop.abort();
    expect(await running).toMatchObject({ timedOut: true });
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 5_000 });
  });

  it('ends at its time limit, and reports a program that cannot start', async () => {
    expect(await node('setInterval(() => {}, 1000)', 500)).toMatchObject({ timedOut: true });
    expect(await runSandboxProcess({ cwd: dir, file: path.join(dir, 'missing'), args: [], timeoutMs: 5_000 })).toMatchObject({ startError: 'ENOENT' });
  });

  it('keeps drafted tests to the sandbox: no other files, no writes outside temp, no processes', async () => {
    const repo = process.cwd();
    const outside = path.join(dir, 'outside.txt');
    fs.writeFileSync(outside, 'secret');
    const work = path.join(dir, 'work');
    fs.mkdirSync(work);
    fs.symlinkSync(path.join(repo, 'node_modules'), path.join(work, 'node_modules'), 'junction');
    fs.writeFileSync(path.join(work, 'vitest.config.mjs'), 'export default {};');
    fs.writeFileSync(path.join(work, 'draft.test.mjs'), `
      import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
      import { execFileSync } from 'node:child_process'; import { expect, it } from 'vitest';
      const denied = { code: 'ERR_ACCESS_DENIED' };
      const failure = (run) => { try { run(); return null; } catch (error) { return error; } };
      it('is kept in', () => {
        expect(failure(() => fs.readFileSync(${JSON.stringify(outside)}))).toMatchObject(denied);
        expect(failure(() => fs.writeFileSync('here.txt', 'x'))).toMatchObject(denied);
        expect(failure(() => fs.writeFileSync('node_modules/zz-draft.txt', 'x'))).toMatchObject(denied);
        expect(failure(() => execFileSync(process.execPath, ['-v']))).toMatchObject(denied);
        fs.writeFileSync(path.join(os.tmpdir(), 'ok.txt'), 'x');
      });`);
    const vitest = resolveNodePackageBin(work, 'vitest')!;
    const result = await runSandboxProcess({
      cwd: work, file: vitest.file, args: (home) => [...vitest.args, 'run', ...restrictedVitestArgs(work, home), 'draft.test.mjs'], timeoutMs: 60_000,
    });
    fs.rmSync(path.join(work, 'node_modules'), { recursive: false, force: true });
    expect(result.stdout + result.stderr).toMatch(/1 passed/);
    expect(result.exitCode).toBe(0);
  });
});
