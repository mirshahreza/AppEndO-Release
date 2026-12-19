import { beforeAll, describe, expect, it } from 'vitest';
import { WORKFLOW_AUTHORING_OPERATIONS } from '../../../routes/workflow-authoring.routes.descriptions';
import { WORKFLOW_DEFINITION_OPERATIONS } from '../../../routes/workflows.routes.descriptions';
import { checkOperationVisibility, type DispatchRequest, type OperationDefinition } from '../operationRegistry';
import { createRouteAccessChecker } from '../routeAccess';
import { findNonOperationRoute } from '../nonOperationRoutes';
import { checkDescriptionBar, operationTextsByCulture } from '../descriptionBar';
import { validateJsonSchema } from '../../../utils/jsonSchemaValidate';
import { applyDraftOperations } from '../../../domain/workflow/awm/draftOperationApplier';
import { validateWorkflowDraftForPublication } from '../../../domain/workflow/publication/publicationValidator';
import { registerCoreActionPack } from '../../../domain/workflow/actions/corePack/index';
import { buildEmptyWorkflowModel } from '../../../domain/workflow/designer/newWorkflowModel';
import { WORKFLOW_AUTHORING_EXAMPLES, WORKFLOW_AUTHORING_GUIDE } from '../../../domain/workflow/designer/workflowAuthoringGuide';
import { operationCultureBundles } from '../../../../../scripts/ci/apiCatalogDescriptionBar';

/** #31 Phase 3 (decision 9) — the assistant drafts workflows from chat; publishing stays approval-gated. */

const byId = (id: string): OperationDefinition => {
  const operation = [...WORKFLOW_AUTHORING_OPERATIONS, ...WORKFLOW_DEFINITION_OPERATIONS].find((item) => item.id === id);
  if (!operation) throw new Error(`missing ${id}`);
  return operation;
};

const NEW_IDS = ['core.workflowDesign.authoringGuide', 'core.workflowDesign.referenceCatalog', 'core.workflowDesign.applyDraftOperations'];

beforeAll(() => {
  registerCoreActionPack();
});

describe('workflow authoring operations', () => {
  it('describes the draft routes and keeps only the compile step as plumbing', () => {
    expect(findNonOperationRoute('POST', '/api/workflows/definitions/:definitionId/draft-operations')).toBeUndefined();
    expect(findNonOperationRoute('POST', '/api/workflows/definitions/:definitionId/reference-catalog')).toBeUndefined();
    expect(findNonOperationRoute('POST', '/api/workflows/reference-catalog/compile')?.reason).toBe('plumbing');
  });

  it('meets the description bar', () => {
    const bundles = operationCultureBundles();
    const problems = NEW_IDS.flatMap((id) => {
      const operation = byId(id);
      return checkDescriptionBar(operation, operationTextsByCulture(operation, (key, cultureId) => bundles[cultureId][key]));
    });
    expect(problems).toEqual([]);
  });

  it('changes only the draft; validate and publish are never read, so publishing always asks', () => {
    expect(byId('core.workflowDesign.authoringGuide').risk).toBe('read');
    expect(byId('core.workflowDesign.referenceCatalog').risk).toBe('write');
    expect(byId('core.workflowDesign.applyDraftOperations').risk).toBe('write');
    expect(byId('core.workflows.validate').risk).not.toBe('read');
    expect(byId('core.workflows.publish').risk).toBe('sensitive');
  });

  it('is visible to an admin and to no one else', async () => {
    const canAccessRoute = createRouteAccessChecker(async () => []);
    const catalogState = { enabled: true, attachedCatalogIds: new Set(['core']) };
    for (const id of NEW_IDS) {
      const operation = byId(id);
      expect(await checkOperationVisibility({ operation, catalogState, canAccessRoute, principal: { isAdmin: true, userId: 1, roles: ['ADMIN'] } }))
        .toEqual({ visible: true });
      expect(await checkOperationVisibility({ operation, catalogState, canAccessRoute, principal: { isAdmin: false, userId: 2, roles: ['USER'] } }))
        .toEqual({ visible: false, reason: 'no_access' });
    }
  });

  it('takes a worked example as input and posts it with the current draft version', async () => {
    const operation = byId('core.workflowDesign.applyDraftOperations');
    const example = WORKFLOW_AUTHORING_EXAMPLES[0]!;
    const args = { definitionId: 7, operationsJson: JSON.stringify(example.operations) };
    expect(validateJsonSchema(operation.input, args).valid).toBe(true);

    const calls: DispatchRequest[] = [];
    const dispatch = async (request: DispatchRequest) => {
      calls.push(request);
      return request.method === 'GET'
        ? { statusCode: 200, body: { projection: { draftVersion: 4 } } }
        : { statusCode: 200, body: { success: true } };
    };
    expect((await operation.run!(args, { dispatch })).statusCode).toBe(200);
    expect(calls[1]).toEqual({
      method: 'POST',
      path: '/api/workflows/definitions/7/draft-operations',
      body: { expectedDraftVersion: 4, operations: example.operations },
    });
    expect((await operation.run!({ definitionId: 7, operationsJson: '{"type":"ADD_NODE"}' }, { dispatch })).statusCode).toBe(400);
    expect((await operation.run!({ definitionId: 7, operationsJson: 'not json' }, { dispatch })).statusCode).toBe(400);
  });

  it('asks the reference catalog with the picker context', async () => {
    const calls: DispatchRequest[] = [];
    await byId('core.workflowDesign.referenceCatalog').run!(
      { definitionId: 3, consumerNodeKey: 'notify-approved', query: 'input' },
      { dispatch: async (request) => { calls.push(request); return { statusCode: 200, body: {} }; } },
    );
    expect(calls).toEqual([{
      method: 'POST',
      path: '/api/workflows/definitions/3/reference-catalog',
      query: { q: 'input' },
      body: { consumerNodeKey: 'notify-approved', isWaitEventContext: false, isWorkItemOutputContext: false, isOutputAssignmentContext: false, isForEachItemContext: false },
    }]);
  });
});

describe('workflow authoring guide', () => {
  it('covers an approval, a scheduled job and an event trigger, each shown as its exact list', () => {
    expect(WORKFLOW_AUTHORING_EXAMPLES.map((example) => example.key)).toEqual(['approval', 'scheduled-job', 'record-created']);
    for (const example of WORKFLOW_AUTHORING_EXAMPLES) {
      for (const operation of example.operations) expect(WORKFLOW_AUTHORING_GUIDE).toContain(JSON.stringify(operation));
    }
    expect(WORKFLOW_AUTHORING_GUIDE.split('\n').length).toBeLessThanOrEqual(150);
  });

  it.each(WORKFLOW_AUTHORING_EXAMPLES.map((example) => [example.key, example] as const))(
    '%s applies to a fresh draft and passes the publication validator',
    async (_key, example) => {
      const draft = buildEmptyWorkflowModel(`guide-${example.key}`, example.title);
      const { candidate } = applyDraftOperations(draft, example.operations);
      const result = await validateWorkflowDraftForPublication(candidate, 'global');
      expect(result.issues.filter((issue) => issue.severity === 'ERROR')).toEqual([]);
      expect(result.status).toBe('PASSED');
    },
  );
});
