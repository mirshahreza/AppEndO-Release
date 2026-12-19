import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import AdmZip from 'adm-zip';
import { buildFileManagerArchiveBuffer } from '../buildArchive';
import { FILE_MANAGER_WORKSPACE_DIR } from '../pathScope';

const fixturesDir = path.join(FILE_MANAGER_WORKSPACE_DIR, '__fm_archive_test__');

describe('buildFileManagerArchiveBuffer', () => {
  beforeEach(async () => {
    await mkdir(fixturesDir, { recursive: true });
    await writeFile(path.join(fixturesDir, 'a.txt'), 'hello', 'utf8');
    await mkdir(path.join(fixturesDir, 'nested'), { recursive: true });
    await writeFile(path.join(fixturesDir, 'nested', 'b.txt'), 'world', 'utf8');
  });

  afterEach(async () => {
    await rm(path.join(process.cwd(), fixturesDir), { recursive: true, force: true });
  });

  it('zips a folder with nested files', async () => {
    const relative = fixturesDir.replace(/\\/g, '/');
    const result = await buildFileManagerArchiveBuffer([relative], 'workspace');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const zip = new AdmZip(result.buffer);
    const entries = zip.getEntries().map((entry) => entry.entryName).sort();
    expect(entries.some((name) => name.endsWith('a.txt'))).toBe(true);
    expect(entries.some((name) => name.includes('nested') && name.endsWith('b.txt'))).toBe(true);
  });
});