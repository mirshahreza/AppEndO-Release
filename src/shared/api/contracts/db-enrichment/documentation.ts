import { z } from 'zod';
import {
  dbEnrichmentColumnProfileSchema,
  dbEnrichmentConfidenceBasisSchema,
  dbEnrichmentDefinitionInsightSchema,
  dbEnrichmentItemStatusSchema,
  dbEnrichmentObjectRefSchema,
  dbEnrichmentObjectTypeSchema,
  dbEnrichmentParameterKnowledgeSchema,
  dbEnrichmentRelationMethodSchema,
  dbEnrichmentRelationSourceSchema,
  dbEnrichmentValueGlossaryEntrySchema,
} from './knowledge';
import { dbEnrichmentQuestionSchema } from './question';
import { dbEnrichmentMetricsSchema } from './run';
import { dbEnrichmentKnowledgeLanguageSchema } from './settings';

/**
 * #112 — the documentation model: one server-side structure that every export (Markdown, HTML,
 * later Word) renders. Structure comes from the stored harvest, meaning from the knowledge rows.
 */

const dbEnrichmentDocumentationColumnSchema = z.object({
  name: z.string().min(1),
  dataType: z.string(),
  isPrimaryKey: z.boolean(),
  nullable: z.boolean(),
  meaning: z.string().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  confidenceBasis: dbEnrichmentConfidenceBasisSchema.nullable(),
  status: dbEnrichmentItemStatusSchema,
  valueGlossary: z.array(dbEnrichmentValueGlossaryEntrySchema).optional(),
  profile: dbEnrichmentColumnProfileSchema.optional(),
}).strict();

const dbEnrichmentDocumentationRelationSchema = z.object({
  fromColumn: z.string().min(1),
  toTable: z.string().min(1),
  toColumn: z.string().min(1),
  intent: z.string(),
  confidence: z.number().min(0).max(1),
  source: dbEnrichmentRelationSourceSchema,
  methods: z.array(dbEnrichmentRelationMethodSchema).optional(),
  inclusionRatio: z.number().min(0).max(1).nullable().optional(),
}).strict();

export const dbEnrichmentDocumentationObjectSchema = z.object({
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
  purpose: z.string().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  status: dbEnrichmentItemStatusSchema,
  importance: z.number().min(0).max(1).nullable(),
  rowCount: z.number().nullable(),
  parentObject: z.string().nullable(),
  definition: z.string().nullable(),
  dependsOn: z.array(dbEnrichmentObjectRefSchema).default([]),
  usedBy: z.array(dbEnrichmentObjectRefSchema).default([]),
  columns: z.array(dbEnrichmentDocumentationColumnSchema).default([]),
  parameters: z.array(dbEnrichmentParameterKnowledgeSchema).default([]),
  relations: z.array(dbEnrichmentDocumentationRelationSchema).default([]),
  definitionInsight: dbEnrichmentDefinitionInsightSchema.nullable().optional(),
}).strict();
export type DbEnrichmentDocumentationObject = z.infer<typeof dbEnrichmentDocumentationObjectSchema>;

/** #112 Phase 4 — a business domain as the exports show it: its objects, most important first. */
export const dbEnrichmentDocumentationDomainSchema = z.object({
  key: z.string().min(1),
  name: z.string(),
  description: z.string(),
  cohesion: z.number().min(0).max(1).nullable(),
  members: z.array(z.object({ objectType: dbEnrichmentObjectTypeSchema, objectName: z.string().min(1) }).strict()).default([]),
}).strict();
export type DbEnrichmentDocumentationDomain = z.infer<typeof dbEnrichmentDocumentationDomainSchema>;

export const dbEnrichmentDocumentationTermSchema = z.object({
  term: z.string().min(1),
  definition: z.string(),
  synonyms: z.array(z.string()).default([]),
  domainKeys: z.array(z.string()).default([]),
}).strict();
export type DbEnrichmentDocumentationTerm = z.infer<typeof dbEnrichmentDocumentationTermSchema>;

export const dbEnrichmentDocumentationSchema = z.object({
  dataSourceId: z.string().min(1),
  dataSourceName: z.string(),
  dataSourceType: z.string(),
  generatedAt: z.string(),
  /** The language the texts are in: the knowledge language, or the export's language once translated. */
  language: dbEnrichmentKnowledgeLanguageSchema,
  metrics: dbEnrichmentMetricsSchema,
  objects: z.array(dbEnrichmentDocumentationObjectSchema).default([]),
  questions: z.array(dbEnrichmentQuestionSchema).default([]),
  domains: z.array(dbEnrichmentDocumentationDomainSchema).default([]),
  glossary: z.array(dbEnrichmentDocumentationTermSchema).default([]),
}).strict();
export type DbEnrichmentDocumentation = z.infer<typeof dbEnrichmentDocumentationSchema>;

/** #112 Phase 4 — one export: the format and the language of its texts. */
export const dbEnrichmentExportFormatSchema = z.enum(['word', 'markdown', 'html']);
export type DbEnrichmentExportFormat = z.infer<typeof dbEnrichmentExportFormatSchema>;

export const dbEnrichmentExportQuerySchema = z.object({
  dataSourceId: z.string().trim().min(1),
  format: dbEnrichmentExportFormatSchema,
  /** Omitted: the knowledge language. Another language uses the translations already gathered. */
  language: dbEnrichmentKnowledgeLanguageSchema.optional(),
}).strict();
export type DbEnrichmentExportQuery = z.infer<typeof dbEnrichmentExportQuerySchema>;

/** How much of the documentation is translated into one language already. */
export const dbEnrichmentTranslationStatusSchema = z.object({
  dataSourceId: z.string(),
  language: dbEnrichmentKnowledgeLanguageSchema,
  knowledgeLanguage: dbEnrichmentKnowledgeLanguageSchema,
  /** Distinct texts the documentation has. */
  total: z.number().int().min(0),
  /** Of those, the ones with a translation stored. */
  translated: z.number().int().min(0),
  /** Characters still to translate: the size of the work for an estimate. */
  missingChars: z.number().int().min(0),
}).strict();
export type DbEnrichmentTranslationStatus = z.infer<typeof dbEnrichmentTranslationStatusSchema>;

export const translateDbEnrichmentInputSchema = z.object({
  dataSourceId: z.string().trim().min(1),
  language: dbEnrichmentKnowledgeLanguageSchema,
  modelId: z.string().trim().min(1).optional(),
}).strict();
export type TranslateDbEnrichmentInput = z.infer<typeof translateDbEnrichmentInputSchema>;
