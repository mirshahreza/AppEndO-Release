import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  claimSlot,
  instanceDatabase,
  instanceSettings,
  isPortFree,
  readRegistry,
  resolveChatSlot,
  writeInstanceFiles,
  writeRegistry,
  type Registry,
} from '../src/instances';
import { findLeftovers, killSessionSql } from '../src/commands/gc';
import { psRows } from '../src/commands/ps';
import { parseArgs } from '../src/util';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-cli-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const empty = (): Registry => ({ instances: [], databases: {} });

describe('chat slot', () => {
  it('comes from APPENDO_CHAT_SLOT or a 1000-1019 PORT, never guessed', () => {
    expect(resolveChatSlot({ APPENDO_CHAT_SLOT: '3' })).toBe(3);
    expect(resolveChatSlot({ PORT: '1019' })).toBe(19);
    expect(() => resolveChatSlot({})).toThrow(/never picks a port/);
    expect(() => resolveChatSlot({ APPENDO_CHAT_SLOT: '20' })).toThrow();
    expect(() => resolveChatSlot({ PORT: '3000' })).toThrow();
  });
});

describe('claimSlot', () => {
  it('gives port 1000+n, HMR 1100+n and a per-instance database', () => {
    const { entry, registry } = claimSlot(empty(), { slot: 3, product: 'private-vertical', branch: 'feat/x', worktree: '/w/a' });
    expect(entry).toMatchObject({ port: 1003, hmrPort: 1103, instance: 'private-vertical-feat-x', database: 'appendo_private_vertical_feat_x' });
    expect(registry.instances).toHaveLength(1);
  });

  it('refuses a slot that a live process of another worktree holds', () => {
    const { registry } = claimSlot(empty(), { slot: 1, product: 'optional-product', branch: 'main', worktree: '/w/a' });
    registry.instances[0].pid = process.pid;
    expect(() => claimSlot(registry, { slot: 1, product: 'optional-product', branch: 'feat', worktree: '/w/b' })).toThrow(/in use/);
    registry.instances[0].pid = 999_999_9;
    // claimSlot stores the resolved path (C:\\w\\b on Windows).
    expect(claimSlot(registry, { slot: 1, product: 'optional-product', branch: 'feat', worktree: '/w/b' }).entry.worktree).toBe(path.resolve('/w/b'));
  });

  it('binds an existing database to one instance and refuses others without --take-over', () => {
    const first = claimSlot(empty(), { slot: 0, product: 'private-vertical', branch: 'main', worktree: '/w/a', database: 'AppEnd' });
    expect(first.registry.databases).toEqual({ AppEnd: 'private-vertical-main' });
    expect(() => claimSlot(first.registry, { slot: 2, product: 'private-vertical', branch: 'feat', worktree: '/w/b', database: 'appEnd' }))
      .toThrow(/belongs to instance private-vertical-main/);
    const taken = claimSlot(first.registry, { slot: 2, product: 'private-vertical', branch: 'feat', worktree: '/w/b', database: 'AppEnd', takeOver: true });
    expect(taken.registry.databases.AppEnd).toBe('private-vertical-feat');
  });

  it('two instances never share a database name', () => {
    expect(instanceDatabase('private-vertical', 'feat-a')).not.toBe(instanceDatabase('optional-product', 'feat-a'));
  });
});

describe('instance files', () => {
  it('rewrites only the control-plane database in a copy of settings.json', () => {
    const next = instanceSettings({
      database: { provider: 'sqlserver', url: 'sqlserver://localhost;database=AppEnd;user=sa;encrypt=true' },
      dataSources: [{ id: 'default', isDefault: true, database: 'AppEnd' }, { id: 'other', database: 'Keep' }],
    }, 'appendo_x_y');
    expect((next.database as any).url).toBe('sqlserver://localhost;database=appendo_x_y;user=sa;encrypt=true');
    expect((next.dataSources as any)[0].database).toBe('appendo_x_y');
    expect((next.dataSources as any)[1].database).toBe('Keep');
  });

  it('writes .appendo/instance.json and a private settings copy; registry round-trips', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ database: { url: 'sqlserver://h;database=A' } }));
    const { entry, registry } = claimSlot(empty(), { slot: 5, product: 'p', branch: 'b', worktree: dir });
    const files = writeInstanceFiles(dir, entry);
    expect(JSON.parse(fs.readFileSync(files.instanceFile, 'utf8')).port).toBe(1005);
    // POSIX permission bits; Windows reports 0o666 whatever chmod was asked for.
    if (process.platform !== 'win32') {
      expect(fs.statSync(files.settingsFile!).mode & 0o777).toBe(0o600);
    }
    const reg = path.join(dir, 'home', 'instances.json');
    writeRegistry(reg, registry);
    expect(readRegistry(reg).instances[0].instance).toBe('p-b');
  });

  it('detects a busy port', async () => {
    const net = await import('node:net');
    const server = net.createServer();
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const port = (server.address() as { port: number }).port;
    expect(await isPortFree(port)).toBe(false);
    await new Promise<void>((r) => server.close(() => r()));
    expect(await isPortFree(port)).toBe(true);
  });

  it('treats a port busy on every interface as busy for localhost too', async () => {
    const net = await import('node:net');
    const server = net.createServer();
    await new Promise<void>((r) => server.listen(0, '0.0.0.0', () => r()));
    const port = (server.address() as { port: number }).port;
    expect(await isPortFree(port)).toBe(false);
    await new Promise<void>((r) => server.close(() => r()));
  });
});

describe('gc', () => {
  const now = new Date('2026-12-06T00:00:00Z');
  it('lists sessions of instances that are not running and old script sessions, never live ones', () => {
    const registry: Registry = {
      databases: {},
      instances: [
        { slot: 0, port: 1000, hmrPort: 1100, instance: 'live', product: 'p', branch: 'b', worktree: '/a', database: 'd', pid: 1, startedAt: '' },
        { slot: 1, port: 1001, hmrPort: 1101, instance: 'dead', product: 'p', branch: 'c', worktree: '/b', database: 'e', pid: 2, startedAt: '' },
      ],
    };
    const at = (min: number) => new Date(now.getTime() - min * 60_000);
    const leftovers = findLeftovers({
      registry,
      now,
      alive: (pid) => pid === 1,
      sessions: [
        { sessionId: 60, programName: 'appendo:live:dev', database: 'd', loginTime: at(500), lastRequestEnd: null },
        { sessionId: 61, programName: 'appendo:dead:dev', database: 'e', loginTime: at(1), lastRequestEnd: null },
        { sessionId: 62, programName: 'appendo:live:script', database: 'd', loginTime: at(45), lastRequestEnd: null },
        { sessionId: 63, programName: 'appendo:live:script', database: 'd', loginTime: at(5), lastRequestEnd: null },
        { sessionId: 64, programName: 'SSMS', database: 'd', loginTime: at(900), lastRequestEnd: null },
        { sessionId: 65, programName: 'appendo:private-vertical-prod:app', database: 'd', loginTime: at(900), lastRequestEnd: null },
      ],
    });
    expect(leftovers.map((l) => `${l.kind}:${l.id}`)).toEqual(['session:61', 'session:62', 'registry:1']);
  });

  it('only ever builds KILL <user session id>', () => {
    expect(killSessionSql(61)).toBe('KILL 61');
    expect(() => killSessionSql(12)).toThrow();
    expect(() => killSessionSql(Number('1; DROP'))).toThrow();
  });
});

describe('ps', () => {
  it('shows version and health from /api/about and /api/ready', () => {
    const rows = psRows(
      [{ slot: 0, port: 1000, hmrPort: 1100, instance: 'main', product: 'private-vertical', branch: 'main', worktree: '/a', database: 'AppEnd', pid: null, startedAt: '' }],
      [{ about: { version: '1.4.0' }, ready: true }],
    );
    expect(rows).toEqual([['main', 'private-vertical', '1.4.0', '1000', 'AppEnd', 'healthy']]);
  });
});

describe('parseArgs', () => {
  it('reads flags with and without values', () => {
    expect(parseArgs(['private-vertical', '--database', 'AppEnd', '--yes', '--via=ssh'], ['database'])).toEqual({
      positional: ['private-vertical'],
      flags: { database: 'AppEnd', yes: true, via: 'ssh' },
    });
  });
});
