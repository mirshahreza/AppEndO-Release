import { z } from 'zod';
import type { ApiCatalogConnectionFamilyDto } from '../../../shared/api/contracts/api-catalog/types';
import {
  connectionFamilyAdminSecretBodySchema,
  createConnectionFamilyBodySchema,
  updateConnectionFamilyBodySchema,
} from '../../../shared/api/contracts/api-catalog/connectionFamilyValidators';
import { HttpError } from '../../errors/HttpError';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { apiCatalogConnectionFamiliesRepository } from '../../domain/api-catalog/apiCatalogConnectionFamiliesRepository';
import {
  getApiCatalogConnectionFamilyAdminSecret,
  setApiCatalogConnectionFamilyAdminSecret,
  deleteApiCatalogConnectionFamilySecrets,
} from '../../domain/api-catalog/apiCatalogConnectionFamilyVault';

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

const toDto = async (row: Awaited<ReturnType<typeof apiCatalogConnectionFamiliesRepository.getById>>): Promise<ApiCatalogConnectionFamilyDto> => {
  if (!row) throw new Error('Expected a connection family row.');
  const secret = await getApiCatalogConnectionFamilyAdminSecret(row.id);
  return {
    id: row.id,
    catalogId: row.catalogId,
    slug: row.slug,
    titleKey: row.titleKey,
    authKind: row.authKind as ApiCatalogConnectionFamilyDto['authKind'],
    baseUrl: row.baseUrl,
    config: row.config,
    enabled: row.enabled,
    hasAdminSecret: Boolean(secret),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
};

/** #321 phase 5 — admin CRUD for provider connection families (07.2). */
export class ApiCatalogConnectionFamiliesService {
  private async assertCatalog(catalogId: string): Promise<void> {
    const catalog = await apiCatalogRepository.getCatalogById(catalogId);
    if (!catalog) throw new HttpError(404, `Catalog "${catalogId}" was not found.`);
    if (catalog.sourceKind === 'internal' && catalogId === 'core') {
      throw new HttpError(400, 'Connection families are for external catalogs, not the built-in core catalog.');
    }
  }

  async listFamilies(): Promise<ApiCatalogConnectionFamilyDto[]> {
    const rows = await apiCatalogConnectionFamiliesRepository.list();
    return Promise.all(rows.map((row) => toDto(row)));
  }

  async getFamily(id: string): Promise<ApiCatalogConnectionFamilyDto> {
    const row = await apiCatalogConnectionFamiliesRepository.getById(id);
    if (!row) throw new HttpError(404, 'Connection family was not found.');
    return toDto(row);
  }

  async createFamily(body: unknown, actorId: number | null): Promise<ApiCatalogConnectionFamilyDto> {
    const input = parseBody(createConnectionFamilyBodySchema, body);
    await this.assertCatalog(input.catalogId);
    const created = await apiCatalogConnectionFamiliesRepository.create({
      catalogId: input.catalogId,
      slug: input.slug,
      titleKey: input.titleKey,
      authKind: input.authKind,
      baseUrl: input.baseUrl,
      config: input.config,
      enabled: input.enabled,
      actorId,
    });
    if (input.authKind === 'oauth2_auth_code' && input.adminSecret) {
      await setApiCatalogConnectionFamilyAdminSecret(created.id, input.adminSecret);
    }
    return toDto(created);
  }

  async updateFamily(id: string, body: unknown, actorId: number | null): Promise<ApiCatalogConnectionFamilyDto> {
    const input = parseBody(updateConnectionFamilyBodySchema, body);
    const existing = await apiCatalogConnectionFamiliesRepository.getById(id);
    if (!existing) throw new HttpError(404, 'Connection family was not found.');
    const updated = await apiCatalogConnectionFamiliesRepository.update(id, {
      titleKey: input.titleKey,
      baseUrl: input.baseUrl,
      enabled: input.enabled,
      config: input.config,
      actorId,
    });
    if (!updated) throw new HttpError(404, 'Connection family was not found.');
    return toDto(updated);
  }

  async deleteFamily(id: string): Promise<void> {
    const removed = await apiCatalogConnectionFamiliesRepository.remove(id);
    if (!removed) throw new HttpError(404, 'Connection family was not found.');
  }

  async setAdminSecret(id: string, body: unknown): Promise<ApiCatalogConnectionFamilyDto> {
    const { secret } = parseBody(connectionFamilyAdminSecretBodySchema, body);
    const existing = await apiCatalogConnectionFamiliesRepository.getById(id);
    if (!existing) throw new HttpError(404, 'Connection family was not found.');
    if (existing.authKind !== 'oauth2_auth_code') {
      throw new HttpError(400, 'Only OAuth families use an admin client secret.');
    }
    await setApiCatalogConnectionFamilyAdminSecret(id, secret);
    return toDto(existing);
  }

  async clearAdminSecret(id: string): Promise<ApiCatalogConnectionFamilyDto> {
    const existing = await apiCatalogConnectionFamiliesRepository.getById(id);
    if (!existing) throw new HttpError(404, 'Connection family was not found.');
    await deleteApiCatalogConnectionFamilySecrets(id);
    return toDto(existing);
  }
}