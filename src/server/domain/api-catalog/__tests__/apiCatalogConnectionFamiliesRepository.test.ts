import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { PKG_VERTICAL_PRIMARY_CATALOG_ID } from '../../../../shared/api/contracts/api-catalog/types';

const holder: { sequelize: Sequelize | null } = { sequelize: null };

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => {
    if (!holder.sequelize) throw new Error('test sequelize not ready');
    return holder.sequelize;
  },
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

vi.mock('../../security/credentialVault/credentialVault', () => ({
  setSecret: vi.fn(),
  getSecret: vi.fn(),
  deleteSecretsForOwner: vi.fn(),
}));

describe('apiCatalogConnectionFamiliesRepository on sqlite', () => {
  beforeEach(async () => {
    const { resetApiCatalogModelsForTests, ensureApiCatalogTables } = await import('../apiCatalogSequelizeModels');
    resetApiCatalogModelsForTests();
    holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    await ensureApiCatalogTables(holder.sequelize);
  });

  afterEach(async () => {
    await holder.sequelize?.close();
    holder.sequelize = null;
    const { resetApiCatalogModelsForTests } = await import('../apiCatalogSequelizeModels');
    resetApiCatalogModelsForTests();
  });

  it('creates and lists families without secrets in the row', async () => {
    const { apiCatalogConnectionFamiliesRepository } = await import('../apiCatalogConnectionFamiliesRepository');
    await apiCatalogConnectionFamiliesRepository.create({
      catalogId: PKG_VERTICAL_PRIMARY_CATALOG_ID,
      slug: 'github-dev',
      titleKey: 'apiCatalog.families.githubDev.title',
      authKind: 'oauth2_auth_code',
      baseUrl: 'https://api.github.com',
      config: {
        clientId: 'test-client',
        authorizationUrl: 'https://github.com/login/oauth/authorize',
        tokenUrl: 'https://github.com/login/oauth/access_token',
        scopes: ['read:user'],
        usePkce: true,
      },
    });
    const listed = await apiCatalogConnectionFamiliesRepository.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.config).toMatchObject({ clientId: 'test-client' });
    expect(listed[0]?.catalogId).toBe(PKG_VERTICAL_PRIMARY_CATALOG_ID);
  });
});