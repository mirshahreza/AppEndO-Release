import { safeFetch } from '../../../../server/http/safeFetch';

/** One place for the limits of every request to an identity provider. */
export const OIDC_FETCH_LIMITS = { timeoutMs: 15_000, maxBytes: 1_000_000 };

type OidcDiscoveryDocument = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const discoveryCache = new Map<string, { doc: OidcDiscoveryDocument; expiresAt: number }>();

const normalizeIssuerUrl = (issuerUrl: string): string => issuerUrl.trim().replace(/\/+$/, '');

/** The shared Microsoft addresses answer with the issuer of the tenant, not with their own address. */
const MICROSOFT_SHARED_ISSUERS: Readonly<Record<string, string>> = {
  'https://login.microsoftonline.com/common/v2.0': 'https://login.microsoftonline.com/{tenantid}/v2.0',
  'https://login.microsoftonline.com/organizations/v2.0': 'https://login.microsoftonline.com/{tenantid}/v2.0',
  'https://login.microsoftonline.com/consumers/v2.0': 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0',
};

const requireHttps = (address: string, field: string): string => {
  if (!URL.canParse(address) || new URL(address).protocol !== 'https:') {
    throw new Error(`OIDC ${field} must be an https address.`);
  }
  return address;
};

export const __resetOidcDiscoveryCacheForTests = (): void => {
  discoveryCache.clear();
};

export const fetchOidcDiscovery = async (issuerUrl: string): Promise<OidcDiscoveryDocument> => {
  const normalized = normalizeIssuerUrl(issuerUrl);
  if (!normalized) {
    throw new Error('issuerUrl is required.');
  }

  const cached = discoveryCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.doc;
  }

  requireHttps(normalized, 'issuerUrl');
  const response = await safeFetch(`${normalized}/.well-known/openid-configuration`, undefined, OIDC_FETCH_LIMITS);
  if (!response.ok) {
    throw new Error(`OIDC discovery returned HTTP ${response.status}.`);
  }

  const payload = await response.json() as Record<string, unknown>;
  const authorizationEndpoint = String(payload.authorization_endpoint ?? '').trim();
  const tokenEndpoint = String(payload.token_endpoint ?? '').trim();
  const issuer = String(payload.issuer ?? '').trim();

  if (!authorizationEndpoint || !tokenEndpoint) {
    throw new Error('OIDC discovery document is missing authorization or token endpoint.');
  }

  if (normalizeIssuerUrl(issuer) !== (MICROSOFT_SHARED_ISSUERS[normalized] ?? normalized)) {
    throw new Error('OIDC discovery issuer does not match the configured issuerUrl.');
  }

  const doc: OidcDiscoveryDocument = {
    issuer,
    authorization_endpoint: requireHttps(authorizationEndpoint, 'authorization_endpoint'),
    token_endpoint: requireHttps(tokenEndpoint, 'token_endpoint'),
    userinfo_endpoint: typeof payload.userinfo_endpoint === 'string' && payload.userinfo_endpoint.trim()
      ? requireHttps(payload.userinfo_endpoint.trim(), 'userinfo_endpoint')
      : undefined,
    jwks_uri: typeof payload.jwks_uri === 'string' ? payload.jwks_uri.trim() : undefined,
  };

  discoveryCache.set(normalized, { doc, expiresAt: Date.now() + CACHE_TTL_MS });
  return doc;
};

export const decodeIdTokenPayload = (idToken: string): Record<string, unknown> => {
  const parts = idToken.split('.');
  if (parts.length < 2) {
    throw new Error('Invalid id_token format.');
  }
  const payload = Buffer.from(parts[1], 'base64url').toString('utf8');
  return JSON.parse(payload) as Record<string, unknown>;
};

export const testOidcDiscoveryReachability = async (
  issuerUrl: string,
  clientId: string,
  label: string,
): Promise<{ ok: boolean; message: string }> => {
  const trimmedClientId = clientId.trim();
  if (!trimmedClientId) {
    return { ok: false, message: 'clientId is required.' };
  }
  if (!issuerUrl.trim()) {
    return { ok: false, message: 'issuerUrl is required.' };
  }

  try {
    const discovery = await fetchOidcDiscovery(issuerUrl);
    return {
      ok: true,
      message: `Config shape OK — ${label} OIDC discovery reachable (issuer: ${discovery.issuer}).`,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : `${label} OIDC discovery request failed.`,
    };
  }
};
