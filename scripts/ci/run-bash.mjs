#!/usr/bin/env node
// Run a bash script the same way on every OS. On Windows `bash` is often WSL's bash.exe (another machine,
// other node_modules), so this uses Git for Windows' bash instead: APPENDO_BASH, then the one next to git.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function findBash(env = process.env, platform = process.platform, exists = fs.existsSync) {
  if (env.APPENDO_BASH) return env.APPENDO_BASH;
  if (platform !== 'win32') return 'bash';
  const candidates = [];
  const exec = spawnSync('git', ['--exec-path'], { encoding: 'utf8' });
  if (exec.status === 0 && exec.stdout.trim()) {
    // <git>/mingw64/libexec/git-core -> <git>/bin/bash.exe
    candidates.push(path.resolve(exec.stdout.trim(), '..', '..', '..', 'bin', 'bash.exe'));
  }
  for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]) {
    if (base) candidates.push(path.join(base, 'Git', 'bin', 'bash.exe'));
  }
  const found = candidates.find((c) => exists(c));
  if (!found) throw new Error('Git Bash not found. Install Git for Windows or set APPENDO_BASH to its bash.exe (WSL bash is not used).');
  return found;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [script, ...rest] = process.argv.slice(2);
  if (!script) {
    console.error('Usage: node scripts/ci/run-bash.mjs <script.sh> [args]');
    process.exit(2);
  }
  let bash;
  try {
    bash = findBash();
  } catch (error) {
    console.error(String(error.message ?? error));
    process.exit(1);
  }
  const r = spawnSync(bash, [script, ...rest], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
