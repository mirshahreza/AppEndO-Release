import { describe, expect, it, vi } from 'vitest';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';
import { createOperationExecutor, type OperationExecutorDeps } from '../operationExecutor';
import type { OperationSourceIndex } from '../operationSources';
import { executeOfferForm, OFFER_FORM_TOOL_NAME, createApiCatalogTools } from '../../ai/mcp/builtin/apiCatalogTools';
import type { ToolExecutionContext } from '../../../../core/ai/agent/types';
import type { AgentStreamEvent } from '../../../../shared/api/contracts/ai/agentTypes';

/** #31 (decision 18) — offer_form: an operation with a form is offered to open pre-filled. */

const createCustomer: OperationDefinition = {
  id: 'data.customers.create',
  catalogId: 'core',
  routes: [{ method: 'POST', path: '/api/customers' }],
  summary: 'Creates a customer.',
  purpose: 'Add a customer.',
  titleKey: 'apiCatalog.ops.data.customers.create.title',
  examplesKey: 'apiCatalog.ops.data.customers.create.examples',
  input: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Customer name.' },
      city: { type: 'string', description: 'City.' },
      apiToken: { type: 'string', description: 'A secret-looking field.' },
      pin: { type: 'string', description: 'Declared secret.' },
    },
    required: ['name'],
    additionalProperties: false,
  },
  risk: 'write',
  secretFields: ['pin'],
};

const deleteCustomer: OperationDefinition = {
  ...createCustomer,
  id: 'data.customers.delete',
  routes: [{ method: 'DELETE', path: '/api/customers/:id' }],
  input: { type: 'object', properties: { id: { type: 'integer', description: 'Customer id.' } }, required: ['id'], additionalProperties: false },
};

const formSource = { kind: 'form' as const, portal: 'shop', pageKey: 'customers', path: '/shop/customers', formLabel: 'Add customer' };

const sources: OperationSourceIndex = {
  sourceOf: (operation) => {
    if (operation.routes.some((route) => route.method === 'POST' && route.path === '/api/customers')) return formSource;
    if (operation.routes.some((route) => route.method === 'DELETE')) return { kind: 'page', portal: 'shop', pageKey: 'customers', path: '/shop/customers' };
    return undefined;
  },
};

const setup = (overrides: Partial<OperationExecutorDeps> = {}) => {
  const registry = new OperationRegistry();
  registry.register([createCustomer, deleteCustomer]);
  const deps: OperationExecutorDeps = {
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core']) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => null,
    dispatch: vi.fn(),
    writeCallLog: vi.fn(async () => undefined),
    loadSources: async () => sources,
    ...overrides,
  };
  return { deps, executor: createOperationExecutor(deps) };
};

const context = (emit: (event: AgentStreamEvent) => void): ToolExecutionContext => ({
  mode: 'agent',
  allowedGroups: ['openapi'],
  docAccessPrincipal: { isAdmin: true, roles: ['ADMIN'], isAuthenticated: true },
  actorUserId: 1,
  emit,
});

describe('offer_form', () => {
  it('emits a form offer with the input values only, secrets and unknown keys removed, and runs nothing', async () => {
    const { deps, executor } = setup();
    const emit = vi.fn();
    const result = await executeOfferForm(
      { operationId: 'data.customers.create', arguments: { name: 'Sara', city: 'Tabriz', apiToken: 't0k', pin: '1234', extra: 'x' } },
      context(emit),
      executor,
    );
    expect(result).toMatchObject({ ok: true, data: { offered: true } });
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      type: 'form_offer',
      operationId: 'data.customers.create',
      titleKey: createCustomer.titleKey,
      source: formSource,
      endpoint: { method: 'POST', path: '/api/customers' },
      values: { name: 'Sara', city: 'Tabriz' },
    });
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(deps.writeCallLog).not.toHaveBeenCalled();
  });

  it('refuses an operation the caller cannot see, and emits nothing', async () => {
    const { executor } = setup({ canAccessRoute: async () => false });
    const emit = vi.fn();
    const result = await executeOfferForm({ operationId: 'data.customers.create', arguments: { name: 'Sara' } }, context(emit), executor);
    expect(result).toMatchObject({ ok: false, error: 'refused' });
    expect(result.summary).toContain('Continue in chat');
    expect(emit).not.toHaveBeenCalled();
  });

  it('refuses an operation without a form source (a page source or none)', async () => {
    const { executor } = setup();
    const emit = vi.fn();
    expect(await executeOfferForm({ operationId: 'data.customers.delete', arguments: { id: 3 } }, context(emit), executor))
      .toMatchObject({ ok: false, error: 'no_form' });
    const noSources = setup({ loadSources: undefined });
    expect(await executeOfferForm({ operationId: 'data.customers.create' }, context(emit), noSources.executor))
      .toMatchObject({ ok: false, error: 'no_form' });
    expect(await executeOfferForm({ operationId: 'core.nothing' }, context(emit), executor))
      .toMatchObject({ ok: false, error: 'unknown_operation' });
    expect(await executeOfferForm({ operationId: '' }, context(emit), executor)).toMatchObject({ ok: false, error: 'missing_operation_id' });
    expect(emit).not.toHaveBeenCalled();
  });

  it('is a tool with no approval, and the tool descriptions tell the model to offer the form first', () => {
    const tools = createApiCatalogTools();
    const offer = tools.find((tool) => tool.name === OFFER_FORM_TOOL_NAME);
    expect(offer).toBeDefined();
    expect(offer!.approval).toBeUndefined();
    expect(offer!.description).toContain('before run_operation');
    expect(tools.find((tool) => tool.name === 'run_operation')!.description).toContain('offer_form');
    expect(tools.find((tool) => tool.name === 'find_operations')!.description).toContain('offer_form');
  });
});
