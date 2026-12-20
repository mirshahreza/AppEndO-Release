import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  type DbEnrichmentKnowledge,
  type DbEnrichmentQuestion,
} from '../../../../shared/api/contracts/db-enrichment';
import * as dbEnrichmentRepository from '../../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import { emitKnowledgeDescribed, emitKnowledgeStatusChanged } from '../../../domain/db-enrichment/dbEnrichmentRecordEvents';
import { bareObjectName, buildReviewQueue, exactNamePattern, reviewPriority, reviewQuestions } from '../dbEnrichmentReview';

vi.mock('../../../domain/db-enrichment/dbEnrichmentRepository', () => ({
  listQuestions: vi.fn(),
  getQuestions: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  answerQuestion: vi.fn(),
  dismissQuestion: vi.fn(),
  dismissOpenQuestionsFor: vi.fn().mockResolvedValue(1),
  dismissOpenQuestionsForObject: vi.fn().mockResolvedValue(2),
}));
vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listItemsForDataSource: vi.fn(),
  listItemsForObject: vi.fn(),
  listKnowledgeForDataSource: vi.fn(),
  updateItemMeaning: vi.fn().mockResolvedValue(true),
  patchItemDetails: vi.fn(),
  markObjectOutOfScope: vi.fn(),
}));
vi.mock('../../../domain/db-enrichment/dbEnrichmentRecordEvents', () => ({
  emitKnowledgeDescribed: vi.fn(),
  emitKnowledgeStatusChanged: vi.fn(),
}));

let nextId = 1;
const item = (patch: Partial<DbEnrichmentItem> & Pick<DbEnrichmentItem, 'itemKind' | 'objectName'>): DbEnrichmentItem => ({
  id: nextId++,
  dataSourceId: 'ds', objectType: 'TABLE', itemName: '', description: null, details: {}, evidence: [],
  confidence: null, confidenceBasis: null, status: 'pending', importance: null, definitionHash: null, staleSince: null,
  lastRunId: 1, updatedAt: null,
  ...patch,
});

const question = (patch: Partial<DbEnrichmentQuestion> & Pick<DbEnrichmentQuestion, 'id' | 'objectName'>): DbEnrichmentQuestion => ({
  dataSourceId: 'ds', runId: 1, objectType: 'TABLE', columnName: 'status', kind: 'value_glossary',
  question: `What does the "status" column on "${patch.objectName}" represent?`, reason: ['unsure'], candidates: [],
  status: 'open', answer: null, answeredBy: null, answeredAt: null, createdAt: null,
  ...patch,
});

const knowledge = (patch: Partial<DbEnrichmentKnowledge> & Pick<DbEnrichmentKnowledge, 'objectName'>): DbEnrichmentKnowledge => ({
  dataSourceId: 'ds', objectType: 'VIEW', tablePurpose: null, tableConfidence: null, objectConfidenceBasis: null, objectEvidence: [],
  status: 'inferred', importance: null, rowCount: null, definition: null, parentObject: null, existingComment: null,
  dependsOn: [], usedBy: [], columns: [], parameters: [], relations: [], definitionInsight: null, definitionHash: null,
  ...patch,
} as DbEnrichmentKnowledge);

const ORDERS = [
  item({ itemKind: 'OBJECT', objectName: 'orders', importance: 0.8 }),
  item({ itemKind: 'COLUMN', objectName: 'orders', itemName: 'status', description: 'Order state.', confidence: 0.25, status: 'needs-review' }),
  item({ itemKind: 'COLUMN', objectName: 'orders', itemName: 'note', status: 'needs-review', details: { reviewHint: 'free text from the clerk' } }),
];
const INVOICES = [
  item({ itemKind: 'OBJECT', objectName: 'invoices', importance: 0.4 }),
  item({ itemKind: 'COLUMN', objectName: 'invoices', itemName: 'Status', status: 'needs-review', confidence: 0 }),
];
const LOGS = [
  item({ itemKind: 'OBJECT', objectName: 'logs_bak', importance: 0.9, description: 'A copy.', confidence: 0.5, status: 'inferred' }),
];
const rowsByObject: Record<string, DbEnrichmentItem[]> = { orders: ORDERS, invoices: INVOICES, logs_bak: LOGS };

const QUESTIONS = [
  question({ id: 1, objectName: 'orders', candidates: ['open', 'closed'] }),
  question({ id: 2, objectName: 'invoices', columnName: 'Status' }),
  question({ id: 3, objectName: 'orders', columnName: 'note', kind: 'column_meaning' }),
  question({ id: 4, objectName: 'logs_bak', columnName: null, kind: 'table_purpose' }),
];

const deps = () => ({ userId: 7, startRun: vi.fn().mockResolvedValue({ runId: 41 }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
  vi.mocked(dbEnrichmentRepository.listQuestions).mockResolvedValue(QUESTIONS);
  vi.mocked(dbEnrichmentRepository.getQuestions).mockImplementation(async (ids) => QUESTIONS.filter((entry) => ids.includes(entry.id)));
  vi.mocked(itemRepository.listItemsForDataSource).mockResolvedValue([...ORDERS, ...INVOICES, ...LOGS]);
  vi.mocked(itemRepository.listItemsForObject).mockImplementation(async (_ds, _type, name) => rowsByObject[name] ?? []);
  vi.mocked(itemRepository.listKnowledgeForDataSource).mockResolvedValue([]);
});

describe('#112 Phase 3 — the review queue', () => {
  it('weighs importance by uncertainty and treats an unknown importance as zero', () => {
    expect(reviewPriority(0.8, 0.25)).toBe(0.6);
    expect(reviewPriority(null, 0)).toBe(0);
    expect(reviewPriority(0.5, null)).toBe(0.5);
  });

  it('groups the same column and kind across objects, sums the priority and orders by it', async () => {
    const queue = await buildReviewQueue('ds');
    expect(queue.openQuestions).toBe(4);
    expect(queue.groups.map((group) => group.key)).toEqual(['value_glossary:status', 'column_meaning:note', 'question:4']);
    const [status, note, purpose] = queue.groups;
    expect(status.members.map((member) => [member.questionId, member.priority])).toEqual([[1, 0.6], [2, 0.4]]);
    expect(status.priority).toBe(1);
    expect(purpose.priority).toBe(0.45);
    expect(note.members[0]).toMatchObject({ priority: 0.8, answerType: 'text', hint: 'free text from the clerk' });
  });

  it('shows a question asked again by an older run once', async () => {
    vi.mocked(dbEnrichmentRepository.listQuestions).mockResolvedValue([...QUESTIONS, question({ id: 9, objectName: 'orders', columnName: 'STATUS' })]);
    const [group] = (await buildReviewQueue('ds')).groups;
    expect(group.members.map((member) => member.questionId)).toEqual([1, 2]);
  });

  it('offers a one-click confirmation when the engine has a draft, and a choice when it has candidates', async () => {
    vi.mocked(dbEnrichmentRepository.listQuestions).mockResolvedValue([
      question({ id: 1, objectName: 'orders' }),
      question({ id: 2, objectName: 'invoices', columnName: 'Status', candidates: ['paid', 'unpaid'] }),
    ]);
    const [group] = (await buildReviewQueue('ds')).groups;
    expect(group.members.map((member) => [member.questionId, member.answerType, member.draft])).toEqual([
      [1, 'confirm', 'Order state.'],
      [2, 'choice', null],
    ]);
  });
});

describe('#112 Phase 3 — acting on review questions', () => {
  it('answers each question, records it, and skips the ones it cannot act on', async () => {
    const result = await reviewQuestions(
      { dataSourceId: 'ds', questionIds: [1, 2, 2, 99], action: 'answer', answer: 'The order state.' },
      deps(),
    );
    expect(result).toMatchObject({ done: 2, skipped: [{ questionId: 99, reason: 'not-found' }], runId: null });
    expect(dbEnrichmentRepository.answerQuestion).toHaveBeenCalledWith(1, { answer: 'The order state.', answeredBy: 7 });
    expect(dbEnrichmentRepository.answerQuestion).toHaveBeenCalledWith(2, { answer: 'The order state.', answeredBy: 7 });
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).toHaveBeenCalledWith({ dataSourceId: 'ds', objectType: 'TABLE', objectName: 'orders', columnName: 'status' });
    expect(vi.mocked(emitKnowledgeDescribed).mock.calls.map(([event]) => [event.item.objectName, event.item.itemName, event.action, event.questionId]))
      .toEqual([['orders', 'status', 'answer', 1], ['invoices', 'Status', 'answer', 2]]);
  });

  it('leaves closed questions and those of another data source alone', async () => {
    vi.mocked(dbEnrichmentRepository.getQuestions).mockResolvedValue([
      question({ id: 1, objectName: 'orders', status: 'answered' }),
      question({ id: 2, objectName: 'invoices', dataSourceId: 'other' }),
    ]);
    const result = await reviewQuestions({ dataSourceId: 'ds', questionIds: [1, 2], action: 'dismiss' }, deps());
    expect(result).toEqual({ done: 0, skipped: [{ questionId: 1, reason: 'not-open' }, { questionId: 2, reason: 'other-data-source' }], propagated: 0, runId: null });
    expect(dbEnrichmentRepository.dismissQuestion).not.toHaveBeenCalled();
  });

  it('confirms each engine draft as the answer, and skips a question without one', async () => {
    const result = await reviewQuestions({ dataSourceId: 'ds', questionIds: [1, 3], action: 'confirm' }, deps());
    expect(result).toMatchObject({ done: 1, skipped: [{ questionId: 3, reason: 'no-draft' }] });
    expect(dbEnrichmentRepository.answerQuestion).toHaveBeenCalledWith(1, { answer: 'Order state.', answeredBy: 7 });
    expect(vi.mocked(emitKnowledgeDescribed).mock.calls[0][0]).toMatchObject({ action: 'confirm', description: 'Order state.' });
  });

  it('carries an answer to the same column of the views built on the object, over levels, never over a person\'s text', async () => {
    vi.mocked(itemRepository.listKnowledgeForDataSource).mockResolvedValue([
      knowledge({ objectName: 'v_orders', dependsOn: [{ objectType: 'TABLE', objectName: 'dbo.orders' }], columns: [{ columnName: 'STATUS', status: 'needs-review' }] as DbEnrichmentKnowledge['columns'] }),
      knowledge({ objectName: 'v_open', definitionInsight: { reads: ['[v_orders]'], writes: [], rules: [], filters: [], grounded: true, ungroundedNames: [] }, columns: [{ columnName: 'status', status: 'inferred', confidenceBasis: 'value_sampled' }] as DbEnrichmentKnowledge['columns'] }),
      knowledge({ objectName: 'v_kept', dependsOn: [{ objectType: 'TABLE', objectName: 'orders' }], columns: [{ columnName: 'status', status: 'human', confidenceBasis: 'human_authored' }] as DbEnrichmentKnowledge['columns'] }),
      knowledge({ objectName: 'v_other', dependsOn: [{ objectType: 'TABLE', objectName: 'customers' }], columns: [{ columnName: 'status', status: 'pending' }] as DbEnrichmentKnowledge['columns'] }),
    ]);
    rowsByObject.v_orders = [item({ itemKind: 'COLUMN', objectType: 'VIEW', objectName: 'v_orders', itemName: 'STATUS' })];
    rowsByObject.v_open = [item({ itemKind: 'COLUMN', objectType: 'VIEW', objectName: 'v_open', itemName: 'status' })];

    const result = await reviewQuestions({ dataSourceId: 'ds', questionIds: [1], action: 'answer', answer: 'The order state.' }, deps());
    expect(result.propagated).toBe(2);
    const writes = vi.mocked(itemRepository.updateItemMeaning).mock.calls.map(([input]) => input);
    expect(writes.map((write) => [write.objectName, write.itemName, write.confidenceBasis, write.status])).toEqual([
      ['v_orders', 'STATUS', 'answer_propagated', 'inferred'],
      ['v_open', 'status', 'answer_propagated', 'inferred'],
    ]);
    expect(writes[0]).toMatchObject({ confidence: 0.8, evidence: [{ basis: 'answer_propagated', note: 'From the answer about orders.status' }] });
    expect(dbEnrichmentRepository.dismissOpenQuestionsFor).toHaveBeenCalledWith({ dataSourceId: 'ds', objectType: 'VIEW', objectName: 'v_orders', columnName: 'STATUS' });
    expect(vi.mocked(emitKnowledgeDescribed).mock.calls.filter(([event]) => event.action === 'propagate')).toHaveLength(2);
  });

  it('carries nothing when the settings turn it off', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue({
      ...DEFAULT_DB_ENRICHMENT_SETTINGS,
      review: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.review, propagateAnswers: false },
    });
    const result = await reviewQuestions({ dataSourceId: 'ds', questionIds: [1], action: 'answer', answer: 'x' }, deps());
    expect(result.propagated).toBe(0);
    expect(itemRepository.listKnowledgeForDataSource).not.toHaveBeenCalled();
  });

  it('tries again with the hint: stores it on each column and starts one run for their objects', async () => {
    const run = deps();
    const result = await reviewQuestions(
      { dataSourceId: 'ds', questionIds: [1, 3, 2], action: 'retry', hint: 'Codes from the ERP.', modelId: 'gpt-4o-mini' },
      run,
    );
    expect(result).toMatchObject({ done: 3, runId: 41 });
    expect(itemRepository.patchItemDetails).toHaveBeenCalledWith('ds', 'TABLE', 'invoices', [{ itemKind: 'COLUMN', itemName: 'Status', patch: { reviewHint: 'Codes from the ERP.' } }]);
    expect(run.startRun).toHaveBeenCalledTimes(1);
    expect(run.startRun).toHaveBeenCalledWith({ dataSourceId: 'ds', tables: ['orders', 'invoices'], modelId: 'gpt-4o-mini' });
    expect(dbEnrichmentRepository.answerQuestion).not.toHaveBeenCalled();
  });

  it('puts objects out of scope: an exact pattern in the settings, their rows and questions, and a record event each', async () => {
    vi.mocked(itemRepository.markObjectOutOfScope).mockResolvedValue([LOGS[0]]);
    const result = await reviewQuestions({ dataSourceId: 'ds', questionIds: [4], action: 'out-of-scope' }, deps());
    expect(result.done).toBe(1);
    expect(dbEnrichmentRepository.saveSettings).toHaveBeenCalledWith('ds', expect.objectContaining({
      harvest: expect.objectContaining({ outOfScopePatterns: [...DEFAULT_DB_ENRICHMENT_SETTINGS.harvest.outOfScopePatterns, '^logs_bak$'] }),
    }), 7);
    expect(dbEnrichmentRepository.dismissOpenQuestionsForObject).toHaveBeenCalledWith({ dataSourceId: 'ds', objectType: 'TABLE', objectName: 'logs_bak' });
    expect(emitKnowledgeStatusChanged).toHaveBeenCalledWith(expect.objectContaining({ item: LOGS[0], status: 'out-of-scope', questionId: 4 }));
  });

  it('needs the answer text for an answer and a hint for a retry', async () => {
    await expect(reviewQuestions({ dataSourceId: 'ds', questionIds: [1], action: 'answer' }, deps())).rejects.toThrow('An answer needs its text.');
    await expect(reviewQuestions({ dataSourceId: 'ds', questionIds: [1], action: 'retry', hint: ' ' }, deps())).rejects.toThrow('Trying again needs a hint.');
  });

  it('names objects the way lists write them', () => {
    expect(bareObjectName('dbo.[Orders]')).toBe('orders');
    expect(exactNamePattern('logs.bak$1')).toBe('^logs\\.bak\\$1$');
  });
});
