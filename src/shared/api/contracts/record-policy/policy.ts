import { z } from 'zod';
import { recordPolicyPredicateNodeSchema, type RecordPolicyPredicateNode } from './predicate';

export const RECORD_POLICY_ACTIONS = [
  'list',
  'read',
  'create',
  'update',
  'delete',
] as const;

export type RecordPolicyAction = (typeof RECORD_POLICY_ACTIONS)[number];

const recordPolicyActionSchema = z.enum(RECORD_POLICY_ACTIONS);

/** Named row-scope filter library entry (per edge model). No principals/effects — compose on each Data API operation. */
export const recordPolicyDocumentSchema = z.object({
  id: z.string().min(1),
  edgeModelId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  predicate: recordPolicyPredicateNodeSchema,
  enabled: z.boolean().default(true),
  version: z.number().int().nonnegative().default(1),
  updatedAt: z.string().optional(),
}).strict();

export type RecordPolicyDocument = z.infer<typeof recordPolicyDocumentSchema>;

/** @deprecated Legacy imports only — filters no longer use principals. */
export type RecordPolicyPrincipals = { roles: string[]; users: string[] };

/**
 * Normalize named scope filter document (record policy library entry).
 */
export const normalizeRecordPolicyDocument = (
  input: unknown,
): { ok: true; policy: RecordPolicyDocument } | { ok: false; message: string } => {
  const raw = input && typeof input === 'object'
    ? (() => {
      const copy = { ...(input as Record<string, unknown>) };
      delete copy.effect;
      delete copy.principals;
      return copy;
    })()
    : input;
  const parsed = recordPolicyDocumentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid record scope filter',
    };
  }

  const doc = parsed.data;

  const policy: RecordPolicyDocument = {
    ...doc,
    id: doc.id.trim(),
    edgeModelId: doc.edgeModelId.trim(),
    name: doc.name.trim(),
    description: doc.description?.trim() || undefined,
    predicate: doc.predicate as RecordPolicyPredicateNode,
    enabled: doc.enabled,
    version: doc.version,
  };

  return { ok: true, policy };
};
