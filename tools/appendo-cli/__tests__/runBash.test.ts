import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RUNNER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'ci', 'run-bash.mjs');

describe('scripts/ci/run-bash.mjs (ci:local on every OS)', () => {
  it('uses APPENDO_BASH when set and passes the exit code through', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-runbash-'));
    try {
      const script = path.join(dir, 'x.cjs');
      fs.writeFileSync(script, 'process.stdout.write(process.argv.slice(2).join(","));process.exit(3);');
      const r = spawnSync(process.execPath, [RUNNER, script, 'a', 'b'], { env: { ...process.env, APPENDO_BASH: process.execPath }, encoding: 'utf8' });
      expect(r.stdout).toBe('a,b');
      expect(r.status).toBe(3);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'win32')('on Windows runs Git Bash, not WSL bash', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-runbash-'));
    try {
      const script = path.join(dir, 'x.sh');
      fs.writeFileSync(script, 'uname -s\n');
      const env = { ...process.env };
      delete env.APPENDO_BASH;
      const r = spawnSync(process.execPath, [RUNNER, script], { env, encoding: 'utf8' });
      expect(r.status).toBe(0);
      expect(r.stdout).toMatch(/MINGW|MSYS/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
