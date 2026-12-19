import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';
import { createOperationExecutor, type OperationExecutorDeps } from '../operationExecutor';

const dispatchNotification = vi.fn(async (_input: unknown) => undefined);
vi.mock('../../notifications/notificationDispatch', () => ({
  dispatchNotification: (input: unknown) => dispatchNotification(input),
}));

const {
  createSavedOperationReference,
  notifySavedOperationMismatch,
  validateSavedOperationReference,
  SAVED_OPERATION_MISMATCH_EVENT_TYPE,
} = await import('../savedOperationReference');

const createItem: OperationDefinition = {
  id: 'core.items.create',
  catalogId: 'core',
  routes: [{ method: 'POST', path: '/api/items' }],
  summary: 'Creates an item.',
  purpose: 'Add an item.',
  titleKey: 'apiCatalog.ops.core.items.create.title',
  examplesKey: 'apiCatalog.ops.core.items.create.examples',
  input: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Title.' },
      priority: { type: 'string', description: 'Priority.', enum: ['low', 'high'] },
    },
    required: ['title'],
    additionalProperties: false,
  },
  risk: 'write',
};

const owner = { userId: 7, principal: { isAdmin: false, roles: ['STAFF'] } };

const setup = (current: OperationDefinition | null, overrides: Partial<OperationExecutorDeps> = {}) => {
  const registry = new OperationRegistry();
  if (current) registry.register([current]);
  const deps: OperationExecutorDeps = {
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core']) }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => null,
    dispatch: vi.fn(async () => ({ statusCode: 200, body: {} })),
    writeCallLog: vi.fn(async () => undefined),
    ...overrides,
  };
  return { deps, executor: createOperationExecutor(deps) };
};

const saved = createSavedOperationReference(createItem, { title: 'Weekly report', priority: 'high' }, new Date('2026-12-01T08:00:00Z'));

beforeEach(() => {
  dispatchNotification.mockClear();
});

describe('saved operation references (#31 decision 25)', () => {
  it('stores the contract and its hash with the reference', () => {
    expect(saved).toMatchObject({
      operationId: 'core.items.create',
      arguments: { title: 'Weekly report', priority: 'high' },
      savedAt: '2026-12-01T08:00:00.000Z',
      contract: { id: 'core.items.create', routes: ['POST /api/items'], risk: 'write' },
    });
    expect(saved.contractHash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('ok when nothing changed', async () => {
    const { executor, deps } = setup(createItem);
    expect(await validateSavedOperationReference(saved, owner, executor)).toEqual({ ok: true });
    expect(deps.dispatch).not.toHaveBeenCalled();
  });

  it('ok when the operation changed only additively', async () => {
    const widened: OperationDefinition = {
      ...createItem,
      input: {
        ...createItem.input,
        properties: {
          ...createItem.input.properties,
          priority: { type: 'string', description: 'Priority.', enum: ['low', 'high', 'urgent'] },
          note: { type: 'string', description: 'Note.' },
        },
      },
    };
    const { executor } = setup(widened);
    expect(await validateSavedOperationReference(saved, owner, executor)).toEqual({ ok: true });
  });

  it('missing: the operation no longer exists', async () => {
    const { executor } = setup(null);
    expect(await validateSavedOperationReference(saved, owner, executor)).toMatchObject({ ok: false, reason: 'missing' });
  });

  it('breaking_change: lists what broke', async () => {
    const narrowed: OperationDefinition = {
      ...createItem,
      input: {
        ...createItem.input,
        properties: { ...createItem.input.properties, priority: { type: 'string', description: 'Priority.', enum: ['low'] } },
      },
    };
    const { executor } = setup(narrowed);
    expect(await validateSavedOperationReference(saved, owner, executor)).toEqual({
      ok: false,
      reason: 'breaking_change',
      detail: ['field priority no longer allows high'],
    });
  });

  it('not_visible: the owner can no longer run it (same check as run_operation)', async () => {
    const { executor } = setup(createItem, { canAccessRoute: async () => false });
    expect(await validateSavedOperationReference(saved, owner, executor)).toEqual({ ok: false, reason: 'not_visible', detail: ['no_access'] });
    const disabled = setup(createItem, { loadOverrides: async () => new Map([[createItem.id, { disabled: true, risk: null }]]) });
    expect(await validateSavedOperationReference(saved, owner, disabled.executor)).toMatchObject({ ok: false, reason: 'not_visible', detail: ['operation_disabled'] });
  });

  it('invalid_arguments: the saved arguments no longer fit', async () => {
    const { executor } = setup(createItem);
    const broken = { ...saved, arguments: { priority: 'high' } };
    expect(await validateSavedOperationReference(broken, owner, executor)).toMatchObject({ ok: false, reason: 'invalid_arguments' });
  });

  it('notifies the owner through the user notification path', async () => {
    await notifySavedOperationMismatch(owner, saved, { ok: false, reason: 'breaking_change', detail: ['field priority no longer allows high'] }, {
      taskLabel: 'Weekly report',
    });
    expect(dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({
      userId: 7,
      title: 'A saved task did not run: Weekly report',
      severity: 'warning',
      eventType: SAVED_OPERATION_MISMATCH_EVENT_TYPE,
      metadata: expect.objectContaining({ operationId: 'core.items.create', reason: 'breaking_change' }),
    }));
    expect((dispatchNotification.mock.calls[0]![0] as { body: string }).body).toContain('- field priority no longer allows high');
  });

  it('a failing notification does not throw', async () => {
    dispatchNotification.mockRejectedValueOnce(new Error('inbox down'));
    await expect(notifySavedOperationMismatch(owner, saved, { ok: false, reason: 'missing', detail: [] })).resolves.toBeUndefined();
  });
});
