import { beforeEach, describe, expect, it, vi } from 'vitest';

const { safeFetch } = vi.hoisted(() => ({ safeFetch: vi.fn() }));
vi.mock('../../../../../server/http/safeFetch', () => ({ safeFetch }));

import { __resetOidcDiscoveryCacheForTests, fetchOidcDiscovery } from '../../shared/oidcDiscovery';
import { mapMicrosoftClaims, mapOidcClaims } from '../../shared/mapOidcClaims';
import { microsoftOAuthAdapter } from '../adapter';
import { oidcGenericAdapter } from '../../oidc-generic/adapter';

describe('microsoft-oauth adapter', () => {
  it('registers as microsoft-oauth extension', () => {
    expect(microsoftOAuthAdapter.extension.id).toBe('microsoft-oauth');
    expect(microsoftOAuthAdapter.defaultScopes).toContain('openid');
  });

  it('maps Microsoft oid and email claims', () => {
    const claims = mapMicrosoftClaims({
      oid: 'ms-oid-1',
      email: 'user@contoso.com',
      email_verified: true,
      name: 'Contoso User',
    });

    expect(claims.subject).toBe('ms-oid-1');
    expect(claims.email).toBe('user@contoso.com');
    expect(claims.emailVerified).toBe(true);
  });
});

const discoveryOf = (issuer: string, overrides: Record<string, unknown> = {}) => ({
  issuer,
  authorization_endpoint: 'https://idp.example.com/oauth/authorize',
  token_endpoint: 'https://idp.example.com/oauth/token',
  userinfo_endpoint: 'https://idp.example.com/oauth/userinfo',
  ...overrides,
});

beforeEach(() => {
  __resetOidcDiscoveryCacheForTests();
  safeFetch.mockReset();
});

describe('OIDC discovery checks', () => {
  const discover = (issuerUrl: string, document: unknown) => {
    safeFetch.mockImplementation(async () => Response.json(document));
    return fetchOidcDiscovery(issuerUrl);
  };

  it('refuses an issuer that is not the configured one', async () => {
    await expect(discover('https://idp.example.com', discoveryOf('https://evil.example'))).rejects.toThrow('does not match');
    await expect(discover('https://idp.example.com', discoveryOf('https://idp.example.com/other'))).rejects.toThrow('does not match');
    await expect(discover('https://idp.example.com', { ...discoveryOf(''), issuer: undefined })).rejects.toThrow('does not match');
    await expect(discover('https://idp.example.com', discoveryOf('https://idp.example.com/'))).resolves.toBeTruthy();
  });

  it('accepts the tenant issuer of the shared Microsoft addresses only', async () => {
    const template = 'https://login.microsoftonline.com/{tenantid}/v2.0';
    await expect(discover('https://login.microsoftonline.com/common/v2.0', discoveryOf(template))).resolves.toBeTruthy();
    await expect(discover('https://login.microsoftonline.com/some-tenant/v2.0', discoveryOf(template))).rejects.toThrow('does not match');
  });

  it('needs https for the issuer and for every endpoint', async () => {
    await expect(discover('http://idp.example.com', discoveryOf('http://idp.example.com'))).rejects.toThrow('https');
    expect(safeFetch).not.toHaveBeenCalled();
    for (const field of ['authorization_endpoint', 'token_endpoint', 'userinfo_endpoint']) {
      await expect(discover('https://idp.example.com', discoveryOf('https://idp.example.com', { [field]: 'http://10.0.0.1/x' }))).rejects.toThrow('https');
    }
  });

  it('does not take the issuer from a token', async () => {
    const claims = Buffer.from(JSON.stringify({ iss: 'https://evil.example', sub: '1' })).toString('base64url');
    await expect(oidcGenericAdapter.fetchProfile({ accessToken: 'a', idToken: `x.${claims}.x` })).rejects.toThrow('issuerUrl is required');
    expect(safeFetch).not.toHaveBeenCalled();
  });
});

describe('oidc-generic adapter', () => {
  it('registers as oidc-generic extension', () => {
    expect(oidcGenericAdapter.extension.id).toBe('oidc-generic');
  });

  it('maps standard OIDC claims', () => {
    const claims = mapOidcClaims({
      sub: 'oidc-sub',
      email: 'user@example.com',
      email_verified: true,
      given_name: 'Test',
      family_name: 'User',
    });

    expect(claims.subject).toBe('oidc-sub');
    expect(claims.email).toBe('user@example.com');
    expect(claims.emailVerified).toBe(true);
    expect(claims.givenName).toBe('Test');
  });

  it('builds authorization URL from mocked discovery', async () => {
    safeFetch.mockImplementation(async () => Response.json(discoveryOf('https://idp.example.com')));

    const url = await oidcGenericAdapter.buildAuthorizationUrl({
      providerId: 'oidc-dev',
      redirectUri: 'http://localhost:3000/api/auth/oauth/oidc-dev/callback',
      state: 'session.state',
      codeChallenge: 'challenge',
      codeChallengeMethod: 'S256',
      clientId: 'oidc-client',
      scopes: oidcGenericAdapter.defaultScopes,
      issuerUrl: 'https://idp.example.com',
    });

    expect(url).toContain('https://idp.example.com/oauth/authorize');
    expect(url).toContain('code_challenge=challenge');
    const discovery = await fetchOidcDiscovery('https://idp.example.com');
    expect(discovery.token_endpoint).toContain('/oauth/token');
  });
});
