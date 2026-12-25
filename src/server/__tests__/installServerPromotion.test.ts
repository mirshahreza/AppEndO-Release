import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  initializeFullServerRuntime: vi.fn(),
  pingControlPlaneSequelize: vi.fn(),
}));

vi.mock('../bootstrapFullRuntime', () => ({
  initializeFullServerRuntime: mocks.initializeFullServerRuntime,
  mountFullServerRoutes: vi.fn(async () => undefined),
  startFullServerBackgroundWorkers: vi.fn(),
  warmFullServerRouteCaches: vi.fn(async () => undefined),
}));
vi.mock('../db/controlPlaneSequelize', () => ({
  pingControlPlaneSequelize: mocks.pingControlPlaneSequelize,
}));
vi.mock('../db/cacheSettingsStore', () => ({
  getCacheSettingsFromFile: () => ({ driver: 'memory' }),
}));

const SETTINGS_PATH = 'settings.test.json';

const promoteAndReadReady = async (cpPool: unknown) => {
  mocks.initializeFullServerRuntime.mockResolvedValue({
    settingsPath: SETTINGS_PATH,
    cpPool,
    capabilities: ['service'],
    nodeName: 'node-under-test',
  });
  const promotion = await import('../installServerPromotion');
  let promoted = false;
  promotion.registerInstallServerPromotion({
    settingsPath: SETTINGS_PATH,
    app: {} as never,
    apiRouter: {} as never,
    isPromoted: () => promoted,
    setPromoted: () => { promoted = true; },
  });
  const { ready } = promotion.createInstallPromotionHealthHandlers(() => promoted);
  const call = async () => {
    const answer = { status: 200, body: {} as Record<string, unknown> };
    const res = {
      status: (code: number) => { answer.status = code; return res; },
      json: (body: Record<string, unknown>) => { answer.body = body; return res; },
    };
    await ready({} as Request, res as unknown as Response);
    return answer;
  };
  const before = await call();
  await promotion.promoteInstallPendingServer(SETTINGS_PATH);
  return { before, after: await call() };
};

describe('readiness after the install wizard, without a restart', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.pingControlPlaneSequelize.mockReset();
  });

  it('is ready on a database without a PostgreSQL pool (SQL Server, SQLite, MySQL)', async () => {
    mocks.pingControlPlaneSequelize.mockResolvedValue(true);
    const { before, after } = await promoteAndReadReady(undefined);
    expect(before).toMatchObject({ status: 503, body: { mode: 'install-pending' } });
    expect(after).toMatchObject({ status: 200, body: { status: 'ready', nodeName: 'node-under-test' } });
  });

  it('stays not ready when that database does not answer', async () => {
    mocks.pingControlPlaneSequelize.mockResolvedValue(false);
    const { after } = await promoteAndReadReady(undefined);
    expect(after).toMatchObject({ status: 503, body: { status: 'not_ready' } });
  });

  it('checks the pool on PostgreSQL', async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const { after } = await promoteAndReadReady({ query });
    expect(after.status).toBe(200);
    expect(query).toHaveBeenCalledWith('SELECT 1');
    expect(mocks.pingControlPlaneSequelize).not.toHaveBeenCalled();
  });
});
