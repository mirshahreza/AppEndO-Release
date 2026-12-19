import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'templates',
  'server-deploy',
  'assert-ready-body.mjs',
);

function check(body: unknown): number {
  const child = spawnSync(process.execPath, [script], {
    input: JSON.stringify(body),
    encoding: 'utf8',
  });
  return child.status ?? 1;
}

describe('assert-ready-body', () => {
  it('accepts a ready payload that names the build', () => {
    expect(check({
      status: 'ready',
      identity: {
        release: 'release/v0.0.51',
        verticalProductPackage: '0.3.34+abc123def456',
        appendoStandards: '1.70.82',
        buildDate: '2026-12-02T07:30:00.000Z',
        commit: '6d2e62b35abc',
      },
    })).toBe(0);
  });

  it('rejects the liveness payload and a ready body with a blank commit', () => {
    expect(check({ status: 'ok' })).toBe(1);
    expect(check({
      status: 'ready',
      identity: {
        release: 'release/v0.0.51',
        verticalProductPackage: '0.3.34',
        appendoStandards: '1.70.82',
        buildDate: '2026-12-02T07:30:00.000Z',
        commit: '   ',
      },
    })).toBe(1);
  });
});
