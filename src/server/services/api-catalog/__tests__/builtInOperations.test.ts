import { describe, expect, it, vi } from 'vitest';
import { USERS_OPERATIONS } from '../../../routes/users.routes.descriptions';
import { API_CATALOG_ADMIN_OPERATIONS } from '../../../routes/api-catalog.routes.descriptions';
import { OperationRegistry, runOperation, type DispatchRequest } from '../operationRegistry';
import { isForbiddenOperationPath } from '../forbiddenSurfaces';
import { createPhase1ToolRegistry } from '../../../../core/ai/tools/ToolRegistry';
import { registerBuiltinCapabilityPacks } from '../../ai/mcp/builtin';
import { executeFindOperations, executeRunOperation } from '../../ai/mcp/builtin/apiCatalogTools';
import type { OperationExecutor } from '../operationExecutor';
import usBundle from '../../../../core/system-extensions/culture-packs/us/bundle';

const ALL = [...USERS_OPERATIONS, ...API_CATALOG_ADMIN_OPERATIONS];

describe('Phase 1 operations', () => {
  it('register without clashes and meet the description contract', () => {
    const registry = new OperationRegistry();
    registry.register(ALL);
    for (const operation of ALL) {
      expect(operation.summary.length, operation.id).toBeGreaterThan(10);
      expect(operation.purpose.length, operation.id).toBeGreaterThan(10);
      for (const [name, property] of Object.entries(operation.input.properties)) {
        expect(property.description, `${operation.id}.${name}`).toBeTruthy();
      }
      expect(operation.routes.some((route) => isForbiddenOperationPath(route.path)), operation.id).toBe(false);
      expect(usBundle[operation.titleKey], operation.titleKey).toBeTruthy();
      expect(usBundle[operation.examplesKey], operation.examplesKey).toBeTruthy();
    }
    expect(USERS_OPERATIONS.filter((operation) => operation.id.startsWith('core.users.') && operation.risk !== 'read')
      .every((operation) => operation.risk === 'sensitive')).toBe(true);
  });

  it('creates a user with a throwaway password, then sends the reset email', async () => {
    const create = USERS_OPERATIONS.find((operation) => operation.id === 'core.users.create')!;
    const calls: DispatchRequest[] = [];
    const dispatch = vi.fn(async (request: DispatchRequest) => {
      calls.push(request);
      return request.path === '/api/users' ? { statusCode: 201, body: { success: true, id: 42 } } : { statusCode: 200, body: { success: true } };
    });
    const result = await runOperation(create, { username: 'sara', email: 's@x.io', personType: 'individual', roles: ['EDITOR'] }, { dispatch });
    expect(result).toEqual({ statusCode: 201, body: { success: true, id: 42, passwordEmail: 'queued' } });
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/users', body: { username: 'sara', personTypeCode: '100.2.1', roles: ['EDITOR'] } });
    expect(String((calls[0]!.body as Record<string, unknown>).password)).toHaveLength(36);
    expect(calls[1]).toEqual({ method: 'POST', path: '/api/users/42/reset-password' });
  });

  it('does not reset when create fails', async () => {
    const create = USERS_OPERATIONS.find((operation) => operation.id === 'core.users.create')!;
    const dispatch = vi.fn(async () => ({ statusCode: 400, body: { message: 'Invalid roles' } }));
    expect(await runOperation(create, { username: 'sara', email: 's@x.io', personType: 'company' }, { dispatch }))
      .toEqual({ statusCode: 400, body: { message: 'Invalid roles' } });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

describe('EndO catalog tools', () => {
  const executor = {
    findOperations: vi.fn(async () => [{ id: 'core.users.list', summary: 's', purpose: 'p', risk: 'read', input: { type: 'object', properties: {}, additionalProperties: false } }]),
    run: vi.fn(async () => ({ ok: true, operationId: 'core.users.list', statusCode: 200, data: { items: [] }, truncated: false })),
    visibleOperations: vi.fn(),
  } as unknown as OperationExecutor;

  it('find_operations passes the query and caller; Ask mode marks the caller read-only', async () => {
    const result = await executeFindOperations({ query: 'users' }, { mode: 'ask', allowedGroups: [], actorUserId: 3 }, executor);
    expect(result.ok).toBe(true);
    expect(executor.findOperations).toHaveBeenCalledWith('users', expect.objectContaining({ actorUserId: 3, readOnly: true }), undefined);
    expect((await executeFindOperations({}, undefined, executor)).ok).toBe(false);
  });

  it('run_operation requires an id and an object of arguments', async () => {
    expect((await executeRunOperation({}, undefined, executor)).error).toBe('missing_operation_id');
    expect((await executeRunOperation({ operationId: 'x', arguments: [] }, undefined, executor)).error).toBe('invalid_arguments');
    const ok = await executeRunOperation({ operationId: 'core.users.list', arguments: {} }, { mode: 'agent', allowedGroups: [] }, executor);
    expect(ok).toMatchObject({ ok: true, data: { statusCode: 200 } });
  });

  it('run_operation sends a list result to the chat as a table and gives the model a summary unless it asks for rows (#31 decision 17)', async () => {
    const rows = [{ id: 1, email: 'a@example.test', orders: 4 }, { id: 2, email: 'b@example.test', orders: 6 }];
    const listExecutor = {
      ...executor,
      run: vi.fn(async () => ({ ok: true, operationId: 'core.users.list', statusCode: 200, data: { items: rows, totalCount: 2 }, truncated: false })),
    } as unknown as OperationExecutor;

    const summary = await executeRunOperation({ operationId: 'core.users.list', arguments: {} }, { mode: 'agent', allowedGroups: [] }, listExecutor);
    expect(summary.ok && summary.uiAttachment).toEqual({ kind: 'table', columns: ['id', 'email', 'orders'], rows, rowCount: 2, truncated: false });
    expect(summary.data).toMatchObject({ statusCode: 200, resultMeta: { totalCount: 2 }, rowsSummary: { rowCount: 2, numericColumns: { orders: { min: 4, max: 6, sum: 10 } } } });
    expect(summary.data).not.toHaveProperty('result');
    expect(summary.data).not.toHaveProperty('rows');

    const withRows = await executeRunOperation(
      { operationId: 'core.users.list', arguments: {}, includeRowsForModel: true },
      { mode: 'agent', allowedGroups: [] },
      listExecutor,
    );
    expect(withRows.data).toMatchObject({ rows });

    const record = { ...executor, run: vi.fn(async () => ({ ok: true, operationId: 'core.users.get', statusCode: 200, data: { id: 1 }, truncated: false })) } as unknown as OperationExecutor;
    const single = await executeRunOperation({ operationId: 'core.users.get', arguments: {} }, { mode: 'agent', allowedGroups: [] }, record);
    expect(single.data).toMatchObject({ result: { id: 1 } });
    expect(single.ok && single.uiAttachment).toBeUndefined();
  });

  it('Ask mode offers find_operations and run_operation, which runs as a read-only caller', async () => {
    const registry = createPhase1ToolRegistry('ask', ['openapi']);
    registerBuiltinCapabilityPacks(registry, ['appendo-openapi']);
    const names = registry.listDefinitions().map((tool) => tool.name);
    expect(names).toContain('find_operations');
    expect(names).toContain('search_help');
    expect(names).toContain('run_operation');
    expect(names).not.toContain('call_api');
    expect(names).not.toContain('list_openapi_routes');

    // The executor refuses every change of a read-only caller (operationExecutor.test.ts).
    const run = vi.fn(async () => ({ ok: false as const, operationId: 'core.users.create', error: 'read_only_mode' as const, message: 'read only' }));
    await executeRunOperation({ operationId: 'core.users.create' }, { mode: 'ask', allowedGroups: [] }, { run } as unknown as OperationExecutor);
    expect(run).toHaveBeenCalledWith('core.users.create', {}, expect.objectContaining({ readOnly: true }), {});
  });
});
