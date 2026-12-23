import type { CanonicalExpression, CanonicalMapping, JsonValue, RetryPolicy } from '../awm/types';
import type { WorkflowDraftOperation } from '../awm/draftOperations';

/**
 * #31 Phase 3 (owner decision 9) — the guide the assistant reads before it drafts a workflow from
 * chat (`GET /api/workflows/authoring-guide`, operation `core.workflowDesign.authoringGuide`).
 * The worked examples are real `WorkflowDraftOperation` lists: `workflowAuthoringGuide.test.ts`
 * applies each one to a fresh draft (`buildEmptyWorkflowModel`) with the real applier and runs the
 * publication validator on the result, so the guide cannot drift from the engine.
 */

export type WorkflowAuthoringExample = { key: string; title: string; operations: WorkflowDraftOperation[] };

const lit = (value: JsonValue): CanonicalExpression => ({ op: 'LITERAL', value });
const input = (...segments: string[]): CanonicalExpression => ({ op: 'PATH', path: { root: { type: 'WORKFLOW_INPUT' }, segments } });
const concat = (...values: CanonicalExpression[]): CanonicalExpression => ({ op: 'CONCAT', values });
const mapping = (fields: Record<string, CanonicalExpression>): CanonicalMapping => ({
  type: 'OBJECT',
  fields: Object.fromEntries(Object.entries(fields).map(([name, expression]) => [name, { type: 'EXPRESSION', expression }])),
});
const EMPTY: CanonicalMapping = { type: 'OBJECT', fields: {} };
const action = (actionKey: string) => ({
  type: 'EXACT_PROVIDER' as const,
  action: { actionKey, actionVersion: '1' },
  providerId: 'core',
  providerVersion: '1',
});
const V = { operationSchemaVersion: '1' as const };
/** Run once: an action that writes (sends, creates, calls) is not retried unless it is idempotent. */
const ONCE: RetryPolicy = { maxAttempts: 1, strategy: 'FIXED', initialDelayMs: 0, retryOn: [] };

export const WORKFLOW_AUTHORING_EXAMPLES: WorkflowAuthoringExample[] = [
  {
    key: 'approval',
    title: 'Leave request: a manager approves or rejects, the requester is told',
    operations: [
      {
        ...V,
        type: 'ADD_NODE',
        node: {
          kind: 'WORK_ITEM',
          key: 'manager-approval',
          workItemType: 'APPROVAL',
          assignment: { strategy: 'ROLE', roleId: 'MANAGER' },
          allowedOutcomes: ['APPROVE', 'REJECT'],
          title: concat(lit('Leave request of '), input('employeeName')),
          input: mapping({ employeeName: input('employeeName'), days: input('days') }),
          outputSchema: { type: 'INLINE', schema: { type: 'object', properties: { reason: { type: 'string' } } } },
          formMode: 'DYNAMIC_SCHEMA_FORM',
          requireReasonOutcomes: ['REJECT'],
        },
      },
      {
        ...V,
        type: 'ADD_NODE',
        node: {
          kind: 'ACTION',
          key: 'notify-approved',
          actionRef: action('communication.notification-send'),
          config: EMPTY,
          input: mapping({ userId: input('requesterUserId'), title: lit('Leave approved'), body: concat(lit('Your leave of '), input('days'), lit(' days was approved.')), severity: lit('success') }),
          retryPolicy: ONCE,
        },
      },
      {
        ...V,
        type: 'ADD_NODE',
        node: {
          kind: 'ACTION',
          key: 'notify-rejected',
          actionRef: action('communication.notification-send'),
          config: EMPTY,
          input: mapping({ userId: input('requesterUserId'), title: lit('Leave rejected'), body: lit('Your leave request was rejected.'), severity: lit('warning') }),
          retryPolicy: ONCE,
        },
      },
      { ...V, type: 'ADD_EDGE', edge: { key: 'approved', fromNodeKey: 'manager-approval', toNodeKey: 'notify-approved', selector: { type: 'WORK_ITEM_OUTCOME', outcomeKey: 'APPROVE' } } },
      { ...V, type: 'ADD_EDGE', edge: { key: 'rejected', fromNodeKey: 'manager-approval', toNodeKey: 'notify-rejected', selector: { type: 'WORK_ITEM_OUTCOME', outcomeKey: 'REJECT' } } },
      { ...V, type: 'ADD_EDGE', edge: { key: 'approved-end', fromNodeKey: 'notify-approved', toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } } },
      { ...V, type: 'ADD_EDGE', edge: { key: 'rejected-end', fromNodeKey: 'notify-rejected', toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } } },
      { ...V, type: 'CHANGE_START', start: { type: 'MANUAL_API', targetNodeKey: 'manager-approval' } },
    ],
  },
  {
    key: 'scheduled-job',
    title: 'Every day at 07:00 call a server function; on failure end the run as failed',
    operations: [
      {
        ...V,
        type: 'ADD_NODE',
        node: {
          kind: 'ACTION',
          key: 'daily-summary',
          actionRef: action('integration.internal-api-call'),
          config: EMPTY,
          input: mapping({ functionId: lit('reports.daily-summary') }),
          retryPolicy: ONCE,
        },
      },
      {
        ...V,
        type: 'ADD_NODE',
        node: { kind: 'FAIL', key: 'summary-failed', errorCode: lit('DAILY_SUMMARY_FAILED'), safeMessage: lit('The daily summary could not be built.') },
      },
      { ...V, type: 'ADD_EDGE', edge: { key: 'summary-done', fromNodeKey: 'daily-summary', toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } } },
      { ...V, type: 'ADD_EDGE', edge: { key: 'summary-error', fromNodeKey: 'daily-summary', toNodeKey: 'summary-failed', selector: { type: 'ON_ERROR' } } },
      { ...V, type: 'CHANGE_START', start: { type: 'SCHEDULE', targetNodeKey: 'daily-summary', scheduledTaskBinding: { bindingType: 'CRON', bindingId: '0 7 * * *' } } },
    ],
  },
  {
    key: 'record-created',
    title: 'When a customer is created, tell the sales role',
    operations: [
      {
        ...V,
        type: 'ADD_NODE',
        node: {
          kind: 'ACTION',
          key: 'tell-sales',
          actionRef: action('communication.notification-send'),
          config: EMPTY,
          input: mapping({ roleId: lit('SALES'), title: lit('New customer'), body: concat(lit('Customer '), input('name'), lit(' was added.')) }),
          retryPolicy: ONCE,
        },
      },
      { ...V, type: 'ADD_EDGE', edge: { key: 'told', fromNodeKey: 'tell-sales', toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } } },
      { ...V, type: 'CHANGE_START', start: { type: 'EVENT', targetNodeKey: 'tell-sales', eventName: 'customer.created' } },
    ],
  },
];

const GUIDE_TEXT = `# Building a workflow from chat

A workflow is a graph saved as data: a start, nodes, edges, input and output schemas, variables and
policies. Every workflow has one editable draft; publishing turns the draft into a new revision
that runs. You change only the draft. Publishing always needs the user's approval.

## Order of calls

1. core.workflows.list: does a similar workflow exist? If so, prefer core.workflowDesign.duplicate.
2. core.workflowDesign.create: a new draft. It holds one END node with key "end", and the start
   (MANUAL_API) points at it.
3. core.workflowDesign.referenceCatalog: what an expression of a node may read (workflow input,
   variables, outputs of earlier nodes). Optional for simple flows.
4. core.workflowDesign.applyDraftOperations: send the whole change as one ordered list. It applies
   all or nothing and returns the new draft (record.draftDefinitionJson).
5. core.workflows.validate: the same checks publishing runs. Fix every ERROR with another
   applyDraftOperations call, then validate again.
6. Tell the user in plain words what the workflow does, and ask.
7. core.workflows.publishDiff, then core.workflows.publish only after the user said yes.

## Draft operations

Each item has "operationSchemaVersion":"1" and a "type":
- ADD_NODE {node}; MODIFY_NODE {nodeKey, replacement} (the whole node, same key); REMOVE_NODE {nodeKey}
- ADD_EDGE {edge}; MODIFY_EDGE {edgeKey, replacement}; REMOVE_EDGE {edgeKey}
- CHANGE_START {start}
- CHANGE_WORKFLOW_SCHEMA {inputSchema, outputSchema, variables} (all three, whole)
- CHANGE_WORKFLOW_POLICY {policies} (whole policy object)
Keys are lowercase words with dashes, unique among nodes and among edges. A key cannot be renamed:
remove and add instead. References are checked after the whole list, so add nodes, then edges, then
CHANGE_START.

## Graph rules (checked by validate)

- The start target has no incoming edge. Every other node has one and is reachable from the start.
- Every path ends in an END or FAIL node. No cycles.
- ACTION, FOR_EACH, LOOP, DELAY, PARALLEL_JOIN: exactly one UNCONDITIONAL outgoing edge; ACTION,
  FOR_EACH and LOOP may add one ON_ERROR edge.
- WORK_ITEM: one WORK_ITEM_OUTCOME edge {outcomeKey} per allowed outcome, nothing else.
- DECISION: one or more DECISION edges {condition} and exactly one DECISION_DEFAULT.
- SWITCH: SWITCH_CASE edges {value} and exactly one SWITCH_DEFAULT.
- PARALLEL_SPLIT: two or more UNCONDITIONAL edges, joined later by a PARALLEL_JOIN {mode: ALL|ANY}.
- END and FAIL: no outgoing edges.

## Expressions and mappings

Expression: {"op":"LITERAL","value":...}, {"op":"PATH","path":{"root":{...},"segments":["a",0]}},
{"op":"CONCAT","values":[...]}, {"op":"EQ"|"NE"|"LT"|"LTE"|"GT"|"GTE","left":...,"right":...},
{"op":"AND"|"OR","values":[...]}, {"op":"NOT","value":...}, {"op":"IS_NULL","value":...},
{"op":"ADD"|"SUB"|"MUL"|"DIV","left":...,"right":...}, {"op":"COALESCE","values":[...]}.
Path roots: WORKFLOW_INPUT; WORKFLOW_VARIABLE {variableKey}; NODE_OUTPUT {nodeKey} (only a node
that always runs before); CURRENT_WORK_ITEM {projection: OUTCOME|OUTPUT} (only in a WORK_ITEM's own
outputAssignments); CURRENT_EVENT (only in event correlation).
Mapping (node input, config, END output): {"type":"OBJECT","fields":{"name":{"type":"EXPRESSION","expression":...}}}.

## Node kinds used most

- ACTION {key, actionRef, config, input, retryPolicy}. retryPolicy is required (the new draft has no
  default): {"maxAttempts":1,"strategy":"FIXED","initialDelayMs":0,"retryOn":[]} runs once; more
  attempts only for actions that read or are idempotent. actionRef:
  {"type":"EXACT_PROVIDER","action":{"actionKey":"<key>","actionVersion":"1"},"providerId":"core","providerVersion":"1"}.
  Common actions (input fields):
  communication.notification-send (userId or roleId, title, body, severity?, href?);
  communication.email-send (to, subject, text, channelKey? = email channel key, default email channel when left out); integration.internal-api-call (functionId "folder.name", payload?);
  data.record-get / data.record-create / data.record-update (config apiKey = Data API key; input pk or fields);
  integration.http-request; text.template; date.now;
  ai.agent-step (title, instructions, operations {"<operation id>":{}}, data?, outcomes?): the assistant does the step in the name of the
  user who started the workflow, after they allow it; output text, outcome and note (no_change | some_failed, or left out). Not inside FOR_EACH or LOOP.
- WORK_ITEM {key, workItemType APPROVAL|REVIEW|DATA_ENTRY|DECISION|CONFIRMATION|EXCEPTION,
  assignment {strategy:"ROLE",roleId:"<role name>"} or {strategy:"USER",userId:"<id>"},
  allowedOutcomes, title (expression), input (mapping), outputSchema {"type":"INLINE","schema":{...}},
  formMode? DYNAMIC_SCHEMA_FORM, requireReasonOutcomes?}.
- DECISION {key, mode? EXACT_ONE}; conditions sit on its edges.
- DELAY {key, delay {"type":"DURATION_MS","value":<expression>}}.
- END {key, output (mapping)}; FAIL {key, errorCode, safeMessage} (expressions).

## Starts

- MANUAL_API {targetNodeKey}: started by a person or core.workflowRuns.start; the input is the run input.
- SCHEDULE {targetNodeKey, scheduledTaskBinding {"bindingType":"CRON","bindingId":"<cron>"}}.
- EVENT {targetNodeKey, eventName}: starts on that event; the event payload is the workflow input.
  The platform does not raise record events by itself: the event comes from a workflow webhook call
  with {"eventName":...} or from another workflow's integration.event-publish action.
- WEBHOOK {targetNodeKey, ingressBinding}: set up in the workflow designer.

## Worked examples

Each list applies to a fresh draft from core.workflowDesign.create and passes validate.`;

const renderExample = (example: WorkflowAuthoringExample): string => [
  `### ${example.title}`,
  '',
  '[',
  example.operations.map((operation) => `  ${JSON.stringify(operation)}`).join(',\n'),
  ']',
].join('\n');

/** The guide served to the model: the rules above plus the worked examples as exact operation lists. */
export const WORKFLOW_AUTHORING_GUIDE = [GUIDE_TEXT, ...WORKFLOW_AUTHORING_EXAMPLES.map(renderExample)].join('\n\n');
