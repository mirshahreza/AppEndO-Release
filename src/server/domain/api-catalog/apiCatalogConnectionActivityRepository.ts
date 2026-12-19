import { randomUUID } from 'node:crypto';
import type { ApiCatalogConnectionEnvironment } from '../../../shared/api/contracts/api-catalog/types';
import { getApiCatalogModels, type ApiConnectionActivityAttributes } from './apiCatalogSequelizeModels';

export const API_CATALOG_CONNECTION_ACTIVITY_ACTIONS = ['connect', 'disconnect', 'proxy_call'] as const;
export type ApiCatalogConnectionActivityAction = typeof API_CATALOG_CONNECTION_ACTIVITY_ACTIONS[number];

export const API_CATALOG_CONNECTION_ACTIVITY_OUTCOMES = ['ok', 'error', 'refused'] as const;
export type ApiCatalogConnectionActivityOutcome = typeof API_CATALOG_CONNECTION_ACTIVITY_OUTCOMES[number];

export const apiCatalogConnectionActivityRepository = {
  async insert(row: {
    userId: number;
    connectionId: string;
    catalogId: string;
    familyId: string | null;
    environment: ApiCatalogConnectionEnvironment | null;
    action: ApiCatalogConnectionActivityAction;
    httpMethod?: string | null;
    httpPath?: string | null;
    statusCode?: number | null;
    durationMs?: number | null;
    outcome: ApiCatalogConnectionActivityOutcome;
  }): Promise<void> {
    await getApiCatalogModels().connectionActivity.create({
      id: randomUUID(),
      userId: row.userId,
      connectionId: row.connectionId,
      catalogId: row.catalogId,
      familyId: row.familyId,
      environment: row.environment,
      action: row.action,
      httpMethod: row.httpMethod ?? null,
      httpPath: row.httpPath ?? null,
      statusCode: row.statusCode ?? null,
      durationMs: row.durationMs ?? null,
      outcome: row.outcome,
      createdAt: new Date(),
    });
  },

  async listForUser(userId: number, limit = 50): Promise<ApiConnectionActivityAttributes[]> {
    const rows = await getApiCatalogModels().connectionActivity.findAll({
      where: { userId },
      order: [['created_at', 'DESC']],
      limit,
      raw: true,
    });
    return rows as ApiConnectionActivityAttributes[];
  },
};