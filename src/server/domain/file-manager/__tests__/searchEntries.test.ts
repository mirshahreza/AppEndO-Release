import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { searchFileManagerEntries } from '../searchEntries';
import { FILE_MANAGER_WORKSPACE_DIR } from '../pathScope';

describe('searchFileManagerEntries', () => {
  let previousCwd: string;
  let tmpRoot: string;

  beforeEach(() => {
    previousCwd = process.cwd();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-fm-search-'));
    const workspaceDir = path.join(tmpRoot, FILE_MANAGER_WORKSPACE_DIR, 'assets');
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.writeFileSync(path.join(workspaceDir, 'readme-alpha.txt'), 'a');
    fs.writeFileSync(path.join(workspaceDir, 'other.txt'), 'b');
    fs.mkdirSync(path.join(workspaceDir, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(workspaceDir, 'nested', 'beta-alpha.log'), 'c');
    process.chdir(tmpRoot);
  });

  afterEach(() => {
    process.chdir(previousCwd);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('finds files by name substring within workspace scope', async () => {
    const { results, truncated } = await searchFileManagerEntries('alpha', 'workspace');
    expect(truncated).toBe(false);
    const paths = results.map((row) => row.path).sort();
    expect(paths).toEqual([
      `${FILE_MANAGER_WORKSPACE_DIR}/assets/nested/beta-alpha.log`,
      `${FILE_MANAGER_WORKSPACE_DIR}/assets/readme-alpha.txt`,
    ]);
  });

  it('returns no results for a query that matches nothing', async () => {
    const { results } = await searchFileManagerEntries('zzz-no-match', 'workspace');
    expect(results).toEqual([]);
  });
});