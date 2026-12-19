import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LEGACY_MEMBERS_V2_HOST } from '../../../scripts/release-cut/numberedChanges';
import { gnuTar } from '../src/artifact';
import { offerLocalRun, type ReleaseDeps } from '../src/commands/release';
import {
  LOCAL_DATABASE,
  LOCAL_SQL_HOST,
  assertLocalRunTargets,
  buildLocalSettings,
  checkPages,
  fwd,
  chooseLocalPort,
  isLocalSqlHost,
  listArchives,
  localRunEnv,
  pickArchive,
  prepareApp,
  readSqlPassword,
  runRecordFile,
  runRelease,
  stopRelease,
  writeLocalSettings,
  type LocalRunRecord,
} from '../src/localRun';
import type { ProductFile } from '../src/products';
import { parseArgs, writeJsonFile } from '../src/util';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-localrun-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const PASSWORD = 'unit-test-sa-value-1';
const product = {
  id: 'demo', version: '0.1.0', packages: [], engine: 'sqlserver', secrets: [], forbid: [], follows: [],
  target: { type: 'git-push', repo: 'owner/AppEndO-Demo-Built', secretPrefix: 'DEMO_DEPLOY', startTimeoutMin: 1 },
  server: {
    deployRoot: '/opt/demo', appUser: 'demo', slotPorts: { a: 3000, b: 3001 }, persistent: ['settings.json'], nginxSiteName: 'demo', serviceManager: 'systemd', proxy: 'nginx', slotCopy: [], legacyUnits: [],
    links: [{ path: 'public', target: 'dist', ifExists: false }, { path: 'CHANGELOG.md', target: 'source/CHANGELOG.md', ifExists: true }],
  },
  packageOverlay: { build: 'x.ts', dir: 'packages-storage-overlay', into: 'packages-storage' },
} as unknown as ProductFile;

/** A tiny "app" whose server answers /, /api/ready and /api/about and records what it was started with. */
const FAKE_SERVER = `
const http = require('http'); const fs = require('fs'); const path = require('path');
const art = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'appendo-artifact.json'), 'utf8'));
fs.writeFileSync(path.join(process.cwd(), 'seen.json'), JSON.stringify({
  env: { NODE_ENV: process.env.NODE_ENV, PORT: process.env.PORT, WORKERS: process.env.APPENDO_BACKGROUND_WORKERS, SMS: process.env.SMS_ENABLED, OUTBOUND: process.env.APPENDO_OUTBOUND_MESSAGES, GATEWAY: process.env.SMS_GATEWAY_URL || null, HAS_PW: Boolean(process.env.MSSQL_SA_PASSWORD) },
  settings: process.env.APPENDO_SETTINGS_PATH, flag: fs.existsSync(path.join(process.cwd(), '.appendo-workers-disabled')),
  guarded: Object.keys(require.cache).some((k) => k.endsWith('no-legacy-guard.cjs')),
}));
http.createServer((req, res) => {
  if (req.url === '/api/ready') { res.end('{"status":"ready"}'); return; }
  if (req.url === '/api/about') { res.end(JSON.stringify({ version: art.version })); return; }
  res.end('<html>ok</html>');
}).listen(Number(process.env.PORT), '127.0.0.1');
`;

function fakeArchive(home: string, version = '0.1.0', hash12 = 'abc123def456'): string {
  const stage = path.join(home, 'stage');
  fs.mkdirSync(path.join(stage, 'app', 'dist'), { recursive: true });
  fs.mkdirSync(path.join(stage, 'app', 'public'), { recursive: true });
  fs.mkdirSync(path.join(stage, 'app', 'source'), { recursive: true });
  fs.mkdirSync(path.join(stage, 'app', 'packages-storage-overlay', 'runtimes', 'p1'), { recursive: true });
  fs.mkdirSync(path.join(stage, 'workspace-sync', 'designer'), { recursive: true });
  fs.writeFileSync(path.join(stage, 'app', 'dist', 'server.cjs'), FAKE_SERVER);
  fs.writeFileSync(path.join(stage, 'app', 'dist', 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(stage, 'app', 'public', 'release-info.json'), '{}');
  fs.writeFileSync(path.join(stage, 'app', 'source', 'CHANGELOG.md'), '# log');
  fs.writeFileSync(path.join(stage, 'app', 'package.json'), '{"name":"fake","private":true}');
  fs.writeFileSync(path.join(stage, 'app', 'packages-storage-overlay', 'runtimes', 'p1', 'a.js'), '1');
  fs.writeFileSync(path.join(stage, 'workspace-sync', 'designer', 'd.json'), '{}');
  fs.writeFileSync(path.join(stage, 'workspace-sync', '.appendo-dirs'), 'designer\nedge-models\n');
  fs.writeFileSync(path.join(stage, 'appendo-artifact.json'), JSON.stringify({ product: 'demo', version, hash: `${hash12}${'0'.repeat(52)}` }));
  const artifacts = path.join(home, 'artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const archive = path.join(artifacts, `demo-${version}-${hash12}.tar.gz`);
  const tar = gnuTar(process.env);
  const r = spawnSync(tar.cmd, [...tar.args, '-czf', archive, '-C', stage, '.'], { env: tar.env, encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  fs.rmSync(stage, { recursive: true, force: true });
  return archive;
}

const settingsFor = (over: Partial<Parameters<typeof buildLocalSettings>[0]> = {}) =>
  buildLocalSettings({ productId: 'demo', port: 4100, sqlHost: LOCAL_SQL_HOST, database: LOCAL_DATABASE, accessTokenSecret: 'a', refreshTokenSecret: 'r', ...over });

describe('local settings', () => {
  it('point at the dev database, run in production, have no worker capability, scheduler or email, and no password', () => {
    const s = settingsFor() as any;
    expect(s.database.url).toContain(`database=${LOCAL_DATABASE}`);
    expect(s.dataSources[0]).toMatchObject({ host: LOCAL_SQL_HOST, database: LOCAL_DATABASE, passwordEnvKey: 'MSSQL_SA_PASSWORD' });
    expect(s.runtime).toMatchObject({ nodeEnv: 'production', port: 4100 });
    expect(s.runtime.capabilities).not.toContain('worker');
    expect(s.install.completedAt).toEqual(expect.any(String));
    expect(s.scheduler.enabled).toBe(false);
    expect(s.email.smtpEnabled).toBe(false);
    expect(JSON.stringify(s)).not.toMatch(/password"\s*:|password=/i);
  });

  it('keeps its secrets across restarts and writes only where it is told', () => {
    const file = path.join(tmp(), 'settings.json');
    const a = writeLocalSettings(file, { productId: 'demo', port: 4100, sqlHost: LOCAL_SQL_HOST, database: LOCAL_DATABASE }) as any;
    const b = writeLocalSettings(file, { productId: 'demo', port: 4101, sqlHost: LOCAL_SQL_HOST, database: LOCAL_DATABASE }) as any;
    expect(b.runtime.accessTokenSecret).toBe(a.runtime.accessTokenSecret);
    expect(b.runtime.port).toBe(4101);
  });
});

describe('hard guard: never the legacy host or MembersV2', () => {
  const env = { PATH: 'x', NODE_ENV: 'production' };
  it('accepts the local dev database', () => {
    expect(() => assertLocalRunTargets(settingsFor(), env)).not.toThrow();
  });
  it('refuses the legacy host in the database url, a data source, or a settings value', () => {
    const s = settingsFor() as any;
    s.database.url = `sqlserver://${LEGACY_MEMBERS_V2_HOST};database=AppEnd;user=sa`;
    expect(() => assertLocalRunTargets(s, env)).toThrow(/legacy/);
    const t = settingsFor() as any;
    t.dataSources.push({ host: LEGACY_MEMBERS_V2_HOST });
    expect(() => assertLocalRunTargets(t, env)).toThrow(/legacy/);
    const u = settingsFor() as any;
    u.plugins = [{ note: `connect to ${LEGACY_MEMBERS_V2_HOST}` }];
    expect(() => assertLocalRunTargets(u, env)).toThrow(/legacy/);
  });
  it('refuses MembersV2 by name, in settings and in the process environment', () => {
    expect(() => assertLocalRunTargets(settingsFor({ database: 'MembersV2' }), env)).toThrow(/legacy/);
    expect(() => assertLocalRunTargets(settingsFor(), { ...env, LEGACY_URL: `Server=${LEGACY_MEMBERS_V2_HOST}` })).toThrow(/environment variable LEGACY_URL/);
  });
  it('refuses any SQL host that is not this machine', () => {
    expect(() => assertLocalRunTargets(settingsFor({ sqlHost: 'db.example.com' }), env)).toThrow(/not this machine/);
    expect(isLocalSqlHost('localhost\\SQL2025')).toBe(true);
    expect(isLocalSqlHost('127.0.0.1,1433')).toBe(true);
    expect(isLocalSqlHost('db.example.com')).toBe(false);
  });
});

describe('process environment', () => {
  it('turns everything outbound off and strips what could send or point elsewhere', () => {
    const e = localRunEnv(
      { PATH: 'p', SMS_GATEWAY_URL: 'http://sms', MESSAGING_FIREBASE_CREDENTIALS_PATH: 'x.json', LEGACY_SQL_HOST: 'h', LEGACY_SQL_SA_PASSWORD: 'x', APPENDO_BUILD_PROFILE: 'p', PGPASSWORD: 'x' },
      { productId: 'demo', port: 4100, settingsFile: '/s/settings.json', sqlPassword: PASSWORD },
    );
    expect(e).toMatchObject({ NODE_ENV: 'production', PORT: '4100', APPENDO_BACKGROUND_WORKERS: '0', SMS_ENABLED: '0', APPENDO_OUTBOUND_MESSAGES: '0', APPENDO_SETTINGS_PATH: '/s/settings.json', APPENDO_PRODUCT: 'demo', APPENDO_CONNECTION_ROLE: 'run-local' });
    for (const gone of ['SMS_GATEWAY_URL', 'MESSAGING_FIREBASE_CREDENTIALS_PATH', 'LEGACY_SQL_HOST', 'LEGACY_SQL_SA_PASSWORD', 'APPENDO_BUILD_PROFILE', 'PGPASSWORD']) expect(e[gone]).toBeUndefined();
    expect(e.MSSQL_SA_PASSWORD).toBe(PASSWORD);
    expect(e.APPENDO_LOCAL_PROD_PUBLISH).toBe('1');
  });
  it('reads the sa password from the env, then the user env, and says so when missing without leaking', () => {
    expect(readSqlPassword({ MSSQL_SA_PASSWORD: ' v1 ' }, () => 'no')).toBe('v1');
    expect(readSqlPassword({}, () => 'from-user')).toBe('from-user');
    expect(() => readSqlPassword({}, () => '')).toThrow(/MSSQL_SA_PASSWORD is not set/);
  });
});

describe('port', () => {
  it('uses our own range, skipping busy ports and dev slot ports', async () => {
    expect(await chooseLocalPort(undefined, { isFree: async () => true })).toBe(4100);
    expect(await chooseLocalPort(undefined, { isFree: async (p) => p !== 4100, registryPorts: [4101] })).toBe(4102);
  });
  it('refuses the dev chat slots, their HMR ports and the server slots as an explicit port', async () => {
    for (const p of [1000, 1019, 1100, 3000, 3001]) await expect(chooseLocalPort(p, { isFree: async () => true })).rejects.toThrow(/slots/);
    await expect(chooseLocalPort(4150, { isFree: async () => false })).rejects.toThrow(/busy/);
    expect(await chooseLocalPort(4150, { isFree: async () => true })).toBe(4150);
  });
});

describe('which archive', () => {
  it('lists this product only, picks a typed version, else the last release run, else the newest', () => {
    const home = tmp();
    const env = { APPENDO_HOME: home };
    const a = fakeArchive(home, '0.1.0', 'aaaaaaaaaaaa');
    const b = fakeArchive(home, '0.2.0', 'bbbbbbbbbbbb');
    fs.writeFileSync(path.join(home, 'artifacts', 'other-0.1.0-cccccccccccc.tar.gz'), 'x');
    fs.utimesSync(a, new Date(2026, 1, 1), new Date(2026, 1, 1));
    expect(listArchives('demo', env).map((x) => x.version).sort()).toEqual(['0.1.0', '0.2.0']);
    expect(pickArchive('demo', { version: '0.1.0' }, env).file).toBe(a);
    expect(pickArchive('demo', {}, env).file).toBe(b);
    writeJsonFile(path.join(home, 'runs', 'demo-prod.json'), { archive: a });
    expect(pickArchive('demo', {}, env).file).toBe(a);
    expect(() => pickArchive('demo', { version: '9.9.9' }, env)).toThrow(/No archive/);
  });
});

describe('prepare like a server slot', () => {
  it('copies workspace files, package UI, links and the artifact file once; never touches the archive input', () => {
    const home = tmp();
    const archive = fakeArchive(home);
    const folder = path.join(home, 'local', 'run');
    fs.mkdirSync(folder, { recursive: true });
    const release = path.join(folder, 'release');
    fs.mkdirSync(release);
    const tar = gnuTar(process.env);
    expect(spawnSync(tar.cmd, [...tar.args, '-xzf', fwd(archive), '-C', fwd(release)], { env: tar.env }).status).toBe(0);
    const app = prepareApp(release, product, folder, { APPENDO_HOME: home }, { installModules: () => undefined });
    expect(fs.existsSync(path.join(app, 'workspace', 'designer', 'd.json'))).toBe(true);
    expect(fs.existsSync(path.join(app, 'workspace', 'edge-models'))).toBe(true);
    expect(fs.existsSync(path.join(app, 'workspace', '.appendo-dirs'))).toBe(false);
    expect(fs.existsSync(path.join(app, 'packages-storage', 'runtimes', 'p1', 'a.js'))).toBe(true);
    expect(fs.readFileSync(path.join(app, 'public', 'index.html'), 'utf8')).toContain('html');
    expect(fs.existsSync(path.join(app, 'dist', 'release-info.json'))).toBe(true);
    expect(fs.readFileSync(path.join(app, 'CHANGELOG.md'), 'utf8')).toBe('# log');
    expect(fs.existsSync(path.join(app, 'appendo-artifact.json'))).toBe(true);
    expect(fs.existsSync(path.join(app, '.appendo-workers-disabled'))).toBe(true);
    expect(fs.existsSync(path.join(release, '..', '..', '..', 'settings.json'))).toBe(false);
  });
});

describe('run the exact archive, then stop only that process', () => {
  it('extracts, starts on its own port with everything outbound off, checks the pages, and stops cleanly', async () => {
    const home = tmp();
    const archive = fakeArchive(home, '0.3.0', 'deadbeef0001');
    const env = { ...process.env, APPENDO_HOME: home, MSSQL_SA_PASSWORD: PASSWORD, SMS_GATEWAY_URL: 'http://sms.example' };
    const lines: string[] = [];
    const info = pickArchive('demo', { version: '0.3.0' }, env);
    const code = await runRelease({ product, archive: info, env, log: (s) => lines.push(s), prepare: { installModules: () => undefined }, timeoutSec: 60 });
    expect(code, lines.join('\n')).toBe(0);
    const record = JSON.parse(fs.readFileSync(runRecordFile('demo', env), 'utf8')) as LocalRunRecord;
    try {
      expect(record.port).toBeGreaterThanOrEqual(4100);
      expect(record.port).toBeLessThanOrEqual(4199);
      expect(lines.join('\n')).toContain(`http://localhost:${record.port}`);
      expect(lines.join('\n')).toContain('stop-release demo');
      const seen = JSON.parse(fs.readFileSync(path.join(record.appDir, 'seen.json'), 'utf8'));
      expect(seen.env).toEqual({ NODE_ENV: 'production', PORT: String(record.port), WORKERS: '0', SMS: '0', OUTBOUND: '0', GATEWAY: null, HAS_PW: true });
      expect(seen.flag).toBe(true);
      expect(seen.guarded).toBe(true);
      expect(seen.settings).toBe(path.join(record.appDir, 'settings.json'));
      // The password is in the child environment only: not in settings, record, log or the archive input.
      for (const file of [path.join(record.appDir, 'settings.json'), runRecordFile('demo', env), record.log, archive]) {
        expect(fs.readFileSync(file).includes(PASSWORD), file).toBe(false);
      }
      expect(lines.join('\n')).not.toContain(PASSWORD);
      expect(record.folder.startsWith(path.join(home, 'local'))).toBe(true);
      expect((await checkPages(record.port, '0.3.0')).length).toBe(3);
    } finally {
      expect(await stopRelease('demo', { env, log: (s) => lines.push(s) })).toBe(0);
    }
    await new Promise((r) => setTimeout(r, 300));
    const stillUp = await new Promise<boolean>((resolve) => {
      const s = net.connect(record.port, '127.0.0.1');
      s.once('connect', () => { s.destroy(); resolve(true); });
      s.once('error', () => resolve(false));
    });
    expect(stillUp).toBe(false);
    expect(fs.existsSync(runRecordFile('demo', env))).toBe(false);
  }, 120_000);

  it('refuses to start when the settings point at the legacy host (nothing is spawned)', async () => {
    const home = tmp();
    fakeArchive(home);
    const env = { ...process.env, APPENDO_HOME: home, MSSQL_SA_PASSWORD: PASSWORD };
    await expect(
      runRelease({ product, archive: pickArchive('demo', {}, env), env, log: () => undefined, sqlHost: LEGACY_MEMBERS_V2_HOST, prepare: { installModules: () => undefined } }),
    ).rejects.toThrow(/legacy/);
    expect(fs.existsSync(runRecordFile('demo', env))).toBe(false);
  }, 60_000);

  it('stop kills nothing when the recorded pid is not our app any more', async () => {
    const home = tmp();
    const env = { APPENDO_HOME: home };
    const record: LocalRunRecord = { product: 'demo', version: '1', hash: 'h', pid: process.pid, port: 4100, url: '', folder: home, appDir: home, log: '', database: 'AppEnd', sqlHost: 'x', startedAt: '' };
    writeJsonFile(runRecordFile('demo', env), record);
    const killed: number[] = [];
    const lines: string[] = [];
    expect(await stopRelease('demo', { env, log: (s) => lines.push(s), commandLine: () => 'node some-other-thing.js', kill: (p) => killed.push(p) })).toBe(1);
    expect(killed).toEqual([]);
    expect(fs.existsSync(runRecordFile('demo', env))).toBe(false);
    expect(await stopRelease('demo', { env, log: () => undefined })).toBe(0);
  });

  it('stop on a dead pid just clears the record', async () => {
    const home = tmp();
    const env = { APPENDO_HOME: home };
    writeJsonFile(runRecordFile('demo', env), { product: 'demo', version: '1', pid: 2_000_000_000, port: 4100 });
    const lines: string[] = [];
    expect(await stopRelease('demo', { env, log: (s) => lines.push(s) })).toBe(0);
    expect(lines.join('\n')).toMatch(/not running any more/);
    expect(fs.existsSync(runRecordFile('demo', env))).toBe(false);
  });
});

describe('the question after an app release', () => {
  const base = (args: string[], deps: ReleaseDeps, over: { archive?: string; parts?: string[] } = {}) => {
    const calls: string[] = [];
    const lines: string[] = [];
    const run = offerLocalRun({
      product, archive: 'archive' in over ? over.archive : '/a/demo-0.1.0-abc123def456.tar.gz', parts: over.parts ?? ['db', 'app'], args: parseArgs(args), log: (s) => lines.push(s), env: {},
      deps: { ...deps, runLocal: deps.runLocal ?? (async (o) => { calls.push(o.archive); return 0; }) },
    });
    return { run, calls, lines };
  };

  it('asks "Run the released version locally?", and the answer decides', async () => {
    const asked: string[] = [];
    const yes = base([], { confirmRunLocal: async (q) => { asked.push(q); return true; } });
    await yes.run;
    expect(asked).toEqual(['Run the released version locally?']);
    expect(yes.calls).toEqual(['/a/demo-0.1.0-abc123def456.tar.gz']);
    const no = base([], { confirmRunLocal: async () => false });
    await no.run;
    expect(no.calls).toEqual([]);
  });
  it('is no by default when nobody can answer (no terminal, or only the release question is injected)', async () => {
    const r = base([], { confirm: async () => true });
    await r.run;
    expect(r.calls).toEqual([]);
  });
  it('--yes does not ask and does not run; --run-local runs even with --yes; --no-run-local never', async () => {
    const asked: string[] = [];
    const ask = async (q: string) => { asked.push(q); return true; };
    const a = base(['--yes'], { confirmRunLocal: ask });
    await a.run;
    expect(a.calls).toEqual([]);
    const b = base(['--yes', '--run-local'], { confirmRunLocal: ask });
    await b.run;
    expect(b.calls.length).toBe(1);
    const c = base(['--run-local', '--no-run-local'], { confirmRunLocal: ask });
    await c.run;
    expect(c.calls).toEqual([]);
    expect(asked).toEqual([]);
  });
  it('is only for app releases that have an archive', async () => {
    const dbOnly = base(['--run-local'], {}, { parts: ['db'] });
    await dbOnly.run;
    expect(dbOnly.calls).toEqual([]);
    const none = base(['--run-local'], {}, { archive: undefined });
    await none.run;
    expect(none.calls).toEqual([]);
  });
  it('a failing local run never throws into the release', async () => {
    const r = base(['--run-local'], { runLocal: async () => { throw new Error('boom'); } });
    await expect(r.run).resolves.toBeUndefined();
    expect(r.lines.join('\n')).toMatch(/local run failed: boom[\s\S]*release itself is done/);
  });
});