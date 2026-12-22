import { describe, expect, it } from 'vitest';
import { planVersions, type ReleaseState } from '../src/artifact';
import { openRuns, waitForRun, type ActionsApi, type WorkflowRun } from '../src/gitTarget';
import type { Catalog, PackageManifest, ProductFile } from '../src/products';
import { formatSecretHits, scanText } from '../src/secretScan';
import { releaseTag, workflowYaml } from '../src/workflows';
import { applySteps, changedApplied, missingForApp, readRequires, type Db, type Step } from '../server/dbRunner';

const pkg = (id: string, version = '1.0.0'): PackageManifest => ({ id, version, public: false, platform: '>=0', dependsOn: {}, engine: 'sqlserver', workers: [], health: '/api/ready', sources: [], forbiddenTerms: [] });
const product: ProductFile = {
  id: 'demo', version: '0.1.0', packages: ['a', 'b'], engine: 'sqlserver', secrets: [], forbid: [], follows: [],
  target: { type: 'git-push', repo: 'owner/AppEndO-Demo-Built', secretPrefix: 'DEMO_DEPLOY', startTimeoutMin: 1 },
  server: { deployRoot: '/opt/demo', appUser: 'demo', slotPorts: { a: 3000, b: 3001 }, persistent: ['settings.json'], nginxSiteName: 'demo', serviceManager: 'systemd', proxy: 'nginx' },
};
const catalog: Catalog = { root: '/x', packages: new Map([['a', pkg('a')], ['b', pkg('b', '2.0.0')]]), products: new Map([['demo', product]]) };

describe('planVersions (the only place versions go up)', () => {
  const hashes = { platform: 'p1', packages: { a: 'ha', b: 'hb' } };
  it('first release keeps the written versions', () => {
    const v = planVersions(catalog, product, null, hashes);
    expect(v.productVersion).toBe('0.1.0');
    expect(v.packages.a.to).toBe('1.0.0');
    expect(v.changed).toBe(true);
  });
  const state: ReleaseState = { product: 'demo', version: '0.1.0', platformHash: 'p1', packages: { a: { version: '1.0.0', hash: 'ha' }, b: { version: '2.0.0', hash: 'hb' } } };
  it('same content = same version (db and app runs never bump twice)', () => {
    const v = planVersions(catalog, product, state, hashes);
    expect(v).toMatchObject({ productVersion: '0.1.0', changed: false });
    expect(v.packages.b.to).toBe('2.0.0');
  });
  it('a changed package bumps itself and the product, others stay', () => {
    const v = planVersions(catalog, product, state, { ...hashes, packages: { a: 'ha', b: 'hb2' } });
    expect(v.productVersion).toBe('0.1.1');
    expect(v.packages.a.to).toBe('1.0.0');
    expect(v.packages.b.to).toBe('2.0.1');
  });
  it('a platform change bumps only the product', () => {
    const v = planVersions(catalog, product, state, { ...hashes, platform: 'p2' });
    expect(v.productVersion).toBe('0.1.1');
    expect(Object.values(v.packages).every((p) => p.to === p.from)).toBe(true);
  });
});

describe('secret scan', () => {
  it('finds keys, tokens and passwords, never prints the value', () => {
    const value = ['ghp', 'A'.repeat(36)].join('_');
    const hits = scanText('x.env', `TOKEN=${value}\nurl=Server=h;Password=hunter22;\nok=1\n-----BEGIN OPENSSH PRIVATE KEY-----`); // appendo-secret-scan: allow
    expect(hits.map((h) => h.kind)).toEqual(['GitHub token', 'password in a connection string', 'private key']);
    expect(formatSecretHits(hits)).not.toContain(value);
    expect(formatSecretHits(hits)).not.toContain('hunter22');
  });
  it('ignores placeholders and allowed lines', () => {
    expect(scanText('a', 'Password=***;\npassword=${SECRET}\nPassword=abcd1234; // appendo-secret-scan: allow')).toEqual([]);
  });
});

describe('workflows in the Built tree', () => {
  it('starts on the part tag and runs the same server script', () => {
    const y = workflowYaml(product, 'db');
    expect(releaseTag('demo', 'db', '0.1.0')).toBe('demo/db/v0.1.0');
    expect(y).toContain("tags: ['demo/db/v*']");
    expect(y).toContain('secrets.DEMO_DEPLOY_HOST');
    expect(y).toContain('appendo-server.sh" db "$D"');
    expect(y).toContain('cancel-in-progress: false');
    expect(y).not.toMatch(/ghp_|PRIVATE KEY-----/);
    expect(workflowYaml(product, 'app')).toContain('*"[maintenance]"*');
  });
});

describe('following a workflow run', () => {
  const run = (over: Partial<WorkflowRun>): WorkflowRun => ({ id: 1, status: 'queued', conclusion: null, head_branch: 'demo/app/v1', html_url: 'u', path: '.github/workflows/appendo-app.yml', ...over });
  it('waits until the tag run completes', async () => {
    const seq = [[], [run({})], [run({ status: 'in_progress' })], [run({ status: 'completed', conclusion: 'success' })]];
    let i = 0;
    const api: ActionsApi = { listRuns: async () => seq[Math.min(i++, seq.length - 1)], cancel: async () => undefined };
    const done = await waitForRun({ api, repo: 'r', tag: 'demo/app/v1', startTimeoutMin: 1, pollMs: 1 });
    expect(done.conclusion).toBe('success');
    expect(i).toBe(4);
  });
  it('stops clearly when no run starts (never switches to ssh)', async () => {
    const api: ActionsApi = { listRuns: async () => [run({ head_branch: 'other' })], cancel: async () => undefined };
    await expect(waitForRun({ api, repo: 'r', tag: 'demo/app/v1', startTimeoutMin: 0.0001, pollMs: 5 })).rejects.toThrow(/No GitHub Actions run started/);
  });
  it('open runs are only appendo db/app runs not completed', () => {
    expect(openRuns([run({}), run({ status: 'completed' }), run({ path: '.github/workflows/other.yml' })])).toHaveLength(1);
  });
});

describe('db runner rules', () => {
  const step = (id: string, over: Partial<Step> = {}): Step => ({ id, fileName: `${id}_x.sql`, checksum: id.padStart(64, '0'), kind: 'change', contract: false, packageId: 'platform', ...over });
  const fakeDb = (applied: { change_id: string; checksum: string }[] = []) => {
    const execs: string[] = [];
    const db: Db = {
      exec: async (sql) => {
        execs.push(sql);
        const m = /VALUES \(N'(\d+)', '([0-9a-f]+)'\)/.exec(sql);
        if (m && /appendo_numbered_changes/.test(sql)) applied.push({ change_id: m[1], checksum: m[2] });
      },
      query: async <T,>(sql: string) => (/appendo_numbered_changes/.test(sql) ? applied : []) as unknown as T[],
    };
    return { db, execs, applied };
  };
  const steps = [step('0001'), step('0002', { contract: true }), step('0003')];
  it('normal run applies additive steps and leaves contract steps waiting', async () => {
    const { db } = fakeDb();
    const r = await applySteps(db, steps, (s) => `-- ${s.fileName}`, { contract: false, liveKnownContract: null });
    expect(r.applied).toEqual(['0001_x.sql', '0003_x.sql']);
    expect(r.skippedContract).toEqual(['0002_x.sql']);
  });
  it('--contract refuses a step the live app was not built with', async () => {
    const { db } = fakeDb();
    await expect(applySteps(db, steps, (s) => s.fileName, { contract: true, liveKnownContract: [] })).rejects.toThrow(/Release the app first/);
    const ok = await applySteps(fakeDb().db, steps, (s) => s.fileName, { contract: true, liveKnownContract: ['0002'] });
    expect(ok.applied).toEqual(['0002_x.sql']);
  });
  it('an applied step whose file changed stops the run', async () => {
    const { db } = fakeDb([{ change_id: '0001', checksum: 'f'.repeat(64) }]);
    expect(changedApplied(steps, [{ id: '0001', checksum: 'f'.repeat(64) }])).toEqual(['0001_x.sql']);
    await expect(applySteps(db, steps, (s) => s.fileName, { contract: false, liveKnownContract: null })).rejects.toThrow(/edited after they ran/);
  });
  it('app gate: missing minimum change', async () => {
    const { db } = fakeDb([{ change_id: '0001', checksum: step('0001').checksum }]);
    expect(await missingForApp(db, { platform: '0003' })).toEqual(['platform needs change 0003']);
  });
});

describe('db runner: -- requires: (empty database)', () => {
  const s = (id: string): Step => ({ id, fileName: `${id}_x.sql`, checksum: id.padStart(64, '0'), kind: 'change', contract: false, packageId: 'platform' });
  const db = (ok: number) => {
    const ran: string[] = [];
    const d: Db = {
      exec: async (sql) => { ran.push(sql); },
      query: async <T,>(sql: string) => (/^SELECT CASE WHEN/.test(sql) ? [{ ok }] : []) as unknown as T[],
    };
    return { d, ran };
  };
  it('parses table and column entries', () => {
    expect(readRequires('-- x\n-- requires: dbo.vertical_members, base_info.title_path_ar\nSELECT 1;')).toEqual([
      { table: 'vertical_members' }, { table: 'base_info', column: 'title_path_ar' },
    ]);
    expect(() => readRequires("-- requires: dbo.x'; DROP")).toThrow(/bad requires/);
  });
  it('holds a change back, unrecorded, while a required object is missing', async () => {
    const { d, ran } = db(0);
    const r = await applySteps(d, [s('0001')], () => '-- requires: dbo.vertical_members\nSELECT 1;', { contract: false, liveKnownContract: null });
    expect(r.applied).toEqual([]);
    expect(r.heldBack).toEqual(['0001_x.sql']);
    expect(ran.some((x) => /appendo_numbered_changes \(change_id/.test(x))).toBe(false);
  });
  it('applies and records it once the objects exist', async () => {
    const { d, ran } = db(1);
    const r = await applySteps(d, [s('0001')], () => '-- requires: dbo.vertical_members\nSELECT 1;', { contract: false, liveKnownContract: null });
    expect(r.applied).toEqual(['0001_x.sql']);
    expect(ran.some((x) => /INSERT INTO dbo.appendo_numbered_changes/.test(x))).toBe(true);
  });
});
describe('appendo-server.sh: db steps load persistent/secrets.env', () => {
  it('loads secrets.env in do_db and db-tasks, skipping legacy keys', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const text = fsMod.readFileSync(pathMod.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8');
    expect(text).toMatch(/do_db\(\) \{\n[^\n]*\n  load_secrets_env/);
    expect(text).toContain('db-tasks) load_secrets_env; run_db_tasks');
    expect(text).toContain('MEMBERSV2');
  });
});
describe('appendo-server.sh: release packages without a registry', () => {
  it('keeps .lock-hash across slot mirrors and gives the db step the release own packages', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const text = fsMod.readFileSync(pathMod.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8');
    expect(text).toContain('node_modules .lock-hash .appendo-workers-disabled logs; do ex+=');
    expect(text).toContain('[[ -d "$1/app/node_modules" ]] && { echo "$1/app/node_modules"; return; }');
    expect(text).toContain('ln -sfn "${DEPLOY_ROOT}/slots/${c}/node_modules" "$1/app/node_modules"');
  });
});
describe('appendo-server.sh: every db runner call has the credential master key', () => {
  it('db_runner loads persistent/secrets.env (app-step check-min decrypts the password too)', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const text = fsMod.readFileSync(pathMod.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8');
    expect(text).toMatch(/db_runner\(\) \{[^\n]*\n  local rel="\$1"; shift\n  load_secrets_env\n/);
  });
});
describe('release: settings.json owner after the data source rename, fresh /api/ready identity', () => {
  it('app step gives persistent/settings.json back to the app user', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const text = fsMod.readFileSync(pathMod.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8');
    const i = text.indexOf('default-data-source.cjs');
    expect(text.indexOf('chown "${APP_USER}:${APP_USER}" "${DEPLOY_ROOT}/persistent/settings.json"', i)).toBeGreaterThan(i);
  });
  it('the archive writes release-info.json from this build, not the tracked copy', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const text = fsMod.readFileSync(pathMod.resolve(__dirname, '..', 'src', 'artifact.ts'), 'utf8');
    expect(text).toContain('releaseTag: `release/v${versions.productVersion}`');
    expect(text).not.toContain("copy(path.join(src.root, 'public', 'release-info.json')");
  });
});
describe('appendo-server.sh: incremental slot dir sync preserves SLOT_COPY across deploys', () => {
  it('excludes SLOT_COPY in copy_tree and uses incremental rsync --delete in copy_slot_dirs', async () => {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const text = fsMod.readFileSync(pathMod.resolve(__dirname, '..', 'server', 'appendo-server.sh'), 'utf8');
    expect(text).toContain('for p in ${PERSISTENT} ${SLOT_COPY} node_modules .lock-hash .appendo-workers-disabled logs; do ex+=');
    expect(text).toContain("rsync -a --delete --exclude '/tmp/' --exclude '/locks/'");
    expect(text).toContain('npm ci --omit=dev --prefer-offline --no-audit --no-fund');
  });
});
