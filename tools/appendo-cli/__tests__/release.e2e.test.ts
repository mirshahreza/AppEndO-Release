/**
 * Release e2e on the box (issue #200): a fixture product repo, a bare local "Built" repo, a local "server"
 * (same appendo-server.sh, process slots, file switch) and a throwaway SQL Server database.
 * Runs only in ci:local step 5 (APPENDO_RELEASE_E2E=1, MSSQL_SA_PASSWORD, MSSQL_DATABASE). Never a real server.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeCheck } from '../src/checks';
import { releaseCommand } from '../src/commands/release';
import type { ActionsApi, WorkflowRun } from '../src/gitTarget';
import { loadCatalog, requireProduct } from '../src/products';
import { installServerFiles, serverRunOrThrow, serverTarget } from '../src/serverOps';
import { localTransport } from '../src/transport';
import { parseArgs } from '../src/util';

// Linux only: the product schema takes a POSIX deployRoot (^/...), and the local target runs curl and a
// process service manager the way a Linux server does. On Windows (the ci:local runner) it is skipped.
const enabled = process.env.APPENDO_RELEASE_E2E === '1'
  && Boolean(process.env.MSSQL_SA_PASSWORD)
  && process.platform !== 'win32';
const host = process.env.MSSQL_HOST || '127.0.0.1';
const port = Number(process.env.MSSQL_PORT || 1433);
const database = process.env.MSSQL_DATABASE || `AppEndOReleaseE2e${Date.now()}`;
if (enabled && !/^AppEndO\w*$/.test(database)) throw new Error(`refusing database ${database}: throwaway AppEndO* names only`);

const freePort = () => new Promise<number>((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = (s.address() as net.AddressInfo).port;
    s.close(() => resolve(p));
  });
});
const sh = (cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env) => {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
};
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

const SERVER_JS = `const http=require('http'),fs=require('fs'),path=require('path');
const info=JSON.parse(fs.readFileSync(path.join(__dirname,'..','appendo-artifact.json'),'utf8'));
http.createServer((q,r)=>{r.setHeader('content-type','application/json');
if(q.url==='/api/ready')return r.end('{"status":"ready"}');
if(q.url==='/api/about')return r.end(JSON.stringify({product:info.product,version:info.version,slot:process.env.APPENDO_SLOT}));
r.end('{"ok":true}');}).listen(Number(process.env.PORT),'127.0.0.1');
`;

async function sql<T = Record<string, unknown>>(db: string, text: string): Promise<T[]> {
  const mssql = (await import('mssql')).default;
  const pool = await new mssql.ConnectionPool({ server: host, port, user: 'sa', password: process.env.MSSQL_SA_PASSWORD!, database: db, options: { encrypt: true, trustServerCertificate: true, appName: 'appendo:release-e2e:test' } }).connect();
  try {
    return ((await pool.request().query(text)).recordset ?? []) as T[];
  } finally {
    await pool.close();
  }
}

describe.skipIf(!enabled)('appendo release e2e (local target)', () => {
  const base = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'appendo-rel-'));
  const repo = path.join(base, 'repo');
  const bare = path.join(base, 'AppEndO-Demo-Built.git');
  const root = path.join(base, 'server');
  const home = path.join(base, 'home');
  const env: NodeJS.ProcessEnv = { ...process.env, HEALTH_WAIT_SECS: '30', APPENDO_HOME: home, APPENDO_BUILT_REMOTE_DEMO: bare, APPENDO_NODE_PATH: path.resolve(__dirname, '../../../node_modules') };
  const lines: string[] = [];
  const processed = new Map<string, WorkflowRun>();
  let ports = { a: 0, b: 0 };

  /** Plays the Built repo's workflow: what appendo-db.yml / appendo-app.yml run on the server, here locally. */
  const actions: ActionsApi = {
    listRuns: async () => {
      const tags = spawnSync('git', ['ls-remote', '--tags', bare], { encoding: 'utf8' }).stdout.split('\n').map((l) => l.split('refs/tags/')[1]).filter(Boolean);
      for (const tag of tags) {
        if (processed.has(tag)) continue;
        const part = tag.split('/')[1];
        const msg = sh('git', ['--git-dir', bare, 'log', '-1', '--format=%s', tag], base);
        const extra = part === 'db' && msg.includes('[contract]') ? ['--contract'] : part === 'app' && msg.includes('[maintenance]') ? ['--maintenance'] : [];
        const runEnv = { ...env, APPENDO_DEPLOY_ROOT: root };
        const d = spawnSync('bash', [`${root}/server/appendo-server.sh`, 'fetch-git', tag], { env: runEnv, encoding: 'utf8' });
        let ok = d.status === 0;
        if (ok) {
          const dir = d.stdout.trim().split('\n').pop()!;
          fs.copyFileSync(path.join(dir, 'server', 'appendo-server.sh'), `${root}/server/appendo-server.sh`);
          const r = spawnSync('bash', [`${root}/server/appendo-server.sh`, part, dir, ...extra, '--by', 'e2e', '--via', 'git'], { env: runEnv, encoding: 'utf8' });
          ok = r.status === 0;
          if (!ok) lines.push(`workflow ${tag} failed: ${r.stderr.slice(-1500)}`);
        }
        processed.set(tag, { id: processed.size + 1, status: 'completed', conclusion: ok ? 'success' : 'failure', head_branch: tag, html_url: `local:${tag}`, path: `.github/workflows/appendo-${part}.yml` });
      }
      return [...processed.values()];
    },
    cancel: async () => undefined,
  };

  const commitAndCheck = (message: string) => {
    sh('git', ['add', '-A'], repo);
    sh('git', ['commit', '-q', '-m', message], repo);
    const sha = sh('git', ['rev-parse', 'HEAD'], repo);
    writeCheck({ sha, ok: true, at: new Date().toISOString(), steps: [{ name: 'e2e', ok: true }], products: ['demo'] }, env);
  };
  const release = (argv: string[]) => releaseCommand(parseArgs(argv, ['via']), { env, cwd: repo, log: (s) => lines.push(s), actions, transport: () => localTransport(), pollMs: 20 });
  // curl, not fetch: a pooled keep-alive socket to a slot that was just stopped fails at random.
  const curl = (p: number, route: string) => spawnSync('curl', ['-fsS', '--max-time', '5', `http://127.0.0.1:${p}${route}`], { encoding: 'utf8' });
  const about = async (p: number) => JSON.parse(curl(p, '/api/about').stdout || '{}') as { version: string; slot: string };
  const up = async (p: number) => curl(p, '/api/ready').status === 0;

  beforeAll(async () => {
    process.env.APPENDO_NODE_PATH = env.APPENDO_NODE_PATH;
    process.env.HEALTH_WAIT_SECS = '30';
    ports = { a: await freePort(), b: await freePort() };
    await sql('master', `IF DB_ID(N'${database}') IS NULL CREATE DATABASE [${database}]`);
    sh('git', ['init', '-q', '--bare', '-b', 'main', bare], base);
    fs.mkdirSync(repo, { recursive: true });
    sh('git', ['init', '-q', '-b', 'main'], repo);
    sh('git', ['config', 'user.email', 'e2e@example.invalid'], repo);
    sh('git', ['config', 'user.name', 'e2e'], repo);
    write(path.join(repo, 'package.json'), JSON.stringify({ name: 'demo', private: true, scripts: { 'build:app': 'node build.cjs' } }, null, 2));
    write(path.join(repo, 'build.cjs'), `require('fs').mkdirSync('dist',{recursive:true});require('fs').writeFileSync('dist/server.cjs',${JSON.stringify(SERVER_JS)});\n`);
    write(path.join(repo, '.gitignore'), 'dist/\n');
    write(path.join(repo, 'src/core/a.txt'), 'one\n');
    write(path.join(repo, 'packages/core/package.appendo.json'), JSON.stringify({ id: 'core', version: '1.0.0', platform: '>=0', engine: 'sqlserver', sources: ['src/core/**'] }, null, 2));
    write(path.join(repo, 'environments/prod.json'), JSON.stringify({ name: 'prod', server: true }));
    write(path.join(repo, 'products/demo.product.json'), JSON.stringify({
      id: 'demo', version: '0.1.0', packages: ['core'], engine: 'sqlserver',
      target: { type: 'git-push', repo: 'local/AppEndO-Demo-Built', secretPrefix: 'DEMO_DEPLOY', startTimeoutMin: 1, fallback: { type: 'ssh', host: 'local' } },
      server: { deployRoot: root, appUser: 'demo', slotPorts: ports, persistent: ['settings.json'], nginxSiteName: 'demo', serviceManager: 'process', proxy: 'file', gitRemote: bare },
    }, null, 2));
    write(path.join(repo, 'changes/0001_demo_items.sql'), '-- package: core\nCREATE TABLE dbo.demo_items (id INT NOT NULL PRIMARY KEY, name NVARCHAR(50) NULL);\n');
    write(path.join(repo, 'seeds/0001_demo_items.sql'), "IF NOT EXISTS (SELECT 1 FROM dbo.demo_items WHERE id = 1) INSERT INTO dbo.demo_items (id, name) VALUES (1, N'one');\n");
    commitAndCheck('fixture');

    const s = serverTarget(requireProduct(loadCatalog(repo), 'demo'), localTransport());
    installServerFiles(s);
    serverRunOrThrow(s, ['setup', '--apply']);
    write(path.join(root, 'persistent/settings.json'), JSON.stringify({
      database: { provider: 'sqlserver', url: `sqlserver://${host};database=${database};user=sa;encrypt=true;trustServerCertificate=true` },
      dataSources: [{ name: 'DefaultRepo', host, port, database, username: 'sa', passwordEnvKey: 'MSSQL_SA_PASSWORD', encrypt: true, trustServerCertificate: true, isDefault: true, type: 'SQL Server' }],
    }));
  }, 120_000);

  afterAll(async () => {
    for (const slot of ['a', 'b']) spawnSync('bash', ['-c', `f='${root}/.appendo/slot-${slot}.pid'; [ -f "$f" ] && kill "$(cat "$f")" 2>/dev/null; true`]);
    if (!process.env.CI_LOCAL_KEEP_DATABASES) await sql('master', `IF DB_ID(N'${database}') IS NOT NULL BEGIN ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}]; END`).catch(() => undefined);
    if (!process.env.CI_LOCAL_KEEP_DATABASES) fs.rmSync(base, { recursive: true, force: true });
  });

  const failWith = () => `\n${lines.slice(-40).join('\n')}`;

  it('plan changes nothing', async () => {
    expect(await release(['demo', 'prod', '--plan']), failWith()).toBe(0);
    expect(processed.size).toBe(0);
    expect(fs.readdirSync(path.join(root, 'releases'))).toEqual([]);
  });

  it('git-push path: tags start db then app; slot a serves 0.1.0', async () => {
    expect(await release(['demo', 'prod', '--yes']), failWith()).toBe(0);
    expect([...processed.keys()].sort()).toEqual(['demo/app/v0.1.0', 'demo/db/v0.1.0']);
    expect([...processed.values()].every((r) => r.conclusion === 'success'), failWith()).toBe(true);
    expect(await about(ports.a)).toMatchObject({ version: '0.1.0', slot: 'a' });
    expect(await sql(database, 'SELECT id, name FROM dbo.demo_items')).toEqual([{ id: 1, name: 'one' }]);
    expect(sh('git', ['log', '-1', '--format=%s'], repo)).toBe('release(demo): v0.1.0 [skip ci]');
  }, 180_000);

  it('a second release with no change keeps the version and touches nothing', async () => {
    expect(await release(['demo', 'prod', 'app', '--yes']), failWith()).toBe(0);
    expect(await about(ports.a)).toMatchObject({ version: '0.1.0', slot: 'a' });
  }, 120_000);

  it('ssh path (same server script): a package change bumps to 0.1.1 on slot b, slot a stops', async () => {
    write(path.join(repo, 'src/core/a.txt'), 'two\n');
    commitAndCheck('change core');
    expect(await release(['demo', 'prod', '--via', 'ssh', '--yes']), failWith()).toBe(0);
    expect(await about(ports.b)).toMatchObject({ version: '0.1.1', slot: 'b' });
    expect(await up(ports.a)).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(repo, 'packages/core/package.appendo.json'), 'utf8')).version).toBe('1.0.1');
    const ledger = fs.readFileSync(path.join(root, '.appendo/ledger.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(ledger.map((l) => `${l.part}:${l.result}:${l.via}`)).toEqual(['db:ok:git', 'app:ok:git', 'db:ok:ssh', 'app:ok:ssh']);
  }, 180_000);

  it('contract step waits for db --contract, and only after the live app knows it', async () => {
    write(path.join(repo, 'changes/0002_drop_demo_name.sql'), '-- contract\n-- package: core\nALTER TABLE dbo.demo_items DROP COLUMN name;\n');
    commitAndCheck('drop name');
    expect(await release(['demo', 'prod', '--yes']), failWith()).toBe(0);
    expect(await about(ports.a)).toMatchObject({ version: '0.1.2', slot: 'a' });
    const cols = async () => (await sql<{ name: string }>(database, "SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.demo_items') ORDER BY name")).map((c) => c.name);
    expect(await cols()).toEqual(['id', 'name']);
    expect(await release(['demo', 'prod', 'db', '--contract', '--via', 'ssh', '--yes']), failWith()).toBe(0);
    expect(await cols()).toEqual(['id']);
  }, 240_000);

  it('a failing new slot leaves the old one serving (no rollback, fix forward)', async () => {
    fs.writeFileSync(path.join(repo, 'build.cjs'), "require('fs').mkdirSync('dist',{recursive:true});require('fs').writeFileSync('dist/server.cjs','process.exit(1)');\n");
    commitAndCheck('broken app');
    const before = lines.length;
    expect(await release(['demo', 'prod', 'app', '--via', 'ssh', '--yes'])).toBe(1);
    expect(lines.slice(before).join('\n')).toMatch(/Nothing was rolled back/);
    expect(await about(ports.a)).toMatchObject({ version: '0.1.2', slot: 'a' });
  }, 240_000);
});
