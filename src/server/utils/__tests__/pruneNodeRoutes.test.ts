import express, { Router, type Express } from 'express';
import { describe, expect, it } from 'vitest';
import type { NodeCapability } from '../../../shared/nodeCapabilities';
import { pruneNodeRoutes } from '../pruneNodeRoutes';
import { collectSystemApiRoutes } from '../systemApiRoutes';

const buildApp = (): Express => {
  const app = express();
  const ok = (_req: unknown, res: { json: (body: unknown) => void }) => res.json({ ok: true });
  app.get('/api/health', ok);
  app.get('/plain', ok);
  app.get('/api/jobs', ok);
  const sql = Router();
  sql.get('/scripts', ok);
  app.use('/api/sql-console', sql);
  const packages = Router();
  packages.get('/', ok);
  packages.post('/builder/db-capture/seed', ok);
  packages.post('/:id/install', ok);
  app.use('/api/packages', packages);
  return app;
};

const left = async (capabilities: NodeCapability[]): Promise<string[]> => {
  const app = buildApp();
  pruneNodeRoutes(app, capabilities);
  return (await collectSystemApiRoutes(app)).map((route) => `${route.method} ${route.path}`).sort();
};

describe('pruneNodeRoutes', () => {
  it('removes nothing on a full node', () => {
    expect(pruneNodeRoutes(buildApp(), ['service', 'platform', 'worker'])).toBe(0);
  });

  it('removes the building routes on a production node, inside a shared router too', async () => {
    const routes = await left(['service', 'administration', 'worker']);
    expect(routes).toContain('POST /api/packages/:id/install');
    expect(routes).toContain('GET /api/jobs');
    expect(routes.some((route) => /sql-console|builder/.test(route))).toBe(false);
  });

  it('keeps probes and pages that are not an API everywhere', async () => {
    const app = buildApp();
    pruneNodeRoutes(app, ['service']);
    const stack = (app as unknown as { _router: { stack: Array<{ route?: { path: string } }> } })._router.stack;
    const paths = stack.flatMap((layer) => (layer.route ? [layer.route.path] : []));
    expect(paths).toEqual(['/api/health', '/plain']);
  });
});
