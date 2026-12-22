import type { config as MssqlConfig } from 'mssql';

import { parseSqlServerHost } from '../../shared/lib/sqlServerAddress';
import { parseSqlServerConnectionUrl } from './sqlServerControlPlaneUrl';
import { useWindowsIntegratedSqlForServer } from './localWindowsSqlIntegrated';
import { resolveControlPlaneMssqlTimeouts, resolveControlPlanePoolLimits } from './dbPoolConfig';
import { appendoConnectionName } from '../../shared/appendo/connectionName';

/** node-mssql config from a control-plane sqlserver:// URL. */
export const buildMssqlConfigFromControlPlaneUrl = (url: string): MssqlConfig => {
  const parsed = parseSqlServerConnectionUrl(url);
  const { server, instanceName, port: hostPort } = parseSqlServerHost(parsed.host);
  const explicitPort = parsed.port > 0 ? parsed.port : null;
  const effectivePort = explicitPort ?? hostPort;
  const hasExplicitPort = explicitPort !== null && !instanceName;

  const windowsIntegrated = useWindowsIntegratedSqlForServer(server, parsed.password);
  const pool = resolveControlPlanePoolLimits();
  const timeouts = resolveControlPlaneMssqlTimeouts();

  return {
    server,
    ...(hasExplicitPort ? { port: effectivePort ?? undefined } : {}),
    database: parsed.database,
    ...(windowsIntegrated
      ? {}
      : {
          user: parsed.username,
          password: parsed.password,
        }),
    // SQL Server instances with DelayedAutoStart can exceed the node-mssql default 15s on cold connect.
    connectionTimeout: timeouts.connectTimeout,
    requestTimeout: timeouts.requestTimeout,
    options: {
      appName: appendoConnectionName(),
      encrypt: parsed.encrypt,
      trustServerCertificate: parsed.trustServerCertificate,
      connectTimeout: timeouts.connectTimeout,
      requestTimeout: timeouts.requestTimeout,
      ...(windowsIntegrated ? { trustedConnection: true } : {}),
      ...(instanceName && !hasExplicitPort ? { instanceName } : {}),
    },
    pool: {
      max: pool.max,
      min: pool.min,
      idleTimeoutMillis: pool.idle,
      acquireTimeoutMillis: pool.acquire,
      // tarn's name for the idle check interval; it throws on any option it does not know
      reapIntervalMillis: pool.evict,
    },
  };
};
