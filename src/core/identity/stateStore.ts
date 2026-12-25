import crypto from 'node:crypto';

type OAuthPendingSession = {
  providerId: string;
  state: string;
  codeVerifier: string;
  redirectUri: string;
  browserKeyHash: Buffer;
  /** Page of this application to open after the sign-in. */
  returnTo: string;
  expiresAt: number;
};

const pendingSessions = new Map<string, OAuthPendingSession>();
export const OAUTH_SESSION_TTL_SECONDS = 10 * 60;
const SESSION_TTL_MS = OAUTH_SESSION_TTL_SECONDS * 1000;
const MAX_PENDING_SESSIONS = 10_000;

const sha256 = (value: string): Buffer => crypto.createHash('sha256').update(value).digest();

const toBase64Url = (buffer: Buffer): string => (
  buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
);

const createCodeVerifier = (): string => toBase64Url(crypto.randomBytes(32));

const createCodeChallenge = (codeVerifier: string): string => (
  toBase64Url(crypto.createHash('sha256').update(codeVerifier).digest())
);

const purgeExpiredOAuthSessions = (): void => {
  const now = Date.now();
  for (const [sessionId, session] of pendingSessions.entries()) {
    if (session.expiresAt <= now) {
      pendingSessions.delete(sessionId);
    }
  }
};

/** Only a path of this application, so a link cannot send the signed-in person to another site. */
const toLocalPath = (value: string | undefined): string => (
  value && value.length <= 2048 && /^\/(?![/\\])[\x21-\x5b\x5d-\x7e]*$/.test(value) ? value : '/'
);

export const createOAuthSession = (input: {
  providerId: string;
  redirectUri: string;
  returnTo?: string;
}): { sessionId: string; state: string; browserKey: string; codeVerifier: string; codeChallenge: string } => {
  purgeExpiredOAuthSessions();
  // The start address is public, so the store is bounded: the oldest sign-in gives way.
  if (pendingSessions.size >= MAX_PENDING_SESSIONS) {
    const oldest = pendingSessions.keys().next().value;
    if (oldest !== undefined) pendingSessions.delete(oldest);
  }

  const sessionId = toBase64Url(crypto.randomBytes(16));
  const state = toBase64Url(crypto.randomBytes(16));
  const browserKey = toBase64Url(crypto.randomBytes(32));
  const codeVerifier = createCodeVerifier();
  const codeChallenge = createCodeChallenge(codeVerifier);

  pendingSessions.set(sessionId, {
    providerId: input.providerId,
    state,
    codeVerifier,
    redirectUri: input.redirectUri,
    browserKeyHash: sha256(browserKey),
    returnTo: toLocalPath(input.returnTo),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });

  return { sessionId, state, browserKey, codeVerifier, codeChallenge };
};

/**
 * `browserKey` is the cookie set when this browser started the sign-in (#327, L7). Without it a stranger could
 * send someone a finished callback link and sign them in to the stranger's account.
 */
export const consumeOAuthSession = (
  sessionId: string,
  state: string,
  providerId: string,
  browserKey: string,
): OAuthPendingSession => {
  purgeExpiredOAuthSessions();

  const session = pendingSessions.get(sessionId);
  pendingSessions.delete(sessionId);

  if (!session) {
    throw new Error('OAUTH_STATE');
  }
  if (session.state !== state || session.providerId !== providerId) {
    throw new Error('OAUTH_STATE');
  }
  if (!crypto.timingSafeEqual(session.browserKeyHash, sha256(browserKey))) {
    throw new Error('OAUTH_STATE');
  }
  if (session.expiresAt <= Date.now()) {
    throw new Error('OAUTH_STATE');
  }

  return session;
};

export const __resetOAuthSessionsForTests = (): void => {
  pendingSessions.clear();
};
