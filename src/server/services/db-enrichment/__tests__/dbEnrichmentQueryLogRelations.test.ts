import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS, type DbEnrichmentSettings } from '../../../../shared/api/contracts/db-enrichment';
import type { EdgeDbQueryFn } from '../../server-function.service';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import * as queryPatternRepository from '../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import type { QueryPattern } from '../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository';
import type { HarvestedObject } from '../dbEnrichmentHarvest';
import { decideRelation, findQueryLogCandidates, mergeCandidates, findNameCandidates, relateDataSource } from '../dbEnrichmentRelations';
import { DbEnrichmentProbeRunner } from '../dbEnrichmentProbe';

vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listItemsForDataSource: vi.fn().mockResolvedValue([]),
  syncInferredRelations: vi.fn().mockResolvedValue({ created: 0, updated: 0, removed: 0 }),
  relationItemName: (edge: { fromColumn: string; toTable: string; toColumn: string }) => `${edge.fromColumn}->${edge.toTable}.${edge.toColumn}`,
}));
vi.mock('../../../domain/db-enrichment/dbEnrichmentQueryPatternRepository', () => ({
  listQueryPatterns: vi.fn().mockResolvedValue([]),
}));

const field = (name: string, dataType: string, isPrimaryKey = false) => ({ name, dataType, isPrimaryKey, nullable: !isPrimaryKey, suggestedFieldType: 'string' as const });

const table = (objectName: string, columns: ReturnType<typeof field>[], overrides: Partial<HarvestedObject> = {}): HarvestedObject => ({
  objectType: 'TABLE', objectName, columns, parameters: [], relations: [], definition: null, parentObject: null, rowCount: null,
  comment: null, columnComments: new Map(), dependsOn: [], usedBy: [], incomingReferences: 0, queryExecutions: 0, importance: 0.5,
  outOfScope: false, definitionHash: 'h', changed: true, missingProfile: false, ...overrides,
});

// `owner_ref` matches no table by name: only the query log can find it.
const accounts = table('accounts', [field('id', 'int', true), field('name', 'nvarchar')]);
const tickets = table('tickets', [field('id', 'int', true), field('owner_ref', 'int'), field('title', 'nvarchar')]);
const archive = table('tmp_tickets', [field('id', 'int', true), field('owner_ref', 'int')], { outOfScope: true });

const pattern = (queryText: string, executions: number, joins: QueryPattern['joins']): QueryPattern => ({
  queryHash: queryText, queryText, statementKind: 'SELECT', executions, avgDurationMs: null, lastExecutedAt: null,
  tables: [], joins, logSource: 'query_store',
});

const ownerJoin = { leftTable: 'tickets', leftColumn: 'owner_ref', rightTable: 'accounts', rightColumn: 'id' };
const patterns = [
  pattern('SELECT * FROM tickets t JOIN accounts a ON t.owner_ref = a.id WHERE a.id = ?', 2, [ownerJoin]),
  pattern('SELECT a.name FROM accounts a JOIN tickets t ON a.id = t.owner_ref', 5, [{ leftTable: 'accounts', leftColumn: 'id', rightTable: 'tickets', rightColumn: 'owner_ref' }]),
  pattern('SELECT * FROM tmp_tickets x JOIN accounts a ON x.owner_ref = a.id', 900, [{ leftTable: 'tmp_tickets', leftColumn: 'owner_ref', rightTable: 'accounts', rightColumn: 'id' }]),
];

const withLog: DbEnrichmentSettings = {
  ...DEFAULT_DB_ENRICHMENT_SETTINGS,
  queryLog: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.queryLog, enabled: true },
};

describe('#112 Phase 6b — relations from the query log', () => {
  it('points each join from the non-key side to the key, adds up runs over shapes, and skips out-of-scope tables', () => {
    const candidates = findQueryLogCandidates([accounts, tickets, archive], patterns, 3);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ fromTable: 'tickets', fromColumn: 'owner_ref', toTable: 'accounts', toColumn: 'id' });
    expect(candidates[0].queryLog).toEqual({ executions: 7, shapes: 2, example: patterns[1].queryText });
    expect([...candidates[0].methods]).toEqual(['query_log']);
  });

  it('drops a join that ran fewer times than the setting asks', () => {
    expect(findQueryLogCandidates([accounts, tickets], patterns, 8)).toEqual([]);
  });

  it('a join seen in the log stands without a probe, at its own confidence; a probe below the ratio still rejects it', () => {
    expect(decideRelation(new Set(['query_log']), null, withLog)).toEqual({ accepted: true, basis: 'query_log_join', inclusionRatio: null });
    expect(decideRelation(new Set(['query_log']), 0.2, withLog).accepted).toBe(false);
    const stronger = { ...withLog, confidenceByBasis: { ...withLog.confidenceByBasis, query_log_join: 0.95 } };
    expect(decideRelation(new Set(['query_log', 'definition']), 1, stronger).basis).toBe('query_log_join');
    expect(decideRelation(new Set(['query_log', 'definition']), null, withLog).basis).toBe('definition_join');
  });

  it('merges a log join with a name match of the same edge', () => {
    const customers = table('customers', [field('id', 'int', true)]);
    const orders = table('orders', [field('id', 'int', true), field('customer_id', 'int')]);
    const log = findQueryLogCandidates([customers, orders], [
      pattern('SELECT * FROM orders o JOIN customers c ON o.customer_id = c.id', 10, [{ leftTable: 'orders', leftColumn: 'customer_id', rightTable: 'customers', rightColumn: 'id' }]),
    ], 3);
    const [merged] = mergeCandidates([findNameCandidates([customers, orders]), log]);
    expect([...merged.methods].sort()).toEqual(['name', 'query_log']);
    expect(merged.queryLog?.executions).toBe(10);
  });

  it('reads the stored shapes only when the log is on, and writes the relation with the query as evidence', async () => {
    vi.mocked(queryPatternRepository.listQueryPatterns).mockResolvedValue(patterns);
    const sync = vi.mocked(itemRepository.syncInferredRelations);
    const probes = new DbEnrichmentProbeRunner(vi.fn() as unknown as EdgeDbQueryFn, { dataSourceId: 'ds' }, { ...withLog.probes, enabled: false });
    const run = (settings: DbEnrichmentSettings) => relateDataSource({
      dataSourceId: 'ds', sourceType: 'SQL Server', objects: [accounts, tickets, archive],
      mode: 'incremental', settings, runId: 1, probes, emit: async () => undefined,
    });

    sync.mockClear();
    expect((await run(DEFAULT_DB_ENRICHMENT_SETTINGS)).accepted).toBe(0);
    expect(queryPatternRepository.listQueryPatterns).not.toHaveBeenCalled();

    sync.mockClear();
    const result = await run(withLog);
    expect(result.accepted).toBe(1);
    expect(result.byTable.get('tickets')).toEqual([{ fromTable: 'tickets', fromColumn: 'owner_ref', toTable: 'accounts', toColumn: 'id' }]);
    const [written] = sync.mock.calls[0][0].relations;
    expect(written.item).toMatchObject({ confidence: 0.8, confidenceBasis: 'query_log_join', details: { methods: ['query_log'], source: 'inferred' } });
    expect(written.item.evidence[0]).toEqual({ basis: 'query_log_join', note: `7 run(s) in 2 query shape(s), e.g. ${patterns[1].queryText}` });

    sync.mockClear();
    const off = await run({ ...withLog, relations: { ...withLog.relations, inferFromQueryLog: false } });
    expect(off.accepted).toBe(0);
  });
});
