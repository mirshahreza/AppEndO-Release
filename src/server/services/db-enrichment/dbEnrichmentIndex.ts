import type {
  DbEnrichmentDocumentation,
  DbEnrichmentIndexKind,
  DbEnrichmentIndexStatus,
  DbEnrichmentSearchHit,
  DbEnrichmentSearchQuery,
  DbEnrichmentSearchResult,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import { dbEnrichmentSearchQuerySchema } from '../../../shared/api/contracts/db-enrichment';
import { HttpError } from '../../errors/HttpError';
import * as embeddingRepository from '../../domain/db-enrichment/dbEnrichmentEmbeddingRepository';
import type { IndexDocument, StoredIndexDocument } from '../../domain/db-enrichment/dbEnrichmentEmbeddingRepository';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import {
  decodeVector,
  dotProduct,
  embedPassages,
  embedQuery,
  encodeVector,
  getDbEnrichmentEmbeddingModelStatus,
} from './dbEnrichmentEmbedder';

/**
 * #112 Phase 5 — the knowledge index: what the SQL Console searches to find the tables, columns and
 * terms a question is about. Each object, column and glossary term is one short text (its name split
 * into words, and its meaning); search scores the words and the meaning together.
 */

const clip = (text: string, maxChars: number): string => (text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text);

/** `OrderLine_ID` / `orderLineId` → `order line id`: names read as words. */
export const splitIdentifier = (name: string): string => name
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
  .replace(/[_.\-[\]"`]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

const sentence = (parts: Array<string | null | undefined>): string => parts.filter((part) => part && part.trim()).join(' — ');

/** The texts the index holds for one data source, from its documentation. */
export const buildIndexDocuments = (documentation: DbEnrichmentDocumentation, maxChars: number): IndexDocument[] => {
  const documents: IndexDocument[] = [];
  for (const object of documentation.objects) {
    const columnNames = object.columns.map((column) => column.name).join(', ');
    documents.push({
      docKey: `object:${object.objectType}:${object.objectName}`,
      kind: 'object',
      objectType: object.objectType,
      objectName: object.objectName,
      columnName: null,
      term: null,
      text: clip(sentence([
        `${object.objectName} (${splitIdentifier(object.objectName)})`,
        object.purpose,
        columnNames ? `columns: ${columnNames}` : null,
      ]), maxChars),
    });
    for (const column of object.columns) {
      const values = (column.valueGlossary ?? []).slice(0, 8).map((entry) => `${entry.value}=${entry.meaning}`).join(', ');
      documents.push({
        docKey: `column:${object.objectType}:${object.objectName}:${column.name}`,
        kind: 'column',
        objectType: object.objectType,
        objectName: object.objectName,
        columnName: column.name,
        term: null,
        text: clip(sentence([
          `${object.objectName}.${column.name} (${splitIdentifier(column.name)})`,
          column.meaning,
          values ? `values: ${values}` : null,
        ]), maxChars),
      });
    }
  }
  for (const term of documentation.glossary) {
    documents.push({
      docKey: `term:${term.term.toLowerCase()}`,
      kind: 'term',
      objectType: null,
      objectName: null,
      columnName: null,
      term: term.term,
      text: clip(sentence([
        term.term,
        term.synonyms.length > 0 ? `also: ${term.synonyms.join(', ')}` : null,
        term.definition,
      ]), maxChars),
    });
  }
  // One text per key: two terms that differ only in case (or a repeated name) keep the first.
  const seen = new Set<string>();
  return documents.filter((document) => {
    if (seen.has(document.docKey)) return false;
    seen.add(document.docKey);
    return true;
  });
};

export type IndexBuildResult = {
  documents: number;
  embedded: number;
  removed: number;
};

/**
 * Brings the index of one data source up to date: texts that are new or changed are embedded, texts
 * that are gone are removed, and the rows of any other model are dropped (a model change rebuilds).
 */
export const indexDataSource = async (input: {
  documentation: DbEnrichmentDocumentation;
  settings: DbEnrichmentSettings;
  emit?: (message: string) => Promise<void>;
  onProgress?: (done: number, total: number) => Promise<void>;
}): Promise<IndexBuildResult> => {
  const { documentation, settings } = input;
  const { modelId, batchSize, maxTextChars } = settings.index;
  const dataSourceId = documentation.dataSourceId;
  const documents = buildIndexDocuments(documentation, maxTextChars);
  const stored = await embeddingRepository.listIndexDocuments(dataSourceId, modelId);
  const storedByKey = new Map(stored.map((row) => [row.docKey, row]));
  const wanted = new Set(documents.map((document) => document.docKey));

  const toEmbed = documents.filter((document) => storedByKey.get(document.docKey)?.textHash !== embeddingRepository.indexHashOf(document.text));
  const stale = stored.filter((row) => !wanted.has(row.docKey)).map((row) => row.id);
  if (toEmbed.length > 0) {
    await input.emit?.(`Indexing ${toEmbed.length} of ${documents.length} text(s) with ${modelId}.`);
  }
  // Written in slices, so a long first build keeps what it embedded if it stops.
  const slice = Math.max(batchSize * 8, 64);
  for (let start = 0; start < toEmbed.length; start += slice) {
    const part = toEmbed.slice(start, start + slice);
    const vectors = await embedPassages(modelId, part.map((document) => document.text), batchSize);
    await embeddingRepository.saveIndexDocuments(dataSourceId, modelId, part.map((document, index) => ({
      ...document,
      vector: encodeVector(vectors[index]),
    })));
    await input.onProgress?.(Math.min(start + slice, toEmbed.length), toEmbed.length);
  }
  await embeddingRepository.deleteIndexDocuments(dataSourceId, modelId, stale);
  const otherModels = await embeddingRepository.deleteOtherModels(dataSourceId, modelId);
  return { documents: documents.length, embedded: toEmbed.length, removed: stale.length + otherModels };
};

export const getDbEnrichmentIndexStatus = async (dataSourceId: string): Promise<DbEnrichmentIndexStatus> => {
  const settings = await dbEnrichmentRepository.getSettings(dataSourceId);
  const { byModel, updatedAt } = await embeddingRepository.indexCounts(dataSourceId);
  const modelId = settings.index.modelId;
  let staleDocuments = 0;
  for (const [id, count] of byModel) if (id !== modelId) staleDocuments += count;
  return {
    dataSourceId,
    enabled: settings.index.enabled,
    modelId,
    model: getDbEnrichmentEmbeddingModelStatus(modelId),
    documents: byModel.get(modelId) ?? 0,
    staleDocuments,
    updatedAt: updatedAt ? updatedAt.toISOString() : null,
  };
};

/** Lower-cased words of any script; digits count as words. */
export const searchTokens = (text: string): string[] => (
  splitIdentifier(text).match(/[\p{L}\p{N}]+/gu) ?? []
);

/** Share of the query's words a text has: a whole word counts 1, a word the text's word starts with ½. */
export const lexicalScore = (queryTokens: string[], documentTokens: Set<string>): number => {
  if (queryTokens.length === 0) return 0;
  let score = 0;
  for (const token of queryTokens) {
    if (documentTokens.has(token)) {
      score += 1;
    } else if (token.length >= 3) {
      for (const candidate of documentTokens) {
        if (candidate.startsWith(token) || (candidate.length >= 3 && token.startsWith(candidate))) {
          score += 0.5;
          break;
        }
      }
    }
  }
  return score / queryTokens.length;
};

type RankInput = {
  documents: StoredIndexDocument[];
  query: string;
  queryVector: Float32Array | null;
  lexicalWeight: number;
  minScore: number;
  limit: number;
  kinds?: DbEnrichmentIndexKind[];
};

const tokenCache = new WeakMap<StoredIndexDocument, Set<string>>();
const tokensOf = (document: StoredIndexDocument): Set<string> => {
  let tokens = tokenCache.get(document);
  if (!tokens) {
    tokens = new Set(searchTokens(document.text));
    tokenCache.set(document, tokens);
  }
  return tokens;
};

/**
 * Scores every document by words and, with a query vector, by meaning. The meaning scores are
 * spread over 0–1 across this query's documents (raw cosine values of one model sit close
 * together), then mixed with the word score by the settings' weight.
 */
export const rankIndexDocuments = (input: RankInput): DbEnrichmentSearchHit[] => {
  const queryTokens = [...new Set(searchTokens(input.query))];
  const candidates = input.kinds && input.kinds.length > 0
    ? input.documents.filter((document) => input.kinds?.includes(document.kind))
    : input.documents;
  const semantic = input.queryVector
    ? candidates.map((document) => dotProduct(input.queryVector as Float32Array, decodeVector(document.vector)))
    : null;
  let low = Infinity;
  let high = -Infinity;
  for (const value of semantic ?? []) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  const spread = high - low;
  const hits: DbEnrichmentSearchHit[] = candidates.map((document, index) => {
    const lexical = lexicalScore(queryTokens, tokensOf(document));
    const raw = semantic ? semantic[index] : null;
    const relative = raw === null ? null : spread > 1e-6 ? (raw - low) / spread : 1;
    const score = relative === null ? lexical : input.lexicalWeight * lexical + (1 - input.lexicalWeight) * relative;
    return {
      kind: document.kind,
      objectType: document.objectType,
      objectName: document.objectName,
      columnName: document.columnName,
      term: document.term,
      text: document.text,
      score: Math.round(score * 1000) / 1000,
      lexical: Math.round(lexical * 1000) / 1000,
      semantic: raw === null ? null : Math.round(raw * 1000) / 1000,
    };
  });
  return hits
    .filter((hit) => hit.score >= input.minScore && (hit.lexical > 0 || hit.semantic !== null))
    .sort((a, b) => b.score - a.score)
    .slice(0, input.limit);
};

/** Searches the index of one data source; without the model it searches words only and says so. */
export const searchDbEnrichmentIndex = async (query: DbEnrichmentSearchQuery): Promise<DbEnrichmentSearchResult> => {
  const parsed = dbEnrichmentSearchQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid search.');
  }
  const { dataSourceId, q, limit, kinds } = parsed.data;
  const settings = await dbEnrichmentRepository.getSettings(dataSourceId);
  const { modelId, lexicalWeight, minScore, defaultLimit } = settings.index;
  const documents = await embeddingRepository.listIndexDocuments(dataSourceId, modelId);
  let queryVector: Float32Array | null = null;
  // A model never downloaded is not fetched by a search: the index update downloads it.
  if (settings.index.enabled && documents.length > 0 && getDbEnrichmentEmbeddingModelStatus(modelId).state !== 'missing') {
    try {
      queryVector = await embedQuery(modelId, q);
    } catch {
      queryVector = null;
    }
  }
  return {
    mode: queryVector ? 'hybrid' : 'lexical',
    hits: rankIndexDocuments({ documents, query: q, queryVector, lexicalWeight, minScore, limit: limit ?? defaultLimit, kinds }),
  };
};
