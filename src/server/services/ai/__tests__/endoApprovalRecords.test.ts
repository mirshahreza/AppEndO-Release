import { describe, expect, it } from 'vitest';
import { validateWorkflowDraftForPublication } from '../../../domain/workflow/publication/publicationValidator';
import { registerCoreActionPack } from '../../../domain/workflow/actions/corePack';
import { buildEndoApprovalWorkflowModel, registerEndoApprovalAction } from '../endoApprovalRecords';

describe('#31 EndO approval workflow', () => {
  it('is a valid workflow the engine can publish', async () => {
    registerCoreActionPack();
    registerEndoApprovalAction();
    const result = await validateWorkflowDraftForPublication(buildEndoApprovalWorkflowModel(), 'global');
    expect(result.issues.filter((issue) => issue.severity === 'ERROR')).toEqual([]);
    expect(result.status).toBe('PASSED');
    expect(result.actionBindings).toHaveLength(1);
  });
});
