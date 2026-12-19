import type { ApiCatalogConnectionEnvironment } from '../../../shared/api/contracts/api-catalog/types';
import {
  apiCatalogConnectionActivityRepository,
  type ApiCatalogConnectionActivityAction,
  type ApiCatalogConnectionActivityOutcome,
} from '../../domain/api-catalog/apiCatalogConnectionActivityRepository';

/** #321 phase 5 — connect / disconnect / outbound proxy audit (07.8); no secrets in rows. */
export const logApiCatalogConnectionActivity = async (input: {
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
}): Promise<void> => {
  try {
    await apiCatalogConnectionActivityRepository.insert(input);
  } catch (error) {
    console.warn(
      '[api-catalog] connection activity log failed:',
      error instanceof Error ? error.message : error,
    );
  }
};