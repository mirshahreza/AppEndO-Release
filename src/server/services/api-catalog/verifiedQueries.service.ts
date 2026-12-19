import path from 'node:path';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { principalMayUseRawData } from '../../../shared/api/contracts/ai/rawDataAccess';
import type { SavedOperationReferenceCheck } from '../../../shared/api/contracts/api-catalog/types';
import { edgeModelSemanticSearchTerms, type EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import {
  guessVerifiedQueryCulture,
  type SaveVerifiedQueryInput,
  type UpdateVerifiedQueryInput,
  type VerifiedQuery,
  type VerifiedQueryAnswer,
} from '../../../shared/api/contracts/verified-queries';
import { HttpError } from '../../errors/HttpError';
import * as defaultRepository from '../../domain/verified-queries/verifiedQueryRepository';
import { getDataSourcesFromSettings } from '../../db/dataSourcesStore';
import { listEdgeModels } from '../data-api/edgeModelStore';
import { isReadOnlySqlDialect, parseReadOnlySql } from '../ai/mcp/builtin/readOnlySql';
import { isApiCatalogEnabled } from './apiCatalogEnabled';
import { awaitBuiltInOperationsRegistered } from './builtInOperations';
import { getOperationExecutor, type OperationExecutor } from './operationExecutor';
import { operationRegistry, type OperationDefinition } from './operationRegistry';
import { tokenizeSearchText } from './operationSearch';
import { ensureRuntimeOperationsFresh } from './runtimeOperations';
import { createSavedOperationReference, notifySavedOperationMismatch } from './savedOperationReference';

/**
 * #31 decision 16 — the verified-query library. Saving (admins and developers) stores the question
 * with how it was answered: a read operation as a `SavedOperationReference` checked as the saver, or
 * read-only SQL checked by the `query_readonly` parser. Finding ranks the library for a question
 * (BM25 over the question, its alternates and the synonyms of the linked Edge models) and returns
 * only what the caller may use: `sql` answers for admins and developers, `operation` answers whose
 * reference still validates as the caller. A reference that no longer fits is skipped and its owner
 * is told, once per query and reason per process.
 */

export type VerifiedQueryCaller = {
  userId: number;
  principal: FunctionDocAccessPrincipal;
};

type Repository = Pick<typeof defaultRepository,
  'createVerifiedQuery' | 'getVerifiedQuery' | 'listVerifiedQueries' | 'updateVerifiedQuery' | 'deleteVerifiedQuery' | 'verifierNames'>;

export type VerifiedQueriesDeps = {
  repository: Repository;
  resolveExecutor: () => Promise<OperationExecutor>;
  getOperation: (operationId: string) => OperationDefinition | undefined;
  listModels: () => readonly EdgeModelDefinition[];
  /** Type of the data source (`mssql`, `postgres`, …), or null when it does not exist. */
  dataSourceType: (dataSourceId: string) => string | null;
  notifyMismatch: typeof notifySavedOperationMismatch;
};

export const MAX_VERIFIED_QUERY_RESULTS = 10;
const DEFAULT_VERIFIED_QUERY_RESULTS = 3;
const BM25_K1 = 1.2;
const BM25_B = 0.75;
const PREFIX_MIN_LENGTH = 3;
const PREFIX_MATCH_WEIGHT = 0.6;
const NOTIFY_AGAIN_AFTER_MS = 24 * 60 * 60 * 1000;

/** Where the owner fixes a verified query: the Data Studio list. */
export const VERIFIED_QUERIES_HREF = '/studio/data-studio?verifiedQueries=1';

export type FoundVerifiedQuery = {
  id: number;
  question: string;
  culture: string;
  alternateQuestions?: string[];
  answer:
    | { kind: 'operation'; operationId: string; arguments: Record<string, unknown> }
    | { kind: 'sql'; dataSourceId: string; sql: string };
  edgeModelIds?: string[];
  note?: string;
  verifiedAt: string;
  score: number;
};

const unique = (items: readonly string[]): string[] => [...new Set(items.map((item) => item.trim()).filter(Boolean))];

const prefixRelated = (left: string, right: string): boolean => (
  left.length >= PREFIX_MIN_LENGTH && right.length >= PREFIX_MIN_LENGTH
  && (left.startsWith(right) || right.startsWith(left))
);

/** Search text of one verified query: its question, alternates and the linked models' synonyms. */
export const verifiedQuerySearchText = (query: VerifiedQuery, models: ReadonlyMap<string, EdgeModelDefinition>): string => {
  const parts = [query.question.text, ...(query.alternateQuestions ?? [])];
  for (const modelId of query.edgeModelIds ?? []) {
    const model = models.get(modelId);
    if (model) parts.push(...edgeModelSemanticSearchTerms(model.semantic));
  }
  return parts.join('\n');
};

/** BM25 ranking of the given queries for a question, best first, with scores above zero. */
export const rankVerifiedQueries = (
  question: string,
  queries: readonly VerifiedQuery[],
  models: ReadonlyMap<string, EdgeModelDefinition>,
): Array<{ query: VerifiedQuery; score: number }> => {
  const questionTerms = [...new Set(tokenizeSearchText(question))];
  if (questionTerms.length === 0 || queries.length === 0) return [];
  const indexed = queries.map((query) => {
    const terms = tokenizeSearchText(verifiedQuerySearchText(query, models));
    const termFreq = new Map<string, number>();
    for (const term of terms) termFreq.set(term, (termFreq.get(term) ?? 0) + 1);
    return { query, termFreq, length: terms.length };
  });
  const averageLength = indexed.reduce((sum, item) => sum + item.length, 0) / indexed.length || 1;
  const docFreq = new Map<string, number>();
  for (const item of indexed) {
    for (const term of item.termFreq.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }
  const idf = (term: string): number => {
    const df = docFreq.get(term) ?? 0;
    return Math.log(1 + (indexed.length - df + 0.5) / (df + 0.5));
  };
  return indexed
    .map((item) => {
      let score = 0;
      for (const questionTerm of questionTerms) {
        let best = 0;
        for (const [term, freq] of item.termFreq) {
          const weight = term === questionTerm ? 1 : prefixRelated(term, questionTerm) ? PREFIX_MATCH_WEIGHT : 0;
          if (weight === 0) continue;
          const tf = (freq * (BM25_K1 + 1)) / (freq + BM25_K1 * (1 - BM25_B + BM25_B * (item.length / averageLength)));
          best = Math.max(best, weight * idf(term) * tf);
        }
        score += best;
      }
      return { query: item.query, score };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || right.query.id - left.query.id);
};

const toFound = (query: VerifiedQuery, score: number): FoundVerifiedQuery => ({
  id: query.id,
  question: query.question.text,
  culture: query.question.culture,
  ...(query.alternateQuestions ? { alternateQuestions: query.alternateQuestions } : {}),
  answer: query.answer.kind === 'operation'
    ? { kind: 'operation', operationId: query.answer.reference.operationId, arguments: query.answer.reference.arguments }
    : { kind: 'sql', dataSourceId: query.answer.dataSourceId, sql: query.answer.sql },
  ...(query.edgeModelIds ? { edgeModelIds: query.edgeModelIds } : {}),
  ...(query.note ? { note: query.note } : {}),
  verifiedAt: query.verifiedAt,
  score: Math.round(score * 100) / 100,
});

const MISMATCH_STATUS: Record<Extract<SavedOperationReferenceCheck, { ok: false }>['reason'], number> = {
  missing: 400,
  breaking_change: 400,
  not_visible: 403,
  invalid_arguments: 400,
};

export const createVerifiedQueriesService = (deps: VerifiedQueriesDeps) => {
  const notified = new Map<string, number>();

  const assertMaySave = (caller: VerifiedQueryCaller): void => {
    if (!principalMayUseRawData(caller.principal)) {
      throw new HttpError(403, 'Only admins and developers save verified queries.');
    }
  };

  const knownModelIds = (ids: readonly string[] | undefined): string[] | undefined => {
    if (!ids?.length) return undefined;
    const wanted = unique(ids);
    const known = new Set(deps.listModels().map((model) => model.id));
    const missing = wanted.filter((id) => !known.has(id));
    if (missing.length > 0) throw new HttpError(400, `Unknown Edge model id(s): ${missing.join(', ')}.`);
    return wanted;
  };

  const buildAnswer = async (input: SaveVerifiedQueryInput, caller: VerifiedQueryCaller): Promise<VerifiedQueryAnswer> => {
    if (input.answerKind === 'sql') {
      const dataSourceId = input.dataSourceId!.trim();
      const type = deps.dataSourceType(dataSourceId);
      if (!type) throw new HttpError(400, `Data source "${dataSourceId}" was not found.`);
      if (!isReadOnlySqlDialect(type)) throw new HttpError(400, `Read-only SQL is not supported on ${type} data sources.`);
      const parsed = parseReadOnlySql(input.sql!, type);
      if (!parsed.ok) throw new HttpError(400, parsed.reason);
      return { kind: 'sql', dataSourceId, sql: input.sql!.trim() };
    }
    const operationId = input.operationId!.trim();
    const executor = await deps.resolveExecutor();
    const operation = deps.getOperation(operationId);
    if (!operation) throw new HttpError(400, `Operation ${operationId} does not exist.`);
    if (operation.risk !== 'read') {
      throw new HttpError(400, `Operation ${operationId} changes data; a verified query answers a question with a read operation.`);
    }
    const reference = createSavedOperationReference(operation, input.operationArguments ?? {});
    const check = await executor.checkSavedReference(reference, caller);
    if (!check.ok) {
      throw new HttpError(MISMATCH_STATUS[check.reason], `Operation ${operationId} cannot be saved: ${check.reason}${check.detail.length ? ` (${check.detail.join('; ')})` : ''}.`);
    }
    return { kind: 'operation', reference };
  };

  const save = async (input: SaveVerifiedQueryInput, caller: VerifiedQueryCaller): Promise<VerifiedQuery> => {
    assertMaySave(caller);
    const edgeModelIds = knownModelIds(input.edgeModelIds);
    const answer = await buildAnswer(input, caller);
    const alternates = unique(input.alternateQuestions ?? []).filter((text) => text !== input.questionText.trim());
    return deps.repository.createVerifiedQuery({
      question: { text: input.questionText.trim(), culture: input.culture?.trim() || guessVerifiedQueryCulture(input.questionText) },
      ...(alternates.length > 0 ? { alternateQuestions: alternates } : {}),
      answer,
      ...(edgeModelIds ? { edgeModelIds } : {}),
      note: input.note ?? null,
      verifiedBy: caller.userId,
    });
  };

  /** The management list (admins and developers), with the verifier's username. */
  const list = async (caller: VerifiedQueryCaller, search?: string): Promise<VerifiedQuery[]> => {
    assertMaySave(caller);
    let items = await deps.repository.listVerifiedQueries();
    const needle = search?.trim();
    if (needle) {
      const models = new Map(deps.listModels().map((model) => [model.id, model]));
      const ranked = rankVerifiedQueries(needle, items, models);
      const lower = needle.toLowerCase();
      const matched = new Set(ranked.map((item) => item.query.id));
      items = items.filter((item) => matched.has(item.id)
        || (item.answer.kind === 'operation' ? item.answer.reference.operationId : item.answer.sql).toLowerCase().includes(lower));
    }
    const names = await deps.repository.verifierNames(items.map((item) => item.verifiedBy));
    return items.map((item) => ({ ...item, verifiedByName: names.get(item.verifiedBy) ?? null }));
  };

  const update = async (id: number, input: UpdateVerifiedQueryInput, caller: VerifiedQueryCaller): Promise<VerifiedQuery> => {
    assertMaySave(caller);
    const current = await deps.repository.getVerifiedQuery(id);
    if (!current) throw new HttpError(404, 'Verified query not found.');
    const questionText = input.questionText?.trim() ?? current.question.text;
    const updated = await deps.repository.updateVerifiedQuery(id, {
      ...(input.questionText !== undefined ? { questionText } : {}),
      ...(input.alternateQuestions !== undefined
        ? { alternateQuestions: unique(input.alternateQuestions).filter((text) => text !== questionText) }
        : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      updatedBy: caller.userId,
    });
    if (!updated) throw new HttpError(404, 'Verified query not found.');
    return updated;
  };

  const remove = async (id: number, caller: VerifiedQueryCaller): Promise<void> => {
    assertMaySave(caller);
    if (!(await deps.repository.deleteVerifiedQuery(id))) throw new HttpError(404, 'Verified query not found.');
  };

  const notifyOnce = async (
    query: VerifiedQuery & { answer: { kind: 'operation' } },
    result: Extract<SavedOperationReferenceCheck, { ok: false }>,
  ): Promise<void> => {
    const key = `${query.id}:${result.reason}`;
    const last = notified.get(key);
    if (last !== undefined && Date.now() - last < NOTIFY_AGAIN_AFTER_MS) return;
    notified.set(key, Date.now());
    await deps.notifyMismatch({ userId: query.verifiedBy }, query.answer.reference, result, {
      taskLabel: `verified query "${query.question.text.slice(0, 80)}"`,
      href: VERIFIED_QUERIES_HREF,
    });
  };

  /**
   * The closest verified queries for a question that this caller may use, best first. Operation
   * answers are validated as the caller just before they are returned (decision 25).
   */
  const find = async (question: string, caller: VerifiedQueryCaller, limit = DEFAULT_VERIFIED_QUERY_RESULTS): Promise<FoundVerifiedQuery[]> => {
    const cap = Math.max(1, Math.min(Math.floor(limit) || DEFAULT_VERIFIED_QUERY_RESULTS, MAX_VERIFIED_QUERY_RESULTS));
    const mayUseSql = principalMayUseRawData(caller.principal);
    const queries = await deps.repository.listVerifiedQueries(mayUseSql ? {} : { answerKinds: ['operation'] });
    const models = new Map(deps.listModels().map((model) => [model.id, model]));
    const ranked = rankVerifiedQueries(question, queries.filter((query) => mayUseSql || query.answer.kind === 'operation'), models);
    if (ranked.length === 0) return [];

    const found: FoundVerifiedQuery[] = [];
    let executor: OperationExecutor | null = null;
    for (const { query, score } of ranked) {
      if (found.length >= cap) break;
      if (query.answer.kind === 'sql') {
        found.push(toFound(query, score));
        continue;
      }
      executor ??= await deps.resolveExecutor();
      const check = await executor.checkSavedReference(query.answer.reference, caller);
      if (check.ok) {
        found.push(toFound(query, score));
        continue;
      }
      // Someone else not seeing the operation is their access, not a broken query.
      if (check.reason === 'not_visible' && caller.userId !== query.verifiedBy) continue;
      await notifyOnce(query as VerifiedQuery & { answer: { kind: 'operation' } }, check);
    }
    return found;
  };

  return { save, list, update, remove, find };
};

export type VerifiedQueriesService = ReturnType<typeof createVerifiedQueriesService>;

const resolveLiveExecutor = async (): Promise<OperationExecutor> => {
  await awaitBuiltInOperationsRegistered();
  await ensureRuntimeOperationsFresh();
  return getOperationExecutor(isApiCatalogEnabled);
};

export const createDefaultVerifiedQueriesDeps = (settingsPath = path.join(process.cwd(), 'settings.json')): VerifiedQueriesDeps => ({
  repository: defaultRepository,
  resolveExecutor: resolveLiveExecutor,
  getOperation: (operationId) => operationRegistry.get(operationId),
  listModels: listEdgeModels,
  dataSourceType: (dataSourceId) => getDataSourcesFromSettings(settingsPath).find((source) => source.id === dataSourceId)?.type ?? null,
  notifyMismatch: notifySavedOperationMismatch,
});

let defaultService: VerifiedQueriesService | null = null;

/** The process-wide service (one notification memory). */
export const getVerifiedQueriesService = (): VerifiedQueriesService => {
  defaultService ??= createVerifiedQueriesService(createDefaultVerifiedQueriesDeps());
  return defaultService;
};
