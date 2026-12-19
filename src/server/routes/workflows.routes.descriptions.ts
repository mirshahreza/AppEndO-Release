import type { DispatchResponse, OperationDefinition, OperationRunContext } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of the lifecycle side of workflows.routes.ts (admins):
 * read a workflow's dossier and revisions, check what a change would affect, then validate, publish,
 * unpublish, disable, re-enable, archive or delete it. `core.workflows.list` (the lookup) is in
 * workflow-runtime.routes.descriptions.ts. Designing a workflow (draft operations, designer view,
 * import, duplicate, simulation, reference catalog, secrets, revision migration) stays undescribed (Q3).
 *
 * Each change carries the definition's current `stateVersion` or `draftVersion` (optimistic locking).
 * EndO does not know them, so each change reads the designer projection first and sends the version
 * it just read.
 */

const definitionId = { type: 'integer', description: 'Workflow id (from core.workflows.list).', minimum: 1 } as const;
const idInput = { type: 'object', properties: { definitionId }, required: ['definitionId'], additionalProperties: false } as const;
const projectionRoute = { method: 'GET', path: '/api/workflows/definitions/:definitionId/projection' } as const;

type ProjectionBody = { projection?: { definition?: { stateVersion?: number }; draftVersion?: number } };

const base = (args: Record<string, unknown>) => `/api/workflows/definitions/${encodeURIComponent(String(args.definitionId))}`;

/** Reads the projection, then posts `action` with the version it names. */
const withVersion = (action: string, version: 'state' | 'draft') => async (
  args: Record<string, unknown>,
  { dispatch }: OperationRunContext,
): Promise<DispatchResponse> => {
  const read = await dispatch({ method: 'GET', path: `${base(args)}/projection` });
  if (read.statusCode >= 300) return read;
  const projection = (read.body as ProjectionBody | null)?.projection;
  const value = version === 'state' ? projection?.definition?.stateVersion : projection?.draftVersion;
  if (typeof value !== 'number') return { statusCode: 404, body: { error: 'Workflow not found.' } };
  const body = version === 'state' ? { expectedDefinitionStateVersion: value } : { expectedDraftVersion: value };
  return dispatch({ method: 'POST', path: `${base(args)}/${action}`, body });
};

const change = (
  id: string,
  action: string,
  version: 'state' | 'draft',
  text: { summary: string; purpose: string },
  extra: Partial<OperationDefinition> = {},
): OperationDefinition => coreOperation(id, {
  routes: [projectionRoute, { method: 'POST', path: `/api/workflows/definitions/:definitionId/${action}` }],
  ...text,
  input: idInput,
  risk: 'sensitive',
  run: withVersion(action, version),
  ...extra,
});

export const WORKFLOW_DEFINITION_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.workflows.dossier', {
    routes: [{ method: 'GET', path: '/api/workflows/definitions/:definitionId/dossier' }],
    summary: 'Reads the dossier of a workflow: status, published revision, size, who made and changed it, and its last validation.',
    purpose: 'Answer "is the leave workflow published", "who changed it last".',
    input: idInput,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflows.revisions', {
    routes: [{ method: 'GET', path: '/api/workflows/definitions/:definitionId/revisions' }],
    summary: 'Lists the published revisions of a workflow, newest first.',
    purpose: 'See the publishing history of a workflow.',
    input: {
      type: 'object',
      properties: {
        definitionId,
        pageSize: { type: 'integer', description: 'Rows per page.', minimum: 1, maximum: 100 },
        cursor: { type: 'string', description: 'nextCursor of the previous page.', maxLength: 200 },
      },
      required: ['definitionId'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflows.publishDiff', {
    routes: [{ method: 'GET', path: '/api/workflows/definitions/:definitionId/publish-diff' }],
    summary: 'Shows what publishing the draft would change compared with the published workflow.',
    purpose: 'Check the changes before publishing.',
    input: idInput,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflows.unpublishImpact', {
    routes: [{ method: 'GET', path: '/api/workflows/definitions/:definitionId/unpublish-impact' }],
    summary: 'Shows what unpublishing a workflow would affect, such as runs still going.',
    purpose: 'Check before unpublishing.',
    input: idInput,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflows.deleteImpact', {
    routes: [{ method: 'GET', path: '/api/workflows/definitions/:definitionId/delete-impact' }],
    summary: 'Shows what deleting a workflow would affect.',
    purpose: 'Check before deleting.',
    input: idInput,
    risk: 'read',
    tags: ['idempotent'],
  }),
  change('core.workflows.validate', 'validate', 'draft', {
    summary: 'Checks the draft of a workflow for errors and saves the report.',
    purpose: 'Find out whether a workflow can be published.',
  }, { risk: 'write', tags: ['idempotent'] }),
  change('core.workflows.publish', 'publish', 'draft', {
    summary: 'Publishes the draft of a workflow as a new revision; new runs use it (admins).',
    purpose: 'Put workflow changes live.',
  }),
  change('core.workflows.unpublish', 'unpublish', 'state', {
    summary: 'Unpublishes a workflow so no new run can start (admins).',
    purpose: 'Take a workflow out of use. Check core.workflows.unpublishImpact first.',
  }),
  change('core.workflows.disable', 'disable', 'state', {
    summary: 'Disables a workflow for now (admins).',
    purpose: 'Stop a workflow temporarily; core.workflows.reEnable turns it back on.',
  }),
  change('core.workflows.reEnable', 're-enable', 'state', {
    summary: 'Turns a disabled workflow back on (admins).',
    purpose: 'Resume a workflow that was disabled.',
  }),
  change('core.workflows.archive', 'archive', 'state', {
    summary: 'Archives a workflow that is no longer used (admins).',
    purpose: 'Retire an old workflow while keeping its history.',
  }),
  change('core.workflows.delete', 'delete', 'state', {
    summary: 'Deletes a workflow for good (admins).',
    purpose: 'Remove a workflow. Check core.workflows.deleteImpact first; prefer core.workflows.archive.',
  }, { tags: ['destructive'] }),
];
