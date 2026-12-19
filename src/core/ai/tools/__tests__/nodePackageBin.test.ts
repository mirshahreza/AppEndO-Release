import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveNodePackageBin } from '../nodePackageBin';

const repoRoot = path.resolve(__dirname, '../../../../..');

describe('resolveNodePackageBin', () => {
  it('resolves a CLI to the current Node plus the package JS entry (no .cmd shim)', () => {
    const tsc = resolveNodePackageBin(repoRoot, 'typescript', 'tsc');
    expect(tsc?.file).toBe(process.execPath);
    expect(tsc?.args[0]?.replace(/\\/g, '/')).toMatch(/node_modules\/typescript\/bin\/tsc$/);
    expect(resolveNodePackageBin(repoRoot, 'vitest')?.args[0]?.replace(/\\/g, '/')).toMatch(/node_modules\/vitest\/vitest\.mjs$/);
  });

  it('the resolved command actually starts on this platform (Windows refuses .cmd without a shell)', () => {
    const tsc = resolveNodePackageBin(repoRoot, 'typescript', 'tsc')!;
    const output = execFileSync(tsc.file, [...tsc.args, '--version'], { encoding: 'utf8', windowsHide: true });
    expect(output).toMatch(/Version \d+\./);
  });

  it('returns null for a package or bin that is not installed', () => {
    expect(resolveNodePackageBin(repoRoot, 'not-a-real-package-xyz')).toBeNull();
    expect(resolveNodePackageBin(repoRoot, 'typescript', 'not-a-bin')).toBeNull();
  });
});
