import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyPendingNumberedChanges, redactConnectionSecrets } from '../applyNumberedChanges';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('applyPendingNumberedChanges', () => {
  it('runs each pending file and records its checksum, and skips a matching checksum', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish8-'));
    tempRoots.push(dir);
    fs.writeFileSync(path.join(dir, '0001_feedback.sql'), 'ALTER TABLE base_app_feedback ADD review_decision NVARCHAR(32) NULL;\n');
    fs.writeFileSync(path.join(dir, '0002_note.sql'), 'SELECT 1;\n');
    const executed: string[] = [];
    const applied: { id: string; checksum: string }[] = [];
    const first = await applyPendingNumberedChanges({
      changesDir: dir,
      connectionText: 'sqlserver://127.0.0.1;database=AppEndOVerticalProduct',
      execute: async (sql) => {
        executed.push(sql);
      },
      readApplied: async () => applied,
    });
    expect(first.applied.map((change) => change.fileName)).toEqual(['0001_feedback.sql', '0002_note.sql']);
    expect(executed.some((sql) => sql.includes('appendo_numbered_changes'))).toBe(true);
    expect(executed.some((sql) => sql.includes('review_decision'))).toBe(true);
    for (const change of first.applied) applied.push({ id: change.id, checksum: change.checksum });
    executed.length = 0;
    const second = await applyPendingNumberedChanges({
      changesDir: dir,
      connectionText: 'sqlserver://127.0.0.1;database=AppEndOVerticalProduct',
      execute: async (sql) => {
        executed.push(sql);
      },
      readApplied: async () => applied,
    });
    expect(second.applied).toEqual([]);
    expect(executed).toEqual([]);
  });

  it('refuses the legacy host before executing anything', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish8-legacy-'));
    tempRoots.push(dir);
    fs.writeFileSync(path.join(dir, '0001_x.sql'), 'SELECT 1;\n');
    let ran = false;
    await expect(applyPendingNumberedChanges({
      changesDir: dir,
      connectionText: 'Server=185.4.115.227;Database=MembersV2;password=secret',
      execute: async () => {
        ran = true;
      },
      readApplied: async () => [],
    })).rejects.toThrow(/legacy/i);
    expect(ran).toBe(false);
    expect(redactConnectionSecrets('password=secret;database=AppEndO')).toBe('password=***;database=AppEndO');
  });
});

describe('numbered change requirements', () => {
  it('holds back a change whose table is missing, records nothing for it, and applies it once the table exists', async () => {
    const { readChangeRequirements, requirementCheckSql } = await import('../applyNumberedChanges');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'publish8-req-'));
    tempRoots.push(dir);
    fs.writeFileSync(path.join(dir, '0001_a.sql'), '-- 0001\nSELECT 1;\n');
    fs.writeFileSync(path.join(dir, '0002_b.sql'), '-- 0002\n-- requires: dbo.vertical_members, dbo.base_info.title_path_ar\nSELECT 2;\n');
    fs.writeFileSync(path.join(dir, '0003_c.sql'), '-- 0003\nSELECT 3;\n');
    const existing = new Set<string>(['dbo.vertical_members']);
    const applied: { id: string; checksum: string }[] = [];
    const executed: string[] = [];
    const run = () => applyPendingNumberedChanges({
      changesDir: dir,
      connectionText: 'sqlserver://127.0.0.1;database=AppEndOVerticalProduct',
      execute: async (sql) => {
        executed.push(sql);
        const id = /VALUES \(N'(\d+)', '([0-9a-f]{64})'\)/.exec(sql);
        if (id) applied.push({ id: id[1], checksum: id[2] });
      },
      readApplied: async () => applied,
      hasRequirement: async (r) => existing.has(r.column ? `${r.table}.${r.column}` : r.table),
    });
    const first = await run();
    expect(first.applied.map((c) => c.id)).toEqual(['0001']);
    expect(first.heldBack.map((h) => h.change.id)).toEqual(['0002', '0003']);
    expect(first.heldBack[0].missing).toEqual([{ table: 'dbo.base_info', column: 'title_path_ar' }]);
    expect(applied.map((a) => a.id)).toEqual(['0001']);
    expect(executed.some((sql) => sql.includes('SELECT 2'))).toBe(false);
    existing.add('dbo.base_info.title_path_ar');
    const second = await run();
    expect(second.applied.map((c) => c.id)).toEqual(['0002', '0003']);
    expect(second.heldBack).toEqual([]);
    expect(readChangeRequirements('-- requires: vertical_members, dbo.x.y')).toEqual([
      { table: 'dbo.vertical_members' },
      { table: 'dbo.x', column: 'y' },
    ]);
    expect(() => readChangeRequirements("-- requires: dbo.x'; DROP")).toThrow(/Bad requires/);
    expect(requirementCheckSql({ table: 'dbo.x' })).toContain("OBJECT_ID(N'dbo.x', N'U')");
  });

  it('every repo change declares its requirements', async () => {
    const { readChangeRequirements } = await import('../applyNumberedChanges');
    const changesDir = path.resolve(__dirname, '../../../changes');
    const files = fs.readdirSync(changesDir).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
    for (const file of files) {
      expect(readChangeRequirements(fs.readFileSync(path.join(changesDir, file), 'utf8')).length, file).toBeGreaterThan(0);
    }
  });
});

describe('title-path search column changes', () => {
  it('0003 and 0004 build an indexable persisted NVARCHAR(800) search column and rebuild an NVARCHAR(MAX) one', () => {
    const changesDir = path.resolve(__dirname, '../../../changes');
    for (const file of ['0003_officials_title_path_index.sql', '0004_title_path_length_guard.sql']) {
      const sql = fs.readFileSync(path.join(changesDir, file), 'utf8');
      expect(sql, file).toContain('AS (CONVERT(NVARCHAR(800), LEFT(title_path_ar, 800))) PERSISTED');
      expect(sql, file).not.toMatch(/ADD title_path_ar_search AS \(LEFT\(/);
      expect(sql, file).toMatch(/c\.max_length = 1600/);
      expect(sql, file).toMatch(/DROP COLUMN title_path_ar_search/);
    }
  });
});
