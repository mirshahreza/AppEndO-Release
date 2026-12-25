import type {
  OAuthAuthorizationContext,
  OAuthIdentityProviderAdapter,
  OAuthProfileFetchContext,
  OAuthTokenExchangeContext,
  OAuthTokenExchangeResult,
} from '../../../../shared/api/contracts/systemExtensions/types';
import { safeFetch } from '../../../../server/http/safeFetch';
import {
  decodeIdTokenPayload,
  fetchOidcDiscovery,
  OIDC_FETCH_LIMITS,
} from './oidcDiscovery';
import type { mapMicrosoftClaims, mapOidcClaims } from './mapOidcClaims';

type OidcAdapterConfig = {
  extensionId: string;
  label: string;
  defaultScopes: string[];
  mapClaims: typeof mapOidcClaims | typeof mapMicrosoftClaims;
};

const requireIssuerUrl = (issuerUrl?: string): string => {
  const normalized = issuerUrl?.trim() ?? '';
  if (!normalized) {
    throw new Error('issuerUrl is required.');
  }
  return normalized;
};

export const createOidcOAuthAdapter = (config: OidcAdapterConfig): OAuthIdentityProviderAdapter => ({
  extension: {
    type: 'identity-provider',
    providerKind: 'oauth',
    id: config.extensionId,
    label: config.label,
    enabled: true,
    trusted: true,
    signed: true,
    capabilities: ['auth.read', 'auth.callback', 'profile.map', 'claims.map'],
  },
  defaultScopes: config.defaultScopes,
  buildAuthorizationUrl: async (ctx: OAuthAuthorizationContext) => {
    const discovery = await fetchOidcDiscovery(requireIssuerUrl(ctx.issuerUrl));
    const params = new URLSearchParams({
      client_id: ctx.clientId,
      redirect_uri: ctx.redirectUri,
      response_type: 'code',
      scope: ctx.scopes.join(' '),
      state: ctx.state,
      code_challenge: ctx.codeChallenge,
      code_challenge_method: ctx.codeChallengeMethod,
      ...(ctx.forceLogin ? { prompt: 'login', max_age: '0' } : {}),
    });
    return `${discovery.authorization_endpoint}?${params.toString()}`;
  },
  exchangeToken: async (ctx: OAuthTokenExchangeContext): Promise<OAuthTokenExchangeResult> => {
    const discovery = await fetchOidcDiscovery(requireIssuerUrl(ctx.issuerUrl));
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: ctx.code,
      redirect_uri: ctx.redirectUri,
      client_id: ctx.clientId,
      client_secret: ctx.clientSecret,
      code_verifier: ctx.codeVerifier,
    });

    const response = await safeFetch(discovery.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    }, OIDC_FETCH_LIMITS);

    const payload = await response.json() as {
      access_token?: string;
      id_token?: string;
      token_type?: string;
      expires_in?: number;
      refresh_token?: string;
      error?: string;
      error_description?: string;
    };

    const accessToken = payload.access_token?.trim();
    if (!accessToken) {
      throw new Error(payload.error_description?.trim() || payload.error?.trim() || 'OIDC token exchange failed.');
    }

    return {
      accessToken,
      idToken: payload.id_token,
      tokenType: payload.token_type,
      expiresIn: payload.expires_in,
      refreshToken: payload.refresh_token,
    };
  },
  fetchProfile: async (ctx: OAuthProfileFetchContext) => {
    // The issuer comes from the settings only: a token must not choose the server that vouches for it.
    const discovery = await fetchOidcDiscovery(requireIssuerUrl(ctx.issuerUrl));

    if (discovery.userinfo_endpoint) {
      const response = await safeFetch(discovery.userinfo_endpoint, {
        headers: { Authorization: `Bearer ${ctx.accessToken}` },
      }, OIDC_FETCH_LIMITS);
      if (response.ok) {
        const raw = await response.json() as Record<string, unknown>;
        // Entra puts `xms_edov` (the email's domain owner is verified) in the id_token only.
        const idClaims = ctx.idToken ? decodeIdTokenPayload(ctx.idToken) : null;
        const isSameSubject = Boolean(idClaims?.sub) && idClaims?.sub === raw.sub;
        return config.mapClaims(isSameSubject ? { ...idClaims, ...raw } : raw);
      }
    }

    if (ctx.idToken) {
      return config.mapClaims(decodeIdTokenPayload(ctx.idToken));
    }

    throw new Error('OIDC profile could not be resolved from userinfo or id_token.');
  },
  mapClaims: config.mapClaims,
});
