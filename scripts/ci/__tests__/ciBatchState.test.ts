import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readLastGreen, recordGreen } from '../ci-batch-state.mjs';

const dirs: string[] = [];
function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-batch-state-'));
  dirs.push(dir);
  return path.join(dir, 'state.json');
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('ci-batch-state', () => {
  const sha = 'a'.repeat(40);

  it('returns null when nothing was recorded', () => {
    expect(readLastGreen(tempFile())).toBeNull();
  });

  it('records and reads back the last green sha', () => {
    const file = tempFile();
    recordGreen(file, sha, new Date('2026-12-13T00:00:00Z'));
    expect(readLastGreen(file)).toBe(sha);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).verifiedAt).toBe('2026-12-13T00:00:00.000Z');
  });

  it('rejects a short or invalid sha and ignores a corrupt file', () => {
    const file = tempFile();
    expect(() => recordGreen(file, 'abc')).toThrow();
    fs.writeFileSync(file, '{not json');
    expect(readLastGreen(file)).toBeNull();
  });
});
