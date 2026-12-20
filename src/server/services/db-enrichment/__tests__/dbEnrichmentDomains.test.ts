import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  type DbEnrichmentKnowledge,
  type DbEnrichmentSettings,
  type DbEnrichmentTerm,
} from '../../../../shared/api/contracts/db-enrichment';
import * as itemRepository from '../../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { StoredDomain, TermWrite, DomainWrite } from '../../../domain/db-enrichment/dbEnrichmentDomainRepository';
import { emitOrganizeChange } from '../../../domain/db-enrichment/dbEnrichmentRecordEvents';
import {
  OTHER_DOMAIN_KEY,
  buildEdges,
  clusterObjects,
  membersHash,
  nameTokens,
  objectKey,
  organizeDataSource,
  singularToken,
  type DomainAnswer,
} from '../dbEnrichmentDomains';
import { editDomain, editTerm, moveObjectToDomain } from '../dbEnrichmentOrganizeEdit';

// An in-memory domain and term store with the repository's rules (person statuses are never overwritten by a run).
const store = vi.hoisted(() => ({
  domains: [] as Array<StoredDomain>,
  terms: [] as Array<DbEnrichmentTerm & { lastRunId?: number | null }>,
  nextId: 1,
}));

vi.mock('../../../domain/db-enrichment/dbEnrichmentDomainRepository', async () => {
  const { termKeyOf } = await import('../../../domain/db-enrichment/dbEnrichmentNames');
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
  return {
    termKeyOf,
    isPersonStatus: (status: string) => status !== 'inferred',
    listDomains: vi.fn(async () => clone(store.domains)),
    getDomain: vi.fn(async (_ds: string, id: number) => clone(store.domains.find((domain) => domain.id === id) ?? null)),
    upsertDomain: vi.fn(async (_ds: string, _run: number | null, write: DomainWrite) => {
      const existing = store.domains.find((domain) => domain.key === write.key);
      const { key, ...rest } = write;
      if (existing) Object.assign(existing, rest);
      else store.domains.push({ id: store.nextId++, dataSourceId: 'ds', key, updatedAt: null, ...rest });
    }),
    removeInferredDomainsExcept: vi.fn(async (_ds: string, keep: string[]) => {
      store.domains = store.domains.filter((domain) => domain.status !== 'inferred' || keep.includes(domain.key));
      return 0;
    }),
    updateDomain: vi.fn(async (_ds: string, id: number, patch: Partial<DomainWrite>) => {
      const domain = store.domains.find((candidate) => candidate.id === id);
      if (!domain) return null;
      Object.assign(domain, patch);
      return clone(domain);
    }),
    createDomain: vi.fn(async (_ds: string, write: DomainWrite) => {
      const { key, ...rest } = write;
      const domain = { id: store.nextId++, dataSourceId: 'ds', key, updatedAt: null, ...rest };
      store.domains.push(domain);
      return clone(domain);
    }),
    listTerms: vi.fn(async () => clone(store.terms)),
    getTerm: vi.fn(async (_ds: string, id: number) => clone(store.terms.find((term) => term.id === id) ?? null)),
    getTermByKey: vi.fn(async (_ds: string, term: string) => clone(store.terms.find((candidate) => termKeyOf(candidate.term) === termKeyOf(term)) ?? null)),
    upsertInferredTerm: vi.fn(async (_ds: string, runId: number | null, write: TermWrite) => {
      const existing = store.terms.find((term) => termKeyOf(term.term) === termKeyOf(write.term));
      if (existing && existing.status !== 'inferred') return false;
      if (existing) Object.assign(existing, write, { lastRunId: runId });
      else store.terms.push({ id: store.nextId++, dataSourceId: 'ds', updatedAt: null, lastRunId: runId, ...write });
      return true;
    }),
    removeTerms: vi.fn(async (_ds: string, ids: number[]) => {
      store.terms = store.terms.filter((term) => !ids.includes(term.id) || term.status !== 'inferred');
      return ids.length;
    }),
    saveTerm: vi.fn(async (_ds: string, id: number | null, write: TermWrite) => {
      if (id === null) {
        const term = { id: store.nextId++, dataSourceId: 'ds', updatedAt: null, ...write };
        store.terms.push(term);
        return clone(term);
      }
      const term = store.terms.find((candidate) => candidate.id === id);
      if (!term) return null;
      Object.assign(term, write);
      return clone(term);
    }),
  };
});
vi.mock('../../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listKnowledgeForDataSource: vi.fn(),
  getKnowledgeForObject: vi.fn(),
}));
vi.mock('../../../domain/db-enrichment/dbEnrichmentRecordEvents', () => ({
  DB_ENRICHMENT_DOMAIN_SUBJECT_KIND: 'base_db_enrichment_domains',
  DB_ENRICHMENT_TERM_SUBJECT_KIND: 'base_db_enrichment_terms',
  emitOrganizeChange: vi.fn(),
}));

const SETTINGS: DbEnrichmentSettings = DEFAULT_DB_ENRICHMENT_SETTINGS;
const DOMAIN_SETTINGS = SETTINGS.domains;
const IGNORED = new Set(DOMAIN_SETTINGS.ignoredNameTokens);

const knowledge = (patch: Partial<DbEnrichmentKnowledge> & Pick<DbEnrichmentKnowledge, 'objectName'>): DbEnrichmentKnowledge => ({
  dataSourceId: 'ds', objectType: 'TABLE', tablePurpose: null, tableConfidence: null, objectConfidenceBasis: null, objectEvidence: [],
  status: 'inferred', importance: 0.5, rowCount: null, definition: null, parentObject: null, existingComment: null,
  dependsOn: [], usedBy: [], columns: [], parameters: [], relations: [], definitionInsight: null, definitionHash: null,
  ...patch,
} as DbEnrichmentKnowledge);

const relation = (toTable: string, confidence = 1) => ({ fromColumn: `${toTable}_id`, toTable, toColumn: 'id', intent: '', confidence });
const column = (columnName: string) => ({ columnName, meaning: '', confidence: 0.5, confidenceBasis: 'value_sampled' as const });

// A shop: a house prefix (app_) on every table, three name groups, two objects that only their links place, one alone.
const SHOP: DbEnrichmentKnowledge[] = [
  knowledge({ objectName: 'app_orders', importance: 0.9, tablePurpose: 'Customer orders.', columns: [column('id'), column('total_amt')] }),
  knowledge({ objectName: 'app_order_items', relations: [relation('app_orders')] }),
  knowledge({ objectName: 'app_order_statuses' }),
  knowledge({ objectName: 'app_customers', importance: 0.8 }),
  knowledge({ objectName: 'app_customer_addresses', relations: [relation('app_customers')] }),
  knowledge({ objectName: 'app_customer_notes', relations: [relation('app_customers')] }),
  knowledge({ objectName: 'app_products' }),
  knowledge({ objectName: 'app_product_prices', relations: [relation('app_products')] }),
  knowledge({ objectName: 'app_product_images', relations: [relation('app_products')] }),
  knowledge({ objectName: 'app_shipments', relations: [relation('app_orders', 0.9)] }),
  knowledge({ objectName: 'vw_sales', objectType: 'VIEW', dependsOn: [{ objectType: 'TABLE', objectName: 'app_orders' }, { objectType: 'TABLE', objectName: 'app_order_items' }] }),
  knowledge({ objectName: 'usp_get_orders', objectType: 'PROCEDURE', definitionInsight: { reads: ['app_orders'], writes: [], rules: [], filters: [], grounded: true, ungroundedNames: [] } }),
  knowledge({ objectName: 'app_settings' }),
];

const cluster = (objects = SHOP, extra: Partial<Parameters<typeof clusterObjects>[0]> = {}) => clusterObjects({
  objects: objects.map((object) => ({ objectType: object.objectType, objectName: object.objectName, importance: object.importance })),
  edges: buildEdges(objects, DOMAIN_SETTINGS),
  settings: DOMAIN_SETTINGS,
  pinned: new Map(),
  dismissedKeys: new Set(),
  ...extra,
});
const membersOf = (clusters: ReturnType<typeof cluster>, key: string) => clusters.find((entry) => entry.key === key)?.members.map((member) => member.objectName) ?? [];

beforeEach(() => {
  store.domains = [];
  store.terms = [];
  store.nextId = 1;
  vi.mocked(emitOrganizeChange).mockClear();
  vi.mocked(itemRepository.listKnowledgeForDataSource).mockResolvedValue(SHOP);
});

describe('#112 Phase 4 — reading a domain from a name', () => {
  it('splits words, skips kind tokens and makes plurals singular', () => {
    expect(nameTokens('dbo.tblCustomerOrders', IGNORED)).toEqual(['customer', 'order']);
    expect(nameTokens('usp_get_order_statuses', IGNORED)).toEqual(['order', 'status']);
    expect(nameTokens('[sales].[vw_Categories2]', IGNORED)).toEqual(['category']);
    expect(singularToken('boxes')).toBe('box');
    expect(singularToken('address')).toBe('address');
    expect(singularToken('status')).toBe('status');
  });
});

describe('#112 Phase 4 — grouping objects into domains', () => {
  it('groups by name past a house prefix, places the rest by their links, and leaves the unlinked in "other"', () => {
    const clusters = cluster();
    expect(membersOf(clusters, 'order')).toEqual(expect.arrayContaining(['app_orders', 'app_order_items', 'app_order_statuses', 'app_shipments', 'vw_sales', 'usp_get_orders']));
    expect(membersOf(clusters, 'customer')).toHaveLength(3);
    expect(membersOf(clusters, 'product')).toHaveLength(3);
    expect(membersOf(clusters, OTHER_DOMAIN_KEY)).toEqual(['app_settings']);
    expect(clusters.at(-1)!.key).toBe(OTHER_DOMAIN_KEY);
    const order = clusters.find((entry) => entry.key === 'order')!;
    expect(order.members[0].objectName).toBe('app_orders');
    expect(order.members.find((member) => member.objectName === 'app_shipments')!.source).toBe('graph');
    expect(order.cohesion).toBeGreaterThan(0.9);
  });

  it('keeps a pinned placement and drops a removed domain as a name group', () => {
    const clusters = cluster(SHOP, {
      pinned: new Map([[objectKey('TABLE', 'app_settings'), { key: 'customer', source: 'human' }]]),
      dismissedKeys: new Set(['product']),
    });
    expect(membersOf(clusters, 'customer')).toContain('app_settings');
    expect(clusters.find((entry) => entry.key === 'product')).toBeUndefined();
    expect(membersOf(clusters, OTHER_DOMAIN_KEY)).toEqual(expect.arrayContaining(['app_products', 'app_product_prices', 'app_product_images']));
  });

  it('splits a domain larger than the limit by the next name word', () => {
    const many = [
      ...['line', 'note', 'tax'].flatMap((part) => [1, 2, 3].map((n) => knowledge({ objectName: `order_${part}_${n}` }))),
      ...[1, 2, 3].map((n) => knowledge({ objectName: `customer_${n}` })),
    ];
    const clusters = cluster(many, { settings: { ...DOMAIN_SETTINGS, maxDomainSize: 5, housePrefixShare: 0.9 } });
    expect(clusters.map((entry) => entry.key).sort()).toEqual(['customer', 'order_line', 'order_note', 'order_tax']);
  });
});

const answer = (patch: Partial<DomainAnswer> = {}): DomainAnswer => ({ name: 'Named', description: 'Described.', misfits: [], terms: [], ...patch });
const ROUTE = { task: 'db-enrichment-labels', modelId: 'gpt-4o-mini', routedToLocal: false } as never;
const organize = (ask: (system: string, user: string) => Promise<DomainAnswer | null>, patch: Partial<Parameters<typeof organizeDataSource>[0]> = {}) => organizeDataSource({
  dataSourceId: 'ds', runId: 5, settings: SETTINGS, ladder: [ROUTE], forceModel: false, emit: vi.fn(), ask, ...patch,
});

describe('#112 Phase 4 — naming domains and gathering the glossary', () => {
  it('names each domain, moves a misfit, and merges terms with real refs only', async () => {
    const ask = vi.fn(async (_system: string, user: string) => {
      if (user.startsWith('Domain key: order')) {
        return answer({
          name: 'Sales',
          misfits: [{ objectName: 'app_shipments', domainKey: 'customer' }],
          terms: [
            { term: 'Order', definition: 'A purchase.', synonyms: ['ord', 'order'], objects: [{ objectName: 'app_orders', columnName: 'TOTAL_AMT' }, { objectName: 'ghost_table' }] },
          ],
        });
      }
      if (user.startsWith('Domain key: customer')) {
        return answer({ name: 'Customers', terms: [{ term: 'Orders ', definition: 'Other text.', synonyms: ['purchase'], objects: [{ objectName: 'app_customers' }] }] });
      }
      return answer();
    });
    const result = await organize(ask);

    expect(ask).toHaveBeenCalledTimes(3);
    expect(ask.mock.calls[0][0]).toContain('Write in English');
    expect(ask.mock.calls[0][1]).toContain('- TABLE app_orders: Customer orders. | columns: id, total_amt');
    const order = store.domains.find((domain) => domain.key === 'order')!;
    expect(order).toMatchObject({ name: 'Sales', description: 'Described.', status: 'inferred', confidence: DOMAIN_SETTINGS.inferredConfidence });
    expect(store.domains.find((domain) => domain.key === 'customer')!.members).toContainEqual({ objectType: 'TABLE', objectName: 'app_shipments', source: 'model' });
    expect(store.domains.find((domain) => domain.key === OTHER_DOMAIN_KEY)!.name).toBe('Other');
    expect(store.terms).toHaveLength(1);
    expect(store.terms[0]).toMatchObject({
      term: 'Order',
      definition: 'A purchase.',
      synonyms: ['ord', 'purchase'],
      domainKeys: ['order', 'customer'],
      refs: [{ objectType: 'TABLE', objectName: 'app_orders', columnName: 'total_amt' }, { objectType: 'TABLE', objectName: 'app_customers' }],
    });
    expect(result).toMatchObject({ named: 3, moved: 1, terms: 1, failed: 0 });
  });

  it('asks again only about domains whose objects changed, keeps a person\'s name, and keeps the model\'s moves', async () => {
    await organize(async (_system, user) => answer({
      name: user.startsWith('Domain key: order') ? 'Sales' : 'Named',
      misfits: user.startsWith('Domain key: order') ? [{ objectName: 'app_shipments', domainKey: 'customer' }] : [],
    }));
    const customer = store.domains.find((domain) => domain.key === 'customer')!;
    Object.assign(customer, { name: 'Clients', status: 'human' });

    const ask = vi.fn(async () => answer({ name: 'Renamed' }));
    await organize(ask);
    expect(ask).not.toHaveBeenCalled();
    expect(store.domains.find((domain) => domain.key === 'customer')!.members.map((member) => member.objectName)).toContain('app_shipments');

    await organize(ask, { forceModel: true });
    expect(ask).toHaveBeenCalledTimes(3);
    expect(store.domains.find((domain) => domain.key === 'customer')!.name).toBe('Clients');
    expect(store.domains.find((domain) => domain.key === 'order')!.name).toBe('Renamed');
  });

  it('drops an engine term only once its domain was asked again, and never a person\'s', async () => {
    store.terms.push(
      { id: 90, dataSourceId: 'ds', term: 'Stale', definition: 'Old.', synonyms: [], domainKeys: ['order'], refs: [], confidence: 0.6, status: 'inferred', updatedAt: null },
      { id: 91, dataSourceId: 'ds', term: 'Kept', definition: 'Unasked domain.', synonyms: [], domainKeys: ['customer'], refs: [], confidence: 0.6, status: 'inferred', updatedAt: null },
      { id: 92, dataSourceId: 'ds', term: 'Mine', definition: 'Written by a person.', synonyms: [], domainKeys: ['order'], refs: [], confidence: 1, status: 'human', updatedAt: null },
    );
    const sameCustomer = store.nextId;
    await organize(async () => answer());
    store.terms.push({ id: 91, dataSourceId: 'ds', term: 'Kept', definition: 'Unasked domain.', synonyms: [], domainKeys: ['customer'], refs: [], confidence: 0.6, status: 'inferred', updatedAt: null });
    // Only the order domain changes: the customer domain is not asked, so its term stays.
    vi.mocked(itemRepository.listKnowledgeForDataSource).mockResolvedValue([...SHOP, knowledge({ objectName: 'app_order_notes' })]);
    const ask = vi.fn(async () => answer());
    await organize(ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(store.terms.map((term) => term.term).sort()).toEqual(['Kept', 'Mine']);
    expect(sameCustomer).toBeGreaterThan(0);
  });

  it('names domains after their keys and gathers no glossary without a model', async () => {
    const result = await organize(vi.fn(), { ladder: [] });
    expect(store.domains.find((domain) => domain.key === 'order')).toMatchObject({ name: 'Order', description: null, confidence: DOMAIN_SETTINGS.inferredConfidence / 2 });
    expect(result).toMatchObject({ named: 0, terms: 0 });
  });

  it('hashes members regardless of order', () => {
    const a = { objectType: 'TABLE' as const, objectName: 'x', source: 'prefix' as const };
    const b = { objectType: 'VIEW' as const, objectName: 'y', source: 'graph' as const };
    expect(membersHash([a, b])).toBe(membersHash([b, a]));
  });
});

describe('#112 Phase 4 — a person\'s changes to domains and the glossary', () => {
  beforeEach(async () => {
    await organize(async () => answer({ name: 'Sales' }));
    vi.mocked(emitOrganizeChange).mockClear();
  });

  it('renames a domain: it becomes the person\'s and the change is a record event', async () => {
    const order = store.domains.find((domain) => domain.key === 'order')!;
    const saved = await editDomain({ dataSourceId: 'ds', id: order.id, name: 'Orders and delivery' }, 7);
    expect(saved).toMatchObject({ name: 'Orders and delivery', status: 'human' });
    expect(saved).not.toHaveProperty('membersHash');
    expect(vi.mocked(emitOrganizeChange).mock.calls.map(([call]) => call.field)).toEqual(['name', 'status']);
    await expect(editDomain({ dataSourceId: 'ds', id: 999, status: 'verified' }, 7)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('moves an object to another domain, or to a new one, and the move stays', async () => {
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue(SHOP.find((object) => object.objectName === 'app_settings')!);
    const moved = await moveObjectToDomain({ dataSourceId: 'ds', objectType: 'TABLE', objectName: 'app_settings', domainKey: 'admin_tools' }, 7);
    expect(moved).toMatchObject({ key: 'admin_tools', name: 'Admin tools', status: 'human', members: [{ objectName: 'app_settings', source: 'human' }] });
    expect(store.domains.find((domain) => domain.key === OTHER_DOMAIN_KEY)!.members).toHaveLength(0);

    await organize(async () => answer());
    expect(store.domains.find((domain) => domain.key === 'admin_tools')!.members.map((member) => member.objectName)).toEqual(['app_settings']);
  });

  it('adds, rewrites and removes glossary terms', async () => {
    const added = await editTerm({ dataSourceId: 'ds', term: 'SKU', definition: 'Stock keeping unit.', synonyms: ['item code'] }, 7);
    expect(added).toMatchObject({ term: 'SKU', status: 'human', confidence: 1 });
    await expect(editTerm({ dataSourceId: 'ds', id: added.id, term: 'x' }, 7)).resolves.toMatchObject({ term: 'x' });
    const removed = await editTerm({ dataSourceId: 'ds', id: added.id, status: 'dismissed' }, 7);
    expect(removed.status).toBe('dismissed');
    await expect(editTerm({ dataSourceId: 'ds', term: 'Only a word' }, 7)).rejects.toMatchObject({ statusCode: 400 });
  });
});
