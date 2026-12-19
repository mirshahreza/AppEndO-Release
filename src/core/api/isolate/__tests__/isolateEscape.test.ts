import { afterAll, describe, expect, it } from 'vitest';
import { executeServerFunction } from '../../sandbox';
import { resetIsolatePoolForTests } from '../isolatePool';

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
