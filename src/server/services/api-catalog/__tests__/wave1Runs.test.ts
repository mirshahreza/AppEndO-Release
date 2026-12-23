import { describe, expect, it, vi } from 'vitest';
import { USERS_OPERATIONS } from '../../../routes/users.routes.descriptions';
import { BASE_INFO_OPERATIONS } from '../../../routes/base-info.routes.descriptions';
import { WORK_ITEM_OPERATIONS } from '../../../routes/workflow-work-items.routes.descriptions';
import { PERSONAL_INBOX_OPERATIONS } from '../../../routes/personal-inbox.routes.descriptions';
import { WORKFLOW_RUNTIME_OPERATIONS } from '../../../routes/workflow-runtime.routes.descriptions';
import { JOBS_SCHEDULER_OPERATIONS } from '../../../routes/jobs-scheduler.routes.descriptions';
import { runOperation, type DispatchRequest, type DispatchResponse, type OperationDefinition } from '../operationRegistry';
import { isForbiddenOperationPath } from '../forbiddenSurfaces';

/** #321 Phase 2 wave 1 — the composite operations send what the real routes expect. */

const ALL: OperationDefinition[] = [
  ...USERS_OPERATIONS, ...BASE_INFO_OPERATIONS, ...WORK_ITEM_OPERATIONS, ...PERSONAL_INBOX_OPERATIONS,
  ...WORKFLOW_RUNTIME_OPERATIONS, ...JOBS_SCHEDULER_OPERATIONS,
];
const op = (id: string) => {
  const found = ALL.find((operation) => operation.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

/** A dispatch that answers GETs from `reads` and echoes writes with 200. */
const fakeDispatch = (reads: Record<string, unknown>) => {
  const calls: DispatchRequest[] = [];
  const dispatch = vi.fn(async (request: DispatchRequest): Promise<DispatchResponse> => {
    calls.push(request);
    if (request.method === 'GET') {
      return request.path in reads ? { statusCode: 200, body: reads[request.path] } : { statusCode: 404, body: { error: 'not found' } };
    }
    return { statusCode: 200, body: { success: true } };
  });
  return { calls, dispatch };
};

describe('forbidden surfaces (#321 Phase 2)', () => {
  it('forbids impersonation and the raw function executor', () => {
    expect(isForbiddenOperationPath('/api/dev-toolbar/impersonate')).toBe(true);
    expect(isForbiddenOperationPath('/api/dev-toolbar')).toBe(true);
    expect(isForbiddenOperationPath('/api/core/server-functions/execute')).toBe(true);
    expect(isForbiddenOperationPath('/api/core/server-functions/execute/x')).toBe(true);
    expect(isForbiddenOperationPath('/api/core/server-functions')).toBe(false);
  });
});

describe('wave 1 composite operations', () => {
  it('base info update keeps every field it was not asked to change', async () => {
    const { calls, dispatch } = fakeDispatch({
      '/api/base-info/7': { items: { title: 'Teheran', shortName: 'thr', viewOrder: 3, note: 'n', metadata: '{}', value: 'v', isActive: true, uiColor: '#111', uiHtml: null } },
    });
    await runOperation(op('core.baseInfo.update'), { id: 7, title: 'Tehran' }, { dispatch });
    expect(calls[1]).toEqual({
      method: 'PUT',
      path: '/api/base-info/7',
      body: { title: 'Tehran', shortName: 'thr', viewOrder: 3, note: 'n', metadata: '{}', value: 'v', isActive: true, uiColor: '#111', uiHtml: null },
    });
  });

  it('sets a list attribute as a list and a single attribute as a scalar, matched by key', async () => {
    const reads = {
      '/api/users/5/attributes': {
        items: [
          { settingsAttribute: { id: 11, key: 'regions', cardinality: 'multi' } },
          { settingsAttribute: { id: 12, key: 'Department', cardinality: 'single' } },
        ],
      },
    };
    const multi = fakeDispatch(reads);
    await runOperation(op('core.users.setAttribute'), { id: 5, attributeKey: 'REGIONS', value: ['a', 'b'] }, { dispatch: multi.dispatch });
    expect(multi.calls[1]).toEqual({ method: 'PUT', path: '/api/users/5/attributes', body: { values: [{ settingsAttributeId: 11, value: ['a', 'b'] }] } });

    const single = fakeDispatch(reads);
    await runOperation(op('core.users.setAttribute'), { id: 5, attributeKey: 'department', value: ['finance'] }, { dispatch: single.dispatch });
    expect(single.calls[1]?.body).toEqual({ values: [{ settingsAttributeId: 12, value: 'finance' }] });

    const unknown = fakeDispatch(reads);
    const result = await runOperation(op('core.users.setAttribute'), { id: 5, attributeKey: 'nope', value: ['x'] }, { dispatch: unknown.dispatch });
    expect(result.statusCode).toBe(404);
    expect(unknown.calls).toHaveLength(1);
  });

  it('reassigns a work item to a user or a role, never both', async () => {
    const user = fakeDispatch({});
    await runOperation(op('core.workItems.reassign'), { workItemId: 42, userId: 9, reasonCode: 'leave' }, { dispatch: user.dispatch });
    expect(user.calls[0]).toEqual({
      method: 'POST',
      path: '/api/workflow-work-items/42/reassign',
      body: { newAssignment: { strategy: 'USER', userId: 9 }, reasonCode: 'leave' },
    });

    const role = fakeDispatch({});
    await runOperation(op('core.workItems.forward'), { workItemId: 42, roleName: 'SUPPORT' }, { dispatch: role.dispatch });
    expect(role.calls[0]?.body).toEqual({ newAssignment: { strategy: 'ROLE', roleId: 'SUPPORT' } });

    const both = fakeDispatch({});
    expect((await runOperation(op('core.workItems.reassign'), { workItemId: 42, userId: 9, roleName: 'SUPPORT' }, { dispatch: both.dispatch })).statusCode).toBe(400);
    expect(both.calls).toHaveLength(0);
  });

  it('moves an inbox item to a system folder or a folder of mine, never purged', async () => {
    const archived = fakeDispatch({});
    await runOperation(op('core.inbox.moveToFolder'), { itemKey: 'work_item:42', folder: 'archived' }, { dispatch: archived.dispatch });
    expect(archived.calls[0]).toEqual({ method: 'POST', path: '/api/personal-inbox/items/folders', body: { itemKey: 'work_item:42', folderRefs: ['system:archived'] } });

    const inbox = fakeDispatch({});
    await runOperation(op('core.inbox.moveToFolder'), { itemKey: 'work_item:42', folder: 'inbox' }, { dispatch: inbox.dispatch });
    expect(inbox.calls[0]?.body).toEqual({ itemKey: 'work_item:42', folderRefs: [] });

    const mine = fakeDispatch({});
    await runOperation(op('core.inbox.moveToFolder'), { itemKey: 'work_item:42', folderId: 3 }, { dispatch: mine.dispatch });
    expect(mine.calls[0]?.body).toEqual({ itemKey: 'work_item:42', folderRefs: ['user:3'] });

    const neither = fakeDispatch({});
    expect((await runOperation(op('core.inbox.moveToFolder'), { itemKey: 'work_item:42' }, { dispatch: neither.dispatch })).statusCode).toBe(400);
  });

  it('controls a workflow run with the state version it just read', async () => {
    const reads = {
      '/api/workflow-runtime/instances/15/inspect': { instance: { stateVersion: 4 }, nodeInstances: [{ id: 70, stateVersion: 2 }] },
    };
    for (const action of ['suspend', 'resume', 'cancel'] as const) {
      const { calls, dispatch } = fakeDispatch(reads);
      await runOperation(op(`core.workflowRuns.${action}`), { instanceId: 15 }, { dispatch });
      expect(calls[1]).toEqual({ method: 'POST', path: `/api/workflow-runtime/instances/15/${action}`, body: { expectedStateVersion: 4 } });
    }

    const retry = fakeDispatch(reads);
    await runOperation(op('core.workflowRuns.retryStep'), { instanceId: 15, nodeInstanceId: 70 }, { dispatch: retry.dispatch });
    expect(retry.calls[1]).toEqual({ method: 'POST', path: '/api/workflow-runtime/nodes/70/retry', body: { expectedStateVersion: 2 } });

    const foreign = fakeDispatch(reads);
    expect((await runOperation(op('core.workflowRuns.retryStep'), { instanceId: 15, nodeInstanceId: 99 }, { dispatch: foreign.dispatch })).statusCode).toBe(404);
    expect(foreign.calls).toHaveLength(1);

    const missing = fakeDispatch({});
    expect((await runOperation(op('core.workflowRuns.cancel'), { instanceId: 16 }, { dispatch: missing.dispatch })).statusCode).toBe(404);
    expect(missing.calls).toHaveLength(1);
  });

  it('resolves a dead letter with its state version', async () => {
    const { calls, dispatch } = fakeDispatch({ '/api/workflow-runtime/dead-letters/7': { item: { stateVersion: 3 } } });
    await runOperation(op('core.workflowRuns.resolveDeadLetter'), { deadLetterId: 7, resolution: 'DISCARDED' }, { dispatch });
    expect(calls[1]).toEqual({
      method: 'POST',
      path: '/api/workflow-runtime/dead-letters/7/resolve',
      body: { expectedStateVersion: 3, resolution: 'DISCARDED', resolutionNote: null },
    });
  });

  it('starts a workflow with parsed input and refuses bad JSON', async () => {
    const ok = fakeDispatch({});
    await runOperation(op('core.workflowRuns.start'), { definitionId: 2, inputJson: '{"requestId": 12}' }, { dispatch: ok.dispatch });
    expect(ok.calls[0]).toEqual({ method: 'POST', path: '/api/workflow-runtime/definitions/2/start', body: { input: { requestId: 12 } } });

    const bad = fakeDispatch({});
    expect((await runOperation(op('core.workflowRuns.start'), { definitionId: 2, inputJson: '{oops' }, { dispatch: bad.dispatch })).statusCode).toBe(400);
    expect(bad.calls).toHaveLength(0);
  });

  it('changes a scheduled task without touching the function it runs or its payload', async () => {
    const { calls, dispatch } = fakeDispatch({
      '/api/scheduler': { scheduler: { tasks: [{ id: 'cleanup', name: 'Cleanup', enabled: true, functionId: 'core.cleanup', cron: '0 2 * * *', payload: { days: 30 }, note: 'n' }] } },
    });
    await runOperation(op('core.scheduler.updateTask'), { id: 'cleanup', enabled: false, cron: '0 3 * * *' }, { dispatch });
    expect(calls[1]).toEqual({
      method: 'PUT',
      path: '/api/scheduler/tasks/cleanup',
      body: { name: 'Cleanup', enabled: false, functionId: 'core.cleanup', cron: '0 3 * * *', payload: { days: 30 }, note: 'n' },
    });
  });
});

describe('counting users (core.users.list)', () => {
  it('sends the active filter to the route and returns the total', async () => {
    const calls: DispatchRequest[] = [];
    const result = await runOperation(op('core.users.list'), { locked: false, pageSize: 1 }, {
      dispatch: async (request) => {
        calls.push(request);
        return { statusCode: 200, body: { items: [], totalCount: 7 } };
      },
    });
    expect(calls).toEqual([expect.objectContaining({ method: 'GET', path: '/api/users', query: { locked: 'false', pageSize: '1' } })]);
    expect(result.body).toMatchObject({ totalCount: 7 });
  });
});
