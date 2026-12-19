import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  applyBaseline: vi.fn(),
  ensureOwnedTables: vi.fn(),
  runtimePatches: vi.fn(),
  seed: vi.fn(),
  copyOnly: vi.fn(() => false),
}));

vi.mock('../controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => ({ authenticate: mocks.authenticate }),
}));

vi.mock('../controlPlaneDatabase', () => ({
  readControlPlaneDatabaseSettings: vi.fn(() => ({
    provider: 'sqlserver',
    url: 'sqlserver://localhost;database=AppEnd',
  })),
}));

vi.mock('../controlPlaneBaseline', () => ({
  applySqlServerBaselineToEmptyDatabase: mocks.applyBaseline,
}));

vi.mock('../controlPlaneOwnedTables', () => ({
  ensureControlPlaneOwnedTables: mocks.ensureOwnedTables,
}));

vi.mock('../controlPlaneRuntimePatches', () => ({
  ensureControlPlaneRuntimePatches: mocks.runtimePatches,
}));

vi.mock('../controlPlaneSeed', () => ({
  seedControlPlaneReferenceData: mocks.seed,
}));

vi.mock('../../../../scripts/deploy/bootstrapPlan', () => ({
  isDeployCopyOnlyMode: mocks.copyOnly,
}));

import { ensureControlPlaneInitialized, resetControlPlaneInitState } from '../controlPlaneInit';

describe('controlPlaneInit', () => {
  beforeEach(() => {
    resetControlPlaneInitState();
    calls.length = 0;
    mocks.copyOnly.mockReturnValue(false);
    mocks.authenticate.mockReset().mockImplementation(async () => calls.push('authenticate'));
    mocks.applyBaseline.mockReset().mockImplementation(async () => calls.push('baseline'));
    mocks.ensureOwnedTables.mockReset().mockImplementation(async () => calls.push('owned-tables'));
    mocks.runtimePatches.mockReset().mockImplementation(async () => calls.push('patches'));
    mocks.seed.mockReset().mockImplementation(async () => calls.push('seed'));
  });

  it('creates missing tables, then patches and seeds, when the schema is ensured (default)', async () => {
    await ensureControlPlaneInitialized('/tmp/settings.json', { seedSampleData: true });

    expect(calls).toEqual(['baseline', 'owned-tables', 'patches', 'seed']);
    expect(mocks.runtimePatches).toHaveBeenCalledWith(expect.objectContaining({ provider: 'sqlserver' }), { force: true });
    expect(mocks.seed).toHaveBeenCalledWith({ seedSampleData: true });
  });

  it('skips table creation when ensureSchema is false', async () => {
    await ensureControlPlaneInitialized('/tmp/settings.json', { ensureSchema: false });

    expect(calls).toEqual(['patches', 'seed']);
    expect(mocks.runtimePatches).toHaveBeenCalledWith(expect.anything(), { force: false });
  });

  it('reuses a finished init without ensureSchema, and runs again when the schema must be ensured', async () => {
    await ensureControlPlaneInitialized('/tmp/settings.json', { ensureSchema: false });
    await ensureControlPlaneInitialized('/tmp/settings.json', { ensureSchema: false });
    expect(mocks.seed).toHaveBeenCalledTimes(1);

    await ensureControlPlaneInitialized('/tmp/settings.json');
    expect(mocks.seed).toHaveBeenCalledTimes(2);
    expect(mocks.ensureOwnedTables).toHaveBeenCalledTimes(1);
  });

  it('only opens the connection in deploy copy-only mode', async () => {
    mocks.copyOnly.mockReturnValue(true);

    await ensureControlPlaneInitialized('/tmp/settings.json');

    expect(calls).toEqual(['authenticate']);
  });

  it('lets a failed init run again', async () => {
    mocks.seed.mockRejectedValueOnce(new Error('seed failed'));
    await expect(ensureControlPlaneInitialized('/tmp/settings.json', { ensureSchema: false })).rejects.toThrow('seed failed');

    await ensureControlPlaneInitialized('/tmp/settings.json', { ensureSchema: false });
    expect(mocks.seed).toHaveBeenCalledTimes(2);
  });
});
