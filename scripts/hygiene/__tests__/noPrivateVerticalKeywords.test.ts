import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('hygiene: no private vertical keywords (#platform)', () => {
  it('tracked tree has no private-vertical/optional-product/vertical vertical residue', () => {
    const out = execFileSync(process.execPath, ['scripts/hygiene/no-private-vertical-keywords.mjs'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(out).toContain('OK:');
  });

  it('tracked path names have no vertical/optional-product/verticalProduct/optional-product filename tokens', () => {
    const out = execFileSync(process.execPath, ['scripts/hygiene/list-forbidden-filename-tokens.mjs'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(out).toContain('OK:');
  });
});