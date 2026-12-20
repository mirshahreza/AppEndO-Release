import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  resolveDbEnrichmentSettings,
  type DbEnrichmentDocumentation,
} from '../../../../shared/api/contracts/db-enrichment';
import {
  decodeVector,
  encodeVector,
  setDbEnrichmentExtractorLoaderForTests,
} from '../dbEnrichmentEmbedder';
import {
  buildIndexDocuments,
  indexDataSource,
  lexicalScore,
  rankIndexDocuments,
  searchTokens,
  splitIdentifier,
} from '../dbEnrichmentIndex';
import type { StoredIndexDocument } from '../../../domain/db-enrichment/dbEnrichmentEmbeddingRepository';

type Row = StoredIndexDocument & { modelId: string };
const rows: Row[] = [];
let nextId = 1;

vi.mock('../../../domain/db-enrichment/dbEnrichmentEmbeddingRepository', () => {
  const hashOf = (value: string) => `h:${value}`;
  return {
    indexHashOf: hashOf,
    listIndexDocuments: vi.fn(async (_dataSourceId: string, modelId: string) => rows.filter((row) => row.modelId === modelId)),
    saveIndexDocuments: vi.fn(async (_dataSourceId: string, modelId: string, writes: Array<Omit<Row, 'id' | 'docHash' | 'textHash' | 'modelId'>>) => {
      for (const write of writes) {
        const index = rows.findIndex((row) => row.modelId === modelId && row.docKey === write.docKey);
        if (index >= 0) rows.splice(index, 1);
        rows.push({ ...write, id: nextId++, modelId, docHash: hashOf(write.docKey), textHash: hashOf(write.text) });
      }
    }),
    deleteIndexDocuments: vi.fn(async (_dataSourceId: string, modelId: string, ids: number[]) => {
      for (const id of ids) {
        const index = rows.findIndex((row) => row.modelId === modelId && row.id === id);
        if (index >= 0) rows.splice(index, 1);
      }
    }),
    deleteOtherModels: vi.fn(async (_dataSourceId: string, modelId: string) => {
      const before = rows.length;
      for (let index = rows.length - 1; index >= 0; index -= 1) if (rows[index].modelId !== modelId) rows.splice(index, 1);
      return before - rows.length;
    }),
  };
});

vi.mock('../../../../core/ai/providers/localFeatureExtractor', () => ({
  isLocalModelOnDisk: () => true,
  loadLocalFeatureExtractor: vi.fn(),
}));

/** A fake model: one dimension per word of a tiny vocabulary, normalized. */
const VOCABULARY = ['order', 'customer', 'buy', 'purchase', 'invoice', 'number'];
const embedded: string[] = [];
const fakeExtractor = async (texts: string[]) => {
  embedded.push(...texts);
  return {
    tolist: () => texts.map((text) => {
      const lower = text.toLowerCase();
      const vector = VOCABULARY.map((word) => (lower.includes(word) ? 1 : 0));
      const length = Math.hypot(...vector) || 1;
      return vector.map((value) => value / length);
    }),
  };
};

const documentation = (patch: Partial<DbEnrichmentDocumentation> = {}): DbEnrichmentDocumentation => ({
  dataSourceId: 'ds-1',
  dataSourceName: 'Main DB',
  dataSourceType: 'SQL Server',
  generatedAt: '2026-12-20T10:00:00.000Z',
  language: 'en',
  metrics: {
    dataSourceId: 'ds-1', readiness: 'usable', coverage: 1, confidence: 1, verified: 0,
    itemsTotal: 3, itemsDescribed: 3, itemsVerified: 0, itemsOutOfScope: 0, objectsTotal: 1,
    byObjectType: [], openQuestionCount: 0, blockingQuestionCount: 0, enrichedAt: null, lastRun: null,
  },
  objects: [{
    objectType: 'TABLE', objectName: 'SalesOrder', purpose: 'Orders a customer placed.', confidence: 0.8, status: 'inferred', importance: 0.9,
    rowCount: 10, parentObject: null, definition: null, dependsOn: [], usedBy: [],
    columns: [
      { name: 'OrderNo', dataType: 'int', isPrimaryKey: true, nullable: false, meaning: 'The order number.', confidence: 0.9, confidenceBasis: 'template', status: 'inferred' },
      { name: 'state_cd', dataType: 'int', isPrimaryKey: false, nullable: false, meaning: null, confidence: null, confidenceBasis: null, status: 'pending', valueGlossary: [{ value: '1', meaning: 'open' }] },
    ],
    parameters: [], relations: [],
  }],
  questions: [],
  domains: [],
  glossary: [{ term: 'Invoice', definition: 'A bill for an order.', synonyms: ['bill'], domainKeys: [] }],
  ...patch,
});

beforeEach(() => {
  rows.length = 0;
  embedded.length = 0;
  nextId = 1;
  setDbEnrichmentExtractorLoaderForTests(async () => fakeExtractor);
});

describe('index texts', () => {
  it('reads names as words', () => {
    expect(splitIdentifier('SalesOrderLine_ID')).toBe('sales order line id');
    expect(splitIdentifier('HTTPRequestLog')).toBe('http request log');
    expect(searchTokens('سفارش‌های مشتری order_no')).toEqual(['سفارش', 'های', 'مشتری', 'order', 'no']);
  });

  it('makes one text per object, column and term, with the meaning and the values', () => {
    const documents = buildIndexDocuments(documentation(), 1000);
    expect(documents.map((document) => document.docKey)).toEqual([
      'object:TABLE:SalesOrder',
      'column:TABLE:SalesOrder:OrderNo',
      'column:TABLE:SalesOrder:state_cd',
      'term:invoice',
    ]);
    expect(documents[0].text).toBe('SalesOrder (sales order) — Orders a customer placed. — columns: OrderNo, state_cd');
    expect(documents[2].text).toBe('SalesOrder.state_cd (state cd) — values: 1=open');
    expect(documents[3].text).toBe('Invoice — also: bill — A bill for an order.');
  });

  it('keeps one text per key when two terms differ only in case', () => {
    const doubled = documentation({ glossary: [
      { term: 'Invoice', definition: 'A bill.', synonyms: [], domainKeys: [] },
      { term: 'invoice', definition: 'Another bill.', synonyms: [], domainKeys: [] },
    ] });
    const terms = buildIndexDocuments(doubled, 1000).filter((document) => document.kind === 'term');
    expect(terms.map((document) => document.text)).toEqual(['Invoice — A bill.']);
  });

  it('cuts a long text at the limit', () => {
    const long = documentation({ glossary: [{ term: 'X', definition: 'a'.repeat(500), synonyms: [], domainKeys: [] }] });
    const term = buildIndexDocuments(long, 120).find((document) => document.kind === 'term');
    expect(term?.text.length).toBe(120);
    expect(term?.text.endsWith('…')).toBe(true);
  });
});

describe('vectors', () => {
  it('survive the base64 round trip', () => {
    const vector = Float32Array.from([0.25, -1, 0.5]);
    expect(Array.from(decodeVector(encodeVector(vector)))).toEqual([0.25, -1, 0.5]);
  });
});

describe('building the index', () => {
  it('embeds new texts with the passage prefix, then only what changed, and drops what is gone', async () => {
    const settings = DEFAULT_DB_ENRICHMENT_SETTINGS;
    const first = await indexDataSource({ documentation: documentation(), settings });
    expect(first).toEqual({ documents: 4, embedded: 4, removed: 0 });
    expect(embedded[0].startsWith('passage: ')).toBe(true);

    embedded.length = 0;
    const changed = documentation({ glossary: [] });
    changed.objects[0].columns[1].meaning = 'Where the order stands.';
    const second = await indexDataSource({ documentation: changed, settings });
    expect(second).toEqual({ documents: 3, embedded: 1, removed: 1 });
    expect(embedded).toEqual(['passage: SalesOrder.state_cd (state cd) — Where the order stands. — values: 1=open']);
  });

  it('rebuilds with a new model and removes the old model rows', async () => {
    await indexDataSource({ documentation: documentation(), settings: DEFAULT_DB_ENRICHMENT_SETTINGS });
    const other = resolveDbEnrichmentSettings({ index: { modelId: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2' } });
    embedded.length = 0;
    const result = await indexDataSource({ documentation: documentation(), settings: other });
    expect(result).toEqual({ documents: 4, embedded: 4, removed: 4 });
    expect(embedded[0].startsWith('passage: ')).toBe(false);
    expect(new Set(rows.map((row) => row.modelId))).toEqual(new Set(['Xenova/paraphrase-multilingual-MiniLM-L12-v2']));
  });
});

describe('ranking', () => {
  it('scores words: whole words 1, prefixes ½', () => {
    expect(lexicalScore(['order', 'number'], new Set(['order', 'number']))).toBe(1);
    expect(lexicalScore(['ord', 'xyz'], new Set(['order']))).toBe(0.25);
    expect(lexicalScore([], new Set(['order']))).toBe(0);
  });

  it('finds by meaning what shares no word, and by words without a model', async () => {
    await indexDataSource({ documentation: documentation(), settings: DEFAULT_DB_ENRICHMENT_SETTINGS });
    const documents = rows as StoredIndexDocument[];
    const [query] = (await fakeExtractor(['purchase customer'])).tolist();
    const hybrid = rankIndexDocuments({
      documents, query: 'purchase customer', queryVector: Float32Array.from(query),
      lexicalWeight: 0.4, minScore: 0.15, limit: 10,
    });
    expect(hybrid[0].objectName).toBe('SalesOrder');
    expect(hybrid[0].kind).toBe('object');
    expect(hybrid[0].semantic).not.toBeNull();

    const lexical = rankIndexDocuments({ documents, query: 'invoice', queryVector: null, lexicalWeight: 0.4, minScore: 0.15, limit: 10 });
    expect(lexical.map((hit) => hit.term)).toEqual(['Invoice']);
    expect(lexical[0].semantic).toBeNull();

    const columnsOnly = rankIndexDocuments({ documents, query: 'order', queryVector: null, lexicalWeight: 0.4, minScore: 0.15, limit: 10, kinds: ['column'] });
    expect(columnsOnly.every((hit) => hit.kind === 'column')).toBe(true);
    expect(columnsOnly.length).toBeGreaterThan(0);
  });
});
