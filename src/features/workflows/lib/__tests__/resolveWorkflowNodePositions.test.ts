import { describe, expect, it } from 'vitest';
import type { NodePosition, WorkflowModel } from '../../types';
import { applyWorkflowDraftOperationsLocal } from '../workflowDraftLocalApply';
import {
  WORKFLOW_GRAPH_NODE_HEIGHT,
  WORKFLOW_GRAPH_NODE_WIDTH,
  computeDefaultWorkflowNodePositions,
} from '../computeWorkflowGraphLayout';
import { resolveWorkflowNodePositions } from '../resolveWorkflowNodePositions';
import { decideOutsideDraftChange } from '../outsideDraftChange';

const V = { operationSchemaVersion: '1' };

/** A fresh draft: one END node that the start points at. */
const freshDraft = (): WorkflowModel => ({
  schemaVersion: '1',
  key: 'leave-request',
  name: 'leave-request',
  start: { type: 'MANUAL_API', targetNodeKey: 'end' },
  nodes: [{ key: 'end', kind: 'END' }],
  edges: [],
  variables: [],
  policies: {},
  inputSchema: {},
  outputSchema: {},
});

/**
 * The shape of the authoring guide's "approval" worked example
 * (`src/server/domain/workflow/designer/workflowAuthoringGuide.ts`): a manager approval step with
 * two notification branches that both end. Node bodies are trimmed to what the layout reads.
 */
const approvalOperations = [
  { ...V, type: 'ADD_NODE', node: { kind: 'WORK_ITEM', key: 'manager-approval' } },
  { ...V, type: 'ADD_NODE', node: { kind: 'ACTION', key: 'notify-approved' } },
  { ...V, type: 'ADD_NODE', node: { kind: 'ACTION', key: 'notify-rejected' } },
  { ...V, type: 'ADD_EDGE', edge: { key: 'approved', fromNodeKey: 'manager-approval', toNodeKey: 'notify-approved', selector: { type: 'WORK_ITEM_OUTCOME', outcomeKey: 'APPROVE' } } },
  { ...V, type: 'ADD_EDGE', edge: { key: 'rejected', fromNodeKey: 'manager-approval', toNodeKey: 'notify-rejected', selector: { type: 'WORK_ITEM_OUTCOME', outcomeKey: 'REJECT' } } },
  { ...V, type: 'ADD_EDGE', edge: { key: 'approved-end', fromNodeKey: 'notify-approved', toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } } },
  { ...V, type: 'ADD_EDGE', edge: { key: 'rejected-end', fromNodeKey: 'notify-rejected', toNodeKey: 'end', selector: { type: 'UNCONDITIONAL' } } },
  { ...V, type: 'CHANGE_START', start: { type: 'MANUAL_API', targetNodeKey: 'manager-approval' } },
];

const approvalModel = (): WorkflowModel => applyWorkflowDraftOperationsLocal(freshDraft(), approvalOperations);

const expectNoOverlap = (positions: Record<string, NodePosition>) => {
  const entries = Object.entries(positions);
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const [keyA, a] = entries[i];
      const [keyB, b] = entries[j];
      const overlapping = Math.abs(a.x - b.x) < WORKFLOW_GRAPH_NODE_WIDTH && Math.abs(a.y - b.y) < WORKFLOW_GRAPH_NODE_HEIGHT;
      expect(overlapping, `${keyA} overlaps ${keyB}`).toBe(false);
    }
  }
};

describe('resolveWorkflowNodePositions', () => {
  it('builds the approval example graph from draft operations', () => {
    const model = approvalModel();
    expect(model.nodes.map((node) => node.key).sort()).toEqual(['end', 'manager-approval', 'notify-approved', 'notify-rejected']);
    expect(model.edges).toHaveLength(4);
    expect(model.start.targetNodeKey).toBe('manager-approval');
  });

  it('keeps hand-placed nodes, drops removed ones, and places nodes added outside after their neighbours', () => {
    const model = approvalModel();
    const saved: Record<string, NodePosition> = {
      'manager-approval': { x: 900, y: 400 },
      end: { x: 1600, y: 420 },
      // Removed outside the designer: its position must not survive.
      'old-step': { x: 900, y: 400 },
    };

    const positions = resolveWorkflowNodePositions(model, saved);

    expect(Object.keys(positions).sort()).toEqual(['end', 'manager-approval', 'notify-approved', 'notify-rejected']);
    expect(positions['manager-approval']).toEqual({ x: 900, y: 400 });
    expect(positions.end).toEqual({ x: 1600, y: 420 });
    // The two notifications come in the layer after the approval step, near it, not at the origin.
    for (const key of ['notify-approved', 'notify-rejected']) {
      expect(positions[key].x).toBeGreaterThan(positions['manager-approval'].x + WORKFLOW_GRAPH_NODE_WIDTH);
      expect(Math.abs(positions[key].y - positions['manager-approval'].y)).toBeLessThan(400);
    }
    expect(positions['notify-approved']).not.toEqual(positions['notify-rejected']);
    expectNoOverlap(positions);
  });

  it('moves an unplaced node off a hand-placed node that sits where the layout would put it', () => {
    const model = approvalModel();
    const layered = computeDefaultWorkflowNodePositions(model);
    const approval = layered.get('manager-approval')!;
    const approved = layered.get('notify-approved')!;
    const saved: Record<string, NodePosition> = {
      'manager-approval': approval,
      // The author dragged `end` exactly onto the spot the layout gives `notify-approved`.
      end: approved,
      'notify-rejected': layered.get('notify-rejected')!,
    };

    const positions = resolveWorkflowNodePositions(model, saved);

    expect(positions.end).toEqual(approved);
    expect(positions['notify-approved']).not.toEqual(approved);
    expectNoOverlap(positions);
  });

  it('places a node with no placed neighbour below the placed nodes', () => {
    const model = applyWorkflowDraftOperationsLocal(approvalModel(), [
      { ...V, type: 'ADD_NODE', node: { kind: 'ACTION', key: 'audit-log' } },
    ]);
    const saved: Record<string, NodePosition> = {
      'manager-approval': { x: 0, y: 0 },
      'notify-approved': { x: 300, y: -80 },
      'notify-rejected': { x: 300, y: 80 },
      end: { x: 600, y: 0 },
    };

    const positions = resolveWorkflowNodePositions(model, saved);

    expect(positions['audit-log'].y).toBeGreaterThan(80 + WORKFLOW_GRAPH_NODE_HEIGHT);
    expectNoOverlap(positions);
  });

  it('uses the default layered layout when nothing is placed yet, and saved positions as-is when all are', () => {
    const model = approvalModel();
    const layered = Object.fromEntries(computeDefaultWorkflowNodePositions(model));
    expect(resolveWorkflowNodePositions(model, {})).toEqual(layered);
    expect(resolveWorkflowNodePositions(model, layered)).toEqual(layered);
  });

  it('ignores saved positions that are not finite numbers', () => {
    const model = approvalModel();
    const saved = { 'manager-approval': { x: Number.NaN, y: 0 } } as Record<string, NodePosition>;
    const positions = resolveWorkflowNodePositions(model, saved);
    expect(Number.isFinite(positions['manager-approval'].x)).toBe(true);
    expectNoOverlap(positions);
  });
});

describe('decideOutsideDraftChange', () => {
  it('does nothing when the draft version is unchanged', () => {
    expect(decideOutsideDraftChange({ loadedDraftVersion: 3, latestDraftVersion: 3, hasLocalChanges: true })).toBe('none');
  });

  it('reloads a newer draft when there are no local edits', () => {
    expect(decideOutsideDraftChange({ loadedDraftVersion: 3, latestDraftVersion: 4, hasLocalChanges: false })).toBe('reload');
  });

  it('warns instead of overwriting when there are local edits', () => {
    expect(decideOutsideDraftChange({ loadedDraftVersion: 3, latestDraftVersion: 4, hasLocalChanges: true })).toBe('warn');
  });
});
