import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { putAgentDraft, runWithAgentDraftScope, releaseAgentDraftScope } from '../agentDraftStore';
import {
  hasUnverifiedFileDrafts,
  materializeEndoSandbox,
  recordEndoVerifyPassed,
  releaseEndoSandbox,
  getEndoTaskBranch,
} from '../endoSandbox';
import {
  ENDO_ALLOWED_COMMAND_NAMES,
  describeEndoAllowedCommand,
  executeRunCommand,
  filterTypecheckErrors,
  isEndoCommandLineSafe,
} from '../endoVerifyTools';

/** #201 — drafts are verified in a worktree sandbox; the live tree is never touched. */
describe('EndO worktree sandbox (#201)', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-sandbox-repo-'));
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-sandbox-root-'));

  beforeAll(() => {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo });
    git('init', '-q');
    git('config', 'user.email', 't@example.local');
    git('config', 'user.name', 'T');
    fs.mkdirSync(path.join(repo, 'packages/demo'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'packages/demo/a.ts'), 'export const a = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'init');
    vi.spyOn(process, 'cwd').mockReturnValue(repo);
    process.env.APPENDO_ENDO_SANDBOX_ROOT = sandboxRoot;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    delete process.env.APPENDO_ENDO_SANDBOX_ROOT;
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  });

  const branches = () => execFileSync('git', ['branch', '--list', 'endo/*'], { cwd: repo, encoding: 'utf8' });

  it('writes the task drafts into a worktree on its own endo/task-* branch and leaves the live tree alone', async () => {
    await runWithAgentDraftScope('sandbox-run', async () => {
      putAgentDraft({
        kind: 'file_patch',
        id: 'd1',
        path: 'packages/demo/a.ts',
        content: 'export const a = 2;\n',
        beforeContent: 'export const a = 1;\n',
      });
      putAgentDraft({ kind: 'file_patch', id: 'd2', path: 'packages/demo/b.ts', content: 'export const b = 1;\n' });
      expect(hasUnverifiedFileDrafts()).toBe(true);

      const sandbox = await materializeEndoSandbox();
      expect(sandbox).not.toBeNull();
      if (!sandbox) return;
      expect(sandbox.dir.startsWith(sandboxRoot)).toBe(true);
      expect(sandbox.branch).toBe(getEndoTaskBranch('sandbox-run'));
      expect(sandbox.branch).toBe('endo/task-sandbox-run');
      expect(branches()).toContain('endo/task-sandbox-run');
      expect(execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()).not.toBe(sandbox.branch);
      expect(fs.readFileSync(path.join(sandbox.dir, 'packages/demo/a.ts'), 'utf8')).toBe('export const a = 2;\n');
      expect(fs.readFileSync(path.join(sandbox.dir, 'packages/demo/b.ts'), 'utf8')).toBe('export const b = 1;\n');
      expect(fs.readFileSync(path.join(repo, 'packages/demo/a.ts'), 'utf8')).toBe('export const a = 1;\n');
      expect(fs.existsSync(path.join(repo, 'packages/demo/b.ts'))).toBe(false);

      recordEndoVerifyPassed(sandbox.revision);
      expect(hasUnverifiedFileDrafts()).toBe(false);
      putAgentDraft({ kind: 'file_patch', id: 'd2', path: 'packages/demo/b.ts', content: 'export const b = 2;\n' });
      expect(hasUnverifiedFileDrafts()).toBe(true);

      await releaseEndoSandbox('sandbox-run');
      expect(fs.existsSync(sandbox.dir)).toBe(false);
      expect(branches()).not.toContain('endo/task-sandbox-run');
    });
    releaseAgentDraftScope('sandbox-run');
  });

  it('run_command refuses anything outside its allowlist', async () => {
    for (const command of ['rm -rf /', 'git checkout main', 'npm run deploy', 'bash', 'git push', 'curl http://x', 'npm install left-pad']) {
      const result = await executeRunCommand({ command });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBe('command_not_allowed');
    }
  });
});

describe('run_command allowlist safety (#201)', () => {
  it('every allowlisted command is local, non-destructive and takes no free-form arguments', () => {
    expect(ENDO_ALLOWED_COMMAND_NAMES.length).toBeGreaterThan(0);
    for (const name of ENDO_ALLOWED_COMMAND_NAMES) {
      const line = describeEndoAllowedCommand(name, ['packages/demo/a.ts']);
      expect(line, name).not.toBeNull();
      expect(isEndoCommandLineSafe(line!), `${name}: ${line}`).toBe(true);
    }
  });

  it('the safety check rejects network, install, git-write and delete commands', () => {
    for (const line of [
      'git push origin main', 'git commit -m x', 'git reset --hard', 'curl https://example.com', 'wget x',
      'npm install x', 'npm ci', 'npm publish', 'npx some-tool', 'rm -rf dist', 'del /q x', 'rmdir x',
      'powershell Invoke-WebRequest x', 'node -e "require(\'fs\').rmSync(\'x\')"', 'scp a b', 'ssh host',
    ]) {
      expect(isEndoCommandLineSafe(line), line).toBe(false);
    }
  });
});

describe('filterTypecheckErrors (#201)', () => {
  it('keeps only errors in drafted files', () => {
    const output = [
      'packages/demo/a.ts(3,7): error TS2322: Type string is not assignable to type number.',
      'src/core/x.ts(1,1): error TS2304: Cannot find name y.',
    ].join('\n');
    expect(filterTypecheckErrors(output, ['packages/demo/a.ts'])).toEqual([
      { path: 'packages/demo/a.ts', line: 3, column: 7, code: 'TS2322', message: 'Type string is not assignable to type number.' },
    ]);
  });
});
