import type { DispatchResponse, OperationDefinition, OperationRunContext } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the workflow run routes (workflow-runtime.routes.ts), plus
 * the definition list of workflows.routes.ts that finds the workflow to start (the rest of that
 * module is wave 2). These routes are admin-only; controlling a run is `sensitive`.
 *
 * Suspend, resume, cancel, node retry and dead-letter resolve take the record's current
 * `stateVersion` (optimistic locking). EndO does not know it, so each of these reads the record
 * first and sends the version it just read.
 */

const instanceId = { type: 'integer', description: 'Workflow run id (from core.workflowRuns.list).', minimum: 1 } as const;
const deadLetterId = { type: 'integer', description: 'Dead letter id (from core.workflowRuns.deadLetters).', minimum: 1 } as const;
const pageSize = { type: 'integer', description: 'Rows per page.', minimum: 1, maximum: 100 } as const;
const cursor = { type: 'string', description: 'nextCursor of the previous page.', maxLength: 200 } as const;

type InspectBody = {
  instance?: { stateVersion?: number };
  nodeInstances?: Array<{ id: number; stateVersion?: number }>;
};

const inspectPath = (id: unknown) => `/api/workflow-runtime/instances/${encodeURIComponent(String(id))}/inspect`;

/** Reads the run, then posts the control action with the run's current state version. */
const controlRun = (action: 'suspend' | 'resume' | 'cancel') => async (
  args: Record<string, unknown>,
  { dispatch }: OperationRunContext,
): Promise<DispatchResponse> => {
  const inspected = await dispatch({ method: 'GET', path: inspectPath(args.instanceId) });
  if (inspected.statusCode >= 300) return inspected;
  const stateVersion = (inspected.body as InspectBody | null)?.instance?.stateVersion;
  if (typeof stateVersion !== 'number') return { statusCode: 404, body: { error: 'Workflow run not found.' } };
  return dispatch({
    method: 'POST',
    path: `/api/workflow-runtime/instances/${encodeURIComponent(String(args.instanceId))}/${action}`,
    body: { expectedStateVersion: stateVersion },
  });
};

const controlInput = { type: 'object', properties: { instanceId }, required: ['instanceId'], additionalProperties: false } as const;

export const WORKFLOW_RUNTIME_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.workflows.list', {
    routes: [{ method: 'GET', path: '/api/workflows/definitions' }],
    summary: 'Lists the workflows that are defined (admins).',
    purpose: 'Find the id of a workflow before starting it or listing its runs.',
    lookupFor: 'workflow',
    input: {
      type: 'object',
      properties: {
        scopeKey: { type: 'string', description: 'Only workflows of this scope (default: all).', maxLength: 100 },
        pageSize,
        cursor,
      },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'definitions', description: 'Workflows with their id, key and name.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRuns.list', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/instances' }],
    summary: 'Lists workflow runs, optionally by status or by workflow (admins).',
    purpose: 'Answer "which runs failed", "what is still running for the leave workflow".',
    lookupFor: 'workflow run',
    input: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'Only runs in this state.', enum: ['CREATED', 'RUNNING', 'SUSPENDED', 'SUCCEEDED', 'FAILED', 'CANCELLED'] },
        workflowDefinitionId: { type: 'integer', description: 'Only runs of this workflow (from core.workflows.list).', minimum: 1 },
        pageSize,
        cursor,
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRuns.inspect', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/instances/:instanceId/inspect' }],
    summary: 'Reads one workflow run in full: its state, each step and each attempt (admins).',
    purpose: 'Find out where a run is stuck or why it failed.',
    input: controlInput,
    output: { fields: [{ name: 'instance', description: 'The run: status, stateVersion, dates.' }, { name: 'nodeInstances', description: 'Steps: id, node key, status.' }, { name: 'attemptsByNodeInstanceId', description: 'Attempts of each step, with errors.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRuns.start', {
    routes: [{ method: 'POST', path: '/api/workflow-runtime/definitions/:definitionId/start' }],
    summary: 'Starts a run of a published workflow (admins).',
    purpose: 'Kick off a workflow by hand.',
    input: {
      type: 'object',
      properties: {
        definitionId: { type: 'integer', description: 'Workflow id (from core.workflows.list).', minimum: 1 },
        inputJson: { type: 'string', description: 'Input of the run as JSON text, such as {"requestId": 12}. Leave out when the workflow takes none.', maxLength: 20000 },
      },
      required: ['definitionId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      let input: unknown = {};
      if (typeof args.inputJson === 'string' && args.inputJson.trim()) {
        try {
          input = JSON.parse(args.inputJson);
        } catch {
          return { statusCode: 400, body: { error: 'inputJson is not valid JSON.' } };
        }
      }
      return dispatch({
        method: 'POST',
        path: `/api/workflow-runtime/definitions/${encodeURIComponent(String(args.definitionId))}/start`,
        body: { input },
      });
    },
  }),
  coreOperation('core.workflowRuns.suspend', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/instances/:instanceId/inspect' }, { method: 'POST', path: '/api/workflow-runtime/instances/:instanceId/suspend' }],
    summary: 'Pauses a running workflow run (admins).',
    purpose: 'Hold a run while something is checked.',
    input: controlInput,
    risk: 'sensitive',
    run: controlRun('suspend'),
  }),
  coreOperation('core.workflowRuns.resume', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/instances/:instanceId/inspect' }, { method: 'POST', path: '/api/workflow-runtime/instances/:instanceId/resume' }],
    summary: 'Resumes a paused workflow run (admins).',
    purpose: 'Continue a run that was paused.',
    input: controlInput,
    risk: 'sensitive',
    run: controlRun('resume'),
  }),
  coreOperation('core.workflowRuns.cancel', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/instances/:instanceId/inspect' }, { method: 'POST', path: '/api/workflow-runtime/instances/:instanceId/cancel' }],
    summary: 'Cancels a workflow run for good (admins).',
    purpose: 'Stop a run that should not go on.',
    input: controlInput,
    risk: 'sensitive',
    tags: ['destructive'],
    run: controlRun('cancel'),
  }),
  coreOperation('core.workflowRuns.retryStep', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/instances/:instanceId/inspect' }, { method: 'POST', path: '/api/workflow-runtime/nodes/:nodeInstanceId/retry' }],
    summary: 'Retries a failed step of a workflow run now (admins).',
    purpose: 'Re-run a step that failed, for example after an outside service came back.',
    input: {
      type: 'object',
      properties: {
        instanceId,
        nodeInstanceId: { type: 'integer', description: 'The failed step (nodeInstances of core.workflowRuns.inspect).', minimum: 1 },
      },
      required: ['instanceId', 'nodeInstanceId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const inspected = await dispatch({ method: 'GET', path: inspectPath(args.instanceId) });
      if (inspected.statusCode >= 300) return inspected;
      const node = (inspected.body as InspectBody | null)?.nodeInstances?.find((item) => item.id === Number(args.nodeInstanceId));
      if (!node || typeof node.stateVersion !== 'number') {
        return { statusCode: 404, body: { error: 'That step is not part of this run.' } };
      }
      return dispatch({
        method: 'POST',
        path: `/api/workflow-runtime/nodes/${encodeURIComponent(String(args.nodeInstanceId))}/retry`,
        body: { expectedStateVersion: node.stateVersion },
      });
    },
  }),
  coreOperation('core.workflowRuns.deadLetters', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/dead-letters' }],
    summary: 'Lists steps that failed for good and wait for an admin (dead letters).',
    purpose: 'Answer "what failed and needs attention".',
    lookupFor: 'dead letter',
    input: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'OPEN (waiting), RESOLVED or DISCARDED.', enum: ['OPEN', 'RESOLVED', 'DISCARDED'] },
        pageSize,
        cursor,
      },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRuns.deadLetter', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/dead-letters/:deadLetterId' }],
    summary: 'Reads one dead letter with its error (admins).',
    purpose: 'See why a step failed for good.',
    input: { type: 'object', properties: { deadLetterId }, required: ['deadLetterId'], additionalProperties: false },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRuns.resolveDeadLetter', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/dead-letters/:deadLetterId' }, { method: 'POST', path: '/api/workflow-runtime/dead-letters/:deadLetterId/resolve' }],
    summary: 'Closes a dead letter as resolved (fixed by hand) or discarded (admins).',
    purpose: 'Clear a failure after dealing with it.',
    input: {
      type: 'object',
      properties: {
        deadLetterId,
        resolution: { type: 'string', description: 'RESOLVED (handled) or DISCARDED (ignored).', enum: ['RESOLVED', 'DISCARDED'] },
        resolutionNote: { type: 'string', description: 'What was done.', maxLength: 2000 },
      },
      required: ['deadLetterId', 'resolution'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const path = `/api/workflow-runtime/dead-letters/${encodeURIComponent(String(args.deadLetterId))}`;
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const stateVersion = (current.body as { item?: { stateVersion?: number } } | null)?.item?.stateVersion;
      if (typeof stateVersion !== 'number') return { statusCode: 404, body: { error: 'Dead letter not found.' } };
      return dispatch({
        method: 'POST',
        path: `${path}/resolve`,
        body: { expectedStateVersion: stateVersion, resolution: args.resolution, resolutionNote: args.resolutionNote ?? null },
      });
    },
  }),
  coreOperation('core.workflowRuns.slaViolations', {
    routes: [{ method: 'GET', path: '/api/workflow-runtime/sla-violations' }],
    summary: 'Lists work items that are overdue now, or were finished late recently (admins).',
    purpose: 'Answer "which tasks missed their deadline".',
    input: {
      type: 'object',
      properties: { recentCompletedWindowMs: { type: 'integer', description: 'How far back to look for late finished items, in milliseconds (default 30 days).', minimum: 1 } },
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
];
