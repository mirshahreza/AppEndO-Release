import { afterAll, describe, expect, it } from 'vitest';
import { executeServerFunction } from '../../sandbox';
import { ISOLATE_BUSY_ERROR_NAME, resetIsolatePoolForTests, runInIsolate } from '../isolatePool';

const createFakeReq = () => ({ body: {}, query: {}, params: {}, method: 'POST', headers: {} });

const createFakeRes = () => {
  const state = { statusCode: 200, body: undefined as unknown };
  const res = {
    headersSent: false,
    status: (statusCode: number) => {
      state.statusCode = statusCode;
      return res;
    },
    json: (payload: unknown) => {
      state.body = payload;
      res.headersSent = true;
      return payload;
    },
    send: (payload: unknown) => {
      state.body = payload;
      res.headersSent = true;
      return payload;
    },
  };
  return { res, state };
};

const run = async (code: string, options: Record<string, unknown> = {}) => {
  const { res, state } = createFakeRes();
  await executeServerFunction(code, createFakeReq(), res, { language: 'js', timeoutMs: 3000, ...options });
  return state;
};

const probe = (expression: string) => `
let outcome;
try {
  const value = ${expression};
  outcome = { threw: false, type: typeof value, value: typeof value === 'object' ? null : String(value) };
} catch (error) {
  outcome = { threw: true, message: String(error && error.message) };
}
res.json(outcome);
`;

describe('Server Function isolate: no escape to Node', () => {
  afterAll(async () => {
    await resetIsolatePoolForTests();
  });

  it('has no process, global Node objects, fetch or timers', async () => {
    const state = await run(`res.json({
      process: typeof process,
      global: typeof global,
      Buffer: typeof Buffer,
      fetch: typeof fetch,
      setTimeout: typeof setTimeout,
      setImmediate: typeof setImmediate,
      module: typeof module,
      exports: typeof exports,
      __dirname: typeof __dirname,
    });`);
    expect(state.body).toEqual({
      process: 'undefined',
      global: 'undefined',
      Buffer: 'undefined',
      fetch: 'undefined',
      setTimeout: 'undefined',
      setImmediate: 'undefined',
      module: 'undefined',
      exports: 'undefined',
      __dirname: 'undefined',
    });
  });

  it('constructor-chain escapes only reach the isolate global, never Node', async () => {
    for (const expression of [
      "globalThis.constructor.constructor('return process')()",
      "res.json.constructor('return process')()",
      "console.log.constructor('return process')()",
      "db.query.constructor('return this')().process",
      "util.regexMatch.constructor('return this')().process",
      "require.constructor('return this')().process",
      "Function('return this')().process",
      "(function () { return this; })().process",
    ]) {
      const state = await run(probe(expression));
      const body = state.body as { threw: boolean; type?: string; message?: string };
      if (body.threw) {
        expect(body.message).toMatch(/'?process'? is not defined/);
      } else {
        expect(body.type).toBe('undefined');
      }
    }
  });

  it('an async function built from the isolate constructor still has no process', async () => {
    const state = await run(`
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      AsyncFunction('return typeof process')().then((value) => res.json({ value }));
    `);
    expect(state.body).toEqual({ value: 'undefined' });
  });

  it('require() refuses Node built-ins', async () => {
    for (const name of ['fs', 'node:fs', 'child_process', 'worker_threads', 'vm', 'http', 'module']) {
      const state = await run(probe(`require(${JSON.stringify(name)})`));
      expect(state.body).toMatchObject({ threw: true });
      expect((state.body as { message: string }).message).toMatch(/Node\.js built-in|Cannot find module/);
    }
  });

  it('require() refuses absolute paths and paths that leave the libraries folder', async () => {
    for (const name of ['/etc/passwd', 'C:/Windows/win.ini', '../../package.json', '../../../src/server/bootstrap']) {
      const state = await run(probe(`require(${JSON.stringify(name)})`));
      expect(state.body).toMatchObject({ threw: true });
    }
  });

  it('dynamic import() does not load modules', async () => {
    const state = await run(`
      import('fs').then(
        () => res.json({ loaded: true }),
        (error) => res.json({ loaded: false, message: String(error && error.message) }),
      );
    `);
    expect(state.body).toMatchObject({ loaded: false });
  });

  it('one run cannot see globals set by another', async () => {
    const first = await run(`globalThis.leaked = 'secret'; Object.prototype.polluted = 'yes'; res.json({ ok: true });`);
    expect(first.body).toEqual({ ok: true });
    const second = await run(`res.json({ leaked: typeof globalThis.leaked, polluted: typeof ({}).polluted });`);
    expect(second.body).toEqual({ leaked: 'undefined', polluted: 'undefined' });
  });

  it('stops an infinite loop at the timeout and the worker stays usable', async () => {
    const looped = await run('while (true) {}', { timeoutMs: 200 });
    expect(looped.statusCode).toBe(500);
    expect(looped.body).toEqual({ error: 'Server function timed out after 200ms.' });
    const next = await run('res.json({ alive: true });');
    expect(next.body).toEqual({ alive: true });
  }, 20000);

  it('counts time spent after an await toward the timeout', async () => {
    const state = await run(`
      async function handler() {
        await db.query('SELECT 1', []);
        while (true) {}
      }
    `, { timeoutMs: 200 });
    expect(state.statusCode).toBe(500);
    expect(state.body).toEqual({ error: 'Server function timed out after 200ms.' });
  }, 20000);

  it('stops a memory blow-up with a clear error and keeps serving', async () => {
    const state = await run(`
      const blocks = [];
      while (true) blocks.push(new Array(1024 * 1024).fill(1));
    `, { memoryLimit: 64, timeoutMs: 10000 });
    expect(state.statusCode).toBe(500);
    expect(state.body).toEqual({ error: 'Memory limit exceeded (64MB).' });
    const next = await run('res.json({ alive: true });');
    expect(next.body).toEqual({ alive: true });
  }, 30000);

  it('stops runaway recursion with a stack error', async () => {
    const state = await run('const dive = (n) => dive(n + 1) + 1; dive(0);');
    expect(state.statusCode).toBe(500);
    expect((state.body as { error: string }).error).toMatch(/stack/i);
  }, 20000);

  it('reports thrown errors with their message', async () => {
    const state = await run("throw new TypeError('bad input');");
    expect(state.statusCode).toBe(500);
    expect(state.body).toEqual({ error: 'bad input' });
  });

  it('fails clearly when the code awaits something that can never settle', async () => {
    const state = await run('async function handler() { await new Promise(() => {}); }');
    expect(state.statusCode).toBe(500);
    expect((state.body as { error: string }).error).toMatch(/never finished/);
  });
});

describe('isolate limits (#327 R6, R7)', () => {
  afterAll(async () => {
    await resetIsolatePoolForTests();
  });

  const start = (code: string, options: { totalMs?: number; ping?: () => Promise<unknown> } = {}) => runInIsolate({
    label: 'Test run',
    prelude: 'globalThis.ping = globalThis.__isolate.call.bind(null, "ping"); globalThis.check = (schema, value) => globalThis.__isolate.sync("validateSchema", [schema, value]); globalThis.__isolateOutput = () => __isolate.encode(globalThis.out);',
    code: `(async () => { ${code} })()`,
    filename: 'test.js',
    data: null,
    timeoutMs: 300,
    memoryLimitMb: 32,
    hostCallTimeouts: { ping: { ms: 5000, message: 'ping timed out', totalMs: options.totalMs ?? 300 } },
  }, { ping: options.ping ?? (() => new Promise((resolve) => { setTimeout(resolve, 20); })) });

  it('stops a run that keeps waiting for quick host calls, and the pool stays usable', async () => {
    const started = Date.now();
    expect(await start('while (true) await ping();')).toMatchObject({ ok: false, errorName: 'TimeoutError', error: expect.stringMatching(/took longer than 3 seconds/) });
    expect(Date.now() - started).toBeLessThan(6000);
    expect(await start('out = 1;')).toMatchObject({ ok: true, output: 1 });
  }, 20000);

  it('lets a run wait for a slow host call within its allowance', async () => {
    const slow = () => new Promise((resolve) => { setTimeout(() => resolve('late'), 3000); });
    expect(await start('out = await ping();', { totalMs: 5000, ping: slow })).toMatchObject({ ok: true, output: 'late' });
  }, 20000);

  it('limits the number of host calls of a run', async () => {
    const result = await start('for (let i = 0; i < 10001; i += 1) ping();', { totalMs: 5000, ping: async () => null });
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/more than 10000 calls|timed out/) });
  }, 20000);

  it('refuses new runs when the queue is full', async () => {
    const runs = Array.from({ length: 260 }, () => start('out = 1;'));
    const results = await Promise.all(runs);
    const refused = results.filter((result) => !result.ok);
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.length).toBeLessThanOrEqual(60);
    expect(refused.every((result) => !result.ok && result.errorName === ISOLATE_BUSY_ERROR_NAME)).toBe(true);
  }, 30000);

  it('answers 503 for a server function when the queue is full', async () => {
    const states = await Promise.all(Array.from({ length: 260 }, () => run('res.json({ ok: true });')));
    expect(new Set(states.map((state) => state.statusCode))).toEqual(new Set([200, 503]));
  }, 30000);

  it('runs schema patterns in linear time and keeps schemas apart', async () => {
    const started = Date.now();
    const result = await start(`out = [
      check({ type: 'string', pattern: '^(a+)+$' }, 'a'.repeat(40) + '!').valid,
      check({ type: 'string', pattern: '^(a+)+$' }, 'aaa').valid,
      check({ $id: 'https://example.test/x', type: 'string' }, 'x').valid,
      check({ $id: 'https://example.test/x', type: 'number' }, 'x').valid,
      check({ type: 'array', uniqueItems: true }, [{ a: 1, b: 2 }, { b: 2, a: 1 }]).valid,
      check({ type: 'array', uniqueItems: true }, Array.from({ length: 5000 }, (_, id) => ({ id }))).valid,
      check({ type: 'string', pattern: '^(?=a)' }, 'a').errors[0].slice(0, 14),
    ];`);
    expect(result).toMatchObject({ ok: true, output: [false, true, true, false, false, true, 'SCHEMA_INVALID'] });
    expect(Date.now() - started).toBeLessThan(3000);
  }, 20000);
});
