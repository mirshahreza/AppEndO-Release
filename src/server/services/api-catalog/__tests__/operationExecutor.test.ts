import { describe, expect, it, vi } from 'vitest';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';
import { capResult, createOperationExecutor, mergeApprovedArguments, OPERATION_RESULT_MAX_CHARS, type OperationExecutorDeps } from '../operationExecutor';
import { runApprovedToolCall } from '../../../../core/ai/tools/native/endoApprovalBroker';

const createUser: OperationDefinition = {
  id: 'core.users.create',
  catalogId: 'core',
  routes: [{ method: 'POST', path: '/api/users' }],
  summary: 'Creates a user.',
  purpose: 'Add an account.',
  titleKey: 'apiCatalog.ops.core.users.create.title',
  examplesKey: 'apiCatalog.ops.core.users.create.examples',
  input: {
    type: 'object',
    properties: {
      username: { type: 'string', description: 'Login name.', minLength: 2 },
      password: { type: 'string', description: 'Never sent by EndO; here only to test redaction.' },
    },
    required: ['username'],
    additionalProperties: false,
  },
  risk: 'sensitive',
};

const listUsers: OperationDefinition = {
  ...createUser,
  id: 'core.users.list',
  routes: [{ method: 'GET', path: '/api/users' }],
  risk: 'read',
  input: { type: 'object', properties: { search: { type: 'string', description: 'Text.' } }, additionalProperties: false },
};

const setup = (overrides: Partial<OperationExecutorDeps> = {}) => {
  const registry = new OperationRegistry();
  registry.register([createUser, listUsers]);
  const deps: OperationExecutorDeps = {
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core']) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => ({ accessToken: 'tok', clientIp: '1.2.3.4', userId: '1' }),
    dispatch: vi.fn(async () => ({ statusCode: 201, body: { success: true, id: 9, token: 'leak' } })),
    writeCallLog: vi.fn(async () => undefined),
    ...overrides,
  };
  return { deps, executor: createOperationExecutor(deps) };
};

const caller = { principal: { isAdmin: true, roles: ['ADMIN'] }, actorUserId: 1 };

/** #31 — a write runs only as a call the user approved (the run waited for the decision). */
const approved = <T>(fn: () => Promise<T>) => runApprovedToolCall('call-1', fn);

describe('operation executor', () => {
  it('asks approval for sensitive operations, runs the approved call as the user, redacts and logs', async () => {
    const { deps, executor } = setup();
    const ask = await executor.approvalAsk('core.users.create', { username: 'sara', password: 'p' }, caller);
    expect(ask).toMatchObject({ kind: 'api', subject: 'core.users.create', titleKey: createUser.titleKey });
    expect(ask!.detail).toBeUndefined();
    expect(JSON.stringify(ask!.form)).not.toContain('"p"');
    const result = await approved(() => executor.run('core.users.create', { username: 'sara', password: 'p' }, caller));
    expect(result).toMatchObject({ ok: true, statusCode: 201, data: { success: true, id: 9, token: '***' } });
    expect(deps.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ accessToken: 'tok' }),
      { method: 'POST', path: '/api/users', body: { username: 'sara', password: 'p' } },
    );
    expect(deps.writeCallLog).toHaveBeenCalledWith(expect.objectContaining({
      userId: 1, operationId: 'core.users.create', approval: 'approved', outcome: 'ok', statusCode: 201,
      argsRedacted: JSON.stringify({ username: 'sara', password: '***' }),
    }));
  });

  it('runs read operations without approval', async () => {
    const { deps, executor } = setup();
    expect(await executor.approvalAsk('core.users.list', { search: 'a' }, caller)).toBeNull();
    await executor.run('core.users.list', { search: 'a' }, caller);
    expect(deps.dispatch).toHaveBeenCalledWith(expect.anything(), { method: 'GET', path: '/api/users', query: { search: 'a' } });
  });

  it('validates before asking and runs nothing on invalid arguments', async () => {
    const { deps, executor } = setup();
    expect(await executor.approvalAsk('core.users.create', { username: 's', extra: 1 }, caller)).toBeNull();
    const result = await approved(() => executor.run('core.users.create', { username: 's', extra: 1 }, caller));
    expect(result).toMatchObject({ ok: false, error: 'invalid_arguments' });
    expect(deps.dispatch).not.toHaveBeenCalled();
  });

  it('runs no write that was not approved', async () => {
    const { deps, executor } = setup();
    const result = await executor.run('core.users.create', { username: 'sara' }, caller);
    expect(result).toMatchObject({ ok: false, error: 'approval_required' });
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(deps.writeCallLog).toHaveBeenCalledWith(expect.objectContaining({ approval: 'denied', outcome: 'refused' }));
  });

  it('refuses hidden operations, Ask mode writes and missing identity', async () => {
    const hidden = setup({ canAccessRoute: async () => false });
    expect(await hidden.executor.run('core.users.list', {}, caller)).toMatchObject({ ok: false, error: 'refused' });
    const detached = setup({ loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set() }) });
    expect(await detached.executor.findOperations('users', caller)).toEqual([]);
    const ask = setup();
    expect(await ask.executor.approvalAsk('core.users.create', { username: 'sara' }, { ...caller, readOnly: true })).toBeNull();
    expect(await ask.executor.run('core.users.create', { username: 'sara' }, { ...caller, readOnly: true }))
      .toMatchObject({ ok: false, error: 'read_only_mode' });
    const anonymous = setup({ resolveIdentity: () => null });
    expect(await anonymous.executor.run('core.users.list', {}, caller)).toMatchObject({ ok: false, error: 'no_identity' });
  });

  it('applies a stricter risk override and disabled overrides', async () => {
    const stricter = setup({ loadOverrides: async () => new Map([['core.users.list', { disabled: false, risk: 'write' as const }]]) });
    expect(await stricter.executor.approvalAsk('core.users.list', {}, caller)).toMatchObject({ kind: 'api', subject: 'core.users.list' });
    expect(await stricter.executor.run('core.users.list', {}, caller)).toMatchObject({ ok: false, error: 'approval_required' });
    const disabled = setup({ loadOverrides: async () => new Map([['core.users.list', { disabled: true, risk: null }]]) });
    expect(await disabled.executor.run('core.users.list', {}, caller)).toMatchObject({ ok: false, error: 'refused' });
  });

  it('reports the server error message on non-2xx', async () => {
    const { executor } = setup({ dispatch: async () => ({ statusCode: 403, body: { message: 'Forbidden' } }) });
    expect(await executor.run('core.users.list', {}, caller)).toMatchObject({ ok: false, error: 'request_failed', statusCode: 403, message: 'Forbidden' });
  });

  it('caps long results', () => {
    const big = { text: 'x'.repeat(OPERATION_RESULT_MAX_CHARS + 10) };
    expect(capResult(big).truncated).toBe(true);
  });

  it('cuts a long list at whole rows and keeps the total next to it', () => {
    const items = Array.from({ length: 50 }, (_, id) => ({ id, text: 'x'.repeat(1_000) }));
    const capped = capResult({ success: true, items, totalCount: 100 });
    expect(capped.truncated).toBe(true);
    const data = capped.data as { items: unknown[]; totalCount: number };
    expect(data.totalCount).toBe(100);
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items).toEqual(items.slice(0, data.items.length));
    expect(JSON.stringify(data).length).toBeLessThanOrEqual(OPERATION_RESULT_MAX_CHARS);
    expect(Array.isArray(capResult(items).data)).toBe(true);
  });
});

/** #31 (decision 18) — the approval form and the missing-arguments ask. */
const updateUser: OperationDefinition = {
  ...createUser,
  id: 'core.users.update',
  routes: [{ method: 'PATCH', path: '/api/test-approval-users/:id' }],
  risk: 'write',
  input: {
    type: 'object',
    properties: {
      id: { type: 'integer', description: 'User id.' },
      status: { type: 'string', description: 'Account status.', enum: ['active', 'locked'] },
      age: { type: 'number', description: 'Age.', minimum: 0 },
      notify: { type: 'boolean', description: 'Send an email.' },
      apiKey: { type: 'string', description: 'Key for the account.' },
      tags: { type: 'array', description: 'Tags.', items: { type: 'string' } },
    },
    required: ['id', 'status'],
    additionalProperties: false,
  },
};

const readUser: OperationDefinition = {
  ...listUsers,
  id: 'core.users.read',
  routes: [{ method: 'GET', path: '/api/test-approval-users/:id' }],
  input: { type: 'object', properties: { id: { type: 'integer', description: 'User id.' } }, required: ['id'], additionalProperties: false },
};

const setupForm = () => {
  const registry = new OperationRegistry();
  registry.register([updateUser, readUser]);
  return createOperationExecutor({
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core']) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => ({ accessToken: 'tok', clientIp: '1.2.3.4', userId: '1' }),
    dispatch: vi.fn(async () => ({ statusCode: 200, body: { ok: true } })),
    writeCallLog: vi.fn(async () => undefined),
  });
};

describe('#31 decision 18 — approval form', () => {
  it('builds the form from the operation input: types, required, enum, secret value left out', async () => {
    const ask = await setupForm().approvalAsk('core.users.update', { id: 4, status: 'active', apiKey: 'k-secret', tags: ['a'] }, caller);
    expect(ask).toMatchObject({ kind: 'api', subject: 'core.users.update' });
    expect(ask!.detail).toBeUndefined();
    expect(ask!.form!.fields).toEqual([
      { name: 'id', type: 'integer', description: 'User id.', required: true },
      { name: 'status', type: 'string', description: 'Account status.', required: true, enum: ['active', 'locked'] },
      { name: 'age', type: 'number', description: 'Age.', required: false },
      { name: 'notify', type: 'boolean', description: 'Send an email.', required: false },
      { name: 'apiKey', type: 'string', description: 'Key for the account.', required: false, secret: true },
    ]);
    expect(ask!.form!.values).toEqual({ id: 4, status: 'active' });
    expect(ask!.form!.missing).toBeUndefined();
    expect(JSON.stringify(ask)).not.toContain('k-secret');
  });

  it('asks for missing required fields, also for a read operation; other bad arguments ask nothing', async () => {
    const executor = setupForm();
    expect(await executor.approvalAsk('core.users.update', { id: 4 }, caller))
      .toMatchObject({ kind: 'api', form: { values: { id: 4 }, missing: ['status'] } });
    expect(await executor.approvalAsk('core.users.read', {}, caller))
      .toMatchObject({ kind: 'api', subject: 'core.users.read', form: { missing: ['id'] } });
    expect(await executor.approvalAsk('core.users.read', { id: 2 }, caller)).toBeNull();
    expect(await executor.approvalAsk('core.users.update', { id: 'x' }, caller)).toBeNull();
    expect(await executor.approvalAsk('core.users.update', { status: 'active', extra: 1 }, caller)).toBeNull();
    expect(await executor.approvalAsk('core.users.update', { id: 4 }, { ...caller, readOnly: true })).toBeNull();
  });

  it('runs a resumed read operation with the filled-in arguments, without approval', async () => {
    const executor = setupForm();
    expect(await executor.run('core.users.read', { id: 3 }, caller)).toMatchObject({ ok: true });
  });

  it('merges the approved arguments: secrets kept when empty, unknown keys dropped, invalid rejected', () => {
    const original = { id: 4, status: 'active', apiKey: 'k-secret', tags: ['a'] };
    const merged = mergeApprovedArguments(updateUser, original, { id: 5, status: 'locked', apiKey: '', extra: 'x', tags: ['b'] });
    expect(merged).toEqual({
      ok: true,
      arguments: { id: 5, status: 'locked', apiKey: 'k-secret', tags: ['a'] },
      edited: true,
      redacted: { id: 5, status: 'locked', apiKey: '***', tags: ['a'] },
    });
    expect(mergeApprovedArguments(updateUser, original, { id: 4, status: 'active' })).toMatchObject({ ok: true, edited: false });
    expect(mergeApprovedArguments(updateUser, original, { id: 4, status: 'active', apiKey: 'k-new' }))
      .toMatchObject({ ok: true, edited: true, arguments: { apiKey: 'k-new' } });
    expect(mergeApprovedArguments(updateUser, original, { id: 4, status: 'deleted' })).toMatchObject({ ok: false });
    expect(mergeApprovedArguments(updateUser, original, { id: 4 })).toMatchObject({ ok: false });
  });
});
