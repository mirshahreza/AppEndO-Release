import type {
  DbEnrichmentKnowledge,
  EditDbEnrichmentItemInput,
} from '../../../shared/api/contracts/db-enrichment';
import { editDbEnrichmentItemInputSchema } from '../../../shared/api/contracts/db-enrichment';
import { HttpError } from '../../errors/HttpError';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import { emitKnowledgeDescribed, type DbEnrichmentAuditRequest } from '../../domain/db-enrichment/dbEnrichmentRecordEvents';

/** Statuses a person can confirm: the engine's own text. */
const VERIFIABLE = new Set(['inferred', 'needs-review']);

/**
 * #112 Phase 2 — a person's change to one piece of knowledge from the Explorer. `describe` writes
 * the person's text (status `human`); `verify` confirms the engine's text (status `verified`).
 * Harvests and runs keep both. Open questions about the item are dismissed: a person settled it.
 * Returns the object's knowledge as it stands after the change.
 */
export const editKnowledgeItem = async (
  raw: EditDbEnrichmentItemInput,
  userId: number | null,
  req?: DbEnrichmentAuditRequest,
): Promise<DbEnrichmentKnowledge> => {
  const input = editDbEnrichmentItemInputSchema.parse(raw);
  const rows = await itemRepository.listItemsForObject(input.dataSourceId, input.objectType, input.objectName);
  const item = rows.find((row) => row.itemKind === input.itemKind && row.itemName === input.itemName);
  if (!item) throw new HttpError(404, 'Knowledge item not found. Run an enrichment first.');

  const settings = await dbEnrichmentRepository.getSettings(input.dataSourceId);
  const confidence = settings.confidenceByBasis;
  if (input.action === 'describe') {
    await itemRepository.updateItemMeaning({
      dataSourceId: input.dataSourceId,
      itemKind: input.itemKind,
      objectType: input.objectType,
      objectName: input.objectName,
      itemName: input.itemName,
      description: input.description ?? '',
      confidence: confidence.human_authored,
      confidenceBasis: 'human_authored',
      status: 'human',
      evidence: [{ basis: 'human_authored', note: 'Written in the Explorer' }],
      updatedBy: userId,
    });
    emitKnowledgeDescribed({ item, description: input.description ?? '', action: 'describe', req });
  } else {
    if (!item.description?.trim()) throw new HttpError(409, 'There is no description to confirm yet.');
    if (!VERIFIABLE.has(item.status)) throw new HttpError(409, `A ${item.status} item cannot be confirmed.`);
    await itemRepository.updateItemMeaning({
      dataSourceId: input.dataSourceId,
      itemKind: input.itemKind,
      objectType: input.objectType,
      objectName: input.objectName,
      itemName: input.itemName,
      description: item.description,
      confidence: Math.max(item.confidence ?? 0, confidence.human_answered),
      confidenceBasis: item.confidenceBasis,
      status: 'verified',
      evidence: [...item.evidence, { basis: 'human_verified', note: 'Confirmed in the Explorer' }],
      updatedBy: userId,
    });
    emitKnowledgeDescribed({ item, description: item.description, action: 'verify', req });
  }

  if (input.itemKind === 'OBJECT' || input.itemKind === 'COLUMN') {
    await dbEnrichmentRepository.dismissOpenQuestionsFor({
      dataSourceId: input.dataSourceId,
      objectType: input.objectType,
      objectName: input.objectName,
      columnName: input.itemKind === 'COLUMN' ? input.itemName : null,
    });
  }

  const knowledge = await itemRepository.getKnowledgeForObject(input.dataSourceId, input.objectType, input.objectName);
  if (!knowledge) throw new HttpError(404, 'Object not found in the stored knowledge.');
  return knowledge;
};
