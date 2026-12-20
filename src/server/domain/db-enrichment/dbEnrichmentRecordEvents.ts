import type { Request } from 'express';
import { emitRecordEventBestEffort } from '../record-events/emitRecordEvent';
import { logger } from '../../../core/logging/Logger';
import type { DbEnrichmentItem } from './dbEnrichmentItemRepository';

/** #112 Phase 3 — answers, confirmations and edits of DB Enrichment knowledge are record events. */
export const DB_ENRICHMENT_ITEM_SUBJECT_KIND = 'base_db_enrichment_items';

type AuditRequest = Pick<Request, 'headers' | 'body' | 'ip' | 'httpVersion'> & {
  requestId?: string;
  auth?: { userId?: number | string };
  impersonatorId?: number;
};

/** What a person (or an answer carried on from one) did to a piece of knowledge. */
export type DbEnrichmentKnowledgeAction =
  | 'describe'
  | 'verify'
  | 'answer'
  | 'confirm'
  | 'propagate'
  | 'out-of-scope';

const where = (item: DbEnrichmentItem) => ({
  dataSourceId: item.dataSourceId,
  objectType: item.objectType,
  objectName: item.objectName,
  itemKind: item.itemKind,
  itemName: item.itemName,
});

/** A description changed: `from` is what the item said before. */
export const emitKnowledgeDescribed = (input: {
  item: DbEnrichmentItem;
  description: string;
  action: Exclude<DbEnrichmentKnowledgeAction, 'out-of-scope'>;
  questionId?: number | null;
  /** propagate: the column whose answer was carried on. */
  from?: string | null;
  req?: AuditRequest;
}): void => {
  void emitRecordEventBestEffort({
    subjectKind: DB_ENRICHMENT_ITEM_SUBJECT_KIND,
    subjectId: String(input.item.id),
    eventKind: 'field.changed',
    source: 'patch',
    field: 'description',
    fromValue: { value: input.item.description ?? null },
    toValue: { value: input.description },
    payload: {
      ...where(input.item),
      action: input.action,
      ...(input.questionId ? { questionId: input.questionId } : {}),
      ...(input.from ? { propagatedFrom: input.from } : {}),
    },
    req: input.req,
  }, (message, error) => logger.error('dbEnrichment', message, { error }));
};

/** A status changed without a new description (out of scope). */
export const emitKnowledgeStatusChanged = (input: {
  item: DbEnrichmentItem;
  status: string;
  action: 'out-of-scope';
  questionId?: number | null;
  req?: AuditRequest;
}): void => {
  void emitRecordEventBestEffort({
    subjectKind: DB_ENRICHMENT_ITEM_SUBJECT_KIND,
    subjectId: String(input.item.id),
    eventKind: 'status.changed',
    source: 'patch',
    field: 'status',
    fromValue: { value: input.item.status },
    toValue: { value: input.status },
    payload: { ...where(input.item), action: input.action, ...(input.questionId ? { questionId: input.questionId } : {}) },
    req: input.req,
  }, (message, error) => logger.error('dbEnrichment', message, { error }));
};

/** #112 Phase 4 — domains and glossary terms are record subjects of their own. */
export const DB_ENRICHMENT_DOMAIN_SUBJECT_KIND = 'base_db_enrichment_domains';
export const DB_ENRICHMENT_TERM_SUBJECT_KIND = 'base_db_enrichment_terms';

/** A person changed a field (name, description, definition, …) or the status of a domain or term. */
export const emitOrganizeChange = (input: {
  subjectKind: typeof DB_ENRICHMENT_DOMAIN_SUBJECT_KIND | typeof DB_ENRICHMENT_TERM_SUBJECT_KIND;
  id: number;
  field: string;
  from: unknown;
  to: unknown;
  payload: Record<string, unknown>;
  req?: AuditRequest;
}): void => {
  void emitRecordEventBestEffort({
    subjectKind: input.subjectKind,
    subjectId: String(input.id),
    eventKind: input.field === 'status' ? 'status.changed' : 'field.changed',
    source: 'patch',
    field: input.field,
    fromValue: { value: input.from ?? null },
    toValue: { value: input.to ?? null },
    payload: input.payload,
    req: input.req,
  }, (message, error) => logger.error('dbEnrichment', message, { error }));
};

export type { AuditRequest as DbEnrichmentAuditRequest };
