import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = {
  id: string;
  collection: string;
  documentKey: string;
  text: string;
  embeddingJson: string;
  metadataJson: string | null;
};

const rows: Row[] = [];
let nextId = 1;

type Where = { collection: string; documentKey?: string };
const matches = (row: Row, where: Where) =>
  row.collection === where.collection && (where.documentKey === undefined || row.documentKey === where.documentKey);

vi.mock('../../workflowSequelizeModels', () => ({
  getWorkflowVectorDocumentModel: () => ({
    name: 'WorkflowVectorDocument',
    findOne: async ({ where }: { where: Where }) => {
      const row = rows.find((candidate) => matches(candidate, where));
      return row ? { ...row } : null;
    },
    findAll: async ({ where }: { where: Where }) => rows.filter((row) => matches(row, where)).map((row) => ({ ...row })),
    create: async (values: Omit<Row, 'id'>) => {
      rows.push({ id: String(nextId++), ...values });
    },
    update: async (values: Partial<Row>, { where }: { where: Where }) => {
      const targets = rows.filter((row) => matches(row, where));
      for (const row of targets) Object.assign(row, values);
      return [targets.length];
    },
  }),
}));

const { upsertVectorDocument, searchVectorDocuments } = await import('../vectorStore');

describe('workflow vector store (cosine ranking)', () => {
  beforeEach(() => {
    rows.length = 0;
    nextId = 1;
  });

  it('upserts by (collection, documentKey) and ranks nearest neighbors by cosine similarity', async () => {
    await upsertVectorDocument({ collection: 'kb', documentKey: 'cat', text: 'about cats', embedding: [1, 0, 0], metadata: { kind: 'animal' } });
    await upsertVectorDocument({ collection: 'kb', documentKey: 'dog', text: 'about dogs', embedding: [0.2, 0.8, 0] });
    await upsertVectorDocument({ collection: 'kb', documentKey: 'car', text: 'about cars', embedding: [0, 0, 1] });

    const hits = await searchVectorDocuments({ collection: 'kb', embedding: [1, 0, 0], limit: 2 });
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ documentKey: 'cat', text: 'about cats', metadata: { kind: 'animal' } });
    expect(hits[0]!.score).toBeCloseTo(1, 5);
    expect(hits[1]!.documentKey).toBe('dog');
    expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score);
  });

  it('replaces the stored embedding/text on a second upsert of the same key', async () => {
    await upsertVectorDocument({ collection: 'kb', documentKey: 'doc-1', text: 'v1', embedding: [1, 0] });
    await upsertVectorDocument({ collection: 'kb', documentKey: 'doc-1', text: 'v2', embedding: [0, 1], metadata: { rev: 2 } });

    const hits = await searchVectorDocuments({ collection: 'kb', embedding: [0, 1], limit: 5 });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ documentKey: 'doc-1', text: 'v2', metadata: { rev: 2 } });
    expect(hits[0]!.score).toBeCloseTo(1, 5);
  });

  it('does not leak documents from another collection', async () => {
    await upsertVectorDocument({ collection: 'a', documentKey: 'only-a', text: 'a', embedding: [1, 0] });
    await upsertVectorDocument({ collection: 'b', documentKey: 'only-b', text: 'b', embedding: [1, 0] });

    const hits = await searchVectorDocuments({ collection: 'a', embedding: [1, 0], limit: 10 });
    expect(hits.map((h) => h.documentKey)).toEqual(['only-a']);
  });

  it('throws when a stored embedding is not a finite number array', async () => {
    rows.push({
      id: '99',
      collection: 'kb',
      documentKey: 'bad',
      text: 'corrupt',
      embeddingJson: '{"nope":true}',
      metadataJson: null,
    });
    await expect(searchVectorDocuments({ collection: 'kb', embedding: [1, 0], limit: 5 })).rejects.toThrow(/finite number array/);
  });
});
