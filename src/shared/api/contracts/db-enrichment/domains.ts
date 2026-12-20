import { z } from 'zod';
import { dbEnrichmentObjectTypeSchema } from './knowledge';

/**
 * #112 Phase 4 — business domains and the glossary. A domain groups the objects of one area of the
 * business (orders, billing, people, …); a term is a word of the business with its meaning, the
 * other words used for it, and where it lives in the database. Both are stored in AppEndO's own
 * tables, never in the documented database.
 */

/** Where a domain or term stands; the same meaning as the knowledge statuses. `dismissed`: a person removed it. */
export const dbEnrichmentDomainStatusSchema = z.enum(['inferred', 'verified', 'human', 'dismissed']);
export type DbEnrichmentDomainStatus = z.infer<typeof dbEnrichmentDomainStatusSchema>;

/**
 * Why an object is in its domain. `prefix`: its name starts like the others'. `graph`: its relations
 * and dependencies lead there. `model`: the model moved it. `human`: a person put it there (it stays).
 */
export const dbEnrichmentDomainMemberSourceSchema = z.enum(['prefix', 'graph', 'model', 'human']);
export type DbEnrichmentDomainMemberSource = z.infer<typeof dbEnrichmentDomainMemberSourceSchema>;

export const dbEnrichmentDomainMemberSchema = z.object({
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
  source: dbEnrichmentDomainMemberSourceSchema,
}).strict();
export type DbEnrichmentDomainMember = z.infer<typeof dbEnrichmentDomainMemberSchema>;

export const dbEnrichmentDomainSchema = z.object({
  id: z.number(),
  dataSourceId: z.string(),
  /** Stable key: the name token the domain grew from (`orders`), or `other`. */
  key: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  members: z.array(dbEnrichmentDomainMemberSchema),
  /** Share of the members' relation and dependency weight that stays inside the domain (0–1). */
  cohesion: z.number().nullable(),
  confidence: z.number().nullable(),
  status: dbEnrichmentDomainStatusSchema,
  updatedAt: z.string().nullable(),
}).strict();
export type DbEnrichmentDomain = z.infer<typeof dbEnrichmentDomainSchema>;

/** Where a term lives: an object, or one column of it. */
export const dbEnrichmentTermRefSchema = z.object({
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
  columnName: z.string().min(1).optional(),
}).strict();
export type DbEnrichmentTermRef = z.infer<typeof dbEnrichmentTermRefSchema>;

export const dbEnrichmentTermSchema = z.object({
  id: z.number(),
  dataSourceId: z.string(),
  term: z.string(),
  definition: z.string(),
  /** Other words for it, abbreviations in names included (`qty` for quantity). */
  synonyms: z.array(z.string()),
  domainKeys: z.array(z.string()),
  refs: z.array(dbEnrichmentTermRefSchema),
  confidence: z.number().nullable(),
  status: dbEnrichmentDomainStatusSchema,
  updatedAt: z.string().nullable(),
}).strict();
export type DbEnrichmentTerm = z.infer<typeof dbEnrichmentTermSchema>;

/** Name, describe, confirm or remove a domain. */
export const editDbEnrichmentDomainInputSchema = z.object({
  dataSourceId: z.string().min(1),
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  status: z.enum(['verified', 'dismissed']).optional(),
}).strict().refine((input) => input.name !== undefined || input.description !== undefined || input.status !== undefined, {
  message: 'Nothing to change.',
});
export type EditDbEnrichmentDomainInput = z.input<typeof editDbEnrichmentDomainInputSchema>;

/** Put an object in another domain; it stays there through later runs. */
export const moveDbEnrichmentObjectInputSchema = z.object({
  dataSourceId: z.string().min(1),
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
  domainKey: z.string().min(1).max(120),
}).strict();
export type MoveDbEnrichmentObjectInput = z.input<typeof moveDbEnrichmentObjectInputSchema>;

/** Write, confirm or remove a glossary term; `id` absent adds a term. */
export const editDbEnrichmentTermInputSchema = z.object({
  dataSourceId: z.string().min(1),
  id: z.number().int().positive().optional(),
  term: z.string().trim().min(1).max(200).optional(),
  definition: z.string().trim().min(1).max(4000).optional(),
  synonyms: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
  status: z.enum(['verified', 'dismissed']).optional(),
}).strict()
  .refine((input) => input.id !== undefined || (input.term !== undefined && input.definition !== undefined), {
    message: 'A new term needs its word and its meaning.',
  })
  .refine((input) => input.id === undefined || input.term !== undefined || input.definition !== undefined
    || input.synonyms !== undefined || input.status !== undefined, {
    message: 'Nothing to change.',
  });
export type EditDbEnrichmentTermInput = z.input<typeof editDbEnrichmentTermInputSchema>;

/** Group the objects into domains and gather the glossary again, without describing anything. */
export const organizeDbEnrichmentInputSchema = z.object({
  dataSourceId: z.string().min(1),
  modelId: z.string().min(1).optional(),
}).strict();
export type OrganizeDbEnrichmentInput = z.input<typeof organizeDbEnrichmentInputSchema>;
