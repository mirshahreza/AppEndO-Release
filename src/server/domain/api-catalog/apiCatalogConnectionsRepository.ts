import { randomUUID } from 'node:crypto';
import type {
  ApiCatalogConnectionAuthKind,
  ApiCatalogConnectionEnvironment,
  ApiCatalogConnectionGranteeKind,
  ApiCatalogConnectionStatus,
} from '../../../shared/api/contracts/api-catalog/types';
import { getApiCatalogModels, type ApiCatalogConnectionAttributes } from './apiCatalogSequelizeModels';
import { deleteApiCatalogConnectionSecrets } from './apiCatalogConnectionVault';

export type ApiCatalogConnectionRow = ApiCatalogConnectionAttributes;

export const apiCatalogConnectionsRepository = {
  async create(row: {
    catalogId: string;
    familyId?: string | null;
    granteeKind: ApiCatalogConnectionGranteeKind;
    granteeId: string;
    environment: ApiCatalogConnectionEnvironment;
    authKind: ApiCatalogConnectionAuthKind;
    status?: ApiCatalogConnectionStatus;
    label?: string | null;
    expiresAt?: Date | null;
    actorId?: number | null;
  }): Promise<ApiCatalogConnectionRow> {
    const id = randomUUID();
    const now = new Date();
    const record = await getApiCatalogModels().connections.create({
      id,
      catalogId: row.catalogId,
      familyId: row.familyId ?? null,
      granteeKind: row.granteeKind,
      granteeId: row.granteeId,
      environment: row.environment,
      authKind: row.authKind,
      status: row.status ?? 'connected',
      label: row.label ?? null,
      connectedAt: now,
      expiresAt: row.expiresAt ?? null,
      createdAt: now,
      createdBy: row.actorId ?? null,
      updatedAt: now,
      updatedBy: row.actorId ?? null,
    });
    return record.get({ plain: true }) as ApiCatalogConnectionRow;
  },

  async getById(id: string): Promise<ApiCatalogConnectionRow | null> {
    const row = await getApiCatalogModels().connections.findByPk(id, { raw: true });
    return row ? (row as ApiCatalogConnectionRow) : null;
  },

  async findForFamilyGrantee(
    familyId: string,
    granteeKind: ApiCatalogConnectionGranteeKind,
    granteeId: string,
    environment: ApiCatalogConnectionEnvironment,
  ): Promise<ApiCatalogConnectionRow | null> {
    const row = await getApiCatalogModels().connections.findOne({
      where: { familyId, granteeKind, granteeId, environment },
      raw: true,
    });
    return row ? (row as ApiCatalogConnectionRow) : null;
  },

  async listForGrantee(
    granteeKind: ApiCatalogConnectionGranteeKind,
    granteeId: string,
  ): Promise<ApiCatalogConnectionRow[]> {
    const rows = await getApiCatalogModels().connections.findAll({
      where: { granteeKind, granteeId },
      order: [['catalog_id', 'ASC'], ['environment', 'ASC']],
      raw: true,
    });
    return rows as ApiCatalogConnectionRow[];
  },

  async setStatus(
    id: string,
    status: ApiCatalogConnectionStatus,
    actorId: number | null,
    expiresAt?: Date | null,
  ): Promise<boolean> {
    const [count] = await getApiCatalogModels().connections.update(
      {
        status,
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        updatedAt: new Date(),
        updatedBy: actorId,
      },
      { where: { id } },
    );
    return count > 0;
  },

  async remove(id: string): Promise<boolean> {
    const destroyed = await getApiCatalogModels().connections.destroy({ where: { id } });
    if (destroyed > 0) await deleteApiCatalogConnectionSecrets(id);
    return destroyed > 0;
  },
};