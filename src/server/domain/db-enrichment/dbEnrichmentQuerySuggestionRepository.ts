import { Op } from 'sequelize';
import type { DbEnrichmentQuerySuggestion, DbEnrichmentSuggestionStatus } from '../../../shared/api/contracts/db-enrichment';
import { getDbEnrichmentQuerySuggestionModel, type DbEnrichmentQuerySuggestionAttributes } from './dbEnrichmentSequelizeModels';

/**
 * #112 Phase 6c — verified-query suggestions of a data source. Approved and rejected rows stay, so a
 * later run does not suggest the same query shape again.
 */

export type NewQuerySuggestion = { queryHash: string; queryText: string; questionText: string; executions: number };

const toSuggestion = (row: DbEnrichmentQuerySuggestionAttributes): DbEnrichmentQuerySuggestion => ({
  id: Number(row.id),
  dataSourceId: row.dataSourceId,
  queryHash: row.queryHash,
  sql: row.queryText,
  question: row.questionText,
  executions: Number(row.executions),
  status: row.status as DbEnrichmentSuggestionStatus,
  verifiedQueryId: row.verifiedQueryId === null || row.verifiedQueryId === undefined ? null : Number(row.verifiedQueryId),
  createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
});

export const listQuerySuggestions = async (
  dataSourceId: string,
  status?: DbEnrichmentSuggestionStatus,
): Promise<DbEnrichmentQuerySuggestion[]> => {
  const rows = await getDbEnrichmentQuerySuggestionModel().findAll({
    where: { dataSourceId, ...(status ? { status } : {}) },
    order: [['executions', 'DESC'], ['id', 'ASC']],
    raw: true,
  });
  return rows.map((row) => toSuggestion(row as DbEnrichmentQuerySuggestionAttributes));
};

/** Hashes of every shape already suggested for the data source, whatever became of it. */
export const suggestedHashes = async (dataSourceId: string): Promise<Set<string>> => {
  const rows = await getDbEnrichmentQuerySuggestionModel().findAll({ where: { dataSourceId }, attributes: ['queryHash'], raw: true });
  return new Set(rows.map((row) => (row as { queryHash: string }).queryHash));
};

export const insertQuerySuggestions = async (dataSourceId: string, runId: number | null, suggestions: NewQuerySuggestion[]): Promise<void> => {
  if (suggestions.length === 0) return;
  await getDbEnrichmentQuerySuggestionModel().bulkCreate(suggestions.map((suggestion) => ({
    dataSourceId,
    queryHash: suggestion.queryHash,
    queryText: suggestion.queryText,
    questionText: suggestion.questionText.slice(0, 2000),
    executions: suggestion.executions,
    status: 'pending',
    verifiedQueryId: null,
    runId,
  })));
};

/** Keeps pending suggestions' run counts in step with the latest reading of the log. */
export const refreshPendingExecutions = async (dataSourceId: string, executionsByHash: Map<string, number>): Promise<void> => {
  if (executionsByHash.size === 0) return;
  const model = getDbEnrichmentQuerySuggestionModel();
  const rows = await model.findAll({
    where: { dataSourceId, status: 'pending', queryHash: { [Op.in]: [...executionsByHash.keys()] } },
    attributes: ['id', 'queryHash', 'executions'],
    raw: true,
  });
  for (const row of rows as Array<{ id: number; queryHash: string; executions: number }>) {
    const executions = executionsByHash.get(row.queryHash);
    if (executions !== undefined && executions !== Number(row.executions)) {
      await model.update({ executions }, { where: { id: row.id } });
    }
  }
};

export const getQuerySuggestion = async (dataSourceId: string, id: number): Promise<DbEnrichmentQuerySuggestion | null> => {
  const row = await getDbEnrichmentQuerySuggestionModel().findOne({ where: { id, dataSourceId }, raw: true });
  return row ? toSuggestion(row as DbEnrichmentQuerySuggestionAttributes) : null;
};

export const setQuerySuggestionStatus = async (
  id: number,
  status: DbEnrichmentSuggestionStatus,
  input: { userId: number | null; verifiedQueryId?: number | null; questionText?: string; queryText?: string },
): Promise<void> => {
  await getDbEnrichmentQuerySuggestionModel().update({
    status,
    updatedAt: new Date(),
    updatedBy: input.userId,
    ...(input.verifiedQueryId !== undefined ? { verifiedQueryId: input.verifiedQueryId } : {}),
    ...(input.questionText !== undefined ? { questionText: input.questionText.slice(0, 2000) } : {}),
    ...(input.queryText !== undefined ? { queryText: input.queryText } : {}),
  }, { where: { id } });
};
