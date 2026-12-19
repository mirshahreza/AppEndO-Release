import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { BUILT_IN_CATALOG_ID } from '../../../../shared/api/contracts/api-catalog/types';

const holder: { sequelize: Sequelize | null } = { sequelize: null };

const { catalogOutboundJsonRequest } = vi.hoisted(() => ({
  catalogOutboundJsonRequest: vi.fn(),
}));

vi.mock('../apiCatalogOutboundHttp.service', () => ({
  catalogOutboundJsonRequest,
  postCatalogFormUrlEncoded: vi.fn(),
}));

vi.mock('../../ai/mcp/mcpUrlGuard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../ai/mcp/mcpUrlGuard')>();
  return {
    ...actual,
    validateMcpRemoteUrl: vi.fn(async (url: string) => new URL(url)),
  };
});

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => {
    if (!holder.sequelize) throw new Error('test sequelize not ready');
    return holder.sequelize;
  },
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

vi.mock('../../../domain/api-catalog/apiCatalogConnectionVault', () => ({
  setApiCatalogConnectionSecret: vi.fn(),
  getApiCatalogConnectionSecret: vi.fn(),
  getApiCatalogConnectionOAuthTokens: vi.fn(),
  setApiCatalogConnectionOAuthTokens: vi.fn(),
  deleteApiCatalogConnectionSecrets: vi.fn(),
}));

vi.mock('../../../domain/security/credentialVault/credentialVault', () => ({
  setSecret: vi.fn(),
  getSecret: vi.fn(),
  deleteSecretsForOwner: vi.fn(),
}));

describe('api catalog connections integration (sqlite)', () => {
  beforeEach(async () => {
    const { resetApiCatalogModelsForTests, ensureApiCatalogTables } = await import(
      '../../../domain/api-catalog/apiCatalogSequelizeModels',
    );
    resetApiCatalogModelsForTests();
    holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    await ensureApiCatalogTables(holder.sequelize);
  });

  afterEach(async () => {
    await holder.sequelize?.close();
    holder.sequelize = null;
    const { resetApiCatalogModelsForTests } = await import('../../../domain/api-catalog/apiCatalogSequelizeModels');
    resetApiCatalogModelsForTests();
    vi.restoreAllMocks();
  });

  it('audits API key connect and disconnect without storing secrets in activity rows', async () => {
    const { apiCatalogConnectionFamiliesRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository',
    );
    const family = await apiCatalogConnectionFamiliesRepository.create({
      catalogId: BUILT_IN_CATALOG_ID,
      slug: 'demo-key',
      titleKey: 'apiCatalog.catalogs.core.title',
      authKind: 'api_key',
      baseUrl: 'https://api.example.com/v1',
      config: { headerName: 'X-Api-Key' },
      enabled: true,
      actorId: 1,
    });

    const { ApiCatalogUserConnectionsService } = await import('../apiCatalogUserConnections.service');
    const service = new ApiCatalogUserConnectionsService();
    const dto = await service.connectApiKey(42, {
      familyId: family.id,
      environment: 'sandbox',
      apiKey: 'super-secret',
      label: 'Lab',
    });
    await service.disconnect(42, dto.id);

    const { apiCatalogConnectionActivityRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionActivityRepository',
    );
    const events = await apiCatalogConnectionActivityRepository.listForUser(42);
    expect(events.map((e) => e.action).sort()).toEqual(['connect', 'disconnect']);
    expect(JSON.stringify(events)).not.toContain('super-secret');
    expect(events[0]?.httpPath).toBeNull();
  });

  it('routes outbound proxy calls through the shared HTTP executor and audits the call', async () => {
    catalogOutboundJsonRequest.mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { ok: true },
      durationMs: 12,
      truncated: false,
    });

    const { apiCatalogConnectionFamiliesRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionFamiliesRepository',
    );
    const family = await apiCatalogConnectionFamiliesRepository.create({
      catalogId: BUILT_IN_CATALOG_ID,
      slug: 'proxy',
      titleKey: 't',
      authKind: 'api_key',
      baseUrl: 'https://api.example.com/v1',
      config: { headerName: 'X-Api-Key' },
      enabled: true,
      actorId: 1,
    });

    const { apiCatalogConnectionsRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionsRepository',
    );
    const connection = await apiCatalogConnectionsRepository.create({
      catalogId: BUILT_IN_CATALOG_ID,
      familyId: family.id,
      granteeKind: 'user',
      granteeId: '9',
      environment: 'sandbox',
      authKind: 'api_key',
      actorId: 9,
    });

    const { getApiCatalogConnectionSecret } = await import('../../../domain/api-catalog/apiCatalogConnectionVault');
    vi.mocked(getApiCatalogConnectionSecret).mockResolvedValue('key');

    const { proxyUserConnectionCall } = await import('../apiCatalogOutboundProxy.service');
    const result = await proxyUserConnectionCall(9, {
      connectionId: connection.id,
      method: 'GET',
      path: '/widgets',
    });
    expect(result.status).toBe(200);
    expect(catalogOutboundJsonRequest).toHaveBeenCalled();

    const { apiCatalogConnectionActivityRepository } = await import(
      '../../../domain/api-catalog/apiCatalogConnectionActivityRepository',
    );
    const events = await apiCatalogConnectionActivityRepository.listForUser(9);
    expect(events[0]?.action).toBe('proxy_call');
    expect(events[0]?.httpPath).toBe('/widgets');
  });
});