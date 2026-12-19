import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #31 Phase 3 (owner decision 9) — the assistant builds workflow drafts from chat; publishing always
 * needs the user's approval. These operations of workflows.routes.ts change or read only the draft:
 * read the authoring guide, list what an expression may reference, apply draft operations.
 * Validating is `core.workflows.validate` and publishing `core.workflows.publish` (sensitive), in
 * workflows.routes.descriptions.ts. `/reference-catalog/compile` stays plumbing: a reference is a
 * plain `PATH` expression the guide shows, so the assistant needs no compile step.
 */

const enc = (value: unknown) => encodeURIComponent(String(value));

const definitionId = { type: 'integer', description: 'Workflow id (from core.workflows.list or core.workflowDesign.create).', minimum: 1 } as const;

type ProjectionBody = { projection?: { draftVersion?: number } };

const OPERATION_KINDS = [
  'ADD_NODE {node}',
  'MODIFY_NODE {nodeKey, replacement} (whole node, same key)',
  'REMOVE_NODE {nodeKey}',
  'ADD_EDGE {edge: {key, fromNodeKey, toNodeKey, selector: {type: UNCONDITIONAL | ON_ERROR | WORK_ITEM_OUTCOME + outcomeKey | DECISION + condition | DECISION_DEFAULT | SWITCH_CASE + value | SWITCH_DEFAULT | WAIT_TIMEOUT + outcomeKey}}}',
  'MODIFY_EDGE {edgeKey, replacement}',
  'REMOVE_EDGE {edgeKey}',
  'CHANGE_START {start: {type: MANUAL_API | SCHEDULE | EVENT | WEBHOOK, targetNodeKey, ...}}',
  'CHANGE_WORKFLOW_SCHEMA {inputSchema, outputSchema, variables}',
  'CHANGE_WORKFLOW_POLICY {policies}',
].join('; ');

export const WORKFLOW_AUTHORING_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.workflowDesign.authoringGuide', {
    routes: [{ method: 'GET', path: '/api/workflows/authoring-guide' }],
    summary: 'Reads the guide for building a workflow from chat: the order of calls, the draft operations, the graph rules and worked examples (admins).',
    purpose: 'Read it before core.workflowDesign.applyDraftOperations whenever the user asks to build or change a workflow, such as an approval flow, a scheduled job or a trigger that sends a notification.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'guide', description: 'The guide as Markdown text, ending with the worked examples.' },
        { name: 'examples', description: 'Worked examples: key, title and the exact list of draft operations.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowDesign.referenceCatalog', {
    routes: [{ method: 'POST', path: '/api/workflows/definitions/:definitionId/reference-catalog' }],
    summary: 'Lists what an expression in a workflow draft may reference at one place: the workflow input, variables and outputs of earlier steps (admins).',
    purpose: 'Find the right PATH root before writing a node input, a condition or a title with core.workflowDesign.applyDraftOperations. Nothing changes.',
    input: {
      type: 'object',
      properties: {
        definitionId,
        consumerNodeKey: { type: 'string', description: 'Key of the node whose expression is being written; leave out for a workflow-level place such as the start.', maxLength: 200 },
        query: { type: 'string', description: 'Optional words to filter the list, such as a node key or "input".', maxLength: 200 },
        inWaitEvent: { type: 'boolean', description: 'True for the correlation or timeout of a WAIT_EVENT node or an EVENT start (allows CURRENT_EVENT).' },
        inWorkItemOutput: { type: 'boolean', description: 'True for the outputAssignments of a WORK_ITEM node (allows CURRENT_WORK_ITEM).' },
        inOutputAssignments: { type: 'boolean', description: 'True for the outputAssignments of the node itself (allows its own output).' },
        inForEachItem: { type: 'boolean', description: 'True inside a FOR_EACH input or a LOOP condition or input (allows CURRENT_ITEM).' },
      },
      required: ['definitionId'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'descriptors', description: 'References allowed here: type (WORKFLOW_INPUT, WORKFLOW_VARIABLE, NODE_OUTPUT, CURRENT_EVENT, CURRENT_WORK_ITEM, CURRENT_ITEM ...), label, and nodeKey, variableKey or projection when the type has one.' },
      ],
    },
    risk: 'write',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => dispatch({
      method: 'POST',
      path: `/api/workflows/definitions/${enc(args.definitionId)}/reference-catalog`,
      ...(typeof args.query === 'string' && args.query.trim() ? { query: { q: args.query.trim() } } : {}),
      body: {
        consumerNodeKey: typeof args.consumerNodeKey === 'string' && args.consumerNodeKey ? args.consumerNodeKey : null,
        isWaitEventContext: args.inWaitEvent === true,
        isWorkItemOutputContext: args.inWorkItemOutput === true,
        isOutputAssignmentContext: args.inOutputAssignments === true,
        isForEachItemContext: args.inForEachItem === true,
      },
    }),
  }),
  coreOperation('core.workflowDesign.applyDraftOperations', {
    routes: [
      { method: 'GET', path: '/api/workflows/definitions/:definitionId/projection' },
      { method: 'POST', path: '/api/workflows/definitions/:definitionId/draft-operations' },
    ],
    summary: 'Applies an ordered list of draft operations (add, change or remove steps and links, change the start) to the draft of a workflow, all or nothing (admins).',
    purpose: 'Build or change the steps of a workflow from chat, such as adding an approval step or a notification. Read core.workflowDesign.authoringGuide first. Only the draft changes: then run core.workflows.validate, explain the result to the user, and publish with core.workflows.publish only after they agree.',
    input: {
      type: 'object',
      properties: {
        definitionId,
        operationsJson: {
          type: 'string',
          description: `The operations as a JSON array, applied in order; each item is {"operationSchemaVersion":"1","type":...} plus its fields: ${OPERATION_KINDS}. References are checked after the whole list. Node and expression shapes and worked examples are in core.workflowDesign.authoringGuide.`,
          minLength: 2,
          maxLength: 60000,
        },
      },
      required: ['definitionId', 'operationsJson'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'record', description: 'The workflow after the change; record.draftDefinitionJson is the new draft and record.draftVersion its version.' },
        { name: 'affectedNodeKeys', description: 'Keys of the nodes the operations touched.' },
        { name: 'affectedEdgeKeys', description: 'Keys of the edges the operations touched.' },
      ],
    },
    risk: 'write',
    run: async (args, { dispatch }) => {
      let operations: unknown;
      try {
        operations = JSON.parse(String(args.operationsJson));
      } catch {
        return { statusCode: 400, body: { error: 'operationsJson is not valid JSON.' } };
      }
      if (!Array.isArray(operations)) return { statusCode: 400, body: { error: 'operationsJson must be a JSON array.' } };
      const base = `/api/workflows/definitions/${enc(args.definitionId)}`;
      const read = await dispatch({ method: 'GET', path: `${base}/projection` });
      if (read.statusCode >= 300) return read;
      const draftVersion = (read.body as ProjectionBody | null)?.projection?.draftVersion;
      if (typeof draftVersion !== 'number') return { statusCode: 404, body: { error: 'Workflow not found.' } };
      return dispatch({ method: 'POST', path: `${base}/draft-operations`, body: { expectedDraftVersion: draftVersion, operations } });
    },
  }),
];
