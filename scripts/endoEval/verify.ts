import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { ChangeSet } from '../../src/shared/api/contracts/ai/agentTypes';
import { filterTypecheckErrors } from '../../src/core/ai/tools/native/endoVerifyTools';
import { resolveNodePackageBin } from '../../src/core/ai/tools/nodePackageBin';
import { removeDirectoryLink } from '../../src/core/ai/tools/directoryLink';
import type { EndoEvalCheck } from './score';

const EVAL_TSCONFIG = 'tsconfig.endo-eval.json';
const EVAL_VITEST_CONFIG = 'vitest.endo-eval.config.mjs';

/**
 * #201 — heavy check: apply a proposal's file patches to a fresh detached worktree of HEAD,
 * typecheck the touched files and run the task's tests there. The live tree is never touched.
 */
export const verifyInFreshWorktree = (changeSets: ChangeSet[], testFiles: string[] = []): EndoEvalCheck[] => {
  const repoRoot = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-eval-'));
  fs.rmSync(dir, { recursive: true, force: true });
  const checks: EndoEvalCheck[] = [];
  execFileSync('git', ['worktree', 'add', '--detach', dir, 'HEAD'], { cwd: repoRoot, stdio: 'ignore' });
  try {
    fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
    const touched: string[] = [];
    changeSets.forEach((changeSet) => {
      if (changeSet.kind !== 'file_patch') return;
      const target = path.join(dir, changeSet.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, changeSet.content, 'utf8');
      touched.push(changeSet.path);
    });
    const tsFiles = touched.filter((file) => /\.tsx?$/.test(file));
    if (tsFiles.length > 0) {
      // #31 — the repo tsconfig only covers src/**; a config made for this worktree covers
      // exactly the drafted files, wherever they are (packages/** included).
      fs.writeFileSync(path.join(dir, EVAL_TSCONFIG), JSON.stringify({
        extends: './tsconfig.json',
        compilerOptions: { noEmit: true },
        include: tsFiles,
      }, null, 2));
      // #31 — run the package's JS entry with this Node: `node_modules/.bin/*` are shell shims
      // that execFile cannot start on Windows (ENOENT was swallowed and read as "no errors").
      const tsc = requireBin(dir, 'typescript', 'tsc');
      let output = '';
      let ran = true;
      try {
        execFileSync(tsc.file, [...tsc.args, '--noEmit', '-p', EVAL_TSCONFIG], {
          cwd: dir, encoding: 'utf8', maxBuffer: 64_000_000, env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=6144' },
        });
      } catch (error) {
        const failure = error as { stdout?: string; status?: number | null };
        output = String(failure.stdout ?? '');
        // tsc exits 1 or 2 with errors on stdout; anything else means it did not run.
        ran = failure.status === 1 || failure.status === 2;
      }
      const errors = filterTypecheckErrors(output, tsFiles);
      checks.push(ran
        ? { id: 'typecheck', ok: errors.length === 0, detail: errors.slice(0, 5).map((e) => `${e.path}:${e.line} ${e.message}`).join(' | ') || undefined }
        : { id: 'typecheck', ok: false, detail: 'tsc did not run' });
    }
    if (testFiles.length > 0) {
      try {
        // #31 — the repo vitest config does not include packages/**; this one runs exactly the task's tests.
        fs.writeFileSync(path.join(dir, EVAL_VITEST_CONFIG), `export default { test: { include: ${JSON.stringify(testFiles)} } };\n`);
        const vitest = requireBin(dir, 'vitest');
        execFileSync(vitest.file, [...vitest.args, 'run', '--config', EVAL_VITEST_CONFIG, ...testFiles], { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
        checks.push({ id: 'tests', ok: true });
      } catch (error) {
        const failure = error as { stdout?: string; stderr?: string; message?: string };
        const detail = `${failure.stdout ?? ''}${failure.stderr ?? ''}`.trim() || failure.message || String(error);
        checks.push({ id: 'tests', ok: false, detail: detail.slice(-600) });
      }
    }
  } finally {
    // The worktree links the live node_modules. Drop the link first: removing the worktree with
    // the link in place deleted packages from the live node_modules (#31 eval run, 2026-12-18).
    removeDirectoryLink(path.join(dir, 'node_modules'));
    try {
      execFileSync('git', ['worktree', 'remove', '--force', dir], { cwd: repoRoot, stdio: 'ignore' });
    } catch {
      // A locked file (Windows) must not end the eval run; the link is already gone, so the
      // directory holds only worktree files and is safe to delete.
      fs.rmSync(dir, { recursive: true, force: true });
      execFileSync('git', ['worktree', 'prune'], { cwd: repoRoot, stdio: 'ignore' });
    }
  }
  return checks;
};

const requireBin = (dir: string, packageName: string, binName?: string) => {
  const command = resolveNodePackageBin(dir, packageName, binName);
  if (!command) throw new Error(`${packageName} is not installed in node_modules.`);
  return command;
};
