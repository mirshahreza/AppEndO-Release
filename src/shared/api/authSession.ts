/**
 * Browser session restore contract (do not bypass or weaken).
 *
 * - Tokens: HttpOnly cookies only (`access_token`, `refresh_token`) — never localStorage.
 * - Boot: `restoreBrowserSession()` — me → optional refresh → me retry.
 * - Runtime: `apiFetch` reactive 401 refresh on non-exempt `/api` routes.
 * - GET 504 is not retried. A Data API timeout already ran the query; a second call duplicates that load.
 * - `/api/auth/me` stays on `isAuthExemptEndpoint` so boot restore owns silent refresh.
 *
 * Locked by: `authSession.restore.test.ts` · `docs/standards/dev-auth.md` ·
 * `projectStandards.ts` (`auth.session.browser-restore`).
 */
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
const invokeFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
  globalThis.fetch(input, init);

let refreshPromise: Promise<boolean> | null = null;

const REFRESH_LOCK_STORAGE_KEY = 'appendo.auth.refresh.lock';
const REFRESH_CHANNEL_NAME = 'appendo-auth-refresh';
const REFRESH_LOCK_TTL_MS = 20_000;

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
      ? AbortSignal.timeout(5_000)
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
  && !/\/api\/boot\/config(?:\?|$)/.test(url)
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
  || /\/api\/workbooks\/[^/?#]+\/open(?:\?|$)/.test(url)
);

async function refreshAccessToken(): Promise<boolean> {
  const response = await invokeFetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
  });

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
  const response = await invokeFetch(AUTH_ME_PATH, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({})) as AuthMePayload;
  return { response, data };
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

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = resolveRequestUrl(input);
  const isApi = isApiRequestUrl(url);
  const isAuthExempt = isAuthExemptEndpoint(url);
  const method = String(init.method ?? 'GET').toUpperCase();
  const mutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const headers = new Headers(init.headers ?? undefined);
  let profileStartedAtMs: number | null = null;
  if (isApi && typeof window !== 'undefined') {
    profileStartedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const { isPageLoadProfilingEnabled } = await import('../lib/pageLoadProfile/store');
    if (isPageLoadProfilingEnabled() && !headers.has('X-AppEndO-Page-Profile')) {
      headers.set('X-AppEndO-Page-Profile', '1');
    }
  }
  if (isApi && mutating && typeof window !== 'undefined' && !headers.has('X-AppEndO-Client')) {
    const { attachIdentityClientHeader } = await import('../lib/clientContext');
    attachIdentityClientHeader(headers);
  }

  const cacheableGet = apiGetUsesBrowserCache(url, method);
  const fetchOptions: RequestInit = {
    ...init,
    headers,
    credentials: init.credentials ?? 'include',
    cache: init.cache ?? (cacheableGet ? 'default' : (isApi ? 'no-store' : 'default')),
  };

  const response = await invokeFetch(input, fetchOptions);

  const finishProfileCapture = async (finalResponse: Response): Promise<Response> => {
    if (profileStartedAtMs != null) {
      const { recordPageLoadProfileFromResponse } = await import('../lib/pageLoadProfile/recordFromResponse');
      const finishedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      recordPageLoadProfileFromResponse(url, finalResponse, profileStartedAtMs, finishedAtMs);
    }
    return finalResponse;
  };

  if (!isApi || isAuthExempt || response.status !== 401) {
    return finishProfileCapture(response);
  }

  const refreshed = await refreshAccessTokenWithLock();
  if (!refreshed) {
    clearStoredAccessToken();
    notifyAuthFailure();
    throw new SessionExpiredError(response);
  }

  const retried = await invokeFetch(input, {
    ...init,
    headers,
    credentials: init.credentials ?? 'include',
    cache: init.cache ?? (isApi ? 'no-store' : 'default'),
  });
  return finishProfileCapture(retried);
}
