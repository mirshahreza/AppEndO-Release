import { z } from 'zod';
import type {
  ApiCatalogApiKeyConnectionFamilyConfig,
  ApiCatalogConnectionEnvironment,
} from '../../../shared/api/contracts/api-catalog/types';
import { OPERATION_HTTP_METHODS } from '../../../shared/api/contracts/api-catalog/types';
import { validateMcpRemoteUrl } from '../ai/mcp/mcpUrlGuard';
import { catalogOutboundJsonRequest } from './apiCatalogOutboundHttp.service';
import { logApiCatalogConnectionActivity } from './apiCatalogConnectionAudit.service';
import { HttpError } from '../../errors/HttpError';
import { apiCatalogConnectionFamiliesRepository } from '../../domain/api-catalog/apiCatalogConnectionFamiliesRepository';
import { apiCatalogConnectionsRepository } from '../../domain/api-catalog/apiCatalogConnectionsRepository';
import {
  getApiCatalogConnectionOAuthTokens,
  getApiCatalogConnectionSecret,
} from '../../domain/api-catalog/apiCatalogConnectionVault';
import {
  parseStoredOAuthTokens,
  refreshConnectionOAuthTokensIfNeeded,
} from './apiCatalogConnectionOAuth.service';
import { describeQuotaRefusal, getCallLimits, isValidIdempotencyKey, type CallLimits } from './apiCatalogCallLimits.service';



const proxyCallBodySchema = z.object({
  connectionId: z.string().uuid(),
  method: z.enum(OPERATION_HTTP_METHODS),
  path: z.string().min(1).max(2000).refine((value) => value.startsWith('/'), {
    message: 'path must start with /',
  }),
  query: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  requiredScopes: z.array(z.string().min(1).max(120)).max(20).optional(),
  /** #582 — a change (not GET) sent with a key runs once per connection for 24 hours. */
  idempotencyKey: z.string().refine(isValidIdempotencyKey, {
    message: 'idempotencyKey must be 8-128 letters, digits, dots, colons, dashes or underscores',
  }).optional(),
}).strict();

type ProxyCallResult = { status: number; headers: Record<string, string>; body: unknown; truncated: boolean; replayed?: boolean };

export const assertCatalogOutboundUrl = (baseUrl: string, targetUrl: string): void => {
  const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const target = new URL(targetUrl);
  if (base.protocol !== target.protocol || base.host !== target.host) {
    throw new HttpError(403, 'Outbound URL must stay on the connection family base URL.');
  }
  const basePath = base.pathname.replace(/\/$/, '');
  const targetPath = target.pathname;
  if (basePath && basePath !== '/' && !targetPath.startsWith(basePath)) {
    throw new HttpError(403, 'Outbound URL must stay under the connection family base path.');
  }
};

const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '));
  }
  return parsed.data;
};

/** #321 phase 5 — authenticated outbound proxy for user connections (07.5, SSRF 07.9). */
export const proxyUserConnectionCall = async (
  userId: number,
  body: unknown,
  roles: readonly string[] = [],
  limits: CallLimits = getCallLimits(),
): Promise<ProxyCallResult> => {
  const input = parseBody(proxyCallBodySchema, body);
  const connection = await apiCatalogConnectionsRepository.getById(input.connectionId);
  if (!connection || connection.granteeKind !== 'user' || connection.granteeId !== String(userId)) {
    throw new HttpError(404, 'Connection was not found.');
  }
  if (connection.status !== 'connected') {
    throw new HttpError(403, 'Connection is not active.');
  }
  if (!connection.familyId) {
    throw new HttpError(400, 'Connection has no family.');
  }

  const family = await apiCatalogConnectionFamiliesRepository.getById(connection.familyId);
  if (!family || !family.enabled) throw new HttpError(403, 'Connection family is not available.');

  const quota = await limits.checkQuota('proxy', { userId, roles }, connection.catalogId);
  if (!quota.allowed) throw new HttpError(429, describeQuotaRefusal(quota));

  let idempotencyToken: string | null = null;
  if (input.idempotencyKey && input.method !== 'GET') {
    const begun = await limits.beginIdempotent({
      userId,
      scope: `proxy:${connection.id}`,
      key: input.idempotencyKey,
      args: { method: input.method, path: input.path, query: input.query ?? null, body: input.body ?? null },
    });
    if (begun.kind === 'conflict') throw new HttpError(409, 'This idempotency key was already used with a different request.');
    if (begun.kind === 'in_progress') throw new HttpError(409, 'A request with this idempotency key is still running.');
    if (begun.kind === 'replay') {
      const stored = (begun.result.payload ?? {}) as Partial<ProxyCallResult>;
      return {
        status: begun.result.statusCode,
        headers: stored.headers ?? {},
        body: stored.body ?? null,
        truncated: stored.truncated === true,
        replayed: true,
      };
    }
    idempotencyToken = begun.token;
  }

  try {
    const result = await sendProxyRequest(userId, input, connection, family);
    if (idempotencyToken) {
      if (result.status >= 200 && result.status < 300) {
        await limits.completeIdempotent(idempotencyToken, {
          statusCode: result.status,
          payload: { headers: result.headers, body: result.body, truncated: result.truncated },
        });
      } else {
        await limits.releaseIdempotent(idempotencyToken);
      }
    }
    return result;
  } catch (error) {
    if (idempotencyToken) await limits.releaseIdempotent(idempotencyToken).catch(() => undefined);
    throw error;
  }
};

const sendProxyRequest = async (
  userId: number,
  input: z.infer<typeof proxyCallBodySchema>,
  connection: NonNullable<Awaited<ReturnType<typeof apiCatalogConnectionsRepository.getById>>>,
  family: NonNullable<Awaited<ReturnType<typeof apiCatalogConnectionFamiliesRepository.getById>>>,
): Promise<ProxyCallResult> => {
  const base = family.baseUrl.replace(/\/+$/, '');
  const fullUrlString = `${base}${input.path.startsWith('/') ? '' : '/'}${input.path}`;
  assertCatalogOutboundUrl(family.baseUrl, fullUrlString);
  const url = await validateMcpRemoteUrl(fullUrlString);
  if (input.query) {
    for (const [key, value] of Object.entries(input.query)) url.searchParams.set(key, value);
  }

  const headers: Record<string, string> = { Accept: 'application/json' };

  if (connection.authKind === 'api_key') {
    const secret = await getApiCatalogConnectionSecret(connection.id);
    if (!secret) throw new HttpError(403, 'API key is missing for this connection.');
    const config = family.config as ApiCatalogApiKeyConnectionFamilyConfig;
    headers[config.headerName] = secret;
  } else if (connection.authKind === 'oauth2_auth_code') {
    let tokens = await refreshConnectionOAuthTokensIfNeeded(
      connection.id,
      family.id,
      connection.expiresAt,
    );
    if (!tokens) {
      const raw = await getApiCatalogConnectionOAuthTokens(connection.id);
      tokens = raw ? parseStoredOAuthTokens(raw) : null;
    }
    if (!tokens) throw new HttpError(403, 'OAuth tokens are missing for this connection.');
    if (input.requiredScopes?.length) {
      const missing = input.requiredScopes.filter((scope) => !tokens!.grantedScopes.includes(scope));
      if (missing.length > 0) throw new HttpError(403, `Missing OAuth scopes: ${missing.join(', ')}`);
    }
    headers.Authorization = `Bearer ${tokens.accessToken}`;
  } else {
    throw new HttpError(400, 'This connection auth kind cannot be proxied yet.');
  }

  const hasBody = input.body !== undefined && !['GET', 'DELETE'].includes(input.method);
  if (hasBody) headers['Content-Type'] = 'application/json';

  const jsonBody = hasBody ? JSON.stringify(input.body) : undefined;
  const result = await catalogOutboundJsonRequest(input.method, url, headers, jsonBody);
  const outcome = result.status >= 400 ? 'error' : 'ok';
  await logApiCatalogConnectionActivity({
    userId,
    connectionId: connection.id,
    catalogId: connection.catalogId,
    familyId: connection.familyId,
    environment: connection.environment as ApiCatalogConnectionEnvironment,
    action: 'proxy_call',
    httpMethod: input.method,
    httpPath: input.path,
    statusCode: result.status,
    durationMs: result.durationMs,
    outcome,
  });
  return {
    status: result.status,
    headers: result.headers,
    body: result.body,
    truncated: result.truncated,
  };
};