import { isApiError } from './client';
import { SessionExpiredError } from './authSession';

/** A mutation the server refused. `serverReason` is null when the reply carried no error text. */
export class MutationRefusedError extends Error {
  readonly serverReason: string | null;

  constructor(serverReason: string | null, fallback: string) {
    super(serverReason ?? fallback);
    this.name = 'MutationRefusedError';
    this.serverReason = serverReason;
  }
}

/** Throws unless the reply is a success. `fallback` is a developer-facing text; screens show a translated one. */
export const assertMutationAccepted = (
  data: unknown,
  response: Pick<Response, 'ok'>,
  fallback: string,
): void => {
  const payload = (data ?? {}) as { success?: unknown; error?: unknown };
  if (response.ok && payload.success !== false) {
    return;
  }
  const reason = typeof payload.error === 'string' ? payload.error.trim() : '';
  throw new MutationRefusedError(reason || null, fallback);
};

/**
 * For API helpers that throw on a refused reply. Keeps the server's own reason apart from the
 * developer-facing `fallback`, so a screen can show its translated sentence when there is no reason.
 */
export const refusedError = (data: unknown, fallback: string): MutationRefusedError => {
  const reason = (data as { error?: unknown } | null | undefined)?.error;
  return new MutationRefusedError((typeof reason === 'string' && reason.trim()) || null, fallback);
};

/** API helpers that got no reason from the server throw only the status; that says nothing to an operator. */
const STATUS_ONLY_MESSAGE = /^Request failed \(\d+\)$/;

/** What browsers throw when the request never reached the server. */
const NETWORK_FAILURE_MESSAGE = /^(Failed to fetch|Load failed|NetworkError\b)/i;

/**
 * Operator-facing text for a failed delete: the server's own reason when it gave one,
 * otherwise a translated message that says what to do next.
 */
export const formatDeleteErrorMessage = (
  error: unknown,
  t: (key: string) => string,
  fallbackKey = 'confirmDelete.failed',
): string => {
  if (isApiError(error)) {
    if (error.cause instanceof SessionExpiredError) return t('confirmDelete.sessionExpired');
    return t(error.status === 0 ? 'confirmDelete.networkError' : fallbackKey);
  }
  if (error instanceof MutationRefusedError) {
    return error.serverReason ?? t(fallbackKey);
  }
  const message = error instanceof Error ? error.message.trim() : '';
  if (NETWORK_FAILURE_MESSAGE.test(message)) return t('confirmDelete.networkError');
  return message && !STATUS_ONLY_MESSAGE.test(message) ? message : t(fallbackKey);
};
