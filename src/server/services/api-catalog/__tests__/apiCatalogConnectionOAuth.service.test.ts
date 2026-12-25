import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { PKG_VERTICAL_PRIMARY_CATALOG_ID } from '../../../../shared/api/contracts/api-catalog/types';

vi.mock('../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository', () => ({
  apiCatalogConnectionFamiliesRepository: {
    getById: vi.fn(),
  },
}));

vi.mock('../../../domain/api-catalog/apiCatalogConnectionFamilyVault', () => ({
  getApiCatalogConnectionFamilyAdminSecret: vi.fn(),
}));

describe('apiCatalogConnectionOAuth.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    const { __resetApiCatalogOAuthSessionsForTests } = await import('../apiCatalogConnectionOAuth.service');
    __resetApiCatalogOAuthSessionsForTests();
  });

  it('returns an authorize URL with PKCE when the family requires it', async () => {
    const familyId = randomUUID();
    const { apiCatalogConnectionFamiliesRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository',
    );
    const { getApiCatalogConnectionFamilyAdminSecret } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionFamilyVault',
    );
    vi.mocked(apiCatalogConnectionFamiliesRepository.getById).mockResolvedValue({
      id: familyId,
      catalogId: PKG_VERTICAL_PRIMARY_CATALOG_ID,
      slug: 'github-dev',
      titleKey: 't',
      authKind: 'oauth2_auth_code',
      baseUrl: 'https://api.github.com',
      enabled: true,
      config: {
        clientId: 'cid',
        authorizationUrl: 'https://example.com/oauth/authorize',
        tokenUrl: 'https://example.com/oauth/token',
        scopes: ['read'],
        usePkce: true,
      },
      configJson: '{}',
      createdAt: new Date(),
      createdBy: null,
      updatedAt: new Date(),
      updatedBy: null,
    });
    vi.mocked(getApiCatalogConnectionFamilyAdminSecret).mockResolvedValue('secret');

    const { startApiCatalogOAuth } = await import('../apiCatalogConnectionOAuth.service');
    const { authorizeUrl, sessionId } = await startApiCatalogOAuth(7, familyId, { environment: 'sandbox' });
    expect(sessionId).toBeTruthy();
    expect(authorizeUrl).toContain('code_challenge=');
    expect(authorizeUrl).toContain('client_id=cid');
  });

  const startSession = async () => {
    const { apiCatalogConnectionFamiliesRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository',
    );
    const { getApiCatalogConnectionFamilyAdminSecret } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionFamilyVault',
    );
    vi.mocked(apiCatalogConnectionFamiliesRepository.getById).mockResolvedValue({
      id: 'family-1',
      enabled: true,
      authKind: 'oauth2_auth_code',
      config: {
        clientId: 'cid',
        authorizationUrl: 'https://example.com/oauth/authorize',
        tokenUrl: 'https://example.com/oauth/token',
        scopes: ['read'],
        usePkce: false,
      },
    } as never);
    vi.mocked(getApiCatalogConnectionFamilyAdminSecret).mockResolvedValue('secret');
    const service = await import('../apiCatalogConnectionOAuth.service');
    const { authorizeUrl, sessionId } = await service.startApiCatalogOAuth(7, 'family-1', { environment: 'sandbox' });
    return { service, sessionId, state: new URL(authorizeUrl).searchParams.get('state') ?? '' };
  };

  it('refuses an error callback whose state it never issued', async () => {
    const { service, sessionId } = await startSession();
    await expect(service.completeApiCatalogOAuthCallback('', 'made-up.state', 'access_denied')).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.completeApiCatalogOAuthCallback('', `${sessionId}.wrong`, 'access_denied')).rejects.toMatchObject({ statusCode: 400 });
    // The forged callback leaves the real session waiting.
    expect(service.getApiCatalogOAuthSessionStatus(sessionId)).toEqual({ status: 'pending' });
  });

  it('answers a provider error with a fixed code, never the text of the provider', async () => {
    const { service, sessionId, state } = await startSession();
    const { result } = await service.completeApiCatalogOAuthCallback('', state, '</script><script>alert(1)</script>');
    expect(result).toEqual({ status: 'error', error: 'oauth_provider_error' });
    expect(service.getApiCatalogOAuthSessionStatus(sessionId)).toEqual(result);
  });

  it('writes a page whose script a value cannot break out of', async () => {
    const { buildApiCatalogOAuthCallbackHtml } = await import('../apiCatalogConnectionOAuth.service');
    const html = buildApiCatalogOAuthCallbackHtml('</script><img src=x onerror=alert(1)>', {
      status: 'error',
      error: '</script><script>alert(1)</script>',
    }, 'nonce-value');
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toContain('<img');
    expect(html).toContain('<script nonce="nonce-value">');
  });

  it('serves the callback under a policy that only runs its own script', async () => {
    const { default: express } = await import('express');
    const { mountApiCatalogOAuthCallbackRoute } = await import('../../../routes/api-catalog-user.routes');
    const app = express();
    mountApiCatalogOAuthCallbackRoute(app);
    const { state } = await startSession();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const { port } = server.address() as AddressInfo;
      const query = new URLSearchParams({ error: 'x', error_description: '</script><script>alert(1)</script>', state });
      const response = await fetch(`http://127.0.0.1:${port}/api/api-catalog/user/oauth/callback?${query}`);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(body).not.toContain('alert(1)');
      const nonce = /<script nonce="([^"]+)">/.exec(body)?.[1];
      expect(nonce).toBeTruthy();
      expect(response.headers.get('content-security-policy')).toContain(`script-src 'nonce-${nonce}'`);
    } finally {
      server.close();
    }
  });
});
