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
  let current: unknown = reason;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const code = codeOf(current);
    if (code && TRANSIENT_CODES.has(code)) return true;
    current = (current as { originalError?: unknown; cause?: unknown }).originalError
      ?? (current as { cause?: unknown }).cause;
  }
  return false;
}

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
