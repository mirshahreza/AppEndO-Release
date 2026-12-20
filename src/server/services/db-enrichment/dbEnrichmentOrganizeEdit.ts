import type {
  DbEnrichmentDomain,
  DbEnrichmentTerm,
  EditDbEnrichmentDomainInput,
  EditDbEnrichmentTermInput,
  MoveDbEnrichmentObjectInput,
} from '../../../shared/api/contracts/db-enrichment';
import {
  editDbEnrichmentDomainInputSchema,
  editDbEnrichmentTermInputSchema,
  moveDbEnrichmentObjectInputSchema,
} from '../../../shared/api/contracts/db-enrichment';
import { HttpError } from '../../errors/HttpError';
import * as domainRepository from '../../domain/db-enrichment/dbEnrichmentDomainRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import {
  DB_ENRICHMENT_DOMAIN_SUBJECT_KIND,
  DB_ENRICHMENT_TERM_SUBJECT_KIND,
  emitOrganizeChange,
  type DbEnrichmentAuditRequest,
} from '../../domain/db-enrichment/dbEnrichmentRecordEvents';
import { humanizeDomainKey, membersHash, objectKey } from './dbEnrichmentDomains';

/** #112 Phase 4 — what a person changes in the domains and the glossary; every change is a record event. */

const badRequest = (issues: { message: string }[]): HttpError => new HttpError(400, issues[0]?.message ?? 'Invalid input.');

const publicDomain = (domain: domainRepository.StoredDomain): DbEnrichmentDomain => {
  const { membersHash: _hash, ...rest } = domain;
  return rest;
};

export const listDomainsForApi = async (dataSourceId: string): Promise<DbEnrichmentDomain[]> => (
  (await domainRepository.listDomains(dataSourceId)).map(publicDomain)
);

/** Name or describe a domain (it becomes the person's), confirm it, or remove it (its objects are placed again by the next run). */
export const editDomain = async (raw: EditDbEnrichmentDomainInput, userId: number | null, req?: DbEnrichmentAuditRequest): Promise<DbEnrichmentDomain> => {
  const parsed = editDbEnrichmentDomainInputSchema.safeParse(raw);
  if (!parsed.success) throw badRequest(parsed.error.issues);
  const input = parsed.data;
  const before = await domainRepository.getDomain(input.dataSourceId, input.id);
  if (!before) throw new HttpError(404, 'Domain not found.');
  const textChanged = (input.name !== undefined && input.name !== before.name)
    || (input.description !== undefined && input.description !== (before.description ?? ''));
  const status = input.status ?? (textChanged ? 'human' : before.status);
  const after = await domainRepository.updateDomain(input.dataSourceId, input.id, {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined ? { description: input.description || null } : {}),
    status,
  }, userId);
  if (!after) throw new HttpError(404, 'Domain not found.');
  const payload = { dataSourceId: input.dataSourceId, domainKey: before.key };
  const emit = (field: string, from: unknown, to: unknown) => emitOrganizeChange({
    subjectKind: DB_ENRICHMENT_DOMAIN_SUBJECT_KIND, id: before.id, field, from, to, payload, req,
  });
  if (input.name !== undefined && input.name !== before.name) emit('name', before.name, input.name);
  if (input.description !== undefined && input.description !== (before.description ?? '')) emit('description', before.description, input.description);
  if (status !== before.status) emit('status', before.status, status);
  return publicDomain(after);
};

/** Put an object in another domain (created when the key is new); it stays there through later runs. */
export const moveObjectToDomain = async (
  raw: MoveDbEnrichmentObjectInput,
  userId: number | null,
  req?: DbEnrichmentAuditRequest,
): Promise<DbEnrichmentDomain> => {
  const parsed = moveDbEnrichmentObjectInputSchema.safeParse(raw);
  if (!parsed.success) throw badRequest(parsed.error.issues);
  const input = parsed.data;
  const known = await itemRepository.getKnowledgeForObject(input.dataSourceId, input.objectType, input.objectName);
  if (!known) throw new HttpError(404, 'Object not found in the stored knowledge. Run an enrichment first.');
  const key = objectKey(known.objectType, known.objectName);
  const domains = await domainRepository.listDomains(input.dataSourceId);
  let fromKey: string | null = null;
  for (const domain of domains) {
    if (domain.key === input.domainKey) continue;
    const members = domain.members.filter((member) => objectKey(member.objectType, member.objectName) !== key);
    if (members.length === domain.members.length) continue;
    fromKey = domain.key;
    await domainRepository.updateDomain(input.dataSourceId, domain.id, { members, membersHash: membersHash(members) }, userId);
  }
  const member = { objectType: known.objectType, objectName: known.objectName, source: 'human' as const };
  const target = domains.find((domain) => domain.key === input.domainKey);
  let result: domainRepository.StoredDomain;
  if (target) {
    if (target.status === 'dismissed') throw new HttpError(409, 'That domain was removed; pick another one or a new key.');
    const members = [...target.members.filter((existing) => objectKey(existing.objectType, existing.objectName) !== key), member];
    result = (await domainRepository.updateDomain(input.dataSourceId, target.id, { members, membersHash: membersHash(members) }, userId))!;
  } else {
    result = await domainRepository.createDomain(input.dataSourceId, {
      key: input.domainKey,
      name: humanizeDomainKey(input.domainKey),
      description: null,
      members: [member],
      membersHash: membersHash([member]),
      cohesion: null,
      confidence: 1,
      status: 'human',
    }, userId);
  }
  emitOrganizeChange({
    subjectKind: DB_ENRICHMENT_DOMAIN_SUBJECT_KIND,
    id: result.id,
    field: 'members',
    from: fromKey,
    to: input.domainKey,
    payload: { dataSourceId: input.dataSourceId, domainKey: input.domainKey, objectType: known.objectType, objectName: known.objectName, action: 'move' },
    req,
  });
  return publicDomain(result);
};

export const listTermsForApi = (dataSourceId: string): Promise<DbEnrichmentTerm[]> => domainRepository.listTerms(dataSourceId);

/** Add a term, rewrite one (it becomes the person's), confirm it or remove it (the engine does not bring it back). */
export const editTerm = async (raw: EditDbEnrichmentTermInput, userId: number | null, req?: DbEnrichmentAuditRequest): Promise<DbEnrichmentTerm> => {
  const parsed = editDbEnrichmentTermInputSchema.safeParse(raw);
  if (!parsed.success) throw badRequest(parsed.error.issues);
  const input = parsed.data;
  const before = input.id !== undefined
    ? await domainRepository.getTerm(input.dataSourceId, input.id)
    : await domainRepository.getTermByKey(input.dataSourceId, input.term!);
  if (input.id !== undefined && !before) throw new HttpError(404, 'Term not found.');
  if (input.term !== undefined && before && domainRepository.termKeyOf(input.term) !== domainRepository.termKeyOf(before.term)) {
    const clash = await domainRepository.getTermByKey(input.dataSourceId, input.term);
    if (clash && clash.id !== before.id) throw new HttpError(409, 'The glossary already has that term.');
  }
  const textChanged = !before
    || (input.term !== undefined && input.term !== before.term)
    || (input.definition !== undefined && input.definition !== before.definition)
    || (input.synonyms !== undefined && JSON.stringify(input.synonyms) !== JSON.stringify(before.synonyms));
  const status = input.status ?? (textChanged ? 'human' : before!.status);
  const saved = await domainRepository.saveTerm(input.dataSourceId, before?.id ?? null, {
    term: input.term ?? before!.term,
    definition: input.definition ?? before!.definition,
    synonyms: input.synonyms ?? before?.synonyms ?? [],
    domainKeys: before?.domainKeys ?? [],
    refs: before?.refs ?? [],
    confidence: status === 'inferred' ? before?.confidence ?? null : 1,
    status,
  }, userId);
  if (!saved) throw new HttpError(404, 'Term not found.');
  const payload = { dataSourceId: input.dataSourceId, term: saved.term };
  const emit = (field: string, from: unknown, to: unknown) => emitOrganizeChange({
    subjectKind: DB_ENRICHMENT_TERM_SUBJECT_KIND, id: saved.id, field, from, to, payload, req,
  });
  if (!before) emit('definition', null, saved.definition);
  else {
    if (saved.term !== before.term) emit('term', before.term, saved.term);
    if (saved.definition !== before.definition) emit('definition', before.definition, saved.definition);
    if (JSON.stringify(saved.synonyms) !== JSON.stringify(before.synonyms)) emit('synonyms', before.synonyms, saved.synonyms);
    if (saved.status !== before.status) emit('status', before.status, saved.status);
  }
  return saved;
};
