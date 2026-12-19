// SQL Server address for the local CI checks.
//
// MSSQL_HOST is a host (`127.0.0.1`) or a named instance (`localhost\SQL2025`).
// A named instance listens on a dynamic port that the SQL Server Browser
// resolves, so no port is sent for it. For a plain host the port is
// MSSQL_PORT, default 1433.

const rawHost = () => (process.env.MSSQL_HOST || '127.0.0.1').trim();

const splitInstance = (host) => {
  const index = host.indexOf('\\');
  if (index <= 0) return { server: host, instanceName: undefined };
  return { server: host.slice(0, index), instanceName: host.slice(index + 1) || undefined };
};

/** Base `mssql` / tedious connection config: server, port or instanceName, TLS options. */
export const ciSqlServerConnection = () => {
  const { server, instanceName } = splitInstance(rawHost());
  const options = { encrypt: true, trustServerCertificate: true };
  if (instanceName) return { server, options: { ...options, instanceName } };
  return { server, port: Number(process.env.MSSQL_PORT || 1433), options };
};

/** Host token for a `sqlserver://` URL: `host\instance` or `host:port`. */
export const ciSqlServerUrlHost = () => {
  const host = rawHost();
  if (splitInstance(host).instanceName) return host;
  return `${host}:${Number(process.env.MSSQL_PORT || 1433)}`;
};
