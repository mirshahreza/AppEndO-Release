import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS } from '../../../../shared/api/contracts/db-enrichment';
import * as dbEnrichmentRepository from '../../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import { editKnowledgeItem } from '../dbEnrichmentKnowledgeEdit';

vi.mock('../../../domain/db-enrichment/dbEnrichmentRepository', () => ({
  getSettings: vi.fn(),
  dismissOpenQuestionsFor: vi.fn().mockResolvedValue(1),
}));
vi.mock('../../../domain/db-enrichment/dbEnrichmentRecordEvents', () => ({ emitKnowledgeDescribed: vi.fn() }));
vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listItemsForObject: vi.fn(),
  updateItemMeaning: vi.fn().mockResolvedValue(true),
  getKnowledgeForObject: vi.fn(),
}));

const item = (patch: Partial<DbEnrichmentItem> & Pick<DbEnrichmentItem, 'itemKind' | 'itemName'>): DbEnrichmentItem => ({
  id: 1,
  dataSourceId: 'ds', objectType: 'TABLE', objectName: 'orders', description: null, details: {}, evidence: [],
  confidence: null, confidenceBasis: null, status: 'pending', importance: 0.5, definitionHash: 'h', staleSince: null,
  lastRunId: 1, updatedAt: null,
  ...patch,
});

const ROWS: DbEnrichmentItem[] = [
  item({ itemKind: 'OBJECT', itemName: '', description: 'Customer orders.', status: 'inferred', confidence: 0.6, confidenceBasis: 'value_sampled', evidence: [{ basis: 'value_sampled' }] }),
  item({ itemKind: 'COLUMN', itemName: 'state', description: 'Order state.', status: 'needs-review', confidence: 0.4, confidenceBasis: 'unresolved' }),
  item({ itemKind: 'COLUMN', itemName: 'note', status: 'pending' }),
  item({ itemKind: 'COLUMN', itemName: 'total', description: 'Order total.', status: 'human', confidence: 1, confidenceBasis: 'human_authored' }),
  item({ itemKind: 'RELATION', itemName: 'customer_id->customers.id', description: 'customer_id references customers.id', status: 'inferred', confidence: 0.7, confidenceBasis: 'value_inclusion_probe' }),
];

const base = { dataSourceId: 'ds', objectType: 'TABLE' as const, objectName: 'orders' };
const lastWrite = () => vi.mocked(itemRepository.updateItemMeaning).mock.calls.at(-1)?.[0];

describe('#112 Phase 2 — editing knowledge from the Explorer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(itemRepository.listItemsForObject).mockResolvedValue(ROWS);
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue({ objectName: 'orders' } as never);
  });

  it('saves a person\'s text as human knowledge and closes the column\'s open questions', async () => {
    const result = await editKnowledgeItem({ ...base, itemKind: 'COLUMN', itemName: 'note', action: 'describe', description: '  Free note from the clerk.  ' }, 7);
    expect(lastWrite()).toMatchObject({
      itemKind: 'COLUMN', itemName: 'note', description: 'Free note from the clerk.', status: 'human',
      confidenceBasis: 'human_authored', confidence: DEFAULT_DB_ENRICHMENT_SETTINGS.confidenceByBasis.human_authored, updatedBy: 7,
    });
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).toHaveBeenCalledWith({ ...base, columnName: 'note' });
    expect(result).toMatchObject({ objectName: 'orders' });
  });

  it('confirms the engine\'s text: verified, same text, evidence kept and extended', async () => {
    await editKnowledgeItem({ ...base, itemKind: 'OBJECT', action: 'verify' }, 7);
    expect(lastWrite()).toMatchObject({
      itemKind: 'OBJECT', itemName: '', description: 'Customer orders.', status: 'verified', confidenceBasis: 'value_sampled',
      confidence: DEFAULT_DB_ENRICHMENT_SETTINGS.confidenceByBasis.human_answered,
      evidence: [{ basis: 'value_sampled' }, { basis: 'human_verified', note: 'Confirmed in the Explorer' }],
    });
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).toHaveBeenCalledWith({ ...base, columnName: null });
  });

  it('confirms an unsettled column too', async () => {
    await editKnowledgeItem({ ...base, itemKind: 'COLUMN', itemName: 'state', action: 'verify' }, null);
    expect(lastWrite()).toMatchObject({ itemName: 'state', status: 'verified', description: 'Order state.' });
  });

  it('edits a relation without touching questions', async () => {
    await editKnowledgeItem({ ...base, itemKind: 'RELATION', itemName: 'customer_id->customers.id', action: 'describe', description: 'The customer who placed the order.' }, 7);
    expect(lastWrite()).toMatchObject({ itemKind: 'RELATION', status: 'human' });
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).not.toHaveBeenCalled();
  });

  it('refuses to confirm nothing, or a person\'s own text', async () => {
    await expect(editKnowledgeItem({ ...base, itemKind: 'COLUMN', itemName: 'note', action: 'verify' }, 7)).rejects.toMatchObject({ statusCode: 409 });
    await expect(editKnowledgeItem({ ...base, itemKind: 'COLUMN', itemName: 'total', action: 'verify' }, 7)).rejects.toMatchObject({ statusCode: 409 });
    expect(itemRepository.updateItemMeaning).not.toHaveBeenCalled();
  });

  it('answers 404 for an item the knowledge does not hold', async () => {
    await expect(editKnowledgeItem({ ...base, itemKind: 'COLUMN', itemName: 'ghost', action: 'describe', description: 'x' }, 7)).rejects.toMatchObject({ statusCode: 404 });
  });
});
