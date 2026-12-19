import { randomUUID } from 'node:crypto';
import type {
  ApiCatalogConnectionFamilyAuthKind,
  ApiCatalogConnectionFamilyConfig,
} from '../../../shared/api/contracts/api-catalog/types';
import { getApiCatalogModels, type ApiCatalogConnectionFamilyAttributes } from './apiCatalogSequelizeModels';
import { deleteApiCatalogConnectionFamilySecrets } from './apiCatalogConnectionFamilyVault';

export type ApiCatalogConnectionFamilyRow = ApiCatalogConnectionFamilyAttributes & {
  config: ApiCatalogConnectionFamilyConfig;
};

const parseConfig = (raw: string, authKind: ApiCatalogConnectionFamilyAuthKind): ApiCatalogConnectionFamilyConfig => {
  const parsed = JSON.parse(raw) as ApiCatalogConnectionFamilyConfig;
  if (authKind === 'oauth2_auth_code' && typeof (parsed as { clientId?: unknown }).clientId === 'string') {
    return parsed;
  }
  if (authKind === 'api_key' && typeof (parsed as { headerName?: unknown }).headerName === 'string') {
    return parsed;
  }
  throw new Error('Invalid connection family config in the database.');
};

const serializeConfig = (config: ApiCatalogConnectionFamilyConfig): string => JSON.stringify(config);

const toRow = (attrs: ApiCatalogConnectionFamilyAttributes): ApiCatalogConnectionFamilyRow => ({
  ...attrs,
  config: parseConfig(attrs.configJson, attrs.authKind as ApiCatalogConnectionFamilyAuthKind),
});

export const apiCatalogConnectionFamiliesRepository = {
  async list(): Promise<ApiCatalogConnectionFamilyRow[]> {
    const rows = await getApiCatalogModels().connectionFamilies.findAll({
      order: [['catalog_id', 'ASC'], ['slug', 'ASC']],
      raw: true,
    });
    return (rows as ApiCatalogConnectionFamilyAttributes[]).map(toRow);
  },

  async getById(id: string): Promise<ApiCatalogConnectionFamilyRow | null> {
    const row = await getApiCatalogModels().connectionFamilies.findByPk(id, { raw: true });
    return row ? toRow(row as ApiCatalogConnectionFamilyAttributes) : null;
  },

  async create(row: {
    catalogId: string;
    slug: string;
    titleKey: string;
    authKind: ApiCatalogConnectionFamilyAuthKind;
    baseUrl: string;
    config: ApiCatalogConnectionFamilyConfig;
    enabled?: boolean;
    actorId?: number | null;
  }): Promise<ApiCatalogConnectionFamilyRow> {
    const id = randomUUID();
    const now = new Date();
    const record = await getApiCatalogModels().connectionFamilies.create({
      id,
      catalogId: row.catalogId,
      slug: row.slug,
      titleKey: row.titleKey,
      authKind: row.authKind,
      baseUrl: row.baseUrl,
      configJson: serializeConfig(row.config),
      enabled: row.enabled ?? true,
      createdAt: now,
      createdBy: row.actorId ?? null,
      updatedAt: now,
      updatedBy: row.actorId ?? null,
    });
    return toRow(record.get({ plain: true }) as ApiCatalogConnectionFamilyAttributes);
  },

  async update(
    id: string,
    patch: {
      titleKey?: string;
      baseUrl?: string;
      enabled?: boolean;
      config?: ApiCatalogConnectionFamilyConfig;
      actorId?: number | null;
    },
  ): Promise<ApiCatalogConnectionFamilyRow | null> {
    const existing = await this.getById(id);
    if (!existing) return null;
    const nextConfig = patch.config ?? existing.config;
    const [count] = await getApiCatalogModels().connectionFamilies.update(
      {
        titleKey: patch.titleKey ?? existing.titleKey,
        baseUrl: patch.baseUrl ?? existing.baseUrl,
        enabled: patch.enabled ?? existing.enabled,
        configJson: serializeConfig(nextConfig),
        updatedAt: new Date(),
        updatedBy: patch.actorId ?? null,
      },
      { where: { id } },
    );
    if (count === 0) return null;
    return this.getById(id);
  },

  async remove(id: string): Promise<boolean> {
    const destroyed = await getApiCatalogModels().connectionFamilies.destroy({ where: { id } });
    if (destroyed > 0) await deleteApiCatalogConnectionFamilySecrets(id);
    return destroyed > 0;
  },
};