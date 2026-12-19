import { describe, expect, it, vi } from 'vitest';
import { FEEDBACK_OPERATIONS } from '../../../routes/feedback.routes.descriptions';
import { WORKBOOK_OPERATIONS } from '../../../routes/workbooks.routes.descriptions';
import { PROFILE_OPERATIONS } from '../../../routes/profile.routes.descriptions';
import { WORKFLOW_DEFINITION_OPERATIONS } from '../../../routes/workflows.routes.descriptions';
import { DATA_INTEGRATION_OPERATIONS } from '../../../routes/data-integration.routes.descriptions';
import { runOperation, type DispatchRequest, type DispatchResponse, type OperationDefinition } from '../operationRegistry';
import { normalizeRouteShape } from '../../../../shared/api/contracts/api-catalog/routeShape';

/** #321 Phase 2 wave 2 — the composite operations send what the real routes expect. */

const ALL: OperationDefinition[] = [
  ...FEEDBACK_OPERATIONS, ...WORKBOOK_OPERATIONS, ...PROFILE_OPERATIONS, ...WORKFLOW_DEFINITION_OPERATIONS, ...DATA_INTEGRATION_OPERATIONS,
];
const op = (id: string) => {
  const found = ALL.find((operation) => operation.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

/** Answers GETs from `reads` (keyed by path, or path?username for the username lookup) and echoes writes with 200. */
const fakeDispatch = (reads: Record<string, unknown>) => {
  const calls: DispatchRequest[] = [];
  const dispatch = vi.fn(async (request: DispatchRequest): Promise<DispatchResponse> => {
    calls.push(request);
    if (request.method === 'GET') {
      const username = (request.query as Record<string, unknown> | undefined)?.username;
      const key = username !== undefined ? `${request.path}?${String(username)}` : request.path;
      return key in reads ? { statusCode: 200, body: reads[key] } : { statusCode: 404, body: { error: 'not found' } };
    }
    return { statusCode: 200, body: { success: true } };
  });
  return { calls, dispatch };
};

describe('route shapes', () => {
  it('drop a parameter pattern that contains a slash', () => {
    expect(normalizeRouteShape('/api/db-enrichment/questions/:id([^/]+)/dismiss')).toBe('/api/db-enrichment/questions/:/dismiss');
    expect(normalizeRouteShape('/api/settings/attributes/:id(\\d+)')).toBe('/api/settings/attributes/:');
  });
});

describe('wave 2 composite operations', () => {
  it('votes and takes back a vote on a page comment', async () => {
    const add = fakeDispatch({});
    await runOperation(op('core.feedback.vote'), { id: 51, vote: true }, { dispatch: add.dispatch });
    expect(add.calls[0]).toMatchObject({ method: 'PUT', path: '/api/feedback/page-comments/51/vote' });
    const remove = fakeDispatch({});
    await runOperation(op('core.feedback.vote'), { id: 51, vote: false }, { dispatch: remove.dispatch });
    expect(remove.calls[0]).toMatchObject({ method: 'DELETE', path: '/api/feedback/page-comments/51/vote' });
  });

  it('shares a workbook by resolving usernames to access keys and keeps the rest of the list', async () => {
    const reads = {
      '/api/workbooks/w1': { item: { accessControl: { accessMode: 'specific', allowRoles: [], allowUsers: ['old@x.io', 'gone@x.io'], denyRoles: [], denyUsers: [] }, accessPermission: 'view' } },
      '/api/workbooks/resolve-username?sara': { exists: true, accessKey: 'sara@x.io' },
      '/api/workbooks/resolve-username?gone': { exists: true, accessKey: 'gone@x.io' },
      '/api/workbooks/resolve-username?nobody': { exists: false },
    };
    const share = fakeDispatch(reads);
    await runOperation(op('core.workbooks.share'), { id: 'w1', addUsernames: ['sara'], removeUsernames: ['gone'], permission: 'edit' }, { dispatch: share.dispatch });
    expect(share.calls.at(-1)).toEqual({
      method: 'PATCH',
      path: '/api/workbooks/w1/access',
      body: {
        accessControl: { accessMode: 'specific', allowRoles: [], allowUsers: ['old@x.io', 'sara@x.io'], denyRoles: [], denyUsers: [] },
        permission: 'edit',
      },
    });

    const unknown = fakeDispatch(reads);
    const result = await runOperation(op('core.workbooks.share'), { id: 'w1', addUsernames: ['nobody'] }, { dispatch: unknown.dispatch });
    expect(result.statusCode).toBe(404);
    expect(unknown.calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('changes one editable profile field', async () => {
    const { calls, dispatch } = fakeDispatch({});
    await runOperation(op('core.profile.setField'), { profileField: 'mobile', value: '0912' }, { dispatch });
    expect(calls[0]).toEqual({ method: 'PUT', path: '/api/profile/me/editable-fields', body: { fields: [{ profileField: 'mobile', value: '0912' }] } });
  });

  it('sets one of my attributes on the profile path', async () => {
    const { calls, dispatch } = fakeDispatch({
      '/api/profile/me/editable-attributes': { items: [{ settingsAttribute: { id: 7, key: 'region', cardinality: 'single' } }] },
    });
    await runOperation(op('core.profile.setAttribute'), { attributeKey: 'region', value: ['north'] }, { dispatch });
    expect(calls[1]).toEqual({ method: 'PUT', path: '/api/profile/me/editable-attributes', body: { values: [{ settingsAttributeId: 7, value: 'north' }] } });
  });

  it('publishes with the draft version and unpublishes with the state version it just read', async () => {
    const reads = { '/api/workflows/definitions/4/projection': { projection: { definition: { stateVersion: 9 }, draftVersion: 3 } } };
    const publish = fakeDispatch(reads);
    await runOperation(op('core.workflows.publish'), { definitionId: 4 }, { dispatch: publish.dispatch });
    expect(publish.calls[1]).toEqual({ method: 'POST', path: '/api/workflows/definitions/4/publish', body: { expectedDraftVersion: 3 } });

    for (const [id, action] of [['core.workflows.unpublish', 'unpublish'], ['core.workflows.archive', 'archive'], ['core.workflows.reEnable', 're-enable']] as const) {
      const run = fakeDispatch(reads);
      await runOperation(op(id), { definitionId: 4 }, { dispatch: run.dispatch });
      expect(run.calls[1]).toEqual({ method: 'POST', path: `/api/workflows/definitions/4/${action}`, body: { expectedDefinitionStateVersion: 9 } });
    }

    const missing = fakeDispatch({});
    expect((await runOperation(op('core.workflows.delete'), { definitionId: 5 }, { dispatch: missing.dispatch })).statusCode).toBe(404);
    expect(missing.calls).toHaveLength(1);
  });

  it('calls an HTTP connection with parsed JSON and refuses bad JSON', async () => {
    const ok = fakeDispatch({});
    await runOperation(op('core.httpConnections.call'), { id: 'sms', operationId: 'balance', queryJson: '{"account": 2}' }, { dispatch: ok.dispatch });
    expect(ok.calls[0]).toEqual({
      method: 'POST',
      path: '/api/http-connections/sms/call',
      body: { operationId: 'balance', pathParams: undefined, query: { account: 2 }, body: undefined },
    });
    const bad = fakeDispatch({});
    expect((await runOperation(op('core.httpConnections.call'), { id: 'sms', operationId: 'balance', bodyJson: '{x' }, { dispatch: bad.dispatch })).statusCode).toBe(400);
    expect(bad.calls).toHaveLength(0);
  });
});
