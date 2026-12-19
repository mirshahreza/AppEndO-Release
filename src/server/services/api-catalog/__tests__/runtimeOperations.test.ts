import { describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import type { ExperienceManifest } from '../../../../shared/api/contracts/platform/experienceManifest';
import type { DesignerDocument } from '../../../../domain/component-designer/types';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';
import {
  createRuntimeOperationsRefresher,
  deriveRuntimeOperations,
  runtimeOperationId,
  type RuntimeFunctionRow,
  type RuntimeOperationLookups,
} from '../runtimeOperations';
import { markRuntimeOperationsDirty } from '../runtimeOperationsFreshness';
import { buildOperationSourceIndex, createOperationSourceLoader } from '../operationSources';
import { parseCrudSetEndpoint } from '../../../../shared/api/contracts/api-catalog/routeShape';
import { createOperationExecutor } from '../operationExecutor';
import { searchOperations } from '../operationSearch';
import { operationExamples, operationTitle } from '../operationText';
import type { ChatDescription } from '../../../../shared/api/contracts/api-catalog/chatDescription';

/**
 * #31 Phase 2 (decisions 13, 18) — runtime APIs with a chat description become operations; operations
 * record their page or form.
 */

const chat = (patch: Partial<ChatDescription> = {}): ChatDescription => ({
  summary: 'Works with customer accounts.',
  purpose: 'Use it for customer accounts of the shop.',
  title: { en: 'Customers', fa: 'مشتری‌ها', ar: 'العملاء' },
  examples: { en: ['customers'], fa: ['مشتری‌ها را نشان بده', 'مشتری جدید بساز'], ar: ['أظهر العملاء'] },
  ...patch,
});

const model = {
  id: 'model-customers',
  objectName: 'Customers',
  primaryKey: 'Id',
  columns: [
    { name: 'Id', field: 'Id', dataType: 'int', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: true, isForeignKey: false },
    { name: 'Title', field: 'Title', dataType: 'nvarchar', sequelizeType: 'STRING', allowNull: false, isPrimaryKey: false, isForeignKey: false },
    { name: 'IsActive', field: 'IsActive', dataType: 'bit', sequelizeType: 'BOOLEAN', allowNull: true, isPrimaryKey: false, isForeignKey: false },
    { name: 'Credit', field: 'Credit', dataType: 'decimal', sequelizeType: 'DECIMAL', allowNull: true, isPrimaryKey: false, isForeignKey: false },
  ],
} as unknown as EdgeModelDefinition;

const lookups: RuntimeOperationLookups = {
  definitionById: (id) => (id === 'def-1' ? { key: 'customers', label: 'Customers' } : null),
  modelById: (id) => (id === 'model-customers' ? model : null),
};

const dataApiRow = (
  kind: string,
  method: string,
  path: string,
  extra: Record<string, unknown> = {},
): RuntimeFunctionRow => ({
  id: `data-api-customers/${kind}`,
  name: kind,
  folder: 'data-api-customers',
  method,
  path,
  engine_type: 'DATA_API',
  metadata_json: JSON.stringify({
    origin: 'data-api',
    edgeApiDefinitionId: 'def-1',
    edgeApiOperationId: `op_${kind}_ab12`,
    edgeModelId: 'model-customers',
    operation: { kind, method, pathPattern: path, query: { allowFilter: true, allowSort: true, maxPageSize: 100, defaultPageSize: 20 }, chatDescription: chat(), ...extra },
    model: { objectName: 'Customers', columns: [] },
    derived: { docHints: { validationFields: ['Title', 'IsActive', 'Credit'], outputFields: ['Id', 'Title'] } },
  }),
});

const functionRow = (overrides: Partial<RuntimeFunctionRow> & { metadata?: Record<string, unknown> | null }): RuntimeFunctionRow => ({
  id: 'reports/monthly',
  name: 'monthly',
  folder: 'reports',
  method: 'GET',
  path: '/api/reports/:year/monthly',
  engine_type: 'SANDBOX_JS',
  metadata_json: overrides.metadata === undefined ? null : (overrides.metadata ? JSON.stringify(overrides.metadata) : null),
  ...overrides,
});

const byId = (operations: OperationDefinition[], id: string) => operations.find((operation) => operation.id === id);

describe('runtime operations from Data API endpoints', () => {
  const operations = deriveRuntimeOperations([
    dataApiRow('list', 'GET', '/api/customers'),
    dataApiRow('create', 'POST', '/api/customers'),
    dataApiRow('patch', 'PATCH', '/api/customers/:Id'),
    dataApiRow('delete', 'DELETE', '/api/customers/:id'),
    dataApiRow('routine', 'POST', '/api/customers/run'),
  ], lookups);

  it('makes one operation per endpoint with a sanitized id, and leaves routines out', () => {
    expect(operations.map((operation) => operation.id)).toEqual([
      'data.customers.op_create_ab12',
      'data.customers.op_delete_ab12',
      'data.customers.op_list_ab12',
      'data.customers.op_patch_ab12',
    ]);
    expect(operations.every((operation) => operation.catalogId === 'runtime')).toBe(true);
    expect(runtimeOperationId('fn', 'a b/c.d', 'x$y')).toBe('fn.a_b.c.d.x_y');
  });

  it('describes list query params, output and read risk', () => {
    const list = byId(operations, 'data.customers.op_list_ab12')!;
    expect(list.summary).toBe('Works with customer accounts.');
    expect(Object.keys(list.input.properties)).toEqual(['page', 'pageSize', 'search', 'sort', 'includeCount']);
    expect(list.input.properties.pageSize).toMatchObject({ type: 'integer', maximum: 100 });
    expect(list.output?.fields.map((field) => field.name)).toEqual(['Id', 'Title']);
    expect(list).toMatchObject({ risk: 'read', tags: ['idempotent'] });
  });

  it('describes write fields with column types and required columns', () => {
    const create = byId(operations, 'data.customers.op_create_ab12')!;
    expect(create.input.properties).toMatchObject({
      Title: { type: 'string', description: 'Value of the Title column.' },
      IsActive: { type: 'boolean' },
      Credit: { type: 'number' },
    });
    expect(create.input.required).toEqual(['Title']);
    expect(create.risk).toBe('write');
    expect(create.output).toBeUndefined();

    const patch = byId(operations, 'data.customers.op_patch_ab12')!;
    expect(patch.input.properties.Id).toMatchObject({ type: 'integer' });
    expect(patch.input.required).toEqual(['Id']);
  });

  it('marks deletes sensitive and destructive', () => {
    const remove = byId(operations, 'data.customers.op_delete_ab12')!;
    expect(remove).toMatchObject({ risk: 'sensitive', tags: ['destructive'] });
    expect(remove.input.properties.id).toMatchObject({ type: 'integer' });
  });

  it('takes summary, purpose, field texts and titles from the chat description; generated texts fill the rest', () => {
    const [create] = deriveRuntimeOperations([dataApiRow('create', 'POST', '/api/customers', {
      chatDescription: chat({ summary: 'Adds a customer.', fields: { Title: 'Customer display name.', Nope: 'x' } }),
    })], lookups);
    expect(create).toMatchObject({ summary: 'Adds a customer.', purpose: 'Use it for customer accounts of the shop.' });
    expect(create!.input.properties.Title!.description).toBe('Customer display name.');
    expect(create!.input.properties.Credit!.description).toBe('Value of the Credit column.');
    expect(create!.input.properties).not.toHaveProperty('Nope');
    expect(operationTitle(create!, 'ir')).toBe('مشتری‌ها');
    expect(operationTitle(create!, 'iq')).toBe('العملاء');
    expect(operationExamples(create!, 'ir')).toBe('مشتری‌ها را نشان بده\nمشتری جدید بساز');
    // Search matches the Persian examples of a runtime operation.
    expect(searchOperations('مشتری جدید', [create!]).map((operation) => operation.id)).toEqual(['data.customers.op_create_ab12']);
  });

  it('leaves out an endpoint without a chat description', () => {
    expect(deriveRuntimeOperations([dataApiRow('list', 'GET', '/api/customers', { chatDescription: undefined })], lookups)).toEqual([]);
  });

  it('skips an endpoint whose definition is gone', () => {
    expect(deriveRuntimeOperations([dataApiRow('list', 'GET', '/api/customers')], { ...lookups, definitionById: () => null })).toEqual([]);
  });
});

describe('runtime operations use the Edge model semantic layer (decision 16)', () => {
  const semanticModel = {
    ...model,
    semantic: {
      synonyms: { fa: ['خریدار'], ar: ['زبون'] },
      columns: {
        Credit: { description: 'How much the customer may owe.', synonyms: { fa: ['اعتبار'] } },
        Title: { description: 'Customer display name.', enumSamples: ['ACME = the default account'] },
      },
    },
  } as unknown as EdgeModelDefinition;
  const semanticLookups: RuntimeOperationLookups = { ...lookups, modelById: (id) => (id === 'model-customers' ? semanticModel : null) };

  it('describes a field the chat description leaves out by its column meaning, with its values', () => {
    const [create] = deriveRuntimeOperations([dataApiRow('create', 'POST', '/api/customers', {
      chatDescription: chat({ fields: { Title: 'Name from the chat description.' } }),
    })], semanticLookups);
    expect(create!.input.properties.Title!.description).toBe('Name from the chat description.');
    expect(create!.input.properties.Credit!.description).toBe('How much the customer may owe.');
    expect(create!.input.properties.IsActive!.description).toBe('Value of the IsActive column.');

    const [list] = deriveRuntimeOperations([dataApiRow('list', 'GET', '/api/customers')], semanticLookups);
    expect(list!.output?.fields).toEqual([
      { name: 'Id', description: 'Value of the Id column.' },
      { name: 'Title', description: 'Customer display name. Values: ACME = the default account.' },
    ]);
  });

  it('lets find_operations match the Persian and Arabic synonyms of the model and its columns', () => {
    const [list] = deriveRuntimeOperations([dataApiRow('list', 'GET', '/api/customers')], semanticLookups);
    expect(list!.searchTerms).toEqual(['خریدار', 'زبون', 'اعتبار']);
    expect(searchOperations('خریدارها', [list!]).map((operation) => operation.id)).toEqual(['data.customers.op_list_ab12']);
    expect(searchOperations('اعتبار مشتری', [list!])).toHaveLength(1);
    // Without the layer the synonym finds nothing.
    const [plain] = deriveRuntimeOperations([dataApiRow('list', 'GET', '/api/customers')], lookups);
    expect(plain!.searchTerms).toBeUndefined();
    expect(searchOperations('خریدار', [plain!])).toEqual([]);
  });
});

describe('runtime operations from Server Functions', () => {
  it('makes an operation only for a function with a chat description', () => {
    const described = functionRow({
      metadata: {
        chatDescription: chat({ summary: 'Returns the monthly report.', purpose: 'Use it for the finance summary.', outputFields: { total: 'Sum of the month in rials.' } }),
        derived: { docHints: { validationFields: [], queryFields: ['region', 'filter[x]'], paramFields: ['year'], outputFields: ['total'] } },
      },
    });
    // An OpenAPI summary alone no longer makes an operation.
    const undescribed = functionRow({ id: 'x/y', folder: 'x', name: 'y', path: '/api/x/y', metadata: { apiDoc: { summary: 'Does y.' } } });
    const operations = deriveRuntimeOperations([described, undescribed, functionRow({ id: 'a/b', folder: 'a', name: 'b', path: '/api/a/b' })], lookups);
    expect(operations).toHaveLength(1);
    const [operation] = operations;
    expect(operation).toMatchObject({
      id: 'fn.reports.monthly',
      summary: 'Returns the monthly report.',
      purpose: 'Use it for the finance summary.',
      risk: 'read',
      routes: [{ method: 'GET', path: '/api/reports/:year/monthly' }],
    });
    expect(operation!.input.properties).toEqual({
      year: { type: 'string', description: 'The year path parameter.' },
      region: { type: 'string', description: 'The region field.' },
    });
    expect(operation!.input.required).toEqual(['year']);
    expect(operation!.output?.fields).toEqual([{ name: 'total', description: 'Sum of the month in rials.' }]);
  });

  it('marks a non-GET function sensitive and takes its body fields', () => {
    const [operation] = deriveRuntimeOperations([functionRow({
      method: 'POST',
      path: '/api/reports/rebuild',
      metadata: { chatDescription: chat({ summary: 'Rebuilds reports.' }), derived: { docHints: { validationFields: ['month'], queryFields: [], paramFields: [], outputFields: ['x'] } } },
    })], lookups);
    expect(operation).toMatchObject({ summary: 'Rebuilds reports.', risk: 'sensitive' });
    expect(operation!.input.properties.month!.description).toBe('The month field.');
    expect(Object.keys(operation!.input.properties)).toEqual(['month']);
    expect(operation!.output).toBeUndefined();
  });
});

describe('runtime bucket in the registry', () => {
  const runtimeOp = (id: string, path: string, method: 'GET' | 'POST' = 'GET'): OperationDefinition => ({
    id,
    catalogId: 'runtime',
    routes: [{ method, path }],
    summary: 'Lists things.',
    purpose: 'Find things.',
    titleKey: `apiCatalog.ops.${id}.title`,
    examplesKey: `apiCatalog.ops.${id}.examples`,
    input: { type: 'object', properties: {}, additionalProperties: false },
    risk: 'read',
  });

  it('replaces the bucket, lists it with code operations, and rejects collisions and forbidden routes', () => {
    const registry = new OperationRegistry();
    registry.register([{ ...runtimeOp('core.things.list', '/api/things/:id'), catalogId: 'core' }]);
    const rejected = registry.replaceRuntimeOperations([
      runtimeOp('data.a.list', '/api/a'),
      runtimeOp('core.things.list', '/api/other'),
      runtimeOp('fn.things.get', '/api/things/{thingId}'),
      runtimeOp('fn.exec', '/api/core/server-functions/execute', 'POST'),
      { ...runtimeOp('fn.wrong', '/api/wrong'), catalogId: 'core' },
    ]);
    expect(rejected).toEqual([
      { id: 'core.things.list', reason: 'duplicate id' },
      { id: 'fn.things.get', reason: 'route already described' },
      { id: 'fn.exec', reason: 'forbidden surface' },
      { id: 'fn.wrong', reason: 'catalogId must be "runtime"' },
    ]);
    expect(registry.list().map((operation) => operation.id)).toEqual(['core.things.list', 'data.a.list']);
    expect(registry.get('data.a.list')?.catalogId).toBe('runtime');

    registry.replaceRuntimeOperations([runtimeOp('data.b.list', '/api/b')]);
    expect(registry.get('data.a.list')).toBeUndefined();
    expect(registry.list().map((operation) => operation.id)).toEqual(['core.things.list', 'data.b.list']);
  });

  it('never turns the raw server-function executor into an operation', () => {
    const operations = deriveRuntimeOperations([functionRow({
      method: 'POST',
      path: '/api/core/server-functions/execute',
      metadata: { chatDescription: chat({ summary: 'Runs any function.' }) },
    })], lookups);
    const registry = new OperationRegistry();
    expect(registry.replaceRuntimeOperations(operations)).toEqual([{ id: 'fn.reports.monthly', reason: 'forbidden surface' }]);
    expect(registry.list()).toEqual([]);
  });

  it('rebuilds lazily: only when dirty or when the function index changed', async () => {
    const registry = new OperationRegistry();
    let stamp = 's1';
    const listRows = vi.fn(async () => [dataApiRow('list', 'GET', '/api/customers')]);
    const refresh = createRuntimeOperationsRefresher({ registry, readStamp: () => stamp, listRows, lookups });
    markRuntimeOperationsDirty();
    await refresh();
    await refresh();
    expect(listRows).toHaveBeenCalledTimes(1);
    expect(registry.list().map((operation) => operation.id)).toEqual(['data.customers.op_list_ab12']);
    stamp = 's2';
    await refresh();
    expect(listRows).toHaveBeenCalledTimes(2);
    markRuntimeOperationsDirty();
    await refresh();
    expect(listRows).toHaveBeenCalledTimes(3);
  });
});

const crudSetDocument = (spec: Record<string, unknown>): DesignerDocument => ({
  schemaVersion: '1',
  id: 'doc',
  name: 'doc',
  rootNodeId: 'root',
  nodes: {
    root: { id: 'root', type: 'container', parentId: null, order: 0, props: {}, layout: {}, binding: {}, children: ['set'] },
    set: {
      id: 'set',
      type: 'component',
      parentId: 'root',
      order: 1,
      props: { _designerPaletteItemId: 'heroui.crud-set', spec: JSON.stringify(spec) },
      layout: {},
      binding: {},
      children: [],
    },
  },
  metadata: { createdAt: '', updatedAt: '' },
  diagnostics: [],
});

const customersSpec = {
  name: 'Customers',
  listApi: { endpointId: '/api/customers' },
  listBody: 'grid',
  columns: [],
  readOneApi: { endpointId: '/api/customers/:id' },
  createApis: [{ id: 'c1', label: 'Add customer', endpointId: 'POST /api/customers', acceptedFields: [] }],
  patches: [{ id: 'p1', label: 'Edit customer', endpointId: 'PUT /api/customers/{id}?x=1', kind: 'content', acceptedFields: [] }],
  deleteApi: { endpointId: '/api/customers/:id' },
};

const manifest = {
  id: 'admin',
  cultureId: 'us',
  portals: [
    {
      segment: 'shop',
      name: 'Shop',
      shellKey: 'shop',
      enabled: true,
      pages: [
        { path: 'customers', pageKey: 'customers', loaderRef: 'shop/customers@v2' },
        { path: 'b-other', pageKey: 'other', loaderRef: 'shop/other' },
        { path: 'about', pageKey: 'about' },
      ],
    },
  ],
} as unknown as ExperienceManifest;

describe('operation sources from published pages', () => {
  it('parses a method prefix, else uses the role method', () => {
    expect(parseCrudSetEndpoint('patch /api/x/:id?y=1', 'PUT')).toEqual({ method: 'PATCH', path: '/api/x/:id' });
    expect(parseCrudSetEndpoint('/api/x', 'GET')).toEqual({ method: 'GET', path: '/api/x' });
    expect(parseCrudSetEndpoint('fn-id', 'GET')).toBeNull();
  });

  it('maps form routes to the form and list/read/delete routes to the page; the first page wins', () => {
    const loadDocument = vi.fn((loaderRef: string) => {
      if (loaderRef === 'shop/customers@v2') return crudSetDocument(customersSpec);
      if (loaderRef === 'shop/other') return crudSetDocument({ ...customersSpec, listApi: { endpointId: '/api/customers' }, createApis: [], patches: [] });
      return null;
    });
    const index = buildOperationSourceIndex(manifest, loadDocument);
    const route = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string) => ({ routes: [{ method, path }] });
    const page = { kind: 'page', portal: 'shop', pageKey: 'other', path: '/shop/b-other' };
    // `/shop/b-other` sorts before `/shop/customers`, so it owns the shared list route.
    expect(index.sourceOf(route('GET', '/api/customers'))).toEqual(page);
    expect(index.sourceOf(route('POST', '/api/customers')))
      .toEqual({ kind: 'form', portal: 'shop', pageKey: 'customers', path: '/shop/customers', formLabel: 'Add customer' });
    expect(index.sourceOf(route('PUT', '/api/customers/:customerId')))
      .toEqual({ kind: 'form', portal: 'shop', pageKey: 'customers', path: '/shop/customers', formLabel: 'Edit customer' });
    expect(index.sourceOf(route('DELETE', '/api/customers/:id'))).toMatchObject({ kind: 'page' });
    expect(index.sourceOf(route('GET', '/api/nothing'))).toBeUndefined();
    expect(loadDocument).not.toHaveBeenCalledWith(undefined);
  });

  it('caches the index for a short time', async () => {
    let now = 0;
    const loadManifest = vi.fn(async () => manifest);
    const load = createOperationSourceLoader({ loadManifest, loadDocument: () => null, now: () => now });
    await load();
    now = 10_000;
    await load();
    expect(loadManifest).toHaveBeenCalledTimes(1);
    now = 45_000;
    await load();
    expect(loadManifest).toHaveBeenCalledTimes(2);
  });

  it('find_operations returns the source of a visible runtime operation', async () => {
    const registry = new OperationRegistry();
    registry.replaceRuntimeOperations(deriveRuntimeOperations([dataApiRow('create', 'POST', '/api/customers')], lookups));
    const executor = createOperationExecutor({
      registry,
      loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core', 'runtime']) }),
      loadOverrides: async () => new Map(),
      canAccessRoute: async () => true,
      resolveIdentity: () => null,
      dispatch: vi.fn(),
      writeCallLog: vi.fn(async () => undefined),
      loadSources: async () => buildOperationSourceIndex(manifest, (loaderRef) => (loaderRef === 'shop/customers@v2' ? crudSetDocument(customersSpec) : null)),
    });
    const found = await executor.findOperations('create customers record', { principal: { isAdmin: true, roles: ['ADMIN'] } });
    expect(found[0]).toMatchObject({
      id: 'data.customers.op_create_ab12',
      risk: 'write',
      source: { kind: 'form', portal: 'shop', pageKey: 'customers', path: '/shop/customers', formLabel: 'Add customer' },
    });

    const hidden = createOperationExecutor({
      registry,
      loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['runtime']) }),
      loadOverrides: async () => new Map(),
      canAccessRoute: async () => false,
      resolveIdentity: () => null,
      dispatch: vi.fn(),
      writeCallLog: vi.fn(async () => undefined),
    });
    expect(await hidden.findOperations('create customers record', { principal: { isAdmin: false, roles: [] } })).toEqual([]);
  });

  it('the approval card and the form offer carry a runtime operation its own titles', async () => {
    const registry = new OperationRegistry();
    registry.replaceRuntimeOperations(deriveRuntimeOperations([dataApiRow('create', 'POST', '/api/customers')], lookups));
    const executor = createOperationExecutor({
      registry,
      loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['runtime']) }),
      loadOverrides: async () => new Map(),
      canAccessRoute: async () => true,
      resolveIdentity: () => null,
      dispatch: vi.fn(),
      writeCallLog: vi.fn(async () => undefined),
      loadSources: async () => buildOperationSourceIndex(manifest, (loaderRef) => (loaderRef === 'shop/customers@v2' ? crudSetDocument(customersSpec) : null)),
    });
    const caller = { principal: { isAdmin: true, roles: ['ADMIN'] } };
    const ask = await executor.approvalAsk('data.customers.op_create_ab12', { Title: 'Ali' }, caller);
    expect(ask?.titleTexts).toEqual({ us: 'Customers', ir: 'مشتری‌ها', iq: 'العملاء' });
    const offer = await executor.offerForm('data.customers.op_create_ab12', { Title: 'Ali' }, caller);
    expect(offer).toMatchObject({ ok: true, offer: { titleTexts: { ir: 'مشتری‌ها' } } });
  });
});
