import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { BUILT_IN_CATALOG_ID } from '../../../../shared/api/contracts/api-catalog/types';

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

describe('apiCatalogConnectionsRepository on sqlite', () => {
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

  it('creates, lists, updates status and removes a connection without storing secrets in the row', async () => {
    const { apiCatalogConnectionsRepository } = await import('../apiCatalogConnectionsRepository');
    const { deleteSecretsForOwner } = await import('../../security/credentialVault/credentialVault');
    const created = await apiCatalogConnectionsRepository.create({
      catalogId: BUILT_IN_CATALOG_ID,
      familyId: randomUUID(),
      granteeKind: 'user',
      granteeId: '42',
      environment: 'sandbox',
      authKind: 'api_key',
      label: 'Test',
      actorId: 1,
    });
    expect(created.id).toBeTruthy();
    expect(created.status).toBe('connected');
    const listed = await apiCatalogConnectionsRepository.listForGrantee('user', '42');
    expect(listed).toHaveLength(1);
    expect(await apiCatalogConnectionsRepository.setStatus(created.id, 'disconnected', 1)).toBe(true);
    expect(await apiCatalogConnectionsRepository.remove(created.id)).toBe(true);
    expect(deleteSecretsForOwner).toHaveBeenCalledWith('api_catalog_connection', created.id);
  });
});