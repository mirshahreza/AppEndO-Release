import type { NodePosition, WorkflowModel } from '../types';
import {
  WORKFLOW_GRAPH_NODE_HEIGHT,
  WORKFLOW_GRAPH_NODE_WIDTH,
  computeDefaultWorkflowNodePositions,
} from './computeWorkflowGraphLayout';

/** Free space kept around a node when an unplaced node is moved off an occupied spot. */
const NODE_CLEARANCE = 24;
/** Vertical step when an unplaced node has to move off an occupied spot. */
const COLLISION_STEP_Y = WORKFLOW_GRAPH_NODE_HEIGHT + NODE_CLEARANCE;
const MAX_COLLISION_STEPS = 200;

const isFinitePosition = (value: unknown): value is NodePosition => {
  if (!value || typeof value !== 'object') return false;
  const { x, y } = value as Record<string, unknown>;
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y);
};

const overlaps = (a: NodePosition, b: NodePosition): boolean =>
  Math.abs(a.x - b.x) < WORKFLOW_GRAPH_NODE_WIDTH + NODE_CLEARANCE
  && Math.abs(a.y - b.y) < WORKFLOW_GRAPH_NODE_HEIGHT + NODE_CLEARANCE;

/**
 * Canvas position for every node of `model`:
 * - a node with a saved position keeps it;
 * - saved positions of nodes that are no longer in the graph are dropped;
 * - a node without one (added outside the Designer, e.g. by the assistant) is placed relative to its
 *   nearest placed neighbour, using the offset the default layered layout gives between the two, so
 *   it lands in the next layer after its predecessor; a group with no placed neighbour goes below
 *   the placed nodes. An unplaced node never lands on top of another node.
 * With no saved positions at all, this is the default layered layout.
 */
export function resolveWorkflowNodePositions(
  model: WorkflowModel,
  savedPositions: Record<string, NodePosition>,
): Record<string, NodePosition> {
  const nodeKeys = model.nodes.map((node) => node.key);
  const placed: Record<string, NodePosition> = {};
  for (const key of nodeKeys) {
    const saved = savedPositions[key];
    if (isFinitePosition(saved)) placed[key] = { x: saved.x, y: saved.y };
  }

  const unplacedKeys = nodeKeys.filter((key) => !placed[key]);
  if (unplacedKeys.length === 0) return placed;

  const layered = computeDefaultWorkflowNodePositions(model);
  const layeredOf = (key: string): NodePosition => layered.get(key) ?? { x: 0, y: 0 };

  if (Object.keys(placed).length === 0) {
    const result: Record<string, NodePosition> = {};
    for (const key of nodeKeys) result[key] = layeredOf(key);
    return result;
  }

  const neighbours = new Map<string, string[]>(nodeKeys.map((key) => [key, []]));
  for (const edge of model.edges) {
    if (!neighbours.has(edge.fromNodeKey) || !neighbours.has(edge.toNodeKey)) continue;
    neighbours.get(edge.fromNodeKey)!.push(edge.toNodeKey);
    neighbours.get(edge.toNodeKey)!.push(edge.fromNodeKey);
  }

  // Multi-source BFS from the placed nodes: each unplaced node reached gets its nearest placed anchor.
  const anchorOf = new Map<string, string>();
  const order: string[] = [];
  const queue = nodeKeys.filter((key) => placed[key]);
  for (const key of queue) anchorOf.set(key, key);
  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    for (const next of neighbours.get(current) ?? []) {
      if (anchorOf.has(next)) continue;
      anchorOf.set(next, anchorOf.get(current)!);
      order.push(next);
      queue.push(next);
    }
  }

  const result: Record<string, NodePosition> = { ...placed };
  const occupied: NodePosition[] = Object.values(placed);
  const settle = (key: string, candidate: NodePosition) => {
    let position = candidate;
    for (let step = 0; step < MAX_COLLISION_STEPS && occupied.some((other) => overlaps(position, other)); step += 1) {
      position = { x: position.x, y: position.y + COLLISION_STEP_Y };
    }
    result[key] = position;
    occupied.push(position);
  };

  for (const key of order) {
    const anchor = anchorOf.get(key)!;
    const anchorLayered = layeredOf(anchor);
    const nodeLayered = layeredOf(key);
    settle(key, {
      x: placed[anchor].x + (nodeLayered.x - anchorLayered.x),
      y: placed[anchor].y + (nodeLayered.y - anchorLayered.y),
    });
  }

  const unreached = unplacedKeys.filter((key) => !anchorOf.has(key));
  if (unreached.length > 0) {
    const placedValues = Object.values(placed);
    const originX = Math.min(...placedValues.map((position) => position.x));
    const originY = Math.max(...placedValues.map((position) => position.y)) + WORKFLOW_GRAPH_NODE_HEIGHT + NODE_CLEARANCE * 2;
    const groupMinX = Math.min(...unreached.map((key) => layeredOf(key).x));
    const groupMinY = Math.min(...unreached.map((key) => layeredOf(key).y));
    for (const key of unreached) {
      const nodeLayered = layeredOf(key);
      settle(key, { x: originX + (nodeLayered.x - groupMinX), y: originY + (nodeLayered.y - groupMinY) });
    }
  }

  return result;
}
