import type { ToolDefinition } from '../IAiProvider';
import {
  AI_CAPABILITY_PACK_CATALOG,
  ALWAYS_EXPOSED_NATIVE_TOOL_NAMES,
  type AiCapabilityPackTier,
} from '../../../shared/api/contracts/ai/capabilityPacks';
import { ASK_CLARIFYING_QUESTION_TOOL_NAME } from '../tools/native/askClarifyingQuestion';
import { UPDATE_TODO_LIST_TOOL_NAME } from '../tools/native/updateTodoList';

/**
 * #31 A5 — a model's profile caps how many tools one agent turn sends (`maxToolsPerTurn`); small
 * local models choose badly from a long tool list. Tools the loop always needs stay; the rest are
 * ranked by their capability pack tier (p0 before p1, p2 and deferred packs; tools of no built-in
 * pack, such as MCP server tools, last), keeping the registry order inside a rank.
 */

/** Tools every turn keeps: context pruning, the clarifying question and the todo list. */
export const ALWAYS_KEPT_TOOL_NAMES: ReadonlySet<string> = new Set([
  ...ALWAYS_EXPOSED_NATIVE_TOOL_NAMES,
  ASK_CLARIFYING_QUESTION_TOOL_NAME,
  UPDATE_TODO_LIST_TOOL_NAME,
]);

const TIER_RANK: Record<AiCapabilityPackTier, number> = { p0: 1, p1: 2, p2: 3, deferred: 4 };
const NO_PACK_RANK = 5;

const PACK_RANK_BY_TOOL: ReadonlyMap<string, number> = (() => {
  const ranks = new Map<string, number>();
  for (const pack of AI_CAPABILITY_PACK_CATALOG) {
    for (const toolName of pack.toolNames) {
      const rank = TIER_RANK[pack.tier];
      ranks.set(toolName, Math.min(ranks.get(toolName) ?? NO_PACK_RANK, rank));
    }
  }
  return ranks;
})();

const toolRank = (name: string): number => (
  ALWAYS_KEPT_TOOL_NAMES.has(name) ? 0 : PACK_RANK_BY_TOOL.get(name) ?? NO_PACK_RANK
);

/**
 * At most `maxTools` tools, always-kept tools first; the result keeps the original order of the
 * tools it keeps. No cap (or a cap at or above the list size) returns the list unchanged.
 */
export const capToolsForModel = <T extends Pick<ToolDefinition, 'name'>>(
  tools: readonly T[],
  maxTools: number | undefined,
): T[] => {
  if (!maxTools || maxTools <= 0 || tools.length <= maxTools) return [...tools];
  const kept = new Set(
    tools
      .map((tool, index) => ({ tool, index, rank: toolRank(tool.name) }))
      .sort((left, right) => left.rank - right.rank || left.index - right.index)
      .slice(0, Math.max(maxTools, tools.filter((tool) => ALWAYS_KEPT_TOOL_NAMES.has(tool.name)).length))
      .map((item) => item.index),
  );
  return tools.filter((_tool, index) => kept.has(index));
};
