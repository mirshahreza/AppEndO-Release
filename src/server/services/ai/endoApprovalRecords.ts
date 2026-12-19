import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import {
  configureEndoApprovalRecords,
  settleEndoApprovalFromRecord,
  type EndoApprovalKind,
  type EndoApprovalRecordInput,
  type EndoApprovalRecordStore,
} from '../../../core/ai/tools/native/endoApprovalBroker';
import { logger } from '../../../core/logging/Logger';
import type { CanonicalExpression, CanonicalMappingValue, JsonValue, WorkflowModel } from '../../domain/workflow/awm/types';
import { getActionDefinition, registerActionDefinition, registerActionProvider, resolveExactProvider } from '../../domain/workflow/actions/registry';
import type { ActionDefinition, ActionExecutor } from '../../domain/workflow/actions/types';
import { inlineSchema } from '../../domain/workflow/actions/corePack/inlineSchema';
import { buildEmptyWorkflowModel } from '../../domain/workflow/designer/newWorkflowModel';
import { cancelInstance } from '../../domain/workflow/engine/operationalCommands';
import { startWorkflowInstance } from '../../domain/workflow/engine/startService';
import { dispatchNode } from '../../domain/workflow/engine/dispatchService';
import { completeWorkItem } from '../../domain/workflow/engine/workItemService';
import { publishWorkflowDefinition } from '../../domain/workflow/publication/workflowPublicationService';
import {
  createWorkflowDefinition,
  findWorkflowDefinitionByScopeAndKey,
  getWorkflowDefinitionById,
} from '../../domain/workflow/workflowDefinitionRepository';
import { getWorkflowRevisionById, listWorkflowRevisionsByDefinition } from '../../domain/workflow/workflowRevisionRepository';
import { listNodeInstancesForInstance } from '../../domain/workflow/workflowNodeInstanceRepository';
import { getWorkItemById } from '../../domain/workflow/workItemRepository';
import { getWorkflowInstanceById } from '../../domain/workflow/workflowInstanceRepository';
import { getWorkflowInstanceModel, getWorkItemModel } from '../../domain/workflow/workflowSequelizeModels';
import { deleteWorkflowInstancesCascade } from '../../domain/workflow/workflowCascadeDelete';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { readAgentRun } from './agentRuns';
import { resolveCredentialMasterKey } from '../../domain/security/credentialVault/credentialCrypto';
import { onEndoApprovalSettled } from './agentRunApprovals';

/**
 * #31 Phase 1 — an EndO approval is a Workflow Engine work item in the run owner's Personal Inbox.
 *
 * One system workflow (`endo-agent-approval-v1`, created and published on first use):
 * START → approval work item (APPROVED / DENIED, assigned to the run's user) → the
 * `endo.approval-decided` action → END. The action runs right after the user decides, from the
 * chat card or the Inbox, and hands the signed decision to the run, which waits on its record
 * (`waiting_approval`) and goes on once all its approvals are decided.
 */

export const ENDO_APPROVAL_WORKFLOW_KEY = 'endo-agent-approval-v1';
const APPROVAL_NODE = 'approval';
const DECIDED_NODE = 'decided';
const ACTION_KEY = 'endo.approval-decided';
const ACTION_VERSION = '1';

const input = (field: string): CanonicalExpression => ({
  op: 'PATH',
  path: { root: { type: 'WORKFLOW_INPUT' }, segments: [field] },
});
const fromInput = (field: string): CanonicalMappingValue => ({ type: 'EXPRESSION', expression: input(field) });

export const buildEndoApprovalWorkflowModel = (): WorkflowModel => {
  const base = buildEmptyWorkflowModel(ENDO_APPROVAL_WORKFLOW_KEY, 'EndO approval (system)');
  return {
    ...base,
    inputSchema: {
      type: 'INLINE',
      schema: {
        type: 'object',
        required: ['approvalId', 'userId', 'kind', 'subject', 'detailHash', 'signature', 'assignee', 'title'],
        properties: {
          approvalId: { type: 'string' },
          userId: { type: 'integer' },
          kind: { type: 'string' },
          subject: { type: 'string' },
          detail: { type: 'string' },
          form: { type: 'object' },
          detailHash: { type: 'string' },
          signature: { type: 'string' },
          runId: { type: 'string' },
          assignee: { type: 'object' },
          title: { type: 'string' },
          summary: { type: 'string' },
        },
      },
    },
    start: { type: 'MANUAL_API', targetNodeKey: APPROVAL_NODE },
    nodes: [
      {
        kind: 'WORK_ITEM',
        key: APPROVAL_NODE,
        workItemType: 'APPROVAL',
        assignment: { strategy: 'EXPRESSION', expression: input('assignee') },
        allowedOutcomes: ['APPROVED', 'DENIED'],
        title: input('title'),
        summary: input('summary'),
        input: {
          type: 'OBJECT',
          fields: {
            kind: fromInput('kind'),
            subject: fromInput('subject'),
            detail: fromInput('detail'),
            form: fromInput('form'),
            runId: fromInput('runId'),
          },
        },
        outputSchema: { type: 'INLINE', schema: { type: 'object' } },
      },
      {
        kind: 'ACTION',
        key: DECIDED_NODE,
        actionRef: {
          type: 'EXACT_PROVIDER',
          action: { actionKey: ACTION_KEY, actionVersion: ACTION_VERSION },
          providerId: 'core',
          providerVersion: '1',
        },
        config: { type: 'OBJECT', fields: {} },
        // Handing the decision over cannot fail for a reason a retry would fix.
        retryPolicy: { maxAttempts: 1, strategy: 'FIXED', initialDelayMs: 1_000, retryOn: [] },
        input: {
          type: 'OBJECT',
          fields: {
            approvalId: fromInput('approvalId'),
            userId: fromInput('userId'),
            kind: fromInput('kind'),
            subject: fromInput('subject'),
            detailHash: fromInput('detailHash'),
            signature: fromInput('signature'),
            outcome: {
              type: 'EXPRESSION',
              expression: { op: 'PATH', path: { root: { type: 'NODE_OUTPUT', nodeKey: APPROVAL_NODE }, segments: ['outcome'] } },
            },
          },
        },
      },
      { kind: 'END', key: 'end', output: { type: 'OBJECT', fields: {} } },
    ],
    edges: [
      { key: 'approved', fromNodeKey: APPROVAL_NODE, toNodeKey: DECIDED_NODE, selector: { type: 'WORK_ITEM_OUTCOME', outcomeKey: 'APPROVED' } },
      { key: 'denied', fromNodeKey: APPROVAL_NODE, toNodeKey: DECIDED_NODE, selector: { type: 'WORK_ITEM_OUTCOME', outcomeKey: 'DENIED' } },
      { key: 'done', fromNodeKey: DECIDED_NODE, toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } },
    ],
  };
};

const decidedDefinition: ActionDefinition = {
  key: ACTION_KEY,
  version: ACTION_VERSION,
  contributor: { type: 'CORE', id: 'core' },
  configSchema: inlineSchema(),
  inputSchema: inlineSchema({
    type: 'object',
    properties: {
      approvalId: { type: 'string' },
      userId: { type: 'integer' },
      kind: { type: 'string' },
      subject: { type: 'string' },
      detailHash: { type: 'string' },
      signature: { type: 'string' },
      outcome: { type: 'string' },
    },
    required: ['approvalId', 'userId', 'kind', 'subject', 'detailHash', 'signature', 'outcome'],
  }),
  outputSchema: inlineSchema({ type: 'object', properties: { result: { type: 'string' } } }),
  executionTimeoutMs: 10_000,
  idempotency: { guarantee: 'NONE' },
  cancellationSupport: 'NONE',
  sideEffectClass: 'PURE',
  riskClass: 'LOW',
  requiredCapabilities: [],
  requiredPermissions: [],
  secretReferenceFields: [],
  availability: 'AVAILABLE',
  executionMode: 'DETERMINISTIC',
  tags: ['system', 'endo'],
};

/** Hands the decision to the run waiting for it; settling twice is harmless (it is saved once). */
const decidedExecutor: ActionExecutor = {
  async execute(_context, _config, rawInput) {
    const record = (rawInput ?? {}) as Record<string, unknown>;
    const outcome = record.outcome === 'APPROVED' ? 'approved' : record.outcome === 'DENIED' ? 'denied' : null;
    if (!outcome || typeof record.approvalId !== 'string' || typeof record.signature !== 'string') {
      return { status: 'FAILED', errorCode: 'ENDO_APPROVAL_INPUT', errorClass: 'VALIDATION', safeMessage: 'The approval record is incomplete.' };
    }
    const result = await settleEndoApprovalFromRecord({
      approvalId: record.approvalId,
      userId: Number(record.userId),
      kind: String(record.kind) as EndoApprovalKind,
      subject: String(record.subject),
      detailHash: String(record.detailHash),
      signature: record.signature,
    }, outcome);
    if (result === 'bad_signature') {
      logger.warn('EndoApproval', 'An approval record with a wrong signature was ignored', { approvalId: record.approvalId });
    }
    return { status: 'SUCCEEDED', output: { result } };
  },
};

export const registerEndoApprovalAction = (): void => {
  if (!getActionDefinition(ACTION_KEY, ACTION_VERSION)) registerActionDefinition(decidedDefinition);
  try {
    resolveExactProvider(ACTION_KEY, ACTION_VERSION, 'core', '1');
  } catch {
    registerActionProvider({
      actionKey: ACTION_KEY,
      actionVersion: ACTION_VERSION,
      providerId: 'core',
      providerVersion: '1',
      contributorType: 'CORE',
      providesCapabilities: [],
      registryPriority: 1000,
      executor: decidedExecutor,
    });
  }
};

let publishedRevision: Promise<number> | null = null;

/** The system workflow's published revision, created and published the first time it is needed. */
const ensureApprovalWorkflowRevision = (): Promise<number> => {
  publishedRevision ??= (async () => {
    let definition = await findWorkflowDefinitionByScopeAndKey('global', ENDO_APPROVAL_WORKFLOW_KEY);
    if (!definition) {
      definition = await createWorkflowDefinition({
        scopeKey: 'global',
        key: ENDO_APPROVAL_WORKFLOW_KEY,
        draftDefinitionJson: JSON.stringify(buildEndoApprovalWorkflowModel()),
        creationMode: 'NEW',
      });
    }
    if (definition.currentPublishedRevisionId) return definition.currentPublishedRevisionId;
    const { revision } = await publishWorkflowDefinition(definition.id, definition.draftVersion);
    if (revision.publicationStatus !== 'PUBLISHED') {
      throw new Error(`The EndO approval workflow did not publish (${revision.publicationStatus}).`);
    }
    return revision.id;
  })().catch((error) => {
    publishedRevision = null;
    throw error;
  });
  return publishedRevision;
};

const APPROVAL_TITLES: Record<EndoApprovalKind, string> = {
  command: 'EndO wants to run a command',
  api: 'EndO wants to call an API',
  tool: 'EndO wants to use a tool',
};

const WORK_ITEM_WAIT_MS = 15_000;
const driverLeaseOwner = `endo-approval:${randomUUID()}`;

/**
 * Runs this instance's ready steps now. The engine worker runs only on the cluster leader and polls
 * with a backoff, so the card (and the decision) could otherwise wait up to a minute; the step
 * lease keeps the worker and this from running the same step twice.
 */
export const driveEndoApprovalInstance = async (instanceId: number): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    const ready = (await listNodeInstancesForInstance(instanceId)).filter((node) => node.status === 'READY');
    if (!ready.length) return;
    for (const node of ready) {
      // eslint-disable-next-line no-await-in-loop
      await dispatchNode({ nodeInstanceId: node.id, leaseOwnerId: driverLeaseOwner });
    }
  }
};

const openWorkItemId = async (instanceId: number): Promise<number | null> => {
  const row = await getWorkItemModel().findOne({
    where: { workflowInstanceId: String(instanceId), status: { [Op.in]: ['OPEN', 'CLAIMED'] } },
    raw: true,
  });
  return row ? Number(row.id) : null;
};

export const endoApprovalWorkItemStore: EndoApprovalRecordStore = {
  open: async (record: EndoApprovalRecordInput) => {
    const workflowRevisionId = await ensureApprovalWorkflowRevision();
    const { instance } = await startWorkflowInstance({
      workflowRevisionId,
      input: {
        approvalId: record.approvalId,
        userId: record.userId,
        kind: record.kind,
        subject: record.subject,
        detail: (record.detail ?? '').slice(0, 8_000),
        // #31 (decision 18) — an API call's form (empty for commands and tools).
        form: (record.form ?? {}) as JsonValue,
        detailHash: record.detailHash,
        signature: record.signature,
        runId: record.runId ?? '',
        assignee: { type: 'USER', id: String(record.userId) },
        title: `${APPROVAL_TITLES[record.kind]}: ${record.subject}`.slice(0, 200),
        summary: (record.detail && record.detail !== '{}' ? `${record.subject}\n${record.detail}` : record.subject).slice(0, 1_000),
      },
      startedByType: 'SYSTEM',
      startType: 'MANUAL_API',
    });
    void sweepOrphanEndoApprovals().catch(() => undefined);
    // Show the card only once the work item exists, so a decision in the chat always has its record.
    await driveEndoApprovalInstance(instance.id);
    const deadline = Date.now() + WORK_ITEM_WAIT_MS;
    while (!(await openWorkItemId(instance.id))) {
      if (Date.now() > deadline) {
        await endoApprovalWorkItemStore.close(String(instance.id)).catch(() => undefined);
        throw new Error('The approval work item was not created in time.');
      }
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return String(instance.id);
  },
  decide: async (recordId, userId, decision, output) => {
    const workItemId = await openWorkItemId(Number(recordId));
    if (!workItemId) throw new Error('The approval request has already been decided or closed.');
    await completeWorkItem({
      workItemId,
      actorUserId: userId,
      outcome: decision === 'approved' ? 'APPROVED' : 'DENIED',
      output: (output ?? {}) as JsonValue,
    });
    // Hand the decision to the run now, not at the worker's next poll.
    await driveEndoApprovalInstance(Number(recordId));
  },
  close: async (recordId) => {
    const instance = await getWorkflowInstanceById(Number(recordId));
    if (!instance || !['CREATED', 'RUNNING', 'SUSPENDED'].includes(instance.status)) return;
    await cancelInstance(instance.id, instance.stateVersion);
  },
};

/** True for the work item of an EndO approval: only a person decides it, never the assistant. */
export const isEndoApprovalWorkItem = async (workItemId: number): Promise<boolean> => {
  const workItem = await getWorkItemById(workItemId);
  if (!workItem) return false;
  const instance = await getWorkflowInstanceById(workItem.workflowInstanceId);
  const revision = instance ? await getWorkflowRevisionById(instance.workflowRevisionId) : undefined;
  const definition = revision ? await getWorkflowDefinitionById(revision.workflowDefinitionId) : undefined;
  return definition?.key === ENDO_APPROVAL_WORKFLOW_KEY;
};

/**
 * Cancels approval work items whose run is over (ended, stopped, or lost with its server), so the
 * Inbox does not keep requests nobody waits for. Runs when a new approval opens.
 */
export const sweepOrphanEndoApprovals = async (): Promise<number> => {
  const definition = await findWorkflowDefinitionByScopeAndKey('global', ENDO_APPROVAL_WORKFLOW_KEY);
  if (!definition) return 0;
  const revisionIds = (await listWorkflowRevisionsByDefinition(definition.id)).map((revision) => String(revision.id));
  if (!revisionIds.length) return 0;
  const open = await getWorkflowInstanceModel().findAll({
    where: { workflowRevisionId: { [Op.in]: revisionIds }, status: 'RUNNING' },
    attributes: ['id', 'inputJson'],
    order: [['id', 'ASC']],
    limit: 50,
    raw: true,
  });
  let cancelled = 0;
  for (const row of open) {
    let runId = '';
    try {
      runId = String((JSON.parse(String(row.inputJson ?? '{}')) as { runId?: unknown }).runId ?? '');
    } catch {
      runId = '';
    }
    // eslint-disable-next-line no-await-in-loop
    const run = runId ? await readAgentRun(runId) : null;
    if (run && (run.status === 'running' || run.status === 'waiting_approval')) continue;
    // eslint-disable-next-line no-await-in-loop
    await endoApprovalWorkItemStore.close(String(row.id)).catch(() => undefined);
    cancelled += 1;
  }
  return cancelled;
};

/**
 * #31 decision 27 — deletes the approval records (workflow instances with their work items) of
 * these runs, with the tool details they hold. Callers pass runs that are no longer active.
 */
export const deleteEndoApprovalRecordsForRuns = async (runKeys: readonly string[]): Promise<number> => {
  const wanted = new Set(runKeys.filter((key) => /^[0-9a-f-]{36}$/i.test(key)));
  if (wanted.size === 0) return 0;
  const definition = await findWorkflowDefinitionByScopeAndKey('global', ENDO_APPROVAL_WORKFLOW_KEY);
  if (!definition) return 0;
  const revisionIds = (await listWorkflowRevisionsByDefinition(definition.id)).map((revision) => String(revision.id));
  if (!revisionIds.length) return 0;
  const rows = await getWorkflowInstanceModel().findAll({
    where: {
      workflowRevisionId: { [Op.in]: revisionIds },
      [Op.or]: [...wanted].map((runKey) => ({ inputJson: { [Op.like]: `%${runKey}%` } })),
    },
    attributes: ['id', 'inputJson'],
    raw: true,
  });
  const instanceIds = rows.flatMap((row) => {
    try {
      const runId = String((JSON.parse(String(row.inputJson ?? '{}')) as { runId?: unknown }).runId ?? '');
      return wanted.has(runId) ? [String(row.id)] : [];
    } catch {
      return [];
    }
  });
  if (!instanceIds.length) return 0;
  await getControlPlaneSequelize().transaction((tx) => deleteWorkflowInstancesCascade(tx, instanceIds));
  return instanceIds.length;
};

/** The signing key: derived from the credential master key, or random for this process without one. */
const approvalSigningSecret = (): Buffer => {
  try {
    return createHmac('sha256', resolveCredentialMasterKey()).update('endo-approval-signing-v1').digest();
  } catch {
    logger.warn('EndoApproval', 'No credential master key: approval records are signed with a key for this process only.');
    return randomBytes(32);
  }
};

/** Boot: register the action the workflow calls, and plug the work item store into the broker. */
export const initializeEndoApprovalRecords = (): void => {
  registerEndoApprovalAction();
  configureEndoApprovalRecords({ store: endoApprovalWorkItemStore, secret: approvalSigningSecret(), onSettled: onEndoApprovalSettled });
};
