import http from 'http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AiValidationError } from '../../../shared/api/contracts/ai/errors';
import { normalizeAiBudgetRules, type AiBudgetRule, type AiCostSummary, type AiMyUsage } from '../../../shared/api/contracts/ai/aiCost';
import type { AiCostService } from '../../services/ai/aiCost.service';

vi.mock('../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../middleware/auth.middleware')>()),
  requireAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }
    next();
  },
}));

/** #31 decision 28 — cost and budget routes: the dashboard and budgets for admins, my usage for everyone. */
describe('ai-cost.routes', () => {
  let server: http.Server;
  let baseUrl = '';
  let budgets: AiBudgetRule[] = [];
  const summaryQueries: unknown[] = [];
  const myUsageCalls: Array<{ userId: number; query: unknown }> = [];

  const emptyTotals = { calls: 0, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, costMicros: 0 };
  const service: AiCostService = {
    summary: async (query) => {
      summaryQueries.push(query);
      if (query.from === 'bad') throw new AiValidationError('from must be a date (YYYY-MM-DD).');
      return {
        from: '2026-12-01', to: '2026-12-19', currency: 'USD', totals: { ...emptyTotals, calls: 2, costMicros: 1500 },
        byUser: [], byRole: [], byModel: [], byKind: [], topRuns: [],
      } satisfies AiCostSummary;
    },
    myUsage: async (userId, query) => {
      myUsageCalls.push({ userId, query });
      return { from: '2026-12-01', to: '2026-12-19', currency: 'USD', totals: emptyTotals, byKind: [], budgets: [] } satisfies AiMyUsage;
    },
    listBudgets: () => budgets,
    replaceBudgets: async (_settingsPath, payload) => {
      budgets = normalizeAiBudgetRules((payload as { rules?: unknown }).rules);
      return budgets;
    },
  };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const userId = Number(req.header('x-test-user') ?? 0);
      const role = req.header('x-test-role') ?? 'STAFF';
      if (userId > 0) req.auth = { userId, email: `u${userId}@example.test`, role, roles: [role] };
      next();
    });
    const { mountAiCostRoutes } = await import('../ai-cost.routes');
    mountAiCostRoutes(app, { settingsPath: 'unused', service: () => service });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  const call = (method: string, path: string, user: number, role = 'STAFF', body?: unknown) => fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': String(user), 'x-test-role': role } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  it('needs a signed-in user', async () => {
    expect((await call('GET', '/api/ai/cost', 0)).status).toBe(401);
    expect((await call('GET', '/api/ai/my-usage', 0)).status).toBe(401);
    expect((await call('GET', '/api/ai/budgets', 0)).status).toBe(401);
  });

  it('the dashboard and budgets are for admins only', async () => {
    expect((await call('GET', '/api/ai/cost', 5)).status).toBe(403);
    expect((await call('GET', '/api/ai/budgets', 5)).status).toBe(403);
    expect((await call('PUT', '/api/ai/budgets', 5, 'STAFF', { rules: [] })).status).toBe(403);
  });

  it('an admin reads the cost summary for a date range; a bad range is 400', async () => {
    const response = await call('GET', '/api/ai/cost?from=2026-12-01&to=2026-12-19', 1, 'ADMIN');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, summary: { currency: 'USD', totals: { calls: 2, costMicros: 1500 } } });
    expect(summaryQueries.at(-1)).toEqual({ from: '2026-12-01', to: '2026-12-19' });

    const bad = await call('GET', '/api/ai/cost?from=bad', 1, 'ADMIN');
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ success: false, error: expect.stringContaining('YYYY-MM-DD') });
  });

  it('an admin replaces and lists budgets; invalid rules are 400', async () => {
    const saved = await call('PUT', '/api/ai/budgets', 1, 'ADMIN', {
      rules: [{ id: 'editors', scope: 'role', target: 'editor', period: 'week', limitMicros: 5_000_000 }],
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      success: true,
      rules: [{ id: 'editors', scope: 'role', target: 'EDITOR', period: 'week', limitMicros: 5_000_000 }],
    });
    expect(await (await call('GET', '/api/ai/budgets', 1, 'ADMIN')).json()).toMatchObject({ rules: [{ id: 'editors' }] });

    const invalid = await call('PUT', '/api/ai/budgets', 1, 'ADMIN', { rules: [{ id: 'x', scope: 'user', target: 'bob', period: 'day', limitMicros: 1 }] });
    expect(invalid.status).toBe(400);
  });

  it('every signed-in user reads their own usage only', async () => {
    const response = await call('GET', '/api/ai/my-usage?from=2026-12-01', 42);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, usage: { currency: 'USD' } });
    expect(myUsageCalls.at(-1)).toEqual({ userId: 42, query: { from: '2026-12-01', to: undefined } });
  });
});
