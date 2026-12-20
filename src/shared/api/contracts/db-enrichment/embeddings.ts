import { z } from 'zod';
import { dbEnrichmentObjectTypeSchema } from './knowledge';

/**
 * #112 Phase 5 — the search index of the knowledge: every object, column and glossary term as one
 * short text with its embedding from a local multilingual model, searched by words and by meaning
 * together. Stored in AppEndO's own database; the documented database is never touched.
 */

/** A local embedding model the index can use; downloaded on first use under `workspace/models/embeddings`. */
export type DbEnrichmentEmbeddingModel = {
  /** Hugging Face repository with a quantized ONNX build. */
  id: string;
  label: string;
  dimensions: number;
  /** Approximate download size. */
  sizeMb: number;
  /** Prefixes the model was trained with (e5: `query: ` / `passage: `); empty when it has none. */
  queryPrefix: string;
  passagePrefix: string;
};

export const DB_ENRICHMENT_EMBEDDING_MODELS: ReadonlyArray<DbEnrichmentEmbeddingModel> = [
  { id: 'Xenova/multilingual-e5-small', label: 'multilingual-e5-small', dimensions: 384, sizeMb: 120, queryPrefix: 'query: ', passagePrefix: 'passage: ' },
  { id: 'Xenova/multilingual-e5-base', label: 'multilingual-e5-base', dimensions: 768, sizeMb: 280, queryPrefix: 'query: ', passagePrefix: 'passage: ' },
  { id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', label: 'paraphrase-multilingual-MiniLM-L12-v2', dimensions: 384, sizeMb: 120, queryPrefix: '', passagePrefix: '' },
];

export const DEFAULT_DB_ENRICHMENT_EMBEDDING_MODEL_ID = DB_ENRICHMENT_EMBEDDING_MODELS[0].id;

export const dbEnrichmentEmbeddingModelIdSchema = z.enum(
  DB_ENRICHMENT_EMBEDDING_MODELS.map((model) => model.id) as [string, ...string[]],
);

export const findDbEnrichmentEmbeddingModel = (id: string): DbEnrichmentEmbeddingModel | undefined => (
  DB_ENRICHMENT_EMBEDDING_MODELS.find((model) => model.id === id)
);

/** What one indexed text describes. */
export const dbEnrichmentIndexKindSchema = z.enum(['object', 'column', 'term']);
export type DbEnrichmentIndexKind = z.infer<typeof dbEnrichmentIndexKindSchema>;

/** Where the local model stands: not downloaded, downloading, loaded, or failed (the index then searches by words only). */
export const dbEnrichmentEmbeddingModelStateSchema = z.enum(['missing', 'downloading', 'ready', 'error']);
export type DbEnrichmentEmbeddingModelState = z.infer<typeof dbEnrichmentEmbeddingModelStateSchema>;

export const dbEnrichmentIndexStatusSchema = z.object({
  dataSourceId: z.string(),
  enabled: z.boolean(),
  /** The model the settings ask for. */
  modelId: z.string(),
  model: z.object({
    state: dbEnrichmentEmbeddingModelStateSchema,
    progressPercent: z.number().nullable(),
    error: z.string().nullable(),
  }).strict(),
  /** Texts indexed with the settings' model, and with any other model (rebuilt by the next index run). */
  documents: z.number().int(),
  staleDocuments: z.number().int(),
  updatedAt: z.string().nullable(),
}).strict();
export type DbEnrichmentIndexStatus = z.infer<typeof dbEnrichmentIndexStatusSchema>;

export const dbEnrichmentSearchQuerySchema = z.object({
  dataSourceId: z.string().min(1),
  q: z.string().trim().min(1).max(500),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  kinds: z.array(dbEnrichmentIndexKindSchema).optional(),
}).strict();
export type DbEnrichmentSearchQuery = z.input<typeof dbEnrichmentSearchQuerySchema>;

export const dbEnrichmentSearchHitSchema = z.object({
  kind: dbEnrichmentIndexKindSchema,
  objectType: dbEnrichmentObjectTypeSchema.nullable(),
  objectName: z.string().nullable(),
  columnName: z.string().nullable(),
  /** Set for a glossary term. */
  term: z.string().nullable(),
  text: z.string(),
  /** Combined score (0–1), and its two parts. */
  score: z.number(),
  lexical: z.number(),
  semantic: z.number().nullable(),
}).strict();
export type DbEnrichmentSearchHit = z.infer<typeof dbEnrichmentSearchHitSchema>;

export const dbEnrichmentSearchResultSchema = z.object({
  /** `hybrid`: words and meaning; `lexical`: the model was not available, words only. */
  mode: z.enum(['hybrid', 'lexical']),
  hits: z.array(dbEnrichmentSearchHitSchema),
}).strict();
export type DbEnrichmentSearchResult = z.infer<typeof dbEnrichmentSearchResultSchema>;

export const indexDbEnrichmentInputSchema = z.object({
  dataSourceId: z.string().trim().min(1),
}).strict();
export type IndexDbEnrichmentInput = z.infer<typeof indexDbEnrichmentInputSchema>;
