import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import type { PackageManifest } from '../../../../core/packages/PackageManifestValidator';
import type { ApiRegistryRecord } from '../../../domain/package-domain/types';
import { resetIsolatePoolForTests } from '../../../../core/api/isolate/isolatePool';
import { transpileSandboxSource } from '../sandboxTranspile';
import { buildPackageZipBuffer } from '../../../../core/packages/testkit/packageZipBuilder';

/**
 * Package API handlers, install hooks and package workflow actions on the isolate engine:
 * no escape to Node, no reach into another package, no state between runs, and every kept
 * capability still works.
 */

const hookCalls: Array<{ packageId: string; kind: string; input: unknown }> = [];

vi.mock('../packageInstallHookApi', () => ({
  createPackageInstallHookApi: (packageId: string, onLog: (line: string) => void) => ({
    baseInfo: {
      insertNode: async (input: unknown) => {
        hookCalls.push({ packageId, kind: 'insertNode', input });
        return { id: `node-${hookCalls.length}` };
      },
    },
    navigation: {
      addGroupWithItems: async (input: unknown) => {
        hookCalls.push({ packageId, kind: 'addGroupWithItems', input });
        return { groupCreated: true, itemsAdded: 2 };
      },
    },
    log: (...args: unknown[]) => onLog(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' ')),
  }),
}));

vi.mock('../../baseInfoOptionsCache', () => ({
  invalidateBaseInfoOptionsCache: () => undefined,
}));

let tmpDir = '';
let origCwd = '';

beforeAll(async () => {
  // Start esbuild's long-lived service from the real working directory, so it never holds a temp folder open.
  await transpileSandboxSource('export {};', 'warm-up.ts');
});

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'package-isolate-'));
  origCwd = process.cwd();
  process.chdir(tmpDir);
  fs.mkdirSync('packages-storage', { recursive: true });
  hookCalls.length = 0;
});

afterEach(() => {
  process.chdir(origCwd);
  fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

afterAll(async () => {
  await resetIsolatePoolForTests();
});

const writeRuntimeFile = (packageId: string, entry: string, source: string): string => {
  const target = path.join('packages-storage', 'runtimes', packageId, '1.0.0', entry);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, source, 'utf8');
  return path.resolve(target);
};

/** Escape probes shared by the three runtimes; each returns a JSON-safe report. */
const ESCAPE_PROBE = `
  const viaConstructor = (fn) => {
    try { return fn.constructor('return typeof process')(); } catch (error) { return 'threw'; }
  };
  // Built from a string so the entry is not transpiled (esbuild would turn import() into require()).
  let importOutcome = 'not tried';
  try {
    await Function('return imp' + 'ort("fs")')();
    importOutcome = 'loaded';
  } catch (error) {
    importOutcome = 'refused';
  }
  const report = {
    process: typeof process,
    Buffer: typeof Buffer,
    global: typeof global,
    setTimeout: typeof setTimeout,
    fetch: typeof fetch,
    globalThisChain: typeof globalThis.constructor.constructor('return this')().process,
    functionChain: viaConstructor(function () {}),
    asyncChain: await Object.getPrototypeOf(async function () {}).constructor('return typeof process')(),
    importOutcome,
  };
`;

const EXPECTED_ESCAPE_REPORT = {
  process: 'undefined',
  Buffer: 'undefined',
  global: 'undefined',
  setTimeout: 'undefined',
  fetch: 'undefined',
  globalThisChain: 'undefined',
  functionChain: 'undefined',
  asyncChain: 'undefined',
  importOutcome: 'refused',
};

// ---- Package API handlers ------------------------------------------------------------------------

type CapturedResponse = { statusCode: number; body: unknown; kind: 'json' | 'send' | null };

const runApi = async (
  packageId: string,
  source: string,
  options: { entry?: string; params?: Record<string, string>; req?: Record<string, unknown>; timeoutMs?: number; roles?: string[] } = {},
): Promise<{ result: { ok: boolean; error?: string; statusCode?: number }; response: CapturedResponse }> => {
  const entry = options.entry ?? 'edge/handler.js';
  writeRuntimeFile(packageId, entry, source);
  const { executePluginApiHandler } = await import('../packageApiRuntime.service');
  const response: CapturedResponse = { statusCode: 200, body: undefined, kind: null };
  const res = {
    headersSent: false,
    status: (code: number) => {
      response.statusCode = code;
      return res;
    },
    json: (body: unknown) => {
      response.body = body;
      response.kind = 'json';
      res.headersSent = true;
    },
    send: (body: unknown) => {
      response.body = body;
      response.kind = 'send';
      res.headersSent = true;
    },
  };
  const api: ApiRegistryRecord = {
    apiId: `${packageId}.handler`,
    conflictKey: `GET /packages/${packageId}`,
    method: 'GET',
    path: `/packages/${packageId}`,
    httpPath: `/api/packages/${packageId}`,
    entry,
    auth: 'public',
    timeoutMs: options.timeoutMs,
    registeredAt: new Date().toISOString(),
  };
  const result = await executePluginApiHandler(
    { packageId, version: '1.0.0', api, params: options.params ?? {} },
    { method: 'GET', query: {}, params: {}, body: {}, headers: {}, ...(options.req ?? {}) },
    res,
    { authRoles: options.roles },
  );
  return { result, response };
};

describe('package API handler on the isolate', () => {
  it('cannot reach Node through globals, constructor chains or import()', async () => {
    const { response } = await runApi('pkg-a', `module.exports = async function handler(req, res) {
      ${ESCAPE_PROBE}
      res.json(report);
    };`);
    expect(response.body).toEqual(EXPECTED_ESCAPE_REPORT);
  });

  it('require() refuses Node built-ins and absolute paths', async () => {
    const { response } = await runApi('pkg-a', `module.exports = async function handler(req, res) {
      const outcomes = {};
      for (const name of ['fs', 'node:fs', 'child_process', 'vm', 'worker_threads', '/etc/passwd', 'C:/Windows/win.ini']) {
        try { require(name); outcomes[name] = 'loaded'; } catch (error) { outcomes[name] = 'refused'; }
      }
      res.json(outcomes);
    };`);
    expect(Object.values(response.body as Record<string, string>)).toEqual(Array(7).fill('refused'));
  });

  it("package A cannot read package B's files", async () => {
    writeRuntimeFile('pkg-b', 'edge/secret.js', "module.exports = 'secret of pkg-b';");
    fs.mkdirSync(path.join('packages-storage', 'libs'), { recursive: true });
    const { response } = await runApi('pkg-a', `module.exports = async function handler(req, res) {
      const outcomes = [];
      for (const name of [
        '../runtimes/pkg-b/1.0.0/edge/secret.js',
        '../../packages-storage/runtimes/pkg-b/1.0.0/edge/secret.js',
        './../runtimes/pkg-b/1.0.0/edge/secret',
      ]) {
        try { outcomes.push(require(name)); } catch (error) { outcomes.push('refused: ' + error.message); }
      }
      res.json(outcomes);
    };`);
    const outcomes = response.body as string[];
    expect(outcomes).toHaveLength(3);
    for (const outcome of outcomes) {
      expect(outcome).toMatch(/^refused: /);
    }
  });

  it('keeps no state between runs', async () => {
    const first = await runApi('pkg-a', `module.exports = async function handler(req, res) {
      globalThis.leaked = 'secret';
      Object.prototype.polluted = 'yes';
      res.json({ ok: true });
    };`);
    expect(first.response.body).toEqual({ ok: true });
    const second = await runApi('pkg-b', `module.exports = async function handler(req, res) {
      res.json({ leaked: typeof globalThis.leaked, polluted: typeof ({}).polluted });
    };`);
    expect(second.response.body).toEqual({ leaked: 'undefined', polluted: 'undefined' });
  });

  it('gives the handler req (merged params, auth roles), res.status/send/headersSent and util', async () => {
    const { result, response } = await runApi('pkg-a', `module.exports = async function handler(req, res) {
      const before = res.headersSent();
      const match = util.regexMatch('(\\\\w+)@(\\\\w+)', 'ada@example');
      const schema = util.validateSchema({ type: 'object', required: ['a'] }, req.body);
      res.status(201).send({
        before,
        after: res.headersSent(),
        id: req.params.id,
        extra: req.params.extra,
        roles: req.auth.roles,
        method: req.method,
        q: req.query.q,
        matched: match.matched,
        schemaValid: schema.valid,
      });
    };`, { params: { id: '42' }, req: { params: { extra: 'x' }, query: { q: 'hi' }, body: { a: 1 } }, roles: ['admin'] });
    expect(result.ok).toBe(true);
    expect(response.statusCode).toBe(201);
    expect(response.kind).toBe('send');
    expect(response.body).toEqual({
      before: false,
      after: false,
      id: '42',
      extra: 'x',
      roles: ['admin'],
      method: 'GET',
      q: 'hi',
      matched: true,
      schemaValid: true,
    });
  });

  it('runs a TypeScript entry with a default export and require() of a developer library', async () => {
    const libDir = path.join('packages-storage', 'libs', 'node_modules', 'tiny-lib');
    fs.mkdirSync(libDir, { recursive: true });
    fs.writeFileSync(path.join(libDir, 'package.json'), JSON.stringify({ name: 'tiny-lib', main: 'index.js' }));
    fs.writeFileSync(path.join(libDir, 'index.js'), 'exports.shout = (value) => String(value).toUpperCase() + "!";');
    const { response } = await runApi('pkg-a', `import { shout } from 'tiny-lib';
export default async function handler(_req: unknown, res: { json: (body: unknown) => void }) {
  res.json({ shouted: shout('hello') });
}
`, { entry: 'edge/handler.ts' });
    expect(response.body).toEqual({ shouted: 'HELLO!' });
  });

  it('reports a thrown error, a missing response and a timeout as 500', async () => {
    const thrown = await runApi('pkg-a', `module.exports = async () => { throw new Error('boom'); };`);
    expect(thrown.result).toMatchObject({ ok: false, statusCode: 500, error: 'boom' });
    expect(thrown.response).toMatchObject({ statusCode: 500, body: { success: false, error: 'boom' } });

    const silent = await runApi('pkg-a', `module.exports = async () => {};`);
    expect(silent.result).toMatchObject({ ok: false, error: 'Package API handler finished without sending a response.' });

    const looped = await runApi('pkg-a', `module.exports = async () => { while (true) {} };`, { timeoutMs: 1000 });
    expect(looped.result).toMatchObject({ ok: false, error: 'Package API handler timed out after 1000ms.' });
  }, 20000);
});

// ---- Install hooks -------------------------------------------------------------------------------

const seedHookPackage = (packageId: string, source: string, timeoutMs?: number): PackageManifest => {
  const manifest: PackageManifest = {
    $schemaVersion: '1.0',
    id: packageId,
    name: packageId,
    version: '1.0.0',
    requiredAppVersion: '>=1.0.0',
    dependencies: [],
    capabilities: {
      apis: [],
      ui_components: [],
      db_objects: [],
      mcp_servers: [],
      edge_models: [],
      edge_apis: [],
      edge_model_studio_meta: [],
      install_hooks: [{ id: 'seed', entry: 'hooks/seed.js', timeoutMs }],
    },
    overridePolicy: { apis: 'deny', ui_components: 'deny', db_objects: 'deny', mcp_servers: 'deny' },
    integrity: { algorithm: 'sha256', artifactHash: crypto.randomBytes(32).toString('hex') },
  };
  const zip = new AdmZip();
  zip.addFile('package.json', Buffer.from(JSON.stringify(manifest)));
  zip.addFile('hooks/seed.js', Buffer.from(source, 'utf8'));
  registerArtifact(packageId, zip.toBuffer());
  return manifest;
};

const registerArtifact = (packageId: string, zipBuffer: Buffer): void => {
  const artifactRel = `artifacts/${packageId}/1.0.0.zip`;
  const artifactAbs = path.join('packages-storage', artifactRel);
  fs.mkdirSync(path.dirname(artifactAbs), { recursive: true });
  fs.writeFileSync(artifactAbs, zipBuffer);
  const indexPath = path.join('packages-storage', 'index.json');
  const index = fs.existsSync(indexPath)
    ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { packages: unknown[] }
    : { schema: 'package-index', schemaVersion: '1.0.0', updatedAt: new Date().toISOString(), packages: [] as unknown[] };
  index.packages.push({
    packageId,
    displayName: packageId,
    latestVersion: '1.0.0',
    versions: [{
      version: '1.0.0',
      artifactPath: artifactRel,
      manifestPath: `manifests/${packageId}/1.0.0.manifest.json`,
      artifactSha256: crypto.createHash('sha256').update(zipBuffer).digest('hex'),
      requiredAppVersion: '>=1.0.0',
      createdAt: new Date().toISOString(),
    }],
  });
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2));
};

const runHook = async (packageId: string, source: string, timeoutMs?: number) => {
  const manifest = seedHookPackage(packageId, source, timeoutMs);
  const { runPackageInstallHooks } = await import('../packageInstallHookRuntime.service');
  return runPackageInstallHooks(packageId, '1.0.0', manifest);
};

/** Install hooks report back only through api.log: the probe logs its report as JSON. */
const loggedReport = (result: Awaited<ReturnType<typeof runHook>>): unknown => {
  const logs = result.ok ? result.logs : result.details ?? [];
  const line = logs.find((entry) => entry.startsWith('[seed] REPORT '));
  return line ? JSON.parse(line.slice('[seed] REPORT '.length)) : undefined;
};

describe('package install hook on the isolate', () => {
  it('cannot reach Node through globals, constructor chains, require or import()', async () => {
    const result = await runHook('pkg-a', `module.exports = async function seed(api) {
      ${ESCAPE_PROBE}
      report.require = typeof require;
      report.logChain = (() => { try { return api.log.constructor('return typeof process')(); } catch { return 'threw'; } })();
      api.log('REPORT ' + JSON.stringify(report));
    };`);
    expect(result.ok).toBe(true);
    expect(loggedReport(result)).toEqual({ ...EXPECTED_ESCAPE_REPORT, require: 'undefined', logChain: 'undefined' });
  });

  it('keeps no state between runs', async () => {
    const first = await runHook('pkg-a', `module.exports = async (api) => { globalThis.leaked = 1; Object.prototype.polluted = 1; };`);
    expect(first.ok).toBe(true);
    const second = await runHook('pkg-b', `module.exports = async (api) => {
      api.log('REPORT ' + JSON.stringify({ leaked: typeof globalThis.leaked, polluted: typeof ({}).polluted }));
    };`);
    expect(loggedReport(second)).toEqual({ leaked: 'undefined', polluted: 'undefined' });
  });

  it('reaches baseInfo.insertNode and navigation.addGroupWithItems scoped to the installing package', async () => {
    const result = await runHook('pkg-a', `export default async function seed(api) {
      const node = await api.baseInfo.insertNode({ title: 'Shop', viewOrder: 2 });
      const nav = await api.navigation.addGroupWithItems({ group: { key: 'shop' }, items: [] });
      api.log('inserted', node.id, nav);
    }`);
    expect(result.ok).toBe(true);
    expect(hookCalls).toEqual([
      { packageId: 'pkg-a', kind: 'insertNode', input: { title: 'Shop', viewOrder: 2 } },
      { packageId: 'pkg-a', kind: 'addGroupWithItems', input: { group: { key: 'shop' }, items: [] } },
    ]);
    if (result.ok) {
      expect(result.logs).toEqual(['[seed] inserted node-1 {"groupCreated":true,"itemsAdded":2}']);
    }
  });

  it('keeps log lines written before a failure and reports the error', async () => {
    const result = await runHook('pkg-a', `module.exports = async (api) => {
      api.log('step 1');
      throw new Error('boom');
    };`);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Install hook "seed" failed: boom');
      expect(result.details).toEqual(['[seed] step 1']);
    }
  });

  it('runs the install hook the testkit package builder ships', async () => {
    const zipBuffer = buildPackageZipBuffer({
      packageId: 'testkit-hooks',
      name: 'Testkit Hooks',
      version: '1.0.0',
      installHooks: [{ id: 'seed-data', entry: 'hooks/seed-data.js' }],
    });
    registerArtifact('testkit-hooks', zipBuffer);
    const manifest = JSON.parse(new AdmZip(zipBuffer).getEntry('package.json')!.getData().toString('utf8')) as PackageManifest;
    const { runPackageInstallHooks } = await import('../packageInstallHookRuntime.service');
    const result = await runPackageInstallHooks('testkit-hooks', '1.0.0', manifest);
    expect(result).toEqual({
      ok: true,
      executed: ['seed-data'],
      logs: ['[seed-data] testkit install hook "seed-data" ran'],
    });
  });

  it('stops a runaway hook at its timeout', async () => {
    const result = await runHook('pkg-a', `module.exports = async () => { while (true) {} };`, 1000);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('Install hook "seed" failed: Package install hook timed out after 1000ms.');
    }
  }, 20000);
});

// ---- Package workflow actions --------------------------------------------------------------------

const runAction = async (packageId: string, source: string, input: unknown = {}, timeoutMs = 5000) => {
  const scriptPath = writeRuntimeFile(packageId, 'actions/run.js', source);
  const { createPackageWorkflowActionExecutor } = await import('../../../domain/workflow/actions/packageActionSandboxExecutor');
  const executor = createPackageWorkflowActionExecutor(packageId, scriptPath, timeoutMs);
  return executor.execute({} as never, { factor: 3 }, input as never);
};

describe('package workflow action on the isolate', () => {
  it('cannot reach Node through globals, constructor chains, require or import()', async () => {
    const result = await runAction('pkg-a', `module.exports = async function run(ctx) {
      ${ESCAPE_PROBE}
      report.require = typeof require;
      return report;
    };`);
    expect(result).toEqual({ status: 'SUCCEEDED', output: { ...EXPECTED_ESCAPE_REPORT, require: 'undefined' } });
  });

  it('keeps no state between runs', async () => {
    await runAction('pkg-a', `module.exports = async () => { globalThis.leaked = 1; Object.prototype.polluted = 1; return null; };`);
    const second = await runAction('pkg-b', `module.exports = async () => ({ leaked: typeof globalThis.leaked, polluted: typeof ({}).polluted });`);
    expect(second).toEqual({ status: 'SUCCEEDED', output: { leaked: 'undefined', polluted: 'undefined' } });
  });

  it('gets config and input and returns its output (undefined becomes null)', async () => {
    const doubled = await runAction('pkg-a', `export default async function run({ config, input }) {
      return { value: input.n * config.factor };
    }`, { n: 7 });
    expect(doubled).toEqual({ status: 'SUCCEEDED', output: { value: 21 } });
    const empty = await runAction('pkg-a', `module.exports = async () => undefined;`);
    expect(empty).toEqual({ status: 'SUCCEEDED', output: null });
  });

  it('maps a thrown error and a timeout to FAILED', async () => {
    const thrown = await runAction('pkg-a', `module.exports = async () => { throw new Error('kaboom'); };`);
    expect(thrown).toMatchObject({ status: 'FAILED', errorCode: 'WF_PACKAGE_ACTION_RUNTIME_ERROR', safeMessage: 'kaboom' });
    const looped = await runAction('pkg-a', `module.exports = async () => { while (true) {} };`, {}, 1000);
    expect(looped).toMatchObject({ status: 'FAILED', safeMessage: 'Package workflow action timed out after 1000ms.' });
  }, 20000);
});
