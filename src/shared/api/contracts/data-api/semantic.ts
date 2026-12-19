import { z } from 'zod';

/**
 * #31 Phase 4 (decision 16) — the semantic layer of an Edge model: what the table and its columns
 * mean, in words the assistant matches to what a user asks in chat. Stored in the model file
 * (`semantic`), written by people in the Data Studio modeler. DB enrichment (AI documentation of a
 * data source) is a draft source for it ("Fill from DB enrichment"), not a second store.
 *
 * The verified-query library (the next todo) is a separate list next to this one, not part of it.
 */

const SYNONYMS_MAX = 50;
const ENUM_SAMPLES_MAX = 100;
const RELATIONSHIPS_MAX = 100;

const termSchema = z.string().trim().min(1).max(120);

/** Other names people use for the table or column, per language (en / fa / ar). */
export const edgeModelSemanticSynonymsSchema = z.object({
  en: z.array(termSchema).max(SYNONYMS_MAX).optional(),
  fa: z.array(termSchema).max(SYNONYMS_MAX).optional(),
  ar: z.array(termSchema).max(SYNONYMS_MAX).optional(),
}).strict();

export const edgeModelSemanticColumnSchema = z.object({
  /** English: what the column holds. */
  description: z.string().trim().max(2000).optional(),
  synonyms: edgeModelSemanticSynonymsSchema.optional(),
  /** Values the column takes, each with an optional meaning (e.g. `A = active`). */
  enumSamples: z.array(z.string().trim().min(1).max(200)).max(ENUM_SAMPLES_MAX).optional(),
  /** Holds personal data about a person (decision 17 masks these later; stored only for now). */
  personal: z.boolean().optional(),
}).strict();

export const edgeModelSemanticRelationshipSchema = z.object({
  /** Column of this model. */
  column: z.string().min(1),
  /** Edge model id and its column the value points at. */
  references: z.object({
    model: z.string().min(1),
    column: z.string().min(1),
  }).strict(),
  description: z.string().trim().max(1000).optional(),
}).strict();

export const edgeModelSemanticSchema = z.object({
  /** English: what one row of the table is and what the table is for. */
  description: z.string().trim().max(4000).optional(),
  synonyms: edgeModelSemanticSynonymsSchema.optional(),
  /** Keyed by column name. */
  columns: z.record(z.string().min(1), edgeModelSemanticColumnSchema).optional(),
  relationships: z.array(edgeModelSemanticRelationshipSchema).max(RELATIONSHIPS_MAX).optional(),
}).strict();

export type EdgeModelSemanticSynonyms = z.infer<typeof edgeModelSemanticSynonymsSchema>;
export type EdgeModelSemanticColumn = z.infer<typeof edgeModelSemanticColumnSchema>;
export type EdgeModelSemanticRelationship = z.infer<typeof edgeModelSemanticRelationshipSchema>;
export type EdgeModelSemantic = z.infer<typeof edgeModelSemanticSchema>;

export const EDGE_MODEL_SEMANTIC_LANGUAGES = ['fa', 'en', 'ar'] as const;
export type EdgeModelSemanticLanguage = (typeof EDGE_MODEL_SEMANTIC_LANGUAGES)[number];

const uniqueTrimmed = (values: readonly string[] | undefined): string[] => (
  [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))]
);

const normalizeSynonyms = (synonyms: EdgeModelSemanticSynonyms | undefined): EdgeModelSemanticSynonyms | undefined => {
  const next: EdgeModelSemanticSynonyms = {};
  for (const language of EDGE_MODEL_SEMANTIC_LANGUAGES) {
    const terms = uniqueTrimmed(synonyms?.[language]);
    if (terms.length > 0) next[language] = terms;
  }
  return Object.keys(next).length > 0 ? next : undefined;
};

const normalizeColumn = (column: EdgeModelSemanticColumn): EdgeModelSemanticColumn | undefined => {
  const next: EdgeModelSemanticColumn = {};
  const description = column.description?.trim();
  if (description) next.description = description;
  const synonyms = normalizeSynonyms(column.synonyms);
  if (synonyms) next.synonyms = synonyms;
  const enumSamples = uniqueTrimmed(column.enumSamples);
  if (enumSamples.length > 0) next.enumSamples = enumSamples;
  if (column.personal) next.personal = true;
  return Object.keys(next).length > 0 ? next : undefined;
};

/** Trims text, drops empty entries and duplicates; undefined when nothing is left. */
export const normalizeEdgeModelSemantic = (semantic: EdgeModelSemantic | null | undefined): EdgeModelSemantic | undefined => {
  if (!semantic) return undefined;
  const next: EdgeModelSemantic = {};
  const description = semantic.description?.trim();
  if (description) next.description = description;
  const synonyms = normalizeSynonyms(semantic.synonyms);
  if (synonyms) next.synonyms = synonyms;
  const columns: Record<string, EdgeModelSemanticColumn> = {};
  for (const [name, column] of Object.entries(semantic.columns ?? {})) {
    const normalized = normalizeColumn(column);
    if (normalized) columns[name] = normalized;
  }
  if (Object.keys(columns).length > 0) next.columns = columns;
  const seen = new Set<string>();
  const relationships = (semantic.relationships ?? []).flatMap((relationship) => {
    const key = `${relationship.column}->${relationship.references.model}.${relationship.references.column}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const description = relationship.description?.trim();
    return [{
      column: relationship.column,
      references: { model: relationship.references.model, column: relationship.references.column },
      ...(description ? { description } : {}),
    }];
  });
  if (relationships.length > 0) next.relationships = relationships;
  return Object.keys(next).length > 0 ? next : undefined;
};

/** Model columns and peer models a semantic layer may name. */
export type EdgeModelSemanticReferenceContext = {
  columnNames: readonly string[];
  /** Column names of a referenced model, or null when there is no such model. */
  modelColumns: (modelId: string) => readonly string[] | null;
};

/** Why the layer names columns or models that do not exist; empty when it is consistent. */
export const edgeModelSemanticProblems = (
  semantic: EdgeModelSemantic,
  context: EdgeModelSemanticReferenceContext,
): string[] => {
  const problems: string[] = [];
  const columns = new Set(context.columnNames);
  for (const name of Object.keys(semantic.columns ?? {})) {
    if (!columns.has(name)) problems.push(`Column "${name}" is not a column of this model.`);
  }
  for (const relationship of semantic.relationships ?? []) {
    if (!columns.has(relationship.column)) {
      problems.push(`Relationship column "${relationship.column}" is not a column of this model.`);
      continue;
    }
    const targetColumns = context.modelColumns(relationship.references.model);
    if (!targetColumns) {
      problems.push(`Relationship target model "${relationship.references.model}" was not found.`);
    } else if (!targetColumns.includes(relationship.references.column)) {
      problems.push(`Relationship target column "${relationship.references.column}" is not a column of model "${relationship.references.model}".`);
    }
  }
  return problems;
};

/** Drops column entries and relationships for columns the model no longer has. */
export const pruneEdgeModelSemanticColumns = (
  semantic: EdgeModelSemantic | undefined,
  columnNames: readonly string[],
): EdgeModelSemantic | undefined => {
  if (!semantic) return undefined;
  const columns = new Set(columnNames);
  return normalizeEdgeModelSemantic({
    ...semantic,
    columns: Object.fromEntries(Object.entries(semantic.columns ?? {}).filter(([name]) => columns.has(name))),
    relationships: (semantic.relationships ?? []).filter((relationship) => columns.has(relationship.column)),
  });
};

/** `A = active` / `A: active` / `A` → value and meaning. */
export const parseEnumSample = (sample: string): { value: string; meaning?: string } => {
  const match = /^(.+?)\s*[=:]\s*(.+)$/.exec(sample.trim());
  return match ? { value: match[1]!.trim(), meaning: match[2]!.trim() } : { value: sample.trim() };
};

/** Every synonym of the model and its columns, for search (find_operations, model lists). */
export const edgeModelSemanticSearchTerms = (semantic: EdgeModelSemantic | undefined): string[] => {
  if (!semantic) return [];
  const terms: string[] = [];
  const add = (synonyms: EdgeModelSemanticSynonyms | undefined) => {
    for (const language of EDGE_MODEL_SEMANTIC_LANGUAGES) terms.push(...(synonyms?.[language] ?? []));
  };
  add(semantic.synonyms);
  for (const column of Object.values(semantic.columns ?? {})) add(column.synonyms);
  return [...new Set(terms)];
};

/** The text a field gets from its column's meaning: description, then the values it takes. */
export const edgeModelSemanticColumnText = (column: EdgeModelSemanticColumn | undefined): string | null => {
  if (!column?.description) return null;
  const samples = column.enumSamples?.length ? ` Values: ${column.enumSamples.join('; ')}.` : '';
  return `${column.description}${samples}`;
};

/** Compact form for assistant tools: only what is filled in, relationships with model names. */
export type EdgeModelSemanticDigest = {
  description?: string;
  synonyms?: EdgeModelSemanticSynonyms;
  columns?: Array<{ name: string } & EdgeModelSemanticColumn>;
  relationships?: Array<{ column: string; references: string; description?: string }>;
};

export const edgeModelSemanticDigest = (
  semantic: EdgeModelSemantic | undefined,
  modelName: (modelId: string) => string | null = () => null,
): EdgeModelSemanticDigest | undefined => {
  const normalized = normalizeEdgeModelSemantic(semantic);
  if (!normalized) return undefined;
  const digest: EdgeModelSemanticDigest = {};
  if (normalized.description) digest.description = normalized.description;
  if (normalized.synonyms) digest.synonyms = normalized.synonyms;
  const columns = Object.entries(normalized.columns ?? {}).map(([name, column]) => ({ name, ...column }));
  if (columns.length > 0) digest.columns = columns;
  const relationships = (normalized.relationships ?? []).map((relationship) => ({
    column: relationship.column,
    references: `${modelName(relationship.references.model) ?? relationship.references.model}.${relationship.references.column}`,
    ...(relationship.description ? { description: relationship.description } : {}),
  }));
  if (relationships.length > 0) digest.relationships = relationships;
  return digest;
};
