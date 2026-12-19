import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runSandboxInWorkerPool, type SandboxWorkerRequest } from '../sandboxWorkerPool';
import { resetIsolatePoolForTests } from '../isolate/isolatePool';

const buildRequest = (compiledCode: string, overrides: Partial<SandboxWorkerRequest['sandboxEnvData']> = {}): SandboxWorkerRequest => ({
  compiledCode,
  timeoutMs: 3000,
  sandboxEnvData: {
    req: { body: { n: 2 }, query: { q: 'x' }, params: { id: '7' }, method: 'POST', headers: { 'x-a': '1' }, auth: { userId: 5, roles: ['ADMIN'] } },
    sessionContext: { serverContext: { tenant: 'acme' }, clientContext: { theme: 'dark', tenant: 'client-side' } },
    dbContext: { dataSourceId: 'ds_main' },
    ...overrides,
  },
});

let libsRoot = '';

const writeFile = (relativePath: string, content: string) => {
  const target = path.join(libsRoot, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
};

describe('Server Function isolate: host capabilities', () => {
  beforeAll(() => {
    libsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-isolate-libs-'));
    writeFile('node_modules/tiny-math/package.json', JSON.stringify({ name: 'tiny-math', main: 'lib/index.js' }));
    writeFile('node_modules/tiny-math/lib/index.js', "const { double } = require('./double'); const meta = require('../meta.json'); module.exports = { double, quadruple: (n) => double(double(n)), version: meta.version };");
    writeFile('node_modules/tiny-math/lib/double.js', 'exports.double = (n) => n * 2;');
    writeFile('node_modules/tiny-math/meta.json', JSON.stringify({ version: '1.2.3' }));
    writeFile('node_modules/@acme/fmt/package.json', JSON.stringify({ name: '@acme/fmt', exports: { '.': { require: './cjs/main.js', import: './esm/main.mjs' }, './upper': './cjs/upper.js' } }));
    writeFile('node_modules/@acme/fmt/cjs/main.js', "module.exports = (s) => '[' + s + ']';");
    writeFile('node_modules/@acme/fmt/cjs/upper.js', 'module.exports = (s) => String(s).toUpperCase();');
    writeFile('node_modules/uses-fs/index.js', "module.exports = require('fs').readFileSync;");
    fs.writeFileSync(`${libsRoot}-secret.js`, 'module.exports = "secret";');
    writeFile('node_modules/sneaky/index.js', `module.exports = require('../../../${path.basename(libsRoot)}-secret.js');`);
  });

  afterAll(async () => {
    await resetIsolatePoolForTests();
    fs.rmSync(libsRoot, { recursive: true, force: true });
    fs.rmSync(`${libsRoot}-secret.js`, { force: true });
  });

  it('passes req, auth and session context in as data', async () => {
    const result = await runSandboxInWorkerPool(buildRequest(`
      res.json({
        body: req.body, query: req.query, params: req.params, method: req.method, header: req.headers['x-a'],
        userId: req.auth.userId, roles: req.auth.roles,
        tenant: ctx.get('tenant'), theme: ctx.get('theme'), clientTenant: ctx.client.get('tenant'), serverTheme: ctx.server.get('theme') ?? null,
      });
    `), 64);
    expect(result.responseBody).toEqual({
      body: { n: 2 }, query: { q: 'x' }, params: { id: '7' }, method: 'POST', header: '1',
      userId: 5, roles: ['ADMIN'],
      tenant: 'acme', theme: 'dark', clientTenant: 'client-side', serverTheme: null,
    });
  });

  it('db.query() reaches the host with merged data-source context; Dates survive both ways', async () => {
    const dbQuery = vi.fn(async (_operation: unknown, params?: unknown[]) => ({
      data: [{ at: new Date('2026-01-02T03:04:05.000Z'), echoed: params?.[0] instanceof Date }],
      count: 1,
    }));
    const result = await runSandboxInWorkerPool(buildRequest(`
      async function handler() {
        const out = await db.query('SELECT * FROM t WHERE at > ?', [new Date('2025-12-31T00:00:00.000Z')], { database: 'reports' });
        const row = out.data[0];
        res.json({ isDate: row.at instanceof Date, year: row.at.getUTCFullYear(), echoed: row.echoed, count: out.count });
      }
    `), 64, dbQuery);
    expect(dbQuery).toHaveBeenCalledWith(
      'SELECT * FROM t WHERE at > ?',
      [new Date('2025-12-31T00:00:00.000Z')],
      { dataSourceId: 'ds_main', database: 'reports' },
    );
    expect(result.responseBody).toEqual({ isDate: true, year: 2026, echoed: true, count: 1 });
  });

  it('db.query() errors reject inside the isolate', async () => {
    const dbQuery = vi.fn(async () => {
      throw new Error('relation "t" does not exist');
    });
    const result = await runSandboxInWorkerPool(buildRequest(`
      async function handler() {
        try { await db.query('SELECT 1'); } catch (error) { res.status(400).json({ message: error.message }); }
      }
    `), 64, dbQuery);
    expect(result.responseStatusCode).toBe(400);
    expect(result.responseBody).toEqual({ message: 'relation "t" does not exist' });
  });

  it('workflow.start() and startAndWait() reach the host capability', async () => {
    const startWorkflow = vi.fn(async (name: string, _input: unknown, options: { await: boolean }) => (
      options.await ? { instance: { id: 42, name } } : undefined
    ));
    const result = await runSandboxInWorkerPool(buildRequest(`
      async function handler() {
        const fired = await workflow.start('notify', { level: 'info' });
        const waited = await workflow.startAndWait('approve', { id: 1 });
        res.json({ fired: fired === undefined, id: waited.instance.id });
      }
    `), 64, undefined, startWorkflow);
    expect(startWorkflow).toHaveBeenNthCalledWith(1, 'notify', { level: 'info' }, { await: false });
    expect(startWorkflow).toHaveBeenNthCalledWith(2, 'approve', { id: 1 }, { await: true });
    expect(result.responseBody).toEqual({ fired: true, id: 42 });
  });

  it('connectors.call() reaches the host capability with path, query and body', async () => {
    const callHttpConnector = vi.fn(async () => ({ status: 200, data: { ok: 1 } }));
    const result = await runSandboxInWorkerPool(buildRequest(`
      async function handler() {
        const reply = await connectors.call('Billing', 'getInvoice', { pathParams: { id: '9' }, query: { full: '1' }, body: { a: 1 } });
        res.json(reply);
      }
    `), 64, undefined, undefined, callHttpConnector);
    expect(callHttpConnector).toHaveBeenCalledWith('Billing', 'getInvoice', { pathParams: { id: '9' }, query: { full: '1' }, body: { a: 1 } });
    expect(result.responseBody).toEqual({ status: 200, data: { ok: 1 } });
  });

  it('require() loads developer libraries from libsRoot as CommonJS source', async () => {
    const result = await runSandboxInWorkerPool(buildRequest(`
      const math = require('tiny-math');
      const fmt = require('@acme/fmt');
      const upper = require('@acme/fmt/upper');
      res.json({ q: math.quadruple(3), version: math.version, fmt: fmt('a'), upper: upper('b'), same: require('tiny-math') === math });
    `, { libsRoot }), 64);
    expect(result.responseBody).toEqual({ q: 12, version: '1.2.3', fmt: '[a]', upper: 'B', same: true });
  });

  it('a library that needs a Node built-in fails with a clear error', async () => {
    const result = await runSandboxInWorkerPool(buildRequest(`
      try { require('uses-fs'); res.json({ loaded: true }); } catch (error) { res.json({ loaded: false, message: error.message }); }
    `, { libsRoot }), 64);
    expect(result.responseBody).toEqual({
      loaded: false,
      message: 'Module "fs" is a Node.js built-in and is not available in the Server Function sandbox.',
    });
  });

  it('a library cannot reach files outside libsRoot', async () => {
    await expect(runSandboxInWorkerPool(buildRequest("require('sneaky');", { libsRoot }), 64))
      .rejects.toThrow(/outside the developer libraries folder|Cannot find module/);
  });

  it('require() of a missing library fails with a clear error', async () => {
    await expect(runSandboxInWorkerPool(buildRequest("require('not-installed');", { libsRoot }), 64))
      .rejects.toThrow('Cannot find module "not-installed" in the developer libraries.');
  });

  it('console.log / console.error go to the host log with their prefixes', async () => {
    const writes: string[] = [];
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: unknown) => {
      writes.push(String(chunk));
      return true;
    }) as typeof process.stdout.write);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
      writes.push(String(chunk));
      return true;
    }) as typeof process.stderr.write);
    try {
      const result = await runSandboxInWorkerPool(buildRequest(`
        console.log('hello', { a: 1 }, 2);
        console.error('boom');
        res.json({ ok: true });
      `), 64);
      expect(result.responseBody).toEqual({ ok: true });
      await vi.waitFor(() => {
        expect(writes.join('')).toContain('[Server Function] hello {"a":1} 2');
        expect(writes.join('')).toContain('[Edge Error] boom');
      });
    } finally {
      stdoutSpy.mockRestore();
      stderrSpy.mockRestore();
    }
  });

  it('res.send() and status codes come back as captured', async () => {
    const result = await runSandboxInWorkerPool(buildRequest("res.status(202).send('queued');"), 64);
    expect(result).toEqual({ responseStatusCode: 202, responseCaptured: true, responseContentType: 'send', responseBody: 'queued' });
  });
});
