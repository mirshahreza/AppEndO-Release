import { describe, expect, it, vi } from 'vitest';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';
import { createOperationExecutor, type OperationExecutorDeps } from '../operationExecutor';
import type { OperationSourceIndex } from '../operationSources';
import { executeFindOperations, executeOfferForm, executeRunOperation } from '../../ai/mcp/builtin/apiCatalogTools';
import type { ToolExecutionContext } from '../../../../core/ai/agent/types';
import type { AssistantAudienceScope } from '../../../../shared/api/contracts/ai/assistantAudience';
import type { OperationSource } from '../../../../shared/api/contracts/api-catalog/types';

/**
 * #31 decision 26 — operations by audience: a product portal finds, offers and runs no Studio-only
 * core operation, and sees only sources in its own portal. Studio sees everything it may run.
 */

const op = (id: string, catalogId: string, method: 'GET' | 'POST', path: string): OperationDefinition => ({
  id,
  catalogId,
  routes: [{ method, path }],
  summary: `Order operation ${id}.`,
  purpose: 'Work with orders.',
  titleKey: `apiCatalog.ops.${id}.title`,
  examplesKey: `apiCatalog.ops.${id}.examples`,
  input: { type: 'object', properties: { name: { type: 'string', description: 'Order name.' } }, additionalProperties: false },
  risk: method === 'GET' ? 'read' : 'write',
});

const shopCreate = op('shop.orders.create', 'shop', 'POST', '/api/shop/orders');
const runtimeList = op('data.orders.list', 'runtime', 'GET', '/api/data/orders');
const studioList = op('runtime.orders.studioList', 'runtime', 'GET', '/api/data/orders-studio');
const coreUsers = op('core.users.create', 'core', 'POST', '/api/users');
const coreInbox = op('core.inbox.list', 'core', 'GET', '/api/inbox');

const shopForm: OperationSource = { kind: 'form', portal: 'shop', pageKey: 'orders', path: '/us/shop/orders', formLabel: 'New order' };
const studioForm: OperationSource = { kind: 'form', portal: 'studio', pageKey: 'orders', path: '/us/studio/orders', formLabel: 'New order' };

const sources: OperationSourceIndex = {
  sourceOf: (operation) => {
    const path = operation.routes[0]?.path;
    if (path === '/api/shop/orders') return shopForm;
    if (path === '/api/data/orders-studio' || path === '/api/users') return studioForm;
    return undefined;
  },
};

const setup = () => {
  const registry = new OperationRegistry();
  registry.register([shopCreate, runtimeList, studioList, coreUsers, coreInbox]);
  const deps: OperationExecutorDeps = {
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core', 'runtime', 'shop']) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => null,
    dispatch: vi.fn(),
    writeCallLog: vi.fn(async () => undefined),
    loadSources: async () => sources,
  };
  return { deps, executor: createOperationExecutor(deps) };
};

const context = (audience?: AssistantAudienceScope, emit = vi.fn()): ToolExecutionContext => ({
  mode: 'agent',
  allowedGroups: ['openapi'],
  docAccessPrincipal: { isAdmin: true, roles: ['ADMIN'], isAuthenticated: true },
  actorUserId: 1,
  emit,
  ...(audience ? { audience } : {}),
});

const PRODUCT: AssistantAudienceScope = { audience: 'product', portal: 'shop' };

const foundIds = async (audience?: AssistantAudienceScope) => {
  const { executor } = setup();
  const result = await executeFindOperations({ query: 'order operation' }, context(audience), executor);
  const items = (result.data as { items: Array<{ id: string; source?: OperationSource }> }).items;
  return items;
};

describe('find_operations by audience', () => {
  it('a product portal finds data, package and user-area core operations, not Studio-only core ones (even as admin)', async () => {
    const items = await foundIds(PRODUCT);
    const ids = items.map((item) => item.id).sort();
    expect(ids).toEqual(['core.inbox.list', 'data.orders.list', 'runtime.orders.studioList', 'shop.orders.create']);
  });

  it('a product portal keeps only sources in its own portal', async () => {
    const items = await foundIds(PRODUCT);
    expect(items.find((item) => item.id === 'shop.orders.create')?.source).toEqual(shopForm);
    expect(items.find((item) => item.id === 'runtime.orders.studioList')?.source).toBeUndefined();
  });

  it('Studio finds everything the user may run, with Studio sources', async () => {
    const items = await foundIds({ audience: 'studio' });
    expect(items.map((item) => item.id)).toContain('core.users.create');
    expect(items.find((item) => item.id === 'runtime.orders.studioList')?.source).toEqual(studioForm);
    expect((await foundIds()).length).toBe(items.length);
  });
});

describe('offer_form and run_operation by audience', () => {
  it('offers a form of the same product portal', async () => {
    const { executor } = setup();
    const emit = vi.fn();
    const result = await executeOfferForm({ operationId: 'shop.orders.create', arguments: { name: 'A' } }, context(PRODUCT, emit), executor);
    expect(result).toMatchObject({ ok: true });
    expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'form_offer', source: shopForm }));
  });

  it('offers no Studio form in a product portal (continue in chat)', async () => {
    const { executor } = setup();
    const emit = vi.fn();
    const result = await executeOfferForm({ operationId: 'runtime.orders.studioList', arguments: {} }, context(PRODUCT, emit), executor);
    expect(result).toMatchObject({ ok: false, error: 'no_form' });
    expect(emit).not.toHaveBeenCalled();
  });

  it('refuses a Studio-only core operation in a product portal for offer_form and run_operation, and dispatches nothing', async () => {
    const { deps, executor } = setup();
    const offered = await executeOfferForm({ operationId: 'core.users.create', arguments: { name: 'x' } }, context(PRODUCT), executor);
    expect(offered).toMatchObject({ ok: false, error: 'refused' });
    const ran = await executeRunOperation({ operationId: 'core.users.create', arguments: { name: 'x' } }, context(PRODUCT), executor);
    expect(ran).toMatchObject({ ok: false, error: 'refused' });
    expect(ran.summary).toContain('for Studio');
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(await executor.approvalAsk('core.users.create', { name: 'x' }, { principal: { isAdmin: true, roles: ['ADMIN'], isAuthenticated: true }, audience: PRODUCT })).toBeNull();
  });
});
