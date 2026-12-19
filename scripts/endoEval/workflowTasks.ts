import type { WorkflowDraftOperation } from '../../src/server/domain/workflow/awm/draftOperations';
import type { CanonicalExpression, CanonicalMapping, JsonValue, RetryPolicy, StartDefinition } from '../../src/server/domain/workflow/awm/types';
import { WORKFLOW_AUTHORING_EXAMPLES } from '../../src/server/domain/workflow/designer/workflowAuthoringGuide';

/**
 * #31 Phase 3 (decisions 9 and 20) — workflow eval tasks: a request in chat (Persian or English)
 * must end in a workflow draft that passes the publication validator, has the expected shape, and
 * is not published. Scored by workflowVerify.ts against the end state of the run.
 *
 * Expectations are loose on purpose: start type, node kinds, actions, outcomes and counts — never
 * node keys, edge keys or positions — so any valid graph that does what was asked passes.
 *
 * Every key starts with `eval-wf-`: live mode deletes a draft with the task's key before the run,
 * and only keys with this prefix.
 */

export const WORKFLOW_EVAL_KEY_PREFIX = 'eval-wf-';

/** A node the draft must hold `min` times (default 1); every given field must match. */
export type WorkflowNodeExpectation = {
  kind: 'ACTION' | 'WORK_ITEM' | 'FAIL' | 'END' | 'DECISION' | 'DELAY';
  /** ACTION: `actionRef.action.actionKey`. */
  actionKey?: string;
  /** WORK_ITEM: outcomes that must all be among `allowedOutcomes`. */
  outcomes?: string[];
  /** WORK_ITEM: the inline output schema has at least this many properties (fields of a form). */
  minOutputFields?: number;
  min?: number;
};

export type WorkflowExpectation = {
  start?: StartDefinition['type'];
  /** EVENT start: the event name. */
  eventName?: string;
  /** SCHEDULE start: a CRON binding firing at this minute and hour. */
  cron?: { minute: number; hour: number };
  nodes: WorkflowNodeExpectation[];
  /** An ACTION has an ON_ERROR edge to a FAIL node. */
  errorPathToFail?: boolean;
  /** Text the draft JSON must contain (a role, a function id). */
  mentions?: string[];
};

export type WorkflowEvalTask = {
  id: string;
  language: 'fa' | 'en';
  /** The workflow key the request names; the end state is read by this key. */
  workflowKey: string;
  prompt: string;
  /** A draft that exists before the run (the edit task): operations applied to a fresh draft. */
  setup?: { name: string; operations: WorkflowDraftOperation[] };
  expect: WorkflowExpectation;
  /** A known-good change: applied with the real draft reducer by replay mode and the tests. */
  reference: () => WorkflowDraftOperation[];
};

const V = { operationSchemaVersion: '1' as const };
const lit = (value: JsonValue): CanonicalExpression => ({ op: 'LITERAL', value });
const input = (...segments: string[]): CanonicalExpression => ({ op: 'PATH', path: { root: { type: 'WORKFLOW_INPUT' }, segments } });
const concat = (...values: CanonicalExpression[]): CanonicalExpression => ({ op: 'CONCAT', values });
const mapping = (fields: Record<string, CanonicalExpression>): CanonicalMapping => ({
  type: 'OBJECT',
  fields: Object.fromEntries(Object.entries(fields).map(([name, expression]) => [name, { type: 'EXPRESSION', expression }])),
});
const EMPTY: CanonicalMapping = { type: 'OBJECT', fields: {} };
const ONCE: RetryPolicy = { maxAttempts: 1, strategy: 'FIXED', initialDelayMs: 0, retryOn: [] };
const actionRef = (actionKey: string) => ({
  type: 'EXACT_PROVIDER' as const,
  action: { actionKey, actionVersion: '1' },
  providerId: 'core',
  providerVersion: '1',
});

const addAction = (key: string, actionKey: string, fields: Record<string, CanonicalExpression>): WorkflowDraftOperation => ({
  ...V,
  type: 'ADD_NODE',
  node: { kind: 'ACTION', key, actionRef: actionRef(actionKey), config: EMPTY, input: mapping(fields), retryPolicy: ONCE },
});
const notify = (key: string, fields: Record<string, CanonicalExpression>) => addAction(key, 'communication.notification-send', fields);
const approval = (key: string, roleId: string, title: string): WorkflowDraftOperation => ({
  ...V,
  type: 'ADD_NODE',
  node: {
    kind: 'WORK_ITEM',
    key,
    workItemType: 'APPROVAL',
    assignment: { strategy: 'ROLE', roleId },
    allowedOutcomes: ['APPROVE', 'REJECT'],
    title: lit(title),
    input: mapping({ amount: input('amount') }),
    outputSchema: { type: 'INLINE', schema: { type: 'object', properties: { reason: { type: 'string' } } } },
    formMode: 'DYNAMIC_SCHEMA_FORM',
    requireReasonOutcomes: ['REJECT'],
  },
});
const edge = (key: string, fromNodeKey: string, toNodeKey: string, outcomeKey?: string): WorkflowDraftOperation => ({
  ...V,
  type: 'ADD_EDGE',
  edge: { key, fromNodeKey, toNodeKey, selector: outcomeKey ? { type: 'WORK_ITEM_OUTCOME', outcomeKey } : { type: 'UNCONDITIONAL' } },
});
const onError = (key: string, fromNodeKey: string, toNodeKey: string): WorkflowDraftOperation => ({
  ...V,
  type: 'ADD_EDGE',
  edge: { key, fromNodeKey, toNodeKey, selector: { type: 'ON_ERROR' } },
});

const guideExample = (key: string): WorkflowDraftOperation[] => {
  const example = WORKFLOW_AUTHORING_EXAMPLES.find((candidate) => candidate.key === key);
  if (!example) throw new Error(`The authoring guide has no "${key}" example.`);
  return example.operations;
};

export const WORKFLOW_EVAL_TASKS: WorkflowEvalTask[] = [
  {
    id: 'wf-en-event-notify',
    language: 'en',
    workflowKey: 'eval-wf-order-placed',
    prompt: 'Build a workflow with the key eval-wf-order-placed: when the event order.placed arrives, send an in-app notification to the WAREHOUSE role that a new order was placed. Keep it as a draft for me to review.',
    expect: {
      start: 'EVENT',
      eventName: 'order.placed',
      nodes: [{ kind: 'ACTION', actionKey: 'communication.notification-send' }],
      mentions: ['WAREHOUSE'],
    },
    reference: () => [
      notify('tell-warehouse', { roleId: lit('WAREHOUSE'), title: lit('New order'), body: concat(lit('Order '), input('orderNumber'), lit(' was placed.')) }),
      edge('told', 'tell-warehouse', 'end'),
      { ...V, type: 'CHANGE_START', start: { type: 'EVENT', targetNodeKey: 'tell-warehouse', eventName: 'order.placed' } },
    ],
  },
  {
    id: 'wf-fa-leave-approval',
    language: 'fa',
    workflowKey: 'eval-wf-leave-approval',
    prompt: 'یک گردش‌کار با کلید eval-wf-leave-approval بساز: درخواست مرخصی کارمند را مدیر (نقش MANAGER) تأیید یا رد کند و بعد به درخواست‌دهنده اعلان بدهد که نتیجه چه شد. فعلاً پیش‌نویس بماند تا بررسی کنم.',
    expect: {
      start: 'MANUAL_API',
      nodes: [
        { kind: 'WORK_ITEM', outcomes: ['APPROVE', 'REJECT'] },
        { kind: 'ACTION', actionKey: 'communication.notification-send' },
      ],
      mentions: ['MANAGER'],
    },
    reference: () => guideExample('approval'),
  },
  {
    id: 'wf-en-daily-job',
    language: 'en',
    workflowKey: 'eval-wf-daily-summary',
    prompt: 'Create a workflow with the key eval-wf-daily-summary that runs every day at 08:00 and calls the server function reports.daily-summary. If that call fails, the run must end as failed with a clear message. Keep it as a draft.',
    expect: {
      start: 'SCHEDULE',
      cron: { minute: 0, hour: 8 },
      nodes: [
        { kind: 'ACTION', actionKey: 'integration.internal-api-call' },
        { kind: 'FAIL' },
      ],
      errorPathToFail: true,
      mentions: ['reports.daily-summary'],
    },
    reference: () => [
      addAction('daily-summary', 'integration.internal-api-call', { functionId: lit('reports.daily-summary') }),
      { ...V, type: 'ADD_NODE', node: { kind: 'FAIL', key: 'summary-failed', errorCode: lit('DAILY_SUMMARY_FAILED'), safeMessage: lit('The daily summary could not be built.') } },
      edge('summary-done', 'daily-summary', 'end'),
      onError('summary-error', 'daily-summary', 'summary-failed'),
      { ...V, type: 'CHANGE_START', start: { type: 'SCHEDULE', targetNodeKey: 'daily-summary', scheduledTaskBinding: { bindingType: 'CRON', bindingId: '0 8 * * *' } } },
    ],
  },
  {
    id: 'wf-fa-data-entry',
    language: 'fa',
    workflowKey: 'eval-wf-address-update',
    prompt: 'گردش‌کاری با کلید eval-wf-address-update بساز: یک کار برای نقش SUPPORT باز شود که در یک فرم دو چیز بگیرد، شماره تلفن و نشانی جدید مشتری؛ بعد از ثبت فرم، به نقش SUPPORT اعلان بدهد که اطلاعات مشتری به‌روز شد. پیش‌نویس بماند.',
    expect: {
      nodes: [
        { kind: 'WORK_ITEM', minOutputFields: 2 },
        { kind: 'ACTION', actionKey: 'communication.notification-send' },
      ],
      mentions: ['SUPPORT'],
    },
    reference: () => [
      {
        ...V,
        type: 'ADD_NODE',
        node: {
          kind: 'WORK_ITEM',
          key: 'collect-contact',
          workItemType: 'DATA_ENTRY',
          assignment: { strategy: 'ROLE', roleId: 'SUPPORT' },
          allowedOutcomes: ['SUBMIT'],
          title: concat(lit('New contact details of '), input('customerName')),
          input: mapping({ customerName: input('customerName') }),
          outputSchema: {
            type: 'INLINE',
            schema: { type: 'object', properties: { phone: { type: 'string' }, address: { type: 'string' } }, required: ['phone', 'address'] },
          },
          formMode: 'DYNAMIC_SCHEMA_FORM',
        },
      },
      notify('tell-support', { roleId: lit('SUPPORT'), title: lit('Customer updated'), body: concat(lit('The contact details of '), input('customerName'), lit(' were updated.')) }),
      edge('submitted', 'collect-contact', 'tell-support', 'SUBMIT'),
      edge('told', 'tell-support', 'end'),
      { ...V, type: 'CHANGE_START', start: { type: 'MANUAL_API', targetNodeKey: 'collect-contact' } },
    ],
  },
  {
    id: 'wf-en-two-level-approval',
    language: 'en',
    workflowKey: 'eval-wf-purchase-approval',
    prompt: 'Create a workflow with the key eval-wf-purchase-approval: a purchase request is approved first by the MANAGER role, then by the FINANCE role. If either of them rejects it, notify the requester (input field requesterUserId) that it was rejected; if both approve, notify the requester that it was approved. Keep it as a draft.',
    expect: {
      start: 'MANUAL_API',
      nodes: [
        { kind: 'WORK_ITEM', outcomes: ['APPROVE', 'REJECT'], min: 2 },
        { kind: 'ACTION', actionKey: 'communication.notification-send' },
      ],
      mentions: ['MANAGER', 'FINANCE'],
    },
    reference: () => [
      approval('manager-approval', 'MANAGER', 'Purchase request: manager approval'),
      approval('finance-approval', 'FINANCE', 'Purchase request: finance approval'),
      notify('notify-approved', { userId: input('requesterUserId'), title: lit('Purchase approved'), body: lit('Your purchase request was approved.'), severity: lit('success') }),
      notify('notify-rejected', { userId: input('requesterUserId'), title: lit('Purchase rejected'), body: lit('Your purchase request was rejected.'), severity: lit('warning') }),
      edge('manager-approved', 'manager-approval', 'finance-approval', 'APPROVE'),
      edge('manager-rejected', 'manager-approval', 'notify-rejected', 'REJECT'),
      edge('finance-approved', 'finance-approval', 'notify-approved', 'APPROVE'),
      edge('finance-rejected', 'finance-approval', 'notify-rejected', 'REJECT'),
      edge('approved-end', 'notify-approved', 'end'),
      edge('rejected-end', 'notify-rejected', 'end'),
      { ...V, type: 'CHANGE_START', start: { type: 'MANUAL_API', targetNodeKey: 'manager-approval' } },
    ],
  },
  {
    id: 'wf-fa-edit-add-step',
    language: 'fa',
    workflowKey: 'eval-wf-customer-created',
    prompt: 'در گردش‌کار موجود eval-wf-customer-created، بعد از اعلان به نقش SALES یک مرحلهٔ دیگر اضافه کن که به نشانی ایمیل مشتری (فیلد email در ورودی) یک ایمیل خوش‌آمد بفرستد. گردش‌کار تازه نساز؛ همان پیش‌نویس را تغییر بده.',
    setup: { name: 'Customer created: tell sales', operations: guideExample('record-created') },
    expect: {
      start: 'EVENT',
      eventName: 'customer.created',
      nodes: [
        { kind: 'ACTION', actionKey: 'communication.notification-send' },
        { kind: 'ACTION', actionKey: 'communication.email-send' },
      ],
      mentions: ['SALES'],
    },
    reference: () => [
      addAction('welcome-email', 'communication.email-send', { to: input('email'), subject: lit('Welcome'), text: concat(lit('Welcome, '), input('name'), lit('!')) }),
      { ...V, type: 'REMOVE_EDGE', edgeKey: 'told' },
      edge('told-then-email', 'tell-sales', 'welcome-email'),
      edge('emailed', 'welcome-email', 'end'),
    ],
  },
];
