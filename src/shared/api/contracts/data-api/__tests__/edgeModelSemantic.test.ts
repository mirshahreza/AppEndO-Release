import { describe, expect, it } from 'vitest';
import {
  edgeModelDefinitionSchema,
  edgeModelSemanticColumnText,
  edgeModelSemanticDigest,
  edgeModelSemanticProblems,
  edgeModelSemanticSchema,
  edgeModelSemanticSearchTerms,
  normalizeEdgeModelSemantic,
  parseEnumSample,
  pruneEdgeModelSemanticColumns,
} from '..';

/** #31 Phase 4 (decision 16) — the semantic layer contract of an Edge model. */

const baseModel = {
  id: 'em_orders',
  dataSourceId: 'ds_1',
  schema: null,
  objectName: 'orders',
  objectType: 'TABLE',
  sequelize: { modelName: 'orders', tableName: 'orders' },
  columns: [
    { name: 'id', field: 'id', dataType: 'int', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: true, isForeignKey: false },
  ],
  primaryKey: 'id',
  associations: [],
  schemaFingerprint: 'fp',
  readOnly: false,
  labels: { title: 'Orders' },
  status: 'ready',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('edge model semantic contract', () => {
  it('accepts a full layer on a model and keeps models without one valid', () => {
    expect(edgeModelDefinitionSchema.safeParse(baseModel).success).toBe(true);
    const parsed = edgeModelDefinitionSchema.parse({
      ...baseModel,
      semantic: {
        description: 'One customer order.',
        synonyms: { fa: ['سفارش'], en: ['purchase'], ar: ['طلب'] },
        columns: { id: { description: 'Order number.', enumSamples: ['1 = first'], personal: false } },
        relationships: [{ column: 'id', references: { model: 'em_x', column: 'order_id' }, description: 'Lines.' }],
      },
    });
    expect(parsed.semantic?.synonyms?.fa).toEqual(['سفارش']);
  });

  it.each([
    ['unknown key', { notes: 'x' }],
    ['synonyms as a string', { synonyms: { fa: 'سفارش' } }],
    ['unknown language', { synonyms: { de: ['Bestellung'] } }],
    ['empty synonym', { synonyms: { fa: ['  '] } }],
    ['enum samples as a string', { columns: { id: { enumSamples: 'A' } } }],
    ['personal as text', { columns: { id: { personal: 'yes' } } }],
    ['unknown column key', { columns: { id: { meaning: 'x' } } }],
    ['relationship without references', { relationships: [{ column: 'id' }] }],
    ['relationship with empty model', { relationships: [{ column: 'id', references: { model: '', column: 'id' } }] }],
  ])('refuses a bad shape: %s', (_label, semantic) => {
    expect(edgeModelSemanticSchema.safeParse(semantic).success).toBe(false);
    expect(edgeModelDefinitionSchema.safeParse({ ...baseModel, semantic }).success).toBe(false);
  });

  it('normalizes: trims, drops empties and duplicates, undefined when empty', () => {
    expect(normalizeEdgeModelSemantic({ description: '  ', synonyms: { fa: [] }, columns: { id: {} } })).toBeUndefined();
    expect(normalizeEdgeModelSemantic(null)).toBeUndefined();
    expect(normalizeEdgeModelSemantic({
      description: ' Orders. ',
      synonyms: { fa: ['سفارش', ' سفارش '] },
      columns: { id: { personal: false }, status: { enumSamples: ['A', 'A'], personal: true } },
      relationships: [
        { column: 'customer_id', references: { model: 'em_c', column: 'id' } },
        { column: 'customer_id', references: { model: 'em_c', column: 'id' }, description: 'dup' },
      ],
    })).toEqual({
      description: 'Orders.',
      synonyms: { fa: ['سفارش'] },
      columns: { status: { enumSamples: ['A'], personal: true } },
      relationships: [{ column: 'customer_id', references: { model: 'em_c', column: 'id' } }],
    });
  });

  it('names columns and target models that do not exist', () => {
    const problems = edgeModelSemanticProblems({
      columns: { id: { description: 'ok' }, ghost: { description: 'x' } },
      relationships: [
        { column: 'id', references: { model: 'em_c', column: 'id' } },
        { column: 'id', references: { model: 'em_missing', column: 'id' } },
        { column: 'id', references: { model: 'em_c', column: 'nope' } },
        { column: 'nope', references: { model: 'em_c', column: 'id' } },
      ],
    }, { columnNames: ['id'], modelColumns: (modelId) => (modelId === 'em_c' ? ['id'] : null) });
    expect(problems).toEqual([
      'Column "ghost" is not a column of this model.',
      'Relationship target model "em_missing" was not found.',
      'Relationship target column "nope" is not a column of model "em_c".',
      'Relationship column "nope" is not a column of this model.',
    ]);
  });

  it('prunes entries for removed columns', () => {
    expect(pruneEdgeModelSemanticColumns({
      description: 'Orders.',
      columns: { id: { description: 'a' }, gone: { description: 'b' } },
      relationships: [{ column: 'gone', references: { model: 'em_c', column: 'id' } }],
    }, ['id'])).toEqual({ description: 'Orders.', columns: { id: { description: 'a' } } });
    expect(pruneEdgeModelSemanticColumns({ columns: { gone: { description: 'b' } } }, ['id'])).toBeUndefined();
  });

  it('builds search terms, field texts, enum samples and the compact digest', () => {
    const semantic = {
      description: 'Orders.',
      synonyms: { fa: ['سفارش'], en: ['purchase'] },
      columns: { status: { description: 'State.', enumSamples: ['A = active'], synonyms: { fa: ['وضعیت', 'سفارش'] } } },
      relationships: [{ column: 'status', references: { model: 'em_c', column: 'code' } }],
    };
    expect(edgeModelSemanticSearchTerms(semantic)).toEqual(['سفارش', 'purchase', 'وضعیت']);
    expect(edgeModelSemanticColumnText(semantic.columns.status)).toBe('State. Values: A = active.');
    expect(edgeModelSemanticColumnText({ enumSamples: ['A'] })).toBeNull();
    expect(parseEnumSample('A = active')).toEqual({ value: 'A', meaning: 'active' });
    expect(parseEnumSample('B: blocked')).toEqual({ value: 'B', meaning: 'blocked' });
    expect(parseEnumSample('C')).toEqual({ value: 'C' });
    expect(edgeModelSemanticDigest(semantic, (id) => (id === 'em_c' ? 'codes' : null))).toEqual({
      description: 'Orders.',
      synonyms: { fa: ['سفارش'], en: ['purchase'] },
      columns: [{ name: 'status', description: 'State.', enumSamples: ['A = active'], synonyms: { fa: ['وضعیت', 'سفارش'] } }],
      relationships: [{ column: 'status', references: 'codes.code' }],
    });
    expect(edgeModelSemanticDigest(undefined)).toBeUndefined();
  });
});
