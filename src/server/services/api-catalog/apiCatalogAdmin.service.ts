import { z } from 'zod';
import {
  API_CATALOG_QUOTA_MAX_WINDOW_SECONDS,
  API_CATALOG_QUOTA_PATTERN,
  API_CATALOG_QUOTA_SCOPE_KINDS,
  API_CATALOG_QUOTA_TARGETS,
  OPERATION_RISKS,
  compareRisk,
  type ApiCatalogCallLogPageDto,
  type ApiCatalogCallLogQuery,
  type ApiCatalogDto,
  type ApiCatalogOperationDto,
  type ApiCatalogOwnerKind,
  type ApiCatalogQuotaDto,
  type ApiCatalogQuotaInput,
  type ApiCatalogSettingsDto,
  type ApiCatalogSourceKind,
} from '../../../shared/api/contracts/api-catalog/types';
import { HttpError } from '../../errors/HttpError';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { apiCatalogCallLimitsRepository } from '../../domain/api-catalog/apiCatalogCallLimitsRepository';
import { getAiSettings, mergeAiAgentSettings } from '../../db/aiSettingsStore';
import { loadMcpClientNames } from '../ai/mcpClients.service';
import { awaitBuiltInOperationsRegistered } from './builtInOperations';
import { effectiveRisk, operationRegistry } from './operationRegistry';
import { ensureRuntimeOperationsFresh } from './runtimeOperations';

/** #321 — admin side of the API catalog: master switch, attach/detach, overrides, call log. */

const DEFAULT_CALL_LOG_PAGE_SIZE = 50;
const MAX_CALL_LOG_PAGE_SIZE = 200;

export const settingsBodySchema = z.object({ enabled: z.boolean() }).strict();
export const attachedBodySchema = z.object({ attached: z.boolean() }).strict();
export const overrideBodySchema = z.object({
  disabled: z.boolean(),
  risk: z.enum(OPERATION_RISKS).nullable(),
}).strict();

/** #582 — one call quota rule. */
export const quotaBodySchema = z.object({
  scopeKind: z.enum(API_CATALOG_QUOTA_SCOPE_KINDS),
  scopeValue: z.string().trim().max(128).default(''),
  target: z.enum(API_CATALOG_QUOTA_TARGETS),
  pattern: z.string().trim().min(1).max(200).regex(API_CATALOG_QUOTA_PATTERN, 'pattern must be *, an id, or a prefix ending in .*'),
  maxCalls: z.number().int().min(1).max(1_000_000),
  windowSeconds: z.number().int().min(1).max(API_CATALOG_QUOTA_MAX_WINDOW_SECONDS),
  enabled: z.boolean().default(true),
}).strict().superRefine((value, context) => {
  if (value.scopeKind === 'everyone' && value.scopeValue) {
    context.addIssue({ code: 'custom', path: ['scopeValue'], message: 'must be empty for everyone' });
  }
  if (value.scopeKind === 'role' && !/^[A-Za-z0-9_-]{1,128}$/.test(value.scopeValue)) {
    context.addIssue({ code: 'custom', path: ['scopeValue'], message: 'must be a role name' });
  }
  if (value.scopeKind === 'user' && !/^[1-9][0-9]{0,18}$/.test(value.scopeValue)) {
    context.addIssue({ code: 'custom', path: ['scopeValue'], message: 'must be a user id' });
  }
});

const normalizeQuota = (input: z.infer<typeof quotaBodySchema>): ApiCatalogQuotaInput => ({
  ...input,
  scopeValue: input.scopeKind === 'role' ? input.scopeValue.toUpperCase() : input.scopeValue,
});

const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '));
  }
  return parsed.data;
};

const toIso = (value: unknown): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const positiveInt = (value: unknown, fallback: number, max: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, max) : fallback;
};

export class ApiCatalogAdminService {
  constructor(private readonly settingsPath: string) {}

  private isEnabled(): boolean {
    return getAiSettings(this.settingsPath).agent.apiCatalogEnabled !== false;
  }

  async getSettings(): Promise<ApiCatalogSettingsDto> {
    await awaitBuiltInOperationsRegistered();
    await ensureRuntimeOperationsFresh();
    const counts = new Map<string, number>();
    for (const operation of operationRegistry.list()) {
      counts.set(operation.catalogId, (counts.get(operation.catalogId) ?? 0) + 1);
    }
    const catalogs: ApiCatalogDto[] = (await apiCatalogRepository.listCatalogs()).map((row) => ({
      id: row.id,
      slug: row.slug,
      titleKey: row.titleKey,
      ownerKind: row.ownerKind as ApiCatalogOwnerKind,
      sourceKind: row.sourceKind as ApiCatalogSourceKind,
      packageId: row.packageId,
      attached: row.attached,
      operationCount: counts.get(row.id) ?? 0,
      updatedAt: toIso(row.updatedAt),
    }));
    return { enabled: this.isEnabled(), catalogs };
  }

  async setEnabled(body: unknown): Promise<ApiCatalogSettingsDto> {
    const { enabled } = parseBody(settingsBodySchema, body);
    await mergeAiAgentSettings(this.settingsPath, { apiCatalogEnabled: enabled });
    return this.getSettings();
  }

  async setAttached(catalogId: string, body: unknown, actorId: number | null): Promise<ApiCatalogSettingsDto> {
    const { attached } = parseBody(attachedBodySchema, body);
    const found = await apiCatalogRepository.setCatalogAttached(catalogId, attached, actorId);
    if (!found) throw new HttpError(404, `Catalog "${catalogId}" was not found.`);
    return this.getSettings();
  }

  async listOperations(): Promise<ApiCatalogOperationDto[]> {
    await awaitBuiltInOperationsRegistered();
    await ensureRuntimeOperationsFresh();
    const overrides = await apiCatalogRepository.listOverrides();
    return operationRegistry.list().map((operation) => {
      const override = overrides.get(operation.id) ?? null;
      const route = operation.routes[0]!;
      return {
        id: operation.id,
        catalogId: operation.catalogId,
        titleKey: operation.titleKey,
        summary: operation.summary,
        method: route.method,
        path: route.path,
        risk: operation.risk,
        effectiveRisk: effectiveRisk(operation, override),
        disabled: override?.disabled ?? false,
        overrideRisk: override?.risk ?? null,
      };
    });
  }

  async setOverride(operationId: string, body: unknown, actorId: number | null): Promise<ApiCatalogOperationDto> {
    await awaitBuiltInOperationsRegistered();
    await ensureRuntimeOperationsFresh();
    const operation = operationRegistry.get(operationId);
    if (!operation) throw new HttpError(404, `Operation "${operationId}" was not found.`);
    const { disabled, risk } = parseBody(overrideBodySchema, body);
    if (risk && compareRisk(risk, operation.risk) < 0) {
      throw new HttpError(400, `An override can only raise the risk: "${operationId}" is "${operation.risk}".`);
    }
    const storedRisk = risk && risk !== operation.risk ? risk : null;
    await apiCatalogRepository.upsertOverride(operationId, disabled, storedRisk, actorId);
    const updated = (await this.listOperations()).find((item) => item.id === operationId);
    return updated!;
  }

  async listQuotas(): Promise<ApiCatalogQuotaDto[]> {
    return apiCatalogCallLimitsRepository.listQuotas();
  }

  async createQuota(body: unknown, actorId: number | null): Promise<ApiCatalogQuotaDto> {
    return apiCatalogCallLimitsRepository.createQuota(normalizeQuota(parseBody(quotaBodySchema, body)), actorId);
  }

  async updateQuota(id: string, body: unknown, actorId: number | null): Promise<ApiCatalogQuotaDto> {
    const updated = await apiCatalogCallLimitsRepository.updateQuota(id, normalizeQuota(parseBody(quotaBodySchema, body)), actorId);
    if (!updated) throw new HttpError(404, `Quota "${id}" was not found.`);
    return updated;
  }

  async deleteQuota(id: string): Promise<void> {
    if (!(await apiCatalogCallLimitsRepository.deleteQuota(id))) throw new HttpError(404, `Quota "${id}" was not found.`);
  }

  async listCallLog(rawQuery: Record<string, unknown>): Promise<ApiCatalogCallLogPageDto> {
    const query: ApiCatalogCallLogQuery = {
      page: positiveInt(rawQuery.page, 1, Number.MAX_SAFE_INTEGER),
      pageSize: positiveInt(rawQuery.pageSize, DEFAULT_CALL_LOG_PAGE_SIZE, MAX_CALL_LOG_PAGE_SIZE),
      userId: rawQuery.userId ? positiveInt(rawQuery.userId, 0, Number.MAX_SAFE_INTEGER) || undefined : undefined,
      operationId: typeof rawQuery.operationId === 'string' && rawQuery.operationId.trim() ? rawQuery.operationId.trim() : undefined,
      outcome: rawQuery.outcome === 'ok' || rawQuery.outcome === 'refused' || rawQuery.outcome === 'error' || rawQuery.outcome === 'replayed'
        ? rawQuery.outcome
        : undefined,
    };
    const page = query.page!;
    const pageSize = query.pageSize!;
    const { rows, totalCount } = await apiCatalogRepository.listCallLog({ ...query, page, pageSize });
    const programs = await loadMcpClientNames([...new Set(rows.map((row) => row.mcpClientId).filter((id): id is string => Boolean(id)))]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: Number(row.userId),
        username: row.username,
        chatSessionId: row.chatSessionId,
        programName: row.mcpClientId ? programs.get(row.mcpClientId) ?? row.mcpClientId : null,
        operationId: row.operationId,
        argsRedacted: row.argsRedacted,
        approval: row.approval as ApiCatalogCallLogPageDto['items'][number]['approval'],
        outcome: row.outcome as ApiCatalogCallLogPageDto['items'][number]['outcome'],
        statusCode: row.statusCode === null ? null : Number(row.statusCode),
        durationMs: row.durationMs === null ? null : Number(row.durationMs),
        createdAt: toIso(row.createdAt) ?? '',
      })),
      totalCount,
      page,
      pageSize,
    };
  }
}
