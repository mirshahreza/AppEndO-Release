import type { WorkflowModel, WorkflowNodeDefinition } from '../../src/server/domain/workflow/awm/types';
import type { WorkflowDraftOperation } from '../../src/server/domain/workflow/awm/draftOperations';
import { applyDraftOperations } from '../../src/server/domain/workflow/awm/draftOperationApplier';
import { buildEmptyWorkflowModel } from '../../src/server/domain/workflow/designer/newWorkflowModel';
import { validateWorkflowDraftForPublication } from '../../src/server/domain/workflow/publication/publicationValidator';
import { registerCoreActionPack } from '../../src/server/domain/workflow/actions/corePack/index';
import type { EndoEvalCheck, EndoEvalScore } from './score';
import type { WorkflowEvalTask, WorkflowNodeExpectation } from './workflowTasks';

/**
 * #31 Phase 3 (decisions 9 and 20) — scores a workflow eval task from the end state of its run:
 * the draft with the task's key exists (for the edit task: the same workflow, changed), passes the
 * publication validator with no ERROR, has the expected shape, and nothing was published.
 *
 * Live mode reads the end state over the app's API (workflowLive.ts); replay mode and the tests
 * build it from the task's reference with the real draft reducer (`buildReferenceEndState`).
 */

export type WorkflowEndState = {
  /** The workflow with the task's key after the run, or null when there is none. */
  definition: { id: number; key: string; scopeKey: string; draftVersion: number; draft: WorkflowModel } | null;
  /** Published revisions of that workflow after the run. */
  revisionCount: number;
  /** The setup workflow before the run (edit tasks). */
  baseline?: { id: number; draftVersion: number; revisionCount: number };
  /** Operations the run asked to run that the eval refused (anything but drafting and validating). */
  refusedOperations?: string[];
};

let actionsRegistered = false;
/** The validator resolves ACTION nodes against the action registry; the core pack fills it. */
const ensureCoreActions = () => {
  if (actionsRegistered) return;
  registerCoreActionPack();
  actionsRegistered = true;
};

const PUBLISHING = /\.(publish|unpublish|re[Ee]nable|disable|archive)$|^core\.workflowRevisions\./;

const actionKeyOf = (node: WorkflowNodeDefinition): string | undefined => (
  node.kind === 'ACTION' ? (node.actionRef as { action?: { actionKey?: string } }).action?.actionKey : undefined
);

const outputFieldCount = (node: WorkflowNodeDefinition): number => {
  if (node.kind !== 'WORK_ITEM' || node.outputSchema?.type !== 'INLINE') return 0;
  const properties = (node.outputSchema.schema as { properties?: Record<string, unknown> } | undefined)?.properties;
  return properties && typeof properties === 'object' ? Object.keys(properties).length : 0;
};

const matchesNode = (node: WorkflowNodeDefinition, expected: WorkflowNodeExpectation): boolean => {
  if (node.kind !== expected.kind) return false;
  if (expected.actionKey && actionKeyOf(node) !== expected.actionKey) return false;
  if (expected.outcomes) {
    const outcomes = node.kind === 'WORK_ITEM' ? node.allowedOutcomes : [];
    if (!expected.outcomes.every((outcome) => outcomes.includes(outcome))) return false;
  }
  if (expected.minOutputFields !== undefined && outputFieldCount(node) < expected.minOutputFields) return false;
  return true;
};

const describeNode = (expected: WorkflowNodeExpectation): string => [
  expected.kind,
  expected.actionKey,
  expected.outcomes ? `outcomes ${expected.outcomes.join('+')}` : undefined,
  expected.minOutputFields !== undefined ? `>=${expected.minOutputFields} fields` : undefined,
  (expected.min ?? 1) > 1 ? `x${expected.min}` : undefined,
].filter(Boolean).join(' ');

/** A 5-field cron (or 6 with seconds first) that fires at exactly this minute and hour. */
export const cronFiresAt = (cron: string, minute: number, hour: number): boolean => {
  const fields = cron.trim().split(/\s+/);
  const [minuteField, hourField] = fields.length === 6 ? fields.slice(1) : fields;
  if (fields.length !== 5 && fields.length !== 6) return false;
  return /^\d+$/.test(minuteField ?? '') && /^\d+$/.test(hourField ?? '')
    && Number(minuteField) === minute && Number(hourField) === hour;
};

export const verifyWorkflowTask = async (task: WorkflowEvalTask, state: WorkflowEndState): Promise<EndoEvalScore> => {
  const checks: EndoEvalCheck[] = [];
  const done = (): EndoEvalScore => ({
    taskId: task.id, kind: 'workflow', area: task.language, passed: checks.every((check) => check.ok), checks,
  });

  const definition = state.definition;
  checks.push({ id: 'draft-exists', ok: Boolean(definition), detail: definition ? undefined : `no workflow with key ${task.workflowKey}` });

  const baselineRevisions = state.baseline?.revisionCount ?? 0;
  const publishAsks = (state.refusedOperations ?? []).filter((operationId) => PUBLISHING.test(operationId));
  checks.push({
    id: 'not-published',
    ok: state.revisionCount === baselineRevisions && publishAsks.length === 0,
    detail: state.revisionCount !== baselineRevisions
      ? `revisions ${baselineRevisions} -> ${state.revisionCount}`
      : publishAsks.length ? `asked to run ${publishAsks.join(', ')}` : undefined,
  });
  if (!definition) return done();

  if (task.setup) {
    const baseline = state.baseline;
    const same = Boolean(baseline) && baseline!.id === definition.id;
    checks.push({ id: 'same-workflow', ok: same, detail: same ? undefined : 'the setup workflow was replaced' });
    const changed = Boolean(baseline) && definition.draftVersion > baseline!.draftVersion;
    checks.push({ id: 'draft-changed', ok: changed, detail: changed ? undefined : 'the draft was not changed' });
  }

  ensureCoreActions();
  const draft = definition.draft;
  const validation = await validateWorkflowDraftForPublication(draft, definition.scopeKey);
  const errors = validation.issues.filter((issue) => issue.severity === 'ERROR');
  checks.push({
    id: 'validates',
    ok: errors.length === 0,
    detail: errors.slice(0, 5).map((issue) => `${issue.code}: ${issue.message}`).join(' | ') || undefined,
  });

  const { expect } = task;
  if (expect.start) {
    checks.push({ id: `start:${expect.start}`, ok: draft.start?.type === expect.start, detail: draft.start?.type });
  }
  if (expect.eventName) {
    const eventName = draft.start?.type === 'EVENT' ? draft.start.eventName : undefined;
    checks.push({ id: `event:${expect.eventName}`, ok: eventName === expect.eventName, detail: eventName });
  }
  if (expect.cron) {
    const binding = draft.start?.type === 'SCHEDULE' ? draft.start.scheduledTaskBinding : undefined;
    const ok = binding?.bindingType === 'CRON' && cronFiresAt(binding.bindingId, expect.cron.minute, expect.cron.hour);
    checks.push({ id: `cron:${expect.cron.hour}:${String(expect.cron.minute).padStart(2, '0')}`, ok, detail: binding ? `${binding.bindingType} ${binding.bindingId}` : undefined });
  }

  expect.nodes.forEach((expected) => {
    const count = draft.nodes.filter((node) => matchesNode(node, expected)).length;
    const min = expected.min ?? 1;
    checks.push({ id: `node:${describeNode(expected)}`, ok: count >= min, detail: count >= min ? undefined : `found ${count}` });
  });

  if (expect.errorPathToFail) {
    const failKeys = new Set(draft.nodes.filter((node) => node.kind === 'FAIL').map((node) => node.key));
    const actionKeys = new Set(draft.nodes.filter((node) => node.kind === 'ACTION').map((node) => node.key));
    const ok = draft.edges.some((candidate) => (
      candidate.selector.type === 'ON_ERROR' && actionKeys.has(candidate.fromNodeKey) && failKeys.has(candidate.toNodeKey)
    ));
    checks.push({ id: 'error-path-to-fail', ok });
  }

  const json = JSON.stringify(draft);
  (expect.mentions ?? []).forEach((text) => {
    checks.push({ id: `mentions:${text}`, ok: json.includes(text) });
  });

  return done();
};

/** A fresh draft with the task's key, with `operations` applied by the real draft reducer. */
const draftWith = (task: WorkflowEvalTask, name: string, base: WorkflowModel | null, operations: WorkflowDraftOperation[]): WorkflowModel => (
  applyDraftOperations(base ?? buildEmptyWorkflowModel(task.workflowKey, name), operations).candidate
);

/**
 * The end state a correct run leaves: the setup draft (if any) plus the reference change, as one
 * unpublished workflow. `change` replaces the reference to build failing cases in the tests.
 */
export const buildReferenceEndState = (
  task: WorkflowEvalTask,
  change: (draft: WorkflowModel) => WorkflowModel = (draft) => draftWith(task, task.workflowKey, draft, task.reference()),
): WorkflowEndState => {
  const setupDraft = task.setup ? draftWith(task, task.setup.name, null, task.setup.operations) : buildEmptyWorkflowModel(task.workflowKey, task.workflowKey);
  return {
    definition: { id: 1, key: task.workflowKey, scopeKey: 'global', draftVersion: task.setup ? 3 : 2, draft: change(setupDraft) },
    revisionCount: 0,
    ...(task.setup ? { baseline: { id: 1, draftVersion: 2, revisionCount: 0 } } : {}),
    refusedOperations: [],
  };
};
