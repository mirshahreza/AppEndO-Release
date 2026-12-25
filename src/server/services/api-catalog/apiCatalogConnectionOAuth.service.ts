import crypto from 'node:crypto';
import { z } from 'zod';
import type {
  ApiCatalogConnectionEnvironment,
  ApiCatalogOAuth2ConnectionFamilyConfig,
} from '../../../shared/api/contracts/api-catalog/types';
import { API_CATALOG_CONNECTION_ENVIRONMENTS } from '../../../shared/api/contracts/api-catalog/types';
import { env } from '../../config/env';
import { HttpError } from '../../errors/HttpError';
import { logger } from '../../../core/logging/Logger';
import { toInlineScriptJson } from '../../utils/inlineHtml';
import { apiCatalogConnectionFamiliesRepository } from '../../domain/api-catalog/apiCatalogConnectionFamiliesRepository';
import { apiCatalogConnectionsRepository } from '../../domain/api-catalog/apiCatalogConnectionsRepository';
import {
  getApiCatalogConnectionFamilyAdminSecret,
} from '../../domain/api-catalog/apiCatalogConnectionFamilyVault';
import { setApiCatalogConnectionOAuthTokens } from '../../domain/api-catalog/apiCatalogConnectionVault';
import { postCatalogFormUrlEncoded } from './apiCatalogOutboundHttp.service';
import { logApiCatalogConnectionActivity } from './apiCatalogConnectionAudit.service';

export type ApiCatalogOAuthSessionStatus = {
  status: 'pending' | 'complete' | 'error';
  connectionId?: string;
  error?: string;
};

/** Fixed codes only: text from the provider never reaches the page or the caller. */
export type ApiCatalogOAuthErrorCode =
  | 'oauth_missing_parameters'
  | 'oauth_denied'
  | 'oauth_provider_error'
  | 'oauth_connect_failed';

const toLoggableErrorCode = (value: string): string => value.replace(/[^\w.-]/g, '_').slice(0, 64);

type PendingOAuthSession = {
  state: string;
  codeVerifier: string | null;
  userId: number;
  familyId: string;
  environment: ApiCatalogConnectionEnvironment;
  expiresAt: number;
  result?: ApiCatalogOAuthSessionStatus;
};

const pendingSessions = new Map<string, PendingOAuthSession>();
const SESSION_TTL_MS = 10 * 60 * 1000;

const startQuerySchema = z.object({
  environment: z.enum(API_CATALOG_CONNECTION_ENVIRONMENTS),
}).strict();

const toBase64Url = (buffer: Buffer): string => (
  buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
);

const createCodeVerifier = (): string => toBase64Url(crypto.randomBytes(32));

const createCodeChallenge = (codeVerifier: string): string => (
  toBase64Url(crypto.createHash('sha256').update(codeVerifier).digest())
);

const appUrl = (): string => (process.env.APP_URL || env.appUrl || 'http://localhost:3000').replace(/\/$/, '');

const redirectUri = (): string => `${appUrl()}/api/api-catalog/user/oauth/callback`;

const purgeExpiredSessions = (): void => {
  const now = Date.now();
  for (const [sessionId, session] of pendingSessions.entries()) {
    if (session.expiresAt <= now) pendingSessions.delete(sessionId);
  }
};

const loadOAuthFamily = async (familyId: string) => {
  const family = await apiCatalogConnectionFamiliesRepository.getById(familyId);
  if (!family || !family.enabled) throw new HttpError(404, 'Connection family was not found or is disabled.');
  if (family.authKind !== 'oauth2_auth_code') {
    throw new HttpError(400, 'This family does not use OAuth.');
  }
  const config = family.config as ApiCatalogOAuth2ConnectionFamilyConfig;
  const clientSecret = await getApiCatalogConnectionFamilyAdminSecret(family.id);
  if (!clientSecret) throw new HttpError(503, 'OAuth client secret is not configured for this family.');
  return { family, config, clientSecret };
};

type OAuthTokenPayload = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

const readOAuthTokenPayload = (body: unknown): OAuthTokenPayload => (
  typeof body === 'object' && body !== null ? body as OAuthTokenPayload : {}
);

const exchangeAuthorizationCode = async (
  config: ApiCatalogOAuth2ConnectionFamilyConfig,
  clientSecret: string,
  code: string,
  codeVerifier: string | null,
): Promise<{ accessToken: string; refreshToken: string | null; expiresAt: Date | null; grantedScopes: string[] }> => {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    client_id: config.clientId,
    client_secret: clientSecret,
  });
  if (codeVerifier) body.set('code_verifier', codeVerifier);

  const response = await postCatalogFormUrlEncoded(config.tokenUrl, body);
  const payload = readOAuthTokenPayload(response.body);
  const accessToken = payload.access_token?.trim();
  if (!accessToken) {
    throw new HttpError(
      400,
      payload.error_description?.trim() || payload.error?.trim() || 'OAuth token exchange failed.',
    );
  }
  const expiresAt = typeof payload.expires_in === 'number' && payload.expires_in > 0
    ? new Date(Date.now() + payload.expires_in * 1000)
    : null;
  const grantedScopes = (payload.scope ?? '').split(/\s+/).map((s) => s.trim()).filter(Boolean);
  return {
    accessToken,
    refreshToken: payload.refresh_token?.trim() || null,
    expiresAt,
    grantedScopes,
  };
};

export type StoredOAuthTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  grantedScopes: string[];
};

export const parseStoredOAuthTokens = (raw: string): StoredOAuthTokens | null => {
  try {
    const parsed = JSON.parse(raw) as Partial<StoredOAuthTokens>;
    if (typeof parsed.accessToken !== 'string' || !parsed.accessToken) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt ?? null,
      grantedScopes: Array.isArray(parsed.grantedScopes) ? parsed.grantedScopes : [],
    };
  } catch {
    return null;
  }
};

const REFRESH_SKEW_MS = 5 * 60 * 1000;

export const refreshConnectionOAuthTokensIfNeeded = async (
  connectionId: string,
  familyId: string,
  expiresAt: Date | null,
): Promise<StoredOAuthTokens | null> => {
  const { getApiCatalogConnectionOAuthTokens, setApiCatalogConnectionOAuthTokens } = await import(
    '../../domain/api-catalog/apiCatalogConnectionVault',
  );
  const raw = await getApiCatalogConnectionOAuthTokens(connectionId);
  if (!raw) return null;
  const current = parseStoredOAuthTokens(raw);
  if (!current) return null;

  const expiresMs = expiresAt?.getTime() ?? (current.expiresAt ? Date.parse(current.expiresAt) : null);
  const needsRefresh = current.refreshToken && expiresMs !== null && expiresMs - Date.now() < REFRESH_SKEW_MS;
  if (!needsRefresh) return current;

  const { family, config, clientSecret } = await loadOAuthFamily(familyId);
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken!,
    client_id: config.clientId,
    client_secret: clientSecret,
  });
  const response = await postCatalogFormUrlEncoded(config.tokenUrl, body);
  const payload = readOAuthTokenPayload(response.body);
  const accessToken = payload.access_token?.trim();
  if (!accessToken) {
    throw new HttpError(
      401,
      payload.error_description?.trim() || payload.error?.trim() || 'OAuth token refresh failed.',
    );
  }
  const next: StoredOAuthTokens = {
    accessToken,
    refreshToken: payload.refresh_token?.trim() || current.refreshToken,
    expiresAt: typeof payload.expires_in === 'number' && payload.expires_in > 0
      ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
      : current.expiresAt,
    grantedScopes: (payload.scope ?? current.grantedScopes.join(' ')).split(/\s+/).filter(Boolean),
  };
  await setApiCatalogConnectionOAuthTokens(connectionId, JSON.stringify(next));
  if (next.expiresAt) {
    await apiCatalogConnectionsRepository.setStatus(connectionId, 'connected', null, new Date(next.expiresAt));
  }
  return next;
};

/** #321 phase 5 — OAuth authorization code connect for external catalog families (07.3). */
export const startApiCatalogOAuth = async (
  userId: number,
  familyId: string,
  query: unknown,
): Promise<{ authorizeUrl: string; sessionId: string }> => {
  purgeExpiredSessions();
  const parsed = startQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((issue) => issue.message).join('; '));
  }
  const { environment } = parsed.data;
  const { family, config } = await loadOAuthFamily(familyId);

  const sessionId = toBase64Url(crypto.randomBytes(16));
  const state = toBase64Url(crypto.randomBytes(16));
  const codeVerifier = config.usePkce ? createCodeVerifier() : null;

  pendingSessions.set(sessionId, {
    state,
    codeVerifier,
    userId,
    familyId: family.id,
    environment,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri(),
    response_type: 'code',
    state: `${sessionId}.${state}`,
    scope: config.scopes.join(' '),
  });
  if (codeVerifier) {
    params.set('code_challenge', createCodeChallenge(codeVerifier));
    params.set('code_challenge_method', 'S256');
  }

  return { authorizeUrl: `${config.authorizationUrl}?${params.toString()}`, sessionId };
};

const isSameState = (left: string, right: string): boolean => {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

export const completeApiCatalogOAuthCallback = async (
  code: string,
  stateParam: string,
  oauthError?: string,
): Promise<{ sessionId: string; result: ApiCatalogOAuthSessionStatus }> => {
  purgeExpiredSessions();
  // State comes first: an error callback without a session we started is not ours to report.
  const [sessionId, state] = stateParam.split('.');
  if (!sessionId || !state) throw new HttpError(400, 'Invalid OAuth state.');

  const session = pendingSessions.get(sessionId);
  if (!session || !isSameState(session.state, state)) {
    throw new HttpError(400, 'OAuth session was not found or has expired.');
  }
  if (session.expiresAt <= Date.now()) {
    pendingSessions.delete(sessionId);
    throw new HttpError(400, 'OAuth session has expired.');
  }

  const fail = (error: ApiCatalogOAuthErrorCode) => {
    const result: ApiCatalogOAuthSessionStatus = { status: 'error', error };
    session.result = result;
    return { sessionId, result };
  };

  if (oauthError) {
    logger.warn('ApiCatalog', 'OAuth provider returned an error.', { code: toLoggableErrorCode(oauthError) });
    return fail(oauthError === 'access_denied' ? 'oauth_denied' : 'oauth_provider_error');
  }

  try {
    const { family, config, clientSecret } = await loadOAuthFamily(session.familyId);
    const tokens = await exchangeAuthorizationCode(config, clientSecret, code, session.codeVerifier);

    let connection = await apiCatalogConnectionsRepository.findForFamilyGrantee(
      family.id,
      'user',
      String(session.userId),
      session.environment,
    );
    if (!connection) {
      connection = await apiCatalogConnectionsRepository.create({
        catalogId: family.catalogId,
        familyId: family.id,
        granteeKind: 'user',
        granteeId: String(session.userId),
        environment: session.environment,
        authKind: 'oauth2_auth_code',
        status: 'connected',
        actorId: session.userId,
        expiresAt: tokens.expiresAt,
      });
    } else {
      await apiCatalogConnectionsRepository.setStatus(
        connection.id,
        'connected',
        session.userId,
        tokens.expiresAt,
      );
    }

    await setApiCatalogConnectionOAuthTokens(connection.id, JSON.stringify({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt?.toISOString() ?? null,
      grantedScopes: tokens.grantedScopes,
    }));

    await logApiCatalogConnectionActivity({
      userId: session.userId,
      connectionId: connection.id,
      catalogId: connection.catalogId,
      familyId: connection.familyId,
      environment: session.environment,
      action: 'connect',
      outcome: 'ok',
    });

    const result: ApiCatalogOAuthSessionStatus = { status: 'complete', connectionId: connection.id };
    session.result = result;
    return { sessionId, result };
  } catch (error) {
    logger.warn('ApiCatalog', 'OAuth connect failed.', {
      status: error instanceof HttpError ? error.statusCode : null,
      error: error instanceof Error ? error.name : 'unknown',
    });
    return fail('oauth_connect_failed');
  }
};

export const getApiCatalogOAuthSessionStatus = (sessionId: string): ApiCatalogOAuthSessionStatus => {
  purgeExpiredSessions();
  const session = pendingSessions.get(sessionId);
  if (!session) return { status: 'error', error: 'OAuth session was not found or has expired.' };
  if (session.result) {
    pendingSessions.delete(sessionId);
    return session.result;
  }
  if (session.expiresAt <= Date.now()) {
    pendingSessions.delete(sessionId);
    return { status: 'error', error: 'OAuth session has expired.' };
  }
  return { status: 'pending' };
};

export const buildApiCatalogOAuthCallbackHtml = (
  sessionId: string,
  result: ApiCatalogOAuthSessionStatus,
  nonce: string,
): string => {
  const payload = toInlineScriptJson({
    type: 'appendo-api-catalog-oauth',
    sessionId,
    status: result.status,
    connectionId: result.connectionId,
    error: result.error,
  });
  const message = result.status === 'complete'
    ? 'Connection complete. You can close this window.'
    : 'Connection failed. You can close this window and try again.';
  return `<!DOCTYPE html>
<html lang="en">
  <head><meta charset="utf-8" /><title>API connection</title></head>
  <body><p>${message}</p>
  <script nonce="${nonce}">
    (function () {
      var payload = ${payload};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
        }
      } catch (e) {}
      window.setTimeout(function () { window.close(); }, 400);
    })();
  </script>
  </body>
</html>`;
};

export const __resetApiCatalogOAuthSessionsForTests = (): void => {
  pendingSessions.clear();
};