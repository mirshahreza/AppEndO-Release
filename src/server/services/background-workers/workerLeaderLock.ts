import { Client as PgClient } from 'pg';
import sql from 'mssql';

import type { ControlPlaneDatabaseSettings, ControlPlaneDbProvider } from '../../db/controlPlaneDatabase';
import { buildMssqlConfigFromControlPlaneUrl } from '../../db/mssqlControlPlaneConfig';

/** Session-level resource name for SQL Server sp_getapplock. */
export const WORKER_LEADER_LOCK_RESOURCE = 'appendo-background-workers';

/**
 * Stable Postgres advisory-lock key pair (class, id). Chosen so two slot processes
 * that share a control-plane database contend for the same lock.
 */
export const WORKER_LEADER_PG_LOCK_KEYS = {
  classId: 0x4150_454e, // 'APEN'
  objectId: 0x574b_5253, // 'WKRS'
} as const;

export const WORKER_LEADER_MYSQL_LOCK_NAME = 'appendo-background-workers';

const KEEPALIVE_MS = 20_000;

export type HeldWorkerLeaderLock = {
  provider: ControlPlaneDbProvider;
  release: () => Promise<void>;
  /** Fired once if the held session/connection is lost and the lock can no longer be trusted. */
  onLost: (handler: () => void) => void;
};

export const interpretSqlServerAppLockResult = (value: unknown): boolean => {
  const n = Number(value);
  return n === 0 || n === 1;
};

export const interpretPgTryAdvisoryLock = (value: unknown): boolean => (
  value === true || value === 1 || value === '1' || value === 't' || value === 'true'
);

export const interpretMysqlGetLock = (value: unknown): boolean => (
  value === 1 || value === '1' || value === true
);

const asRowValue = (rows: unknown, key: string): unknown => {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const row = rows[0] as Record<string, unknown>;
  return row[key] ?? row[key.toLowerCase()] ?? Object.values(row)[0];
};

export type WorkerLeaderLockConnectors = {
  acquireSqlServer?: (settings: ControlPlaneDatabaseSettings) => Promise<HeldWorkerLeaderLock | null>;
  acquirePostgres?: (settings: ControlPlaneDatabaseSettings) => Promise<HeldWorkerLeaderLock | null>;
  acquireMysql?: (settings: ControlPlaneDatabaseSettings) => Promise<HeldWorkerLeaderLock | null>;
};

const attachKeepalive = (
  ping: () => Promise<void>,
  notifyLost: () => void,
): { stop: () => void } => {
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped) return;
    void ping().catch(() => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      notifyLost();
    });
  }, KEEPALIVE_MS);
  timer.unref?.();
  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
};

const acquireSqlServerLock = async (
  settings: ControlPlaneDatabaseSettings,
): Promise<HeldWorkerLeaderLock | null> => {
  const pool = new sql.ConnectionPool({
    ...buildMssqlConfigFromControlPlaneUrl(settings.url),
    pool: {
      max: 1,
      min: 1,
      // tarn rejects 0; min:1 keeps the lock session anyway
      idleTimeoutMillis: 30_000,
    },
  });
  await pool.connect();
  try {
    const result = await pool.request().query(`
      DECLARE @r int;
      EXEC @r = sp_getapplock
        @Resource = N'${WORKER_LEADER_LOCK_RESOURCE}',
        @LockMode = N'Exclusive',
        @LockOwner = N'Session',
        @LockTimeout = 0;
      SELECT @r AS lockResult;
    `);
    const got = interpretSqlServerAppLockResult(asRowValue(result.recordset, 'lockResult'));
    if (!got) {
      await pool.close();
      return null;
    }
  } catch (error) {
    await pool.close().catch(() => undefined);
    throw error;
  }

  let lostHandler: (() => void) | null = null;
  let released = false;
  const notifyLost = (): void => {
    if (released) return;
    released = true;
    lostHandler?.();
    void pool.close().catch(() => undefined);
  };
  pool.on('error', notifyLost);
  const keepalive = attachKeepalive(async () => {
    await pool.request().query('SELECT 1 AS ok');
  }, notifyLost);

  return {
    provider: 'sqlserver',
    onLost: (handler) => {
      lostHandler = handler;
    },
    release: async () => {
      if (released) return;
      released = true;
      keepalive.stop();
      try {
        await pool.request().query(`
          DECLARE @r int;
          EXEC @r = sp_releaseapplock
            @Resource = N'${WORKER_LEADER_LOCK_RESOURCE}',
            @LockOwner = N'Session';
        `);
      } catch {
        // Closing the session still drops a session-level app lock.
      }
      await pool.close().catch(() => undefined);
    },
  };
};

const acquirePostgresLock = async (
  settings: ControlPlaneDatabaseSettings,
): Promise<HeldWorkerLeaderLock | null> => {
  const client = new PgClient({ connectionString: settings.url });
  await client.connect();
  try {
    const result = await client.query<{ got: unknown }>(
      'SELECT pg_try_advisory_lock($1, $2) AS got',
      [WORKER_LEADER_PG_LOCK_KEYS.classId, WORKER_LEADER_PG_LOCK_KEYS.objectId],
    );
    if (!interpretPgTryAdvisoryLock(result.rows[0]?.got)) {
      await client.end();
      return null;
    }
  } catch (error) {
    await client.end().catch(() => undefined);
    throw error;
  }

  let lostHandler: (() => void) | null = null;
  let released = false;
  const notifyLost = (): void => {
    if (released) return;
    released = true;
    lostHandler?.();
    void client.end().catch(() => undefined);
  };
  client.on('error', notifyLost);
  const keepalive = attachKeepalive(async () => {
    await client.query('SELECT 1');
  }, notifyLost);

  return {
    provider: 'postgresql',
    onLost: (handler) => {
      lostHandler = handler;
    },
    release: async () => {
      if (released) return;
      released = true;
      keepalive.stop();
      try {
        await client.query('SELECT pg_advisory_unlock($1, $2)', [
          WORKER_LEADER_PG_LOCK_KEYS.classId,
          WORKER_LEADER_PG_LOCK_KEYS.objectId,
        ]);
      } catch {
        // Ending the session still drops the advisory lock.
      }
      await client.end().catch(() => undefined);
    },
  };
};

const acquireMysqlLock = async (
  settings: ControlPlaneDatabaseSettings,
): Promise<HeldWorkerLeaderLock | null> => {
  const mysql = await import('mysql2/promise');
  const parsed = new URL(settings.url);
  const connection = await mysql.createConnection({
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
  });
  try {
    const [rows] = await connection.query(
      'SELECT GET_LOCK(?, 0) AS got',
      [WORKER_LEADER_MYSQL_LOCK_NAME],
    );
    if (!interpretMysqlGetLock(asRowValue(rows, 'got'))) {
      await connection.end();
      return null;
    }
  } catch (error) {
    await connection.end().catch(() => undefined);
    throw error;
  }

  let lostHandler: (() => void) | null = null;
  let released = false;
  const notifyLost = (): void => {
    if (released) return;
    released = true;
    lostHandler?.();
    void connection.end().catch(() => undefined);
  };
  connection.on('error', notifyLost);
  const keepalive = attachKeepalive(async () => {
    await connection.query('SELECT 1');
  }, notifyLost);

  return {
    provider: 'mysql',
    onLost: (handler) => {
      lostHandler = handler;
    },
    release: async () => {
      if (released) return;
      released = true;
      keepalive.stop();
      try {
        await connection.query('SELECT RELEASE_LOCK(?)', [WORKER_LEADER_MYSQL_LOCK_NAME]);
      } catch {
        // Ending the session still drops GET_LOCK.
      }
      await connection.end().catch(() => undefined);
    },
  };
};

/**
 * Try to become the only process that runs cluster-wide background workers.
 * Uses a session-level lock so a crash releases it automatically.
 * SQLite has no session advisory lock; the caller must treat a null as "do not run workers"
 * only when a connector was tried and lost. For sqlite this returns a no-op held lock
 * (local-dev single process). Two-slot production runs on SQL Server.
 */
export const tryAcquireWorkerLeaderLock = async (
  settings: ControlPlaneDatabaseSettings,
  connectors: WorkerLeaderLockConnectors = {},
): Promise<HeldWorkerLeaderLock | null> => {
  if (settings.provider === 'sqlserver') {
    const acquire = connectors.acquireSqlServer ?? acquireSqlServerLock;
    return acquire(settings);
  }
  if (settings.provider === 'postgresql') {
    const acquire = connectors.acquirePostgres ?? acquirePostgresLock;
    return acquire(settings);
  }
  if (settings.provider === 'mysql') {
    const acquire = connectors.acquireMysql ?? acquireMysqlLock;
    return acquire(settings);
  }

  // sqlite — no session-level advisory lock. A held no-op lock keeps single-process
  // local dev working. Two processes on one sqlite file can still overlap; two-slot
  // production does not use sqlite as the control plane.
  return {
    provider: 'sqlite',
    onLost: () => undefined,
    release: async () => undefined,
  };
};
