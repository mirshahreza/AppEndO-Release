import { agentRegistry } from '../../../../../core/ai/agents/agentRegistry';
import { currentRunAttribution } from '../../../../../core/ai/agent/runAttribution';
import type { ToolExecutionContext } from '../../../../../core/ai/agent/types';
import type { NativeToolDefinition } from '../../../../../core/ai/tools/ToolRegistry';
import type { AgentSkillDefinition } from '../../../../../shared/api/contracts/ai/agentDefinition';
import { operationVisibleToAudience } from '../../../../../shared/api/contracts/ai/assistantAudience';
import { logger } from '../../../../../core/logging/Logger';
import type { OperationExecutor } from '../../../api-catalog/operationExecutor';
import { searchOperations } from '../../../api-catalog/operationSearch';
import { recordAgentRunSkill } from '../../agentRuns';
import { resolveOperationExecutor, toOperationCaller } from './apiCatalogTools';

/**
 * #242 — skills in chat, the same two steps as operations: `find_skills` searches titles and
 * summaries, `use_skill` brings one skill's full instructions. A skill gives no access: one that
 * needs an operation this user may not run here is neither found nor opened.
 */

export const FIND_SKILLS_TOOL_NAME = 'find_skills';
export const USE_SKILL_TOOL_NAME = 'use_skill';

const MAX_SKILL_RESULTS = 8;

/** The skills this user may use here: allowed by the run's agent, with every operation visible to the user. */
export const listVisibleSkills = async (
  context: ToolExecutionContext | undefined,
  executor: Pick<OperationExecutor, 'visibleOperations'>,
): Promise<Array<{ skill: AgentSkillDefinition; operations: Awaited<ReturnType<OperationExecutor['visibleOperations']>> }>> => {
  const agent = agentRegistry.forAudience(context?.audience);
  const skills = agentRegistry.listSkills().filter((skill) => agent.skills === 'audience' || agent.skills.includes(skill.id));
  if (skills.length === 0) return [];
  const visible = new Map((await executor.visibleOperations(toOperationCaller(context)))
    .filter((item) => operationVisibleToAudience(item.operation, context?.audience))
    .map((item) => [item.operation.id, item]));
  return skills
    .filter((skill) => skill.operations.every((id) => visible.has(id)))
    .map((skill) => ({ skill, operations: skill.operations.map((id) => visible.get(id)!) }));
};

export const executeFindSkills = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
  executor?: OperationExecutor,
) => {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) return { ok: false as const, summary: 'query is required: describe what the user wants done.', error: 'missing_query' };
  const visible = await listVisibleSkills(context, executor ?? (await resolveOperationExecutor()));
  const byId = new Map(visible.map(({ skill }) => [skill.id, skill]));
  // Skills are ranked by the operations' search: same texts, same Persian and Arabic handling.
  const items = searchOperations(query, visible.map(({ skill }) => ({
    id: skill.id,
    catalogId: skill.packageId,
    routes: [],
    summary: skill.summary,
    purpose: skill.purpose,
    titleKey: skill.titleKey,
    examplesKey: skill.examplesKey,
    texts: skill.texts,
    input: skill.input,
    risk: 'read' as const,
  })), MAX_SKILL_RESULTS).map(({ id }) => {
    const skill = byId.get(id)!;
    return { id, summary: skill.summary, purpose: skill.purpose, runModes: skill.runModes, result: skill.result };
  });
  return {
    ok: true as const,
    summary: items.length > 0 ? `Found ${items.length} skill(s) for "${query}".` : `No skill found for "${query}". Try find_operations.`,
    data: { items },
  };
};

export const executeUseSkill = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
  executor?: OperationExecutor,
) => {
  const skillId = typeof args.skillId === 'string' ? args.skillId.trim() : '';
  if (!skillId) return { ok: false as const, summary: 'skillId is required (from find_skills).', error: 'missing_skill_id' };
  const found = (await listVisibleSkills(context, executor ?? (await resolveOperationExecutor()))).find(({ skill }) => skill.id === skillId);
  if (!found) return { ok: false as const, summary: `No skill "${skillId}" for this user. Use find_skills first.`, error: 'unknown_skill' };
  const { skill, operations } = found;
  // The admin's addition stays apart from the skill's own text (#242).
  const adminInstructions = agentRegistry.getOverride('skill', skill.id)?.extraInstructions;
  const runId = currentRunAttribution()?.runId;
  if (runId) {
    await recordAgentRunSkill(runId, skill.id).catch((error: unknown) => {
      logger.warn('AgentSkills', 'The skill of a run was not recorded', { runId, skillId, error });
    });
  }
  return {
    ok: true as const,
    summary: `Loaded the skill "${skill.id}".`,
    data: {
      id: skill.id,
      version: skill.version,
      instructions: skill.instructions,
      ...(adminInstructions ? { adminInstructions } : {}),
      input: skill.input,
      result: skill.result,
      runModes: skill.runModes,
      operations: operations.map(({ operation, risk }) => ({
        id: operation.id, summary: operation.summary, risk, input: operation.input,
      })),
    },
  };
};

export const createAgentSkillTools = (): NativeToolDefinition[] => [
  {
    name: FIND_SKILLS_TOOL_NAME,
    description: 'Find a skill: a whole job this app knows how to do for the user (a report, a follow-up, a plan), described in plain words in any language. Only skills this user may use are returned. Call it when the request is a job of several steps; for one action use find_operations.',
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'What the user wants done, e.g. "weekly report of my orders".' } },
      required: ['query'],
    },
    execute: async (args, context) => executeFindSkills(args, context),
  },
  {
    name: USE_SKILL_TOOL_NAME,
    description: 'Load one skill from find_skills: its instructions, its inputs and the exact operations it uses. Ask the user for missing required inputs, then follow the instructions with run_operation. Loading a skill runs nothing and gives no extra access; approvals stay as they are.',
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: { skillId: { type: 'string', description: 'Skill id from find_skills.' } },
      required: ['skillId'],
    },
    execute: async (args, context) => executeUseSkill(args, context),
  },
];
