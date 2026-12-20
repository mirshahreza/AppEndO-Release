import type { DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import type { VerifiedQuery } from '../../../shared/api/contracts/verified-queries';
import * as verifiedQueryRepository from '../../domain/verified-queries/verifiedQueryRepository';
import { dotProduct, embedQuery, getDbEnrichmentEmbeddingModelStatus } from '../db-enrichment/dbEnrichmentEmbedder';
import { lexicalScore, searchTokens } from '../db-enrichment/dbEnrichmentIndex';

/**
 * #112 Phase 5c — verified queries of one data source (a question an admin approved with the SQL
 * that answered it, e.g. from the SQL Console) as examples for the assistant: the closest ones by
 * words and, when the local search model is ready, by meaning, so a Persian question finds an
 * English one.
 */

export type VerifiedSqlExample = { id: number; question: string; sql: string; score: number };

type Deps = {
  listSqlQueries: () => Promise<VerifiedQuery[]>;
  modelReady: (modelId: string) => boolean;
  embed: (modelId: string, text: string) => Promise<Float32Array>;
};

const defaultDeps: Deps = {
  listSqlQueries: () => verifiedQueryRepository.listVerifiedQueries({ answerKinds: ['sql'] }),
  modelReady: (modelId) => getDbEnrichmentEmbeddingModelStatus(modelId).state === 'ready',
  embed: embedQuery,
};

/** Question vectors by model and text; questions rarely change, so they are embedded once. */
const vectorCache = new Map<string, Float32Array>();
const VECTOR_CACHE_MAX = 5000;
/** Most questions compared by meaning in one request (newest first). */
const MAX_SEMANTIC_CANDIDATES = 300;

const cachedVector = async (deps: Deps, modelId: string, text: string): Promise<Float32Array> => {
  const key = `${modelId}\u0000${text}`;
  const known = vectorCache.get(key);
  if (known) return known;
  const vector = await deps.embed(modelId, text);
  if (vectorCache.size >= VECTOR_CACHE_MAX) vectorCache.clear();
  vectorCache.set(key, vector);
  return vector;
};

export const clearVerifiedExampleVectorsForTests = (): void => vectorCache.clear();

export const findVerifiedSqlExamples = async (
  input: { dataSourceId: string; prompt: string; settings: DbEnrichmentSettings },
  deps: Deps = defaultDeps,
): Promise<VerifiedSqlExample[]> => {
  const limit = input.settings.sqlConsole.verifiedExamples;
  if (limit <= 0) return [];
  const queries = (await deps.listSqlQueries()).filter((query) => (
    query.answer.kind === 'sql' && query.answer.dataSourceId === input.dataSourceId
  ));
  if (queries.length === 0) return [];

  const promptTokens = [...new Set(searchTokens(input.prompt))];
  const lexical = new Map<number, number>();
  for (const query of queries) {
    const tokens = new Set(searchTokens([query.question.text, ...(query.alternateQuestions ?? [])].join('\n')));
    const score = lexicalScore(promptTokens, tokens);
    if (score > 0) lexical.set(query.id, score);
  }

  const semantic = new Map<number, number>();
  const { index } = input.settings;
  if (index.enabled && deps.modelReady(index.modelId)) {
    try {
      const promptVector = await deps.embed(index.modelId, input.prompt);
      for (const query of queries.slice(0, MAX_SEMANTIC_CANDIDATES)) {
        let best = 0;
        for (const text of [query.question.text, ...(query.alternateQuestions ?? [])]) {
          best = Math.max(best, dotProduct(promptVector, await cachedVector(deps, index.modelId, text)));
        }
        if (best >= input.settings.sqlConsole.verifiedExampleMinSimilarity) semantic.set(query.id, best);
      }
    } catch {
      // Words alone, when the model cannot run.
    }
  }

  const lexicalWeight = index.lexicalWeight;
  return queries
    .filter((query) => lexical.has(query.id) || semantic.has(query.id))
    .map((query) => {
      const score = semantic.size > 0
        ? lexicalWeight * (lexical.get(query.id) ?? 0) + (1 - lexicalWeight) * (semantic.get(query.id) ?? 0)
        : lexical.get(query.id) ?? 0;
      return { id: query.id, question: query.question.text, sql: query.answer.kind === 'sql' ? query.answer.sql : '', score: Math.round(score * 1000) / 1000 };
    })
    .sort((left, right) => right.score - left.score || right.id - left.id)
    .slice(0, limit);
};

/** The examples as a block of the assistant's request. */
export const describeVerifiedSqlExamples = (examples: VerifiedSqlExample[]): string => (
  examples.length === 0 ? '' : [
    'Verified examples for this database (an admin approved each question with this SQL; when the request asks the same thing, return that SQL, changing only values the request changes):',
    ...examples.map((example) => `Question: ${example.question}\nSQL: ${example.sql}`),
  ].join('\n')
);
