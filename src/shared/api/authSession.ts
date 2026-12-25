/**
 * Browser session restore contract (do not bypass or weaken).
 *
 * - Tokens: HttpOnly cookies only (`access_token`, `refresh_token`) — never localStorage.
 * - Boot: `restoreBrowserSession()` — me → optional refresh → me retry.
 * - Runtime: `apiFetch` reactive 401 refresh on non-exempt `/api` routes.
 * - 403 `REAUTH_REQUIRED`: one shared dialog, then the request is sent once more.
 * - GET 504 is not retried. A Data API timeout already ran the query; a second call duplicates that load.
 * - `/api/auth/me` stays on `isAuthExemptEndpoint` so boot restore owns silent refresh.
 *
 * Locked by: `authSession.restore.test.ts` · `docs/standards/dev-auth.md` ·
 * `projectStandards.ts` (`auth.session.browser-restore`).
 */
import { fetchFirst } from './firstRequests';
import { trackPendingRead } from './pendingReads';
import { REAUTH_REQUIRED_CODE } from './contracts/auth/secondFactor';
import { confirmRecentSignIn } from './reauthGate';
import { attachIdentityClientHeader } from '../lib/clientContext';
import { recordPageLoadProfileFromResponse } from '../lib/pageLoadProfile/recordFromResponse';
import { isPageLoadProfilingEnabled } from '../lib/pageLoadProfile/store';

const ACCESS_TOKEN_STORAGE_KEY = 'access_token';

type AuthFailureListener = () => void;

export type AuthMePayload = {
  success?: boolean;
  canRestoreSession?: boolean;
  user?: {
    id: number | string;
    email: string;
    role?: string;
    roles?: unknown[];
  };
  clientContext?: Record<string, unknown>;
  /** #437 — the session may only change its password until this is cleared. */
  mustChangePassword?: boolean;
};

export type RestoreBrowserSessionResult =
  | { status: 'authenticated'; me: AuthMePayload }
  | { status: 'anonymous' };

const authFailureListeners = new Set<AuthFailureListener>();
const invokeFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  // A profiled page load needs its own request: the one started in the head has no profile header.
  const isRead = (init?.method ?? 'GET').toUpperCase() === 'GET';
  const mayUseFirstRequest = typeof input === 'string'
    && isRead
    && !new Headers(init?.headers).has('X-AppEndO-Page-Profile');
  const answer = mayUseFirstRequest ? fetchFirst(input, init) : globalThis.fetch(input, init);
  return isRead ? trackPendingRead(answer) : answer;
};

let refreshPromise: Promise<boolean> | null = null;

const REFRESH_LOCK_STORAGE_KEY = 'appendo.auth.refresh.lock';
const REFRESH_CHANNEL_NAME = 'appendo-auth-refresh';
const REFRESH_LOCK_TTL_MS = 20_000;
/** Exclusive cross-tab refresh wait. Longer than a single slow round trip, short of a multi-minute hang. */
export const AUTH_REFRESH_LOCK_TIMEOUT_MS = 15_000;
/** Default client abort when the caller does not pass a signal or opt out. */
export const DEFAULT_API_FETCH_TIMEOUT_MS = 30_000;

type RefreshLockRecord = { owner: string; startedAt: number };
type RefreshBroadcast = { type: 'done'; owner: string; ok: boolean };

let refreshTabOwner = '';

const refreshTabOwnerId = (): string => {
  if (!refreshTabOwner) {
    refreshTabOwner = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
  return refreshTabOwner;
};

const readRefreshLock = (): RefreshLockRecord | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(REFRESH_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RefreshLockRecord;
    if (!parsed?.owner || typeof parsed.startedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
};

const writeRefreshLock = (lock: RefreshLockRecord | null): void => {
  if (typeof localStorage === 'undefined') return;
  if (!lock) {
    localStorage.removeItem(REFRESH_LOCK_STORAGE_KEY);
    return;
  }
  localStorage.setItem(REFRESH_LOCK_STORAGE_KEY, JSON.stringify(lock));
};

const broadcastRefreshDone = (ok: boolean): void => {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(REFRESH_CHANNEL_NAME);
  const message: RefreshBroadcast = { type: 'done', owner: refreshTabOwnerId(), ok };
  channel.postMessage(message);
  channel.close();
};

const waitForPeerRefresh = (timeoutMs: number): Promise<boolean | null> => new Promise((resolve) => {
  let settled = false;
  const finish = (value: boolean | null) => {
    if (settled) return;
    settled = true;
    window.clearTimeout(timer);
    window.removeEventListener('storage', onStorage);
    channel?.removeEventListener('message', onMessage);
    channel?.close();
    resolve(value);
  };
  const timer = window.setTimeout(() => finish(null), timeoutMs);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== REFRESH_LOCK_STORAGE_KEY) return;
    if (!event.newValue) finish(true);
  };
  let channel: BroadcastChannel | null = null;
  const onMessage = (event: MessageEvent<RefreshBroadcast>) => {
    if (event.data?.type === 'done') finish(Boolean(event.data.ok));
  };
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(REFRESH_CHANNEL_NAME);
    channel.addEventListener('message', onMessage);
  }
  window.addEventListener('storage', onStorage);
});

/** One refresh across tabs. The loser re-reads the session cookie via /api/auth/me. */
const refreshAccessTokenAcrossTabs = async (): Promise<boolean> => {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
      ? AbortSignal.timeout(AUTH_REFRESH_LOCK_TIMEOUT_MS)
      : undefined;
    try {
      return await navigator.locks.request(
        'appendo-auth-refresh',
        { mode: 'exclusive', signal },
        () => refreshAccessToken(),
      );
    } catch {
      return false;
    }
  }
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return refreshAccessToken();
  }
  const owner = refreshTabOwnerId();
  const existing = readRefreshLock();
  const lockHeldByPeer = Boolean(
    existing
    && existing.owner !== owner
    && Date.now() - existing.startedAt < REFRESH_LOCK_TTL_MS,
  );
  if (lockHeldByPeer) {
    const peer = await waitForPeerRefresh(REFRESH_LOCK_TTL_MS);
    if (peer === false) return false;
    const me = await fetchAuthMe();
    return isAuthenticatedMePayload(me.response, me.data);
  }
  writeRefreshLock({ owner, startedAt: Date.now() });
  const claimed = readRefreshLock();
  if (claimed && claimed.owner !== owner) {
    const peer = await waitForPeerRefresh(REFRESH_LOCK_TTL_MS);
    if (peer === false) return false;
    const me = await fetchAuthMe();
    return isAuthenticatedMePayload(me.response, me.data);
  }
  try {
    const ok = await refreshAccessToken();
    broadcastRefreshDone(ok);
    return ok;
  } finally {
    if (readRefreshLock()?.owner === owner) {
      writeRefreshLock(null);
    }
  }
};

export const resetRefreshCoordinationForTests = (): void => {
  refreshPromise = null;
  refreshTabOwner = '';
  writeRefreshLock(null);
};

const clearStoredAccessToken = (): void => {
  if (typeof window === 'undefined') {
    return;
  }
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
};

export const registerAuthFailureListener = (listener: AuthFailureListener): (() => void) => {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
};

const notifyAuthFailure = (): void => {
  authFailureListeners.forEach((listener) => listener());
};

export const resolveRequestUrl = (input: RequestInfo | URL): string => {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
};

const isApiRequestUrl = (url: string): boolean => url.startsWith('/api') || url.includes('/api/');

/** Versioned GETs and culture bundles may honor Cache-Control. Other API GETs stay uncached. */
export const apiGetUsesBrowserCache = (url: string, method = 'GET'): boolean => (
  method.toUpperCase() === 'GET'
  && isApiRequestUrl(url)
  && (
    /(?:\?|&)(?:v|version|revision|hash)=/.test(url)
    || /\/api\/platform\/culture-translations\/bundle\//.test(url)
  )
);

export const isAuthExemptEndpoint = (url: string): boolean => (
  /\/api\/auth\/(?:login|refresh|logout|register|forgot-password|reset-password|verify-email|config|resend-verification|me)/.test(url)
  || /\/api\/pwa\/config(?:\?|$)/.test(url)
  || /\/api\/platform\/runtime-config(?:\?|$)/.test(url)
  || /\/api\/platform\/cultures(?:\?|$)/.test(url)
  || /\/api\/platform\/culture-translations\/bundle\/[^/]+(?:\?|$)/.test(url)
  || /\/api\/boot(?:\?|$)/.test(url)
);

async function refreshAccessToken(): Promise<boolean> {
  let response: Response;
  try {
    response = await invokeFetchWithTimeout('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
    }, DEFAULT_API_FETCH_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof ApiTimeoutError) return false;
    throw error;
  }

  if (!response.ok) {
    return false;
  }

  const data = await response.json().catch(() => null) as { success?: boolean } | null;
  return Boolean(data?.success);
}

export async function refreshAccessTokenWithLock(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = refreshAccessTokenAcrossTabs().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

const AUTH_ME_PATH = '/api/auth/me';

const fetchAuthMe = async (): Promise<{ response: Response; data: AuthMePayload }> => {
  try {
    const response = await invokeFetchWithTimeout(AUTH_ME_PATH, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    }, DEFAULT_API_FETCH_TIMEOUT_MS);
    const data = await response.json().catch(() => ({})) as AuthMePayload;
    return { response, data };
  } catch (error) {
    if (error instanceof ApiTimeoutError) {
      return { response: new Response(null, { status: 401 }), data: {} };
    }
    throw error;
  }
};

const isAuthenticatedMePayload = (
  response: Response,
  data: AuthMePayload,
): data is AuthMePayload & { success: true; user: NonNullable<AuthMePayload['user']> } => (
  response.ok
  && data.success === true
  && data.user != null
  && typeof data.user.email === 'string'
);

const shouldAttemptSilentRefresh = (
  response: Response,
  data: AuthMePayload,
): boolean => (
  response.status === 401
  || data.canRestoreSession === true
);

/**
 * Restores an existing browser session on cold start without storing tokens in JS.
 * Attempts silent refresh only when `/api/auth/me` signals a restorable session.
 */
export async function restoreBrowserSession(): Promise<RestoreBrowserSessionResult> {
  const initial = await fetchAuthMe();
  if (isAuthenticatedMePayload(initial.response, initial.data)) {
    return { status: 'authenticated', me: initial.data };
  }

  if (!shouldAttemptSilentRefresh(initial.response, initial.data)) {
    return { status: 'anonymous' };
  }

  const refreshed = await refreshAccessTokenWithLock();
  if (!refreshed) {
    return { status: 'anonymous' };
  }

  const retry = await fetchAuthMe();
  if (isAuthenticatedMePayload(retry.response, retry.data)) {
    return { status: 'authenticated', me: retry.data };
  }

  return { status: 'anonymous' };
}

export class SessionExpiredError extends Error {
  readonly response: Response;

  constructor(response: Response) {
    super('Session expired.');
    this.name = 'SessionExpiredError';
    this.response = response;
  }
}

export class ApiTimeoutError extends Error {
  constructor() {
    super('Request timed out.');
    this.name = 'ApiTimeoutError';
  }
}

export type ApiFetchInit = RequestInit & {
  /** `null` skips the default client timeout. A caller-supplied `signal` also opts out. */
  timeoutMs?: number | null;
};

const isFormDataBody = (body: BodyInit | null | undefined): boolean => (
  typeof FormData !== 'undefined' && body instanceof FormData
);

/** Streams, uploads, downloads, and exports outlive the default click timeout. */
const skipsDefaultApiTimeout = (url: string, init: ApiFetchInit): boolean => {
  if (init.signal || init.timeoutMs === null || isFormDataBody(init.body)) return true;
  const path = url.split('?')[0] || url;
  return /\/api\/ai\/(?:chat(?:\/|$)|files(?:\/|$)|agent\/(?:run|runs)(?:\/|$))/.test(path)
    || /\/(?:upload|attachments)(?:\/|$)/.test(path)
    || /\/export(?:\/|$)/.test(path)
    || /\/download(?:\/|$)/.test(path)
    || /\/api\/component-designer\/import-tabular(?:\/|$)/.test(path);
};

const resolveApiFetchTimeoutMs = (url: string, init: ApiFetchInit): number | null => {
  if (skipsDefaultApiTimeout(url, init)) return null;
  if (typeof init.timeoutMs === 'number' && Number.isFinite(init.timeoutMs) && init.timeoutMs > 0) {
    return init.timeoutMs;
  }
  return DEFAULT_API_FETCH_TIMEOUT_MS;
};

const isTimeoutError = (error: unknown): boolean => (
  error instanceof Error && error.name === 'TimeoutError'
);

const invokeFetchWithTimeout = (
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number | null,
): Promise<Response> => {
  if (timeoutMs == null || typeof AbortSignal === 'undefined' || !('timeout' in AbortSignal)) {
    return invokeFetch(input, init);
  }
  return invokeFetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs) }).catch((error: unknown) => {
    if (isTimeoutError(error)) throw new ApiTimeoutError();
    throw error;
  });
};

const asksForRecentSignIn = async (response: Response): Promise<boolean> => {
  const body = await response.clone().json().catch(() => null) as { code?: unknown } | null;
  return body?.code === REAUTH_REQUIRED_CODE;
};

export async function apiFetch(input: RequestInfo | URL, init: ApiFetchInit = {}): Promise<Response> {
  const requestInit: RequestInit = { ...init };
  delete (requestInit as ApiFetchInit).timeoutMs;
  const url = resolveRequestUrl(input);
  const isApi = isApiRequestUrl(url);
  const isAuthExempt = isAuthExemptEndpoint(url);
  const method = String(requestInit.method ?? 'GET').toUpperCase();
  const mutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const headers = new Headers(requestInit.headers ?? undefined);
  let profileStartedAtMs: number | null = null;
  if (isApi && typeof window !== 'undefined') {
    profileStartedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (isPageLoadProfilingEnabled() && !headers.has('X-AppEndO-Page-Profile')) {
      headers.set('X-AppEndO-Page-Profile', '1');
    }
  }
  if (isApi && mutating && typeof window !== 'undefined' && !headers.has('X-AppEndO-Client')) {
    attachIdentityClientHeader(headers);
  }

  const cacheableGet = apiGetUsesBrowserCache(url, method);
  const fetchOptions: RequestInit = {
    ...requestInit,
    headers,
    credentials: requestInit.credentials ?? 'include',
    cache: requestInit.cache ?? (cacheableGet ? 'default' : (isApi ? 'no-store' : 'default')),
  };
  const timeoutMs = resolveApiFetchTimeoutMs(url, init);

  const response = await invokeFetchWithTimeout(input, fetchOptions, timeoutMs);

  const finishProfileCapture = (finalResponse: Response): Response => {
    if (profileStartedAtMs != null) {
      const finishedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      recordPageLoadProfileFromResponse(url, finalResponse, profileStartedAtMs, finishedAtMs);
    }
    return finalResponse;
  };

  const sendAgain = (): Promise<Response> => invokeFetchWithTimeout(input, {
    ...requestInit,
    headers,
    credentials: requestInit.credentials ?? 'include',
    cache: requestInit.cache ?? (isApi ? 'no-store' : 'default'),
  }, timeoutMs);

  /** Once: a second refusal goes to the caller, and so does the first when the user closes the dialog. */
  const afterReauth = async (answer: Response): Promise<Response> => (
    isApi && answer.status === 403 && await asksForRecentSignIn(answer) && await confirmRecentSignIn()
      ? sendAgain()
      : answer
  );

  if (!isApi || isAuthExempt || response.status !== 401) {
    return finishProfileCapture(await afterReauth(response));
  }

  const refreshed = await refreshAccessTokenWithLock();
  if (!refreshed) {
    clearStoredAccessToken();
    notifyAuthFailure();
    throw new SessionExpiredError(response);
  }

  return finishProfileCapture(await afterReauth(await sendAgain()));
}
