import { describe, expect, it, vi } from 'vitest';
import { ApiCatalogUserConnectionsService } from '../apiCatalogUserConnections.service';

vi.mock('../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository', () => ({
  apiCatalogConnectionFamiliesRepository: {
    list: vi.fn(async () => ([
      {
        id: 'a', slug: 'on', titleKey: 'k.on', authKind: 'api_key', enabled: true, catalogId: 'c',
      },
      {
        id: 'b', slug: 'off', titleKey: 'k.off', authKind: 'oauth2_auth_code', enabled: false, catalogId: 'c',
      },
    ])),
  },
}));

describe('ApiCatalogUserConnectionsService.listConnectableFamilies', () => {
  it('returns only enabled families with public fields', async () => {
    const service = new ApiCatalogUserConnectionsService();
    const items = await service.listConnectableFamilies();
    expect(items).toEqual([{
      id: 'a',
      slug: 'on',
      titleKey: 'k.on',
      authKind: 'api_key',
    }]);
  });
});