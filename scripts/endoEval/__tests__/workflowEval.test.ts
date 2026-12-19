import { describe, expect, it } from 'vitest';
import type { WorkflowModel } from '../../../src/server/domain/workflow/awm/types';
import { applyDraftOperations } from '../../../src/server/domain/workflow/awm/draftOperationApplier';
import { WORKFLOW_EVAL_KEY_PREFIX, WORKFLOW_EVAL_TASKS, type WorkflowEvalTask } from '../workflowTasks';
import { buildReferenceEndState, cronFiresAt, verifyWorkflowTask, type WorkflowEndState } from '../workflowVerify';
import { summarizeByKind, type EndoEvalScore } from '../score';

/** #31 Phase 3 (decisions 9 and 20) — the workflow eval's tasks and verifier, offline (no model, no server). */

const task = (id: string): WorkflowEvalTask => {
  const found = WORKFLOW_EVAL_TASKS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
};

/** The reference draft of a task, then `edit` on a copy of it. */
const editedState = (id: string, edit: (draft: WorkflowModel) => void): WorkflowEndState => {
  const target = task(id);
  return buildReferenceEndState(target, (draft) => {
    const candidate = applyDraftOperations(draft, target.reference()).candidate;
    edit(candidate);
    return candidate;
  });
};

const failed = (score: EndoEvalScore) => score.checks.filter((check) => !check.ok).map((check) => check.id);

describe('workflow eval tasks', () => {
  it('has 6 tasks, 3 Persian and 3 English, each on its own eval key', () => {
    expect(WORKFLOW_EVAL_TASKS).toHaveLength(6);
    expect(WORKFLOW_EVAL_TASKS.filter((candidate) => candidate.language === 'fa')).toHaveLength(3);
    expect(WORKFLOW_EVAL_TASKS.filter((candidate) => candidate.language === 'en')).toHaveLength(3);
    expect(new Set(WORKFLOW_EVAL_TASKS.map((candidate) => candidate.id)).size).toBe(6);
    expect(new Set(WORKFLOW_EVAL_TASKS.map((candidate) => candidate.workflowKey)).size).toBe(6);
    for (const candidate of WORKFLOW_EVAL_TASKS) {
      expect(candidate.workflowKey.startsWith(WORKFLOW_EVAL_KEY_PREFIX)).toBe(true);
      expect(candidate.prompt).toContain(candidate.workflowKey);
    }
  });

  it('includes an edit of an existing draft', () => {
    expect(WORKFLOW_EVAL_TASKS.filter((candidate) => candidate.setup)).toHaveLength(1);
  });

  it.each(WORKFLOW_EVAL_TASKS.map((candidate) => [candidate.id, candidate] as const))(
    'reference end state of %s passes the verifier',
    async (_id, candidate) => {
      const score = await verifyWorkflowTask(candidate, buildReferenceEndState(candidate));
      expect(failed(score)).toEqual([]);
      expect(score).toMatchObject({ kind: 'workflow', area: candidate.language, passed: true });
    },
  );
});

describe('workflow eval verifier', () => {
  it('fails when no draft with the key exists', async () => {
    const score = await verifyWorkflowTask(task('wf-en-event-notify'), { definition: null, revisionCount: 0 });
    expect(score.passed).toBe(false);
    expect(failed(score)).toEqual(['draft-exists']);
  });

  it('fails an invalid draft (a node no path reaches)', async () => {
    const state = editedState('wf-en-event-notify', (draft) => {
      draft.nodes.push({ kind: 'FAIL', key: 'orphan', errorCode: { op: 'LITERAL', value: 'X' }, safeMessage: { op: 'LITERAL', value: 'x' } });
    });
    const score = await verifyWorkflowTask(task('wf-en-event-notify'), state);
    expect(failed(score)).toEqual(['validates']);
  });

  it('fails an approval with no REJECT outcome', async () => {
    const state = editedState('wf-fa-leave-approval', (draft) => {
      const approval = draft.nodes.find((node) => node.kind === 'WORK_ITEM');
      if (approval?.kind === 'WORK_ITEM') {
        approval.allowedOutcomes = ['APPROVE'];
        approval.requireReasonOutcomes = [];
      }
      draft.nodes = draft.nodes.filter((node) => node.key !== 'notify-rejected');
      draft.edges = draft.edges.filter((edge) => edge.key !== 'rejected' && edge.key !== 'rejected-end');
    });
    const score = await verifyWorkflowTask(task('wf-fa-leave-approval'), state);
    expect(failed(score)).toEqual(['node:WORK_ITEM outcomes APPROVE+REJECT']);
  });

  it('fails a two-level approval with one level only', async () => {
    const state = editedState('wf-en-two-level-approval', (draft) => {
      draft.nodes = draft.nodes.filter((node) => node.key !== 'finance-approval');
      draft.edges = draft.edges
        .filter((edge) => !edge.key.startsWith('finance-'))
        .map((edge) => (edge.key === 'manager-approved' ? { ...edge, toNodeKey: 'notify-approved' } : edge));
    });
    const score = await verifyWorkflowTask(task('wf-en-two-level-approval'), state);
    expect(failed(score)).toEqual(['node:WORK_ITEM outcomes APPROVE+REJECT x2', 'mentions:FINANCE']);
  });

  it('fails a daily job at the wrong hour or with no error path', async () => {
    const wrongHour = editedState('wf-en-daily-job', (draft) => {
      if (draft.start.type === 'SCHEDULE') draft.start.scheduledTaskBinding.bindingId = '0 7 * * *';
    });
    expect(failed(await verifyWorkflowTask(task('wf-en-daily-job'), wrongHour))).toEqual(['cron:8:00']);

    const noErrorPath = editedState('wf-en-daily-job', (draft) => {
      draft.edges = draft.edges.filter((edge) => edge.selector.type !== 'ON_ERROR');
      draft.nodes = draft.nodes.filter((node) => node.kind !== 'FAIL');
    });
    expect(failed(await verifyWorkflowTask(task('wf-en-daily-job'), noErrorPath))).toEqual(['node:FAIL', 'error-path-to-fail']);
  });

  it('fails a form task whose work item collects fewer than two fields', async () => {
    const state = editedState('wf-fa-data-entry', (draft) => {
      const form = draft.nodes.find((node) => node.kind === 'WORK_ITEM');
      if (form?.kind === 'WORK_ITEM') form.outputSchema = { type: 'INLINE', schema: { type: 'object', properties: { phone: { type: 'string' } } } };
    });
    expect(failed(await verifyWorkflowTask(task('wf-fa-data-entry'), state))).toEqual(['node:WORK_ITEM >=2 fields']);
  });

  it('fails when the workflow was published by mistake, or a publish was asked for', async () => {
    const target = task('wf-en-event-notify');
    const published = { ...buildReferenceEndState(target), revisionCount: 1 };
    expect(failed(await verifyWorkflowTask(target, published))).toEqual(['not-published']);

    const asked = { ...buildReferenceEndState(target), refusedOperations: ['core.workflows.publish'] };
    const score = await verifyWorkflowTask(target, asked);
    expect(failed(score)).toEqual(['not-published']);
    expect(score.checks.find((check) => check.id === 'not-published')?.detail).toContain('core.workflows.publish');
  });

  it('does not count a refused operation that is not publishing', async () => {
    const target = task('wf-en-event-notify');
    const state = { ...buildReferenceEndState(target), refusedOperations: ['core.users.list'] };
    expect((await verifyWorkflowTask(target, state)).passed).toBe(true);
  });

  it('fails the edit task when the setup workflow was replaced or left unchanged', async () => {
    const target = task('wf-fa-edit-add-step');
    const reference = buildReferenceEndState(target);
    const replaced = { ...reference, definition: { ...reference.definition!, id: 2 } };
    expect(failed(await verifyWorkflowTask(target, replaced))).toEqual(['same-workflow']);

    const untouched = buildReferenceEndState(target, (draft) => draft);
    const unchanged = { ...untouched, definition: { ...untouched.definition!, draftVersion: 2 } };
    expect(failed(await verifyWorkflowTask(target, unchanged))).toEqual(['draft-changed', 'node:ACTION communication.email-send']);
  });

  it('reads a cron at the exact minute and hour, with or without seconds', () => {
    expect(cronFiresAt('0 8 * * *', 0, 8)).toBe(true);
    expect(cronFiresAt('00 08 * * *', 0, 8)).toBe(true);
    expect(cronFiresAt('0 0 8 * * *', 0, 8)).toBe(true);
    expect(cronFiresAt('0 20 * * *', 0, 8)).toBe(false);
    expect(cronFiresAt('*/5 8 * * *', 0, 8)).toBe(false);
    expect(cronFiresAt('0 8', 0, 8)).toBe(false);
  });
});

describe('eval report by kind', () => {
  it('gives each kind its own pass rate', () => {
    const score = (kind: EndoEvalScore['kind'], passed: boolean): EndoEvalScore => ({ taskId: 'x', kind, area: 'a', passed, checks: [] });
    expect(summarizeByKind([score('coding', true), score('workflow', true), score('workflow', false)])).toEqual([
      { kind: 'coding', passed: 1, total: 1, passRate: 1 },
      { kind: 'workflow', passed: 1, total: 2, passRate: 0.5 },
    ]);
    expect(summarizeByKind([score('workflow', false)])).toEqual([{ kind: 'workflow', passed: 0, total: 1, passRate: 0 }]);
  });
});
