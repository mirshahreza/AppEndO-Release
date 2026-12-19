import type { Pool } from 'pg';
import { isControlPlaneSequelizeOpen } from '../../server/db/controlPlaneSequelize';
import { createAuthAuditDbBatcher, createPgPoolAuthAuditDbBatcher, type AuthAuditDbBatcher } from './AuthAuditDbBatcher';
import { createLogDbBatcher, createPgPoolLogDbBatcher, type LogDbBatcher } from './LogDbBatcher';
import type { LogDbPersistenceSettings } from './logPersistenceConfig';
import { insertAppLogBatchControlPlane, insertAuthAuditBatchControlPlane } from './logControlPlanePersistence';

let logDbBatcher: LogDbBatcher | null = null;
let authAuditDbBatcher: AuthAuditDbBatcher | null = null;

type LogPersistenceBackend =
  | { kind: 'pg'; pool: Pool }
  | { kind: 'controlPlane' };

export const initLogPersistence = (
  backend: LogPersistenceBackend,
  settings?: LogDbPersistenceSettings,
): void => {
  if (backend.kind === 'pg') {
    logDbBatcher = createPgPoolLogDbBatcher(backend.pool, settings);
    authAuditDbBatcher = createPgPoolAuthAuditDbBatcher(backend.pool, settings);
    return;
  }

  logDbBatcher = createLogDbBatcher({
    persistence: settings,
    insertBatch: insertAppLogBatchControlPlane,
  });
  authAuditDbBatcher = createAuthAuditDbBatcher({
    batch: settings,
    insertBatch: insertAuthAuditBatchControlPlane,
  });
};

export const tryInitLogPersistence = (
  pool: Pool | undefined,
  settings?: LogDbPersistenceSettings,
): boolean => {
  if (pool) {
    initLogPersistence({ kind: 'pg', pool }, settings);
    return true;
  }
  if (isControlPlaneSequelizeOpen()) {
    initLogPersistence({ kind: 'controlPlane' }, settings);
    return true;
  }
  return false;
};

export const getLogDbBatcher = (): LogDbBatcher | null => logDbBatcher;

export const getAuthAuditDbBatcher = (): AuthAuditDbBatcher | null => authAuditDbBatcher;

export const flushLogPersistence = async (): Promise<void> => {
  await Promise.all([
    logDbBatcher?.flush(),
    authAuditDbBatcher?.flush(),
  ]);
};

export const shutdownLogPersistence = async (): Promise<void> => {
  await Promise.all([
    logDbBatcher?.shutdown(),
    authAuditDbBatcher?.shutdown(),
  ]);
  logDbBatcher = null;
  authAuditDbBatcher = null;
};
