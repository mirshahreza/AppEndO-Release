import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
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
});