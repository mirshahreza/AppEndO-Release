import { randomUUID } from 'node:crypto';
import { Op, UniqueConstraintError, type WhereOptions } from 'sequelize';
import type { ApiCatalogQuotaDto, ApiCatalogQuotaInput } from '../../../shared/api/contracts/api-catalog/types';
import {
  getApiCatalogModels,
  type ApiCallLogAttributes,
  type ApiCallQuotaAttributes,
  type ApiConnectionActivityAttributes,
  type ApiIdempotencyKeyAttributes,
} from './apiCatalogSequelizeModels';

/**
 * #582 — reads and writes of the idempotency keys and call quotas (specs/api-catalog/phase-6/limits.md).
 * Quotas are counted from the ledgers that already exist: the EndO call log for operations and the
 * connection activity for the outbound proxy. Quota rules are cached briefly, like the overrides.
 */

const QUOTA_CACHE_TTL_MS = 10_000;
let quotaCache: { at: number; rows: ApiCatalogQuotaDto[] } | null = null;

export const invalidateApiCatalogQuotaCache = (): void => {
  quotaCache = null;
};

const toActor = (actorId: number | null): number | null => (actorId && Number.isFinite(actorId) ? actorId : null);

const toQuotaDto = (row: ApiCallQuotaAttributes): ApiCatalogQuotaDto => ({
  id: row.id,
  scopeKind: row.scopeKind as ApiCatalogQuotaDto['scopeKind'],
  scopeValue: row.scopeValue,
  target: row.target as ApiCatalogQuotaDto['target'],
  pattern: row.pattern,
  maxCalls: Number(row.maxCalls),
  windowSeconds: Number(row.windowSeconds),
  enabled: Boolean(row.enabled),
  updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
});

/** `*` matches all; `prefix.*` matches ids under the prefix; anything else is exact. */
const patternWhere = (column: string, pattern: string): Record<string, unknown> => {
  if (pattern === '*') return {};
  if (pattern.endsWith('.*')) return { [column]: { [Op.like]: `${pattern.slice(0, -1)}%` } };
  return { [column]: pattern };
};

export type IdempotencyKeyRow = ApiIdempotencyKeyAttributes;

export const apiCatalogCallLimitsRepository = {
  async findIdempotencyKey(userId: number, scope: string, idemKey: string): Promise<IdempotencyKeyRow | null> {
    const row = await getApiCatalogModels().idempotencyKeys.findOne({ where: { userId, scope, idemKey }, raw: true });
    return row ? (row as unknown as IdempotencyKeyRow) : null;
  },

  /** Inserts a pending key. Returns its id, or null when another call holds the same key. */
  async claimIdempotencyKey(input: {
    userId: number;
    scope: string;
    idemKey: string;
    argsHash: string;
    ttlMs: number;
  }): Promise<string | null> {
    const id = randomUUID();
    const now = new Date();
    try {
      await getApiCatalogModels().idempotencyKeys.create({
        id,
        userId: input.userId,
        scope: input.scope,
        idemKey: input.idemKey,
        argsHash: input.argsHash,
        state: 'pending',
        statusCode: null,
        responseJson: null,
        createdAt: now,
        expiresAt: new Date(now.getTime() + input.ttlMs),
      });
      return id;
    } catch (error) {
      if (error instanceof UniqueConstraintError) return null;
      throw error;
    }
  },

  async completeIdempotencyKey(id: string, statusCode: number, responseJson: string): Promise<void> {
    await getApiCatalogModels().idempotencyKeys.update({ state: 'done', statusCode, responseJson }, { where: { id } });
  },

  async deleteIdempotencyKey(id: string): Promise<void> {
    await getApiCatalogModels().idempotencyKeys.destroy({ where: { id } });
  },

  async deleteExpiredIdempotencyKeys(now: Date = new Date()): Promise<number> {
    return getApiCatalogModels().idempotencyKeys.destroy({ where: { expiresAt: { [Op.lt]: now } } });
  },

  async listQuotas(): Promise<ApiCatalogQuotaDto[]> {
    if (quotaCache && Date.now() - quotaCache.at < QUOTA_CACHE_TTL_MS) return quotaCache.rows;
    const rows = await getApiCatalogModels().callQuotas.findAll({ order: [['id', 'ASC']], raw: true });
    const dtos = (rows as unknown as ApiCallQuotaAttributes[]).map(toQuotaDto);
    quotaCache = { at: Date.now(), rows: dtos };
    return dtos;
  },

  async getQuota(id: string): Promise<ApiCatalogQuotaDto | null> {
    const row = await getApiCatalogModels().callQuotas.findByPk(id, { raw: true });
    return row ? toQuotaDto(row as unknown as ApiCallQuotaAttributes) : null;
  },

  async createQuota(input: ApiCatalogQuotaInput, actorId: number | null): Promise<ApiCatalogQuotaDto> {
    const now = new Date();
    const row = {
      id: randomUUID(),
      ...input,
      createdAt: now,
      createdBy: toActor(actorId),
      updatedAt: now,
      updatedBy: toActor(actorId),
    };
    await getApiCatalogModels().callQuotas.create(row);
    invalidateApiCatalogQuotaCache();
    return toQuotaDto(row);
  },

  async updateQuota(id: string, input: ApiCatalogQuotaInput, actorId: number | null): Promise<ApiCatalogQuotaDto | null> {
    const [count] = await getApiCatalogModels().callQuotas.update(
      { ...input, updatedAt: new Date(), updatedBy: toActor(actorId) },
      { where: { id } },
    );
    invalidateApiCatalogQuotaCache();
    return count > 0 ? this.getQuota(id) : null;
  },

  async deleteQuota(id: string): Promise<boolean> {
    const count = await getApiCatalogModels().callQuotas.destroy({ where: { id } });
    invalidateApiCatalogQuotaCache();
    return count > 0;
  },

  /** Operation calls that reached the app (ok or error) since the given time. Refusals and replays do not count. */
  async countOperationCalls(userId: number, since: Date, pattern: string): Promise<number> {
    const where = {
      userId,
      createdAt: { [Op.gte]: since },
      outcome: { [Op.in]: ['ok', 'error'] },
      ...patternWhere('operationId', pattern),
    } as WhereOptions<ApiCallLogAttributes>;
    return getApiCatalogModels().callLog.count({ where });
  },

  /** Outbound proxy calls since the given time; the pattern matches the catalog id. */
  async countProxyCalls(userId: number, since: Date, pattern: string): Promise<number> {
    const where = {
      userId,
      action: 'proxy_call',
      createdAt: { [Op.gte]: since },
      outcome: { [Op.in]: ['ok', 'error'] },
      ...patternWhere('catalogId', pattern),
    } as WhereOptions<ApiConnectionActivityAttributes>;
    return getApiCatalogModels().connectionActivity.count({ where });
  },
};
