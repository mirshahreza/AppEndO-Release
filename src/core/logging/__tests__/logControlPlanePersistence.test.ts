import { afterEach, describe, expect, it, vi } from 'vitest';
import { LogLevel, type LogRecord } from '../Logger';
import { initLogPersistence, shutdownLogPersistence, getLogDbBatcher } from '../logPersistenceRuntime';

const dialect = { current: 'postgres' };
const appLogBulkCreate = vi.fn(async () => []);
const authAuditBulkCreate = vi.fn(async () => []);
const query = vi.fn(async () => [undefined, 1]);

vi.mock('../../../server/db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => ({ getDialect: () => dialect.current, query }),
}));

vi.mock('../../../server/domain/retention/archiveSequelizeModels', () => ({
  getHotAppLogModel: () => ({ bulkCreate: appLogBulkCreate }),
  getHotAuthAuditModel: () => ({ bulkCreate: authAuditBulkCreate }),
}));

const buildEntry = (message: string): LogRecord => ({
  timestamp: '2026-07-05T19:00:00.000Z',
  actor: 'SYSTEM',
  callSuccess: null,
  failureReason: null,
  durationMs: null,
  level: LogLevel.INFO,
  context: 'Test',
  message,
});

const startBatcher = () => {
  initLogPersistence({ kind: 'controlPlane' }, {
    batchSize: 1,
    flushIntervalMs: 60_000,
    maxQueueSize: 100,
    minLevel: LogLevel.INFO,
  });
  const batcher = getLogDbBatcher();
  expect(batcher).not.toBeNull();
  return batcher!;
};

describe('logControlPlanePersistence', () => {
  afterEach(async () => {
    await shutdownLogPersistence();
    vi.clearAllMocks();
    dialect.current = 'postgres';
  });

  it('persists app logs through the Sequelize model when the dialect is not SQL Server', async () => {
    const batcher = startBatcher();
    batcher.enqueue(buildEntry('postgres smoke'));
    await batcher.flush();

    expect(appLogBulkCreate).toHaveBeenCalledTimes(1);
    expect(appLogBulkCreate).toHaveBeenCalledWith([
      expect.objectContaining({
        actor: 'SYSTEM',
        level: 'INFO',
        context: 'Test',
        message: 'postgres smoke',
      }),
    ]);
    expect(query).not.toHaveBeenCalled();
  });

  it('persists app logs in one OPENJSON insert on SQL Server', async () => {
    dialect.current = 'mssql';
    const batcher = startBatcher();
    batcher.enqueue(buildEntry('sqlserver smoke'));
    await batcher.flush();

    expect(appLogBulkCreate).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, options] = query.mock.calls[0] as unknown as [string, { replacements: { payload: string } }];
    expect(sql).toContain('OPENJSON(:payload)');
    expect(JSON.parse(options.replacements.payload)).toEqual([
      expect.objectContaining({ level: 'INFO', context: 'Test', message: 'sqlserver smoke' }),
    ]);
  });
});
