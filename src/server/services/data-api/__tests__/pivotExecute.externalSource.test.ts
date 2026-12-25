import { describe, expect, it, vi } from 'vitest';
import { compilePivotSpecToOlapStatement } from '../../../domain/data-api/pivotOlapCompiler';

const aggregate = vi.hoisted(() => vi.fn(() => ({ toArray: async () => [] })));
const collection = vi.hoisted(() => vi.fn(() => ({ aggregate })));
vi.mock('mongodb', () => ({
  MongoClient: class {
    connect = async () => undefined;
    db = () => ({ collection });
    close = async () => undefined;
  },
}));
vi.mock('../../../domain/data-api/pivotResultCache', () => ({
  readPivotResultCache: async () => null,
  writePivotResultCache: async () => undefined,
}));

import { executePivot } from '../pivotExecute';

const mongoSource = {
  id: 'ds_mongo', name: 'mongo', type: 'MongoDB Analytics', host: 'mongo.example', port: 27017, database: 'shop',
  options: { collection: 'orders', fields: [{ path: 'region', type: 'string' }] },
} as never;

const spec = {
  rows: [{ field: 'region' }],
  measures: [{ field: 'region', aggregation: 'count' }],
  source: { kind: 'mongo-aggregation', collection: 'users' },
};

describe('pivot on Mongo, Elastic and OLAP (#327 Q7)', () => {
  it('reads the collection of the data source, not the one the caller names', async () => {
    await executePivot({ spec, dataSource: mongoSource, policyContextKey: 'u7' });
    expect(collection).toHaveBeenCalledWith('orders');
  });

  it('refuses when a row filter cannot be applied', async () => {
    collection.mockClear();
    await expect(executePivot({ spec, dataSource: mongoSource, policyContextKey: 'u7', hasRowFilter: true }))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(collection).not.toHaveBeenCalled();
  });

  it('does not let the caller turn a SQL source into another engine', async () => {
    await expect(executePivot({
      spec, dataSource: { ...(mongoSource as object), type: 'SQL Server' } as never, policyContextKey: 'u7',
    })).rejects.toThrow('SQL pivot requires a published Edge model.');
  });

  it('keeps a filter value inside its MDX brackets', () => {
    const { statement } = compilePivotSpecToOlapStatement({
      rows: [], columns: [], measures: [{ field: 'Sales', aggregation: 'sum' }],
      filters: { Region: { eq: 'x], [Measures].[Secret' } },
    }, {
      catalog: 'c', cube: 'Shop', language: 'MDX',
      dimensions: [{ name: 'Geo', uniqueName: '[Geo]', hierarchies: [{ name: 'Region', uniqueName: '[Geo].[Region]', levels: [] }] }],
      measures: [{ name: 'Sales', uniqueName: '[Measures].[Sales]' }],
    });
    expect(statement).toContain('WHERE ([Geo].[Region].[x]], [Measures]].[Secret])');
  });
});
