import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { awaitBuiltInOperationsRegistered } from './builtInOperations';
import { operationRegistry } from './operationRegistry';
import { type HelpSearchHit, searchHelpChunks } from './helpDocumentIndex';

/** #321 phase 3 — search_help orchestration and unanswered-query ledger. */

export type HelpSearchResult = {
  hits: HelpSearchHit[];
  loggedGap: boolean;
};

export const searchHelp = async (
  query: string,
  principal: FunctionDocAccessPrincipal,
  options?: { actorUserId?: number; cultureId?: string | null; limit?: number },
): Promise<HelpSearchResult> => {
  await awaitBuiltInOperationsRegistered();
  const operations = operationRegistry.list();
  const hits = searchHelpChunks(query, principal, operations, options?.limit);
  let loggedGap = false;
  if (
    hits.length === 0
    && principal.isAuthenticated
    && options?.actorUserId
    && query.trim().length >= 3
  ) {
    await apiCatalogRepository.insertHelpSearchGap({
      userId: options.actorUserId,
      query: query.trim().slice(0, 500),
      cultureId: options.cultureId ?? null,
    });
    loggedGap = true;
  }
  return { hits, loggedGap };
};