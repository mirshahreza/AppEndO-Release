import { z } from 'zod';
import type {
  ApiCatalogUserConnectionDto,
  ApiCatalogUserConnectionFamilyDto,
} from '../../../shared/api/contracts/api-catalog/types';
import { API_CATALOG_CONNECTION_ENVIRONMENTS } from '../../../shared/api/contracts/api-catalog/types';
import { HttpError } from '../../errors/HttpError';
import { apiCatalogConnectionFamiliesRepository } from '../../domain/api-catalog/apiCatalogConnectionFamiliesRepository';
import { apiCatalogConnectionsRepository } from '../../domain/api-catalog/apiCatalogConnectionsRepository';
import { setApiCatalogConnectionSecret } from '../../domain/api-catalog/apiCatalogConnectionVault';
import { logApiCatalogConnectionActivity } from './apiCatalogConnectionAudit.service';

const connectApiKeyBodySchema = z.object({
  familyId: z.string().uuid(),
  environment: z.enum(API_CATALOG_CONNECTION_ENVIRONMENTS),
  apiKey: z.string().min(1).max(4000),
  label: z.string().max(200).nullable().optional(),
}).strict();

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

const toUserDto = (row: Awaited<ReturnType<typeof apiCatalogConnectionsRepository.getById>>): ApiCatalogUserConnectionDto => {
  if (!row) throw new Error('Expected connection row.');
  return {
    id: row.id,
    familyId: row.familyId,
    catalogId: row.catalogId,
    environment: row.environment as ApiCatalogUserConnectionDto['environment'],
    authKind: row.authKind as ApiCatalogUserConnectionDto['authKind'],
    status: row.status as ApiCatalogUserConnectionDto['status'],
    label: row.label,
    connectedAt: toIso(row.connectedAt),
    expiresAt: toIso(row.expiresAt),
  };
};

/** #321 phase 5 — per-user connections (07.4 manual API key; OAuth follows in 07.3). */
export class ApiCatalogUserConnectionsService {
  async listConnectableFamilies(): Promise<ApiCatalogUserConnectionFamilyDto[]> {
    const rows = await apiCatalogConnectionFamiliesRepository.list();
    return rows
      .filter((row) => row.enabled)
      .map((row) => ({
        id: row.id,
        slug: row.slug,
        titleKey: row.titleKey,
        authKind: row.authKind as ApiCatalogUserConnectionFamilyDto['authKind'],
      }));
  }

  async listForUser(userId: number): Promise<ApiCatalogUserConnectionDto[]> {
    const rows = await apiCatalogConnectionsRepository.listForGrantee('user', String(userId));
    return rows.map((row) => toUserDto(row));
  }

  async connectApiKey(userId: number, body: unknown): Promise<ApiCatalogUserConnectionDto> {
    const input = parseBody(connectApiKeyBodySchema, body);
    const family = await apiCatalogConnectionFamiliesRepository.getById(input.familyId);
    if (!family || !family.enabled) throw new HttpError(404, 'Connection family was not found or is disabled.');
    if (family.authKind !== 'api_key') {
      throw new HttpError(400, 'This family does not accept a manual API key.');
    }
    const created = await apiCatalogConnectionsRepository.create({
      catalogId: family.catalogId,
      familyId: family.id,
      granteeKind: 'user',
      granteeId: String(userId),
      environment: input.environment,
      authKind: 'api_key',
      label: input.label ?? null,
      actorId: userId,
    });
    await setApiCatalogConnectionSecret(created.id, input.apiKey);
    await logApiCatalogConnectionActivity({
      userId,
      connectionId: created.id,
      catalogId: created.catalogId,
      familyId: created.familyId,
      environment: created.environment as ApiCatalogUserConnectionDto['environment'],
      action: 'connect',
      outcome: 'ok',
    });
    return toUserDto(created);
  }

  async disconnect(userId: number, connectionId: string): Promise<void> {
    const row = await apiCatalogConnectionsRepository.getById(connectionId);
    if (!row || row.granteeKind !== 'user' || row.granteeId !== String(userId)) {
      throw new HttpError(404, 'Connection was not found.');
    }
    await logApiCatalogConnectionActivity({
      userId,
      connectionId: row.id,
      catalogId: row.catalogId,
      familyId: row.familyId,
      environment: row.environment as ApiCatalogUserConnectionDto['environment'],
      action: 'disconnect',
      outcome: 'ok',
    });
    await apiCatalogConnectionsRepository.remove(connectionId);
  }
}