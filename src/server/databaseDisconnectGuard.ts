import type { Options } from 'sequelize';

/**
 * A dropped database connection must not stop the server.
 *
 * mssql/tedious reject a connection attempt with a ConnectionError (code ESOCKET, ETIMEOUT, ...)
 * when the socket is reset. When nothing awaits that attempt (a pool refilling itself in the
 * background), Node treats it as an unhandled rejection and exits the process. The next request
 * opens a new connection anyway, so the server should log it and keep running.
 *
 * Only transient connection errors are kept alive. Any other unhandled rejection still ends the
 * process, as Node does by default.
 */

const TRANSIENT_CODES = new Set([
  'ESOCKET',
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNCLOSED',
  'ETIMEOUT',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTOPEN',
]);

const codeOf = (value: unknown): string | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const code = (value as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
};

export function isTransientDatabaseConnectionError(reason: unknown): boolean {
  const seen = new Set<unknown>();
  const pending: unknown[] = [reason];
  while (pending.length > 0 && seen.size < 8) {
    const current = pending.pop();
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    const code = codeOf(current);
    if (code && TRANSIENT_CODES.has(code)) return true;
    const record = current as {
      name?: unknown;
      originalError?: unknown;
      cause?: unknown;
      parent?: unknown;
      original?: unknown;
    };
    // Tedious names a dropped socket ConnectionError. Login failures carry ELOGIN and must not retry.
    if (record.name === 'ConnectionError' && !code) return true;
    pending.push(record.originalError, record.cause, record.parent, record.original);
  }
  return false;
}

/**
 * One retry (max: 2 attempts) when a pooled socket is already dead.
 * retry-as-promised matches these against `error.message` and `error.toString()`,
 * which includes `SequelizeConnectionError` and the driver code (ESOCKET, ECONNRESET, ...).
 * Login failures are `SequelizeAccessDeniedError` and are not retried.
 */
const TRANSIENT_DATABASE_RETRY_MATCHERS: RegExp[] = [
  /ESOCKET/,
  /ECONNRESET/,
  /ECONNCLOSED/,
  /ETIMEDOUT/,
  /ETIMEOUT/,
  /EPIPE/,
  /ECONNREFUSED/,
  /ENOTOPEN/,
  /SequelizeConnectionError/,
  /SequelizeConnectionRefusedError/,
  /SequelizeHostNotReachableError/,
  /SequelizeConnectionTimedOutError/,
  /ConnectionError/,
];

export const transientDatabaseRetryOptions = (): NonNullable<Options['retry']> => ({
  max: 2,
  match: TRANSIENT_DATABASE_RETRY_MATCHERS,
});

let installed = false;

export function installDatabaseDisconnectGuard(log: (message: string) => void = console.warn): void {
  if (installed) return;
  installed = true;
  process.on('unhandledRejection', (reason: unknown) => {
    if (isTransientDatabaseConnectionError(reason)) {
      const message = reason instanceof Error ? reason.message : String(reason);
      log(`[AppEndO] Database connection lost (${codeOf(reason) ?? 'unknown'}): ${message}. The server keeps running; the next query reconnects.`);
      return;
    }
    // Same outcome as Node's default for an unhandled rejection: the process ends.
    throw reason;
  });
}
