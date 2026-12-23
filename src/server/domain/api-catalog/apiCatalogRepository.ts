import { randomUUID } from 'node:crypto';
import { Op, QueryTypes, type WhereOptions } from 'sequelize';
import {
  isOperationRisk,
  type ApiCatalogCallApproval,
  type ApiCatalogCallLogQuery,
  type ApiCatalogCallOutcome,
  type OperationRisk,
} from '../../../shared/api/contracts/api-catalog/types';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getApiCatalogModels, type ApiCallLogAttributes, type ApiCatalogAttributes } from './apiCatalogSequelizeModels';

/** #321 — reads and writes of the API catalog tables. Catalog rows and overrides are cached briefly. */

const CACHE_TTL_MS = 10_000;

type OverrideRow = { operationId: string; disabled: boolean; risk: OperationRisk | null };

let catalogCache: { at: number; rows: ApiCatalogAttributes[] } | null = null;
let overrideCache: { at: number; rows: Map<string, OverrideRow> } | null = null;

const fresh = (entry: { at: number } | null): boolean => !!entry && Date.now() - entry.at < CACHE_TTL_MS;

export const invalidateApiCatalogCache = (): void => {
  catalogCache = null;
  overrideCache = null;
};

const toActor = (actorId: number | null): number | null => (actorId && Number.isFinite(actorId) ? actorId : null);

export const apiCatalogRepository = {
  async listCatalogs(): Promise<ApiCatalogAttributes[]> {
    if (fresh(catalogCache)) return catalogCache!.rows;
    const rows = await getApiCatalogModels().catalogs.findAll({ order: [['id', 'ASC']], raw: true });
    const normalized = rows.map((row) => ({ ...(row as unknown as ApiCatalogAttributes), attached: Boolean((row as unknown as ApiCatalogAttributes).attached) }));
    catalogCache = { at: Date.now(), rows: normalized };
    return normalized;
  },

  async getCatalogById(catalogId: string): Promise<ApiCatalogAttributes | null> {
    const cached = catalogCache?.rows.find((row) => row.id === catalogId);
    if (cached) return cached;
    const row = await getApiCatalogModels().catalogs.findByPk(catalogId, { raw: true });
    return row ? (row as unknown as ApiCatalogAttributes) : null;
  },

  /** #321 phase 6 — catalog row owned by an installed package (id === packageId). */
  async upsertPackageCatalog(input: {
    packageId: string;
    slug: string;
    titleKey: string;
    sourceKind: 'openapi' | 'mcp';
    ownerKind: 'system' | 'org' | 'personal';
  }): Promise<void> {
    const now = new Date();
    const { catalogs } = getApiCatalogModels();
    const existing = await catalogs.findByPk(input.packageId);
    if (existing) {
      await existing.update({
        slug: input.slug,
        titleKey: input.titleKey,
        ownerKind: input.ownerKind,
        sourceKind: input.sourceKind,
        packageId: input.packageId,
        attached: true,
        updatedAt: now,
      });
    } else {
      await catalogs.create({
        id: input.packageId,
        slug: input.slug,
        titleKey: input.titleKey,
        ownerKind: input.ownerKind,
        sourceKind: input.sourceKind,
        packageId: input.packageId,
        attached: true,
        accessControl: null,
        createdAt: now,
        createdBy: null,
        updatedAt: now,
        updatedBy: null,
      });
    }
    invalidateApiCatalogCache();
  },

  async deletePackageCatalog(packageId: string): Promise<void> {
    const { catalogs } = getApiCatalogModels();
    await catalogs.destroy({ where: { id: packageId, packageId } });
    invalidateApiCatalogCache();
  },

  async setCatalogAttached(catalogId: string, attached: boolean, actorId: number | null): Promise<boolean> {
    const [count] = await getApiCatalogModels().catalogs.update(
      { attached, updatedAt: new Date(), updatedBy: toActor(actorId) },
      { where: { id: catalogId } },
    );
    invalidateApiCatalogCache();
    return count > 0;
  },

  async listOverrides(): Promise<Map<string, OverrideRow>> {
    if (fresh(overrideCache)) return overrideCache!.rows;
    const rows = await getApiCatalogModels().overrides.findAll({ raw: true });
    const map = new Map<string, OverrideRow>();
    for (const raw of rows as unknown as Array<{ operationId: string; disabled: unknown; risk: unknown }>) {
      map.set(raw.operationId, {
        operationId: raw.operationId,
        disabled: Boolean(raw.disabled),
        risk: isOperationRisk(raw.risk) ? raw.risk : null,
      });
    }
    overrideCache = { at: Date.now(), rows: map };
    return map;
  },

  async upsertOverride(operationId: string, disabled: boolean, risk: OperationRisk | null, actorId: number | null): Promise<void> {
    const { overrides } = getApiCatalogModels();
    const now = new Date();
    const existing = await overrides.findByPk(operationId);
    if (!disabled && !risk) {
      if (existing) await existing.destroy();
    } else if (existing) {
      await existing.update({ disabled, risk, updatedAt: now, updatedBy: toActor(actorId) });
    } else {
      await overrides.create({
        operationId, disabled, risk, createdAt: now, createdBy: toActor(actorId), updatedAt: now, updatedBy: toActor(actorId),
      });
    }
    invalidateApiCatalogCache();
  },

  async insertHelpSearchGap(row: { userId: number; query: string; cultureId?: string | null }): Promise<void> {
    await getApiCatalogModels().helpSearchGaps.create({
      id: randomUUID(),
      userId: row.userId,
      query: row.query,
      cultureId: row.cultureId ?? null,
      createdAt: new Date(),
    });
  },

  async insertCallLog(row: {
    userId: number;
    chatSessionId: string | null;
    operationId: string;
    argsRedacted: string | null;
    approval: ApiCatalogCallApproval;
    outcome: ApiCatalogCallOutcome;
    statusCode: number | null;
    durationMs: number | null;
    grantId?: string | null;
    mcpClientId?: string | null;
  }): Promise<void> {
    await getApiCatalogModels().callLog.create({ id: randomUUID(), createdAt: new Date(), ...row });
  },

  /** #243 — writes done under this grant without asking, since the run started. */
  async countPreApprovedCalls(grantId: string, since: Date): Promise<number> {
    return getApiCatalogModels().callLog.count({ where: { grantId, approval: 'pre_approved', createdAt: { [Op.gte]: since } } });
  },

  /** #203 — changes made or tried under this grant since then, asked for or not. */
  async countWritesUnderGrant(grantId: string, since: Date): Promise<number> {
    return getApiCatalogModels().callLog.count({
      where: { grantId, approval: { [Op.in]: ['approved', 'pre_approved'] }, createdAt: { [Op.gte]: since } },
    });
  },

  async listCallLog(query: Required<Pick<ApiCatalogCallLogQuery, 'page' | 'pageSize'>> & ApiCatalogCallLogQuery): Promise<{
    rows: Array<ApiCallLogAttributes & { username: string | null }>;
    totalCount: number;
  }> {
    const where: WhereOptions<ApiCallLogAttributes> = {};
    if (query.userId) Object.assign(where, { userId: query.userId });
    if (query.operationId) Object.assign(where, { operationId: { [Op.like]: `${query.operationId}%` } });
    if (query.outcome) Object.assign(where, { outcome: query.outcome });
    const { callLog } = getApiCatalogModels();
    const totalCount = await callLog.count({ where });
    const rows = await callLog.findAll({
      where,
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      offset: (query.page - 1) * query.pageSize,
      limit: query.pageSize,
      raw: true,
    }) as unknown as ApiCallLogAttributes[];
    const userIds = [...new Set(rows.map((row) => Number(row.userId)).filter((id) => Number.isFinite(id)))];
    const names = new Map<number, string>();
    if (userIds.length > 0) {
      const users = await getControlPlaneSequelize().query<{ id: string | number; username: string | null }>(
        'SELECT id, username FROM base_users WHERE id IN (:ids)',
        { type: QueryTypes.SELECT, replacements: { ids: userIds } },
      );
      for (const user of users) names.set(Number(user.id), user.username ?? '');
    }
    return {
      rows: rows.map((row) => ({ ...row, username: names.get(Number(row.userId)) || null })),
      totalCount,
    };
  },
};
