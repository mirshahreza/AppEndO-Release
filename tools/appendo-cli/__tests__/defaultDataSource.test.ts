import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(__dirname, '..', 'server', 'default-data-source.cjs');
const { normalizeDefaultDataSource } = createRequire(import.meta.url)(SCRIPT) as { normalizeDefaultDataSource: (f: string, o?: { backupDir?: string; now?: Date; log?: (s: string) => void }) => { status: string; from?: string; backup?: string } };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-dds-'));
const write = (dir: string, value: unknown) => {
  const file = path.join(dir, 'settings.json');
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
  return file;
};
const src = (over: Record<string, unknown>) => ({ id: 'x', name: 'n', type: 'SQL Server', host: 'h', port: 0, database: 'D', isDefault: false, extra: { keep: 1 }, ...over });

describe('default data source id (#280)', () => {
  it('renames only the id of the isDefault entry, keeps every other field, backs up and logs', () => {
    const dir = tmp();
    const file = write(dir, { runtime: { port: 3000 }, dataSources: [src({ id: 'ds_pg18_local', name: 'default-db', isDefault: true, passwordCipher: { c: 'z' } }), src({ id: 'ds_other', name: 'other' })] });
    const before = JSON.parse(fs.readFileSync(file, 'utf8'));
    const lines: string[] = [];
    const r = normalizeDefaultDataSource(file, { backupDir: path.join(dir, 'backups'), now: new Date('2026-12-07T10:00:00Z'), log: (s) => lines.push(s) });
    expect(r.status).toBe('renamed');
    expect(r.from).toBe('ds_pg18_local');
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(after.dataSources[0]).toEqual({ ...before.dataSources[0], id: 'ds_default_local' });
    expect(after.dataSources[1]).toEqual(before.dataSources[1]);
    expect(after.runtime).toEqual(before.runtime);
    expect(path.basename(r.backup!)).toBe('settings.json.20261207T100000Z.bak');
    expect(JSON.parse(fs.readFileSync(r.backup!, 'utf8'))).toEqual(before);
    expect(lines.join('\n')).toMatch(/ds_pg18_local.*renamed to ds_default_local/);
  });

  it('is idempotent: already right means no write and no backup; a second run changes nothing', () => {
    const dir = tmp();
    const file = write(dir, { dataSources: [src({ id: 'ds_default', isDefault: true })] });
    expect(normalizeDefaultDataSource(file, { backupDir: dir }).status).toBe('renamed');
    const once = fs.readFileSync(file, 'utf8');
    const baks = fs.readdirSync(dir).filter((f) => f.endsWith('.bak')).length;
    expect(normalizeDefaultDataSource(file, { backupDir: dir }).status).toBe('ok');
    expect(fs.readFileSync(file, 'utf8')).toBe(once);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.bak')).length).toBe(baks);
  });

  it('fails loudly, and changes nothing, when another entry already has the id', () => {
    const dir = tmp();
    const file = write(dir, { dataSources: [src({ id: 'ds_default', isDefault: true }), src({ id: 'ds_default_local', name: 'taken' })] });
    const before = fs.readFileSync(file, 'utf8');
    expect(() => normalizeDefaultDataSource(file, { backupDir: dir })).toThrow(/already uses the id ds_default_local/);
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(fs.readdirSync(dir)).toEqual(['settings.json']);
  });

  it('fails when there is no default or more than one, skips a missing file or no data sources', () => {
    const dir = tmp();
    expect(() => normalizeDefaultDataSource(write(dir, { dataSources: [src({ id: 'a' })] }))).toThrow(/no data source has isDefault/);
    expect(() => normalizeDefaultDataSource(write(dir, { dataSources: [src({ id: 'a', isDefault: true }), src({ id: 'b', isDefault: true })] }))).toThrow(/only one may/);
    expect(normalizeDefaultDataSource(path.join(dir, 'nope.json')).status).toBe('missing');
    expect(normalizeDefaultDataSource(write(dir, { runtime: {} })).status).toBe('no-data-sources');
  });

  it('runs from the command line: exit 1 on a clash, 0 when it renames', () => {
    const dir = tmp();
    const bad = write(dir, { dataSources: [src({ id: 'a', isDefault: true }), src({ id: 'ds_default_local' })] });
    expect(spawnSync(process.execPath, [SCRIPT, bad], { encoding: 'utf8' }).status).toBe(1);
    const dir2 = tmp();
    const good = write(dir2, { dataSources: [src({ id: 'a', isDefault: true })] });
    const r = spawnSync(process.execPath, [SCRIPT, good, path.join(dir2, 'b')], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain('renamed to ds_default_local');
  });

  it('is wired in: the archive and the ssh install carry the script, do_app runs it before the slot starts', () => {
    const sh = fs.readFileSync(path.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8');
    const app = sh.slice(sh.indexOf('do_app() {'));
    expect(app).toContain('default-data-source.cjs');
    expect(app.indexOf('default-data-source.cjs')).toBeLessThan(app.indexOf('slot_start "${next}"'));
    expect(fs.readFileSync(path.resolve(__dirname, '..', 'src', 'artifact.ts'), 'utf8')).toContain("'default-data-source.cjs'");
    expect(fs.readFileSync(path.resolve(__dirname, '..', 'src', 'serverOps.ts'), 'utf8')).toContain("'default-data-source.cjs'");
  });
});