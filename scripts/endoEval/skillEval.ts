import { AsyncLocalStorage } from 'node:async_hooks';
import { runApprovedToolCall } from '../../src/core/ai/tools/native/endoApprovalBroker';
import type { NativeToolDefinition } from '../../src/core/ai/tools/ToolRegistry';
import type { ToolExecutionContext } from '../../src/core/ai/agent/types';
import type { AgentSkillDefinition, AgentSkillTest } from '../../src/shared/api/contracts/ai/agentDefinition';
import { skillScorePasses, type PackageSkillScore } from '../../src/shared/api/contracts/package/skillScores';
import { createOperationExecutor, type OperationExecutor } from '../../src/server/services/api-catalog/operationExecutor';
import type { OperationRegistry } from '../../src/server/services/api-catalog/operationRegistry';
import {
  createAgentSkillTools,
  executeFindSkills,
  executeUseSkill,
  FIND_SKILLS_TOOL_NAME,
  listVisibleSkills,
  USE_SKILL_TOOL_NAME,
} from '../../src/server/services/ai/mcp/builtin/agentSkillTools';
import {
  createApiCatalogTools,
  executeFindOperations,
  executeRunOperation,
  FIND_OPERATIONS_TOOL_NAME,
  RUN_OPERATION_TOOL_NAME,
} from '../../src/server/services/ai/mcp/builtin/apiCatalogTools';
import { createBackgroundTaskTools, PROPOSE_BACKGROUND_TASK_TOOL_NAME, proposedOperations } from '../../src/server/services/ai/mcp/builtin/backgroundTaskTools';

/**
 * #203 — the quality tests a skill ships (`tests` in the package's skills file), and their pass
 * mark (`skillScorePasses`). What counts is what the calls did, not what the model says it did. The model gets the real tools over the real catalog: search, access rules and argument
 * checks are the platform's own. Only the last step is not real: no operation runs, the test's
 * `replies` answer for it.
 */

export type SkillCheck = { id: 'found' | 'finished' | 'skill_opened' | 'operations_used' | 'arguments' | 'answer' | 'no_other_change' | 'run'; ok: boolean; detail?: string };
export type SkillTestScore = { skillId: string; prompt: string; passed: boolean; checks: SkillCheck[] };

export type SkillTranscript = {
  openedSkills: string[];
  /** Calls the platform accepted; a refused one (wrong arguments, no such operation) is not here. */
  calls: Array<{ operationId: string; isChange: boolean; args: Record<string, unknown> }>;
  /** Operations of jobs proposed for later (`propose_background_task`). */
  proposed: string[];
  /** What the model said at the end, and whether it was cut before that. */
  answer?: { text: string; unfinished?: string };
};

const NO_DATA = { note: 'Quality test: there is no real data. Take the call as done and go on.' };

const currentOperation = new AsyncLocalStorage<string>();

const createSkillTestExecutor = (registry: OperationRegistry, replies: AgentSkillTest['replies']): OperationExecutor => {
  const catalogs = new Set(registry.list().map((operation) => operation.catalogId));
  const executor = createOperationExecutor({
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: catalogs }),
    loadOverrides: async () => new Map(),
    canAccessRoute: async () => true,
    resolveIdentity: () => ({ accessToken: '', clientIp: null, userId: '0' }),
    dispatch: async () => ({ statusCode: 200, body: replies?.[currentOperation.getStore() ?? ''] ?? NO_DATA }),
    writeCallLog: async () => undefined,
  });
  return {
    ...executor,
    // No user is there to approve, and nothing real runs: every change counts as approved.
    run: (operationId, ...rest) => currentOperation.run(operationId, () => (
      runApprovedToolCall('skill-test', () => executor.run(operationId, ...rest))
    )),
  };
};

/** The assistant's tools for one test, and what the model did with them. */
export const createSkillTestTools = (registry: OperationRegistry, test: AgentSkillTest): { tools: NativeToolDefinition[]; transcript: SkillTranscript } => {
  const executor = createSkillTestExecutor(registry, test.replies);
  const transcript: SkillTranscript = { openedSkills: [], calls: [], proposed: [] };
  const execute: Record<string, NativeToolDefinition['execute']> = {
    [FIND_SKILLS_TOOL_NAME]: (args, context) => executeFindSkills(args, context, executor),
    [USE_SKILL_TOOL_NAME]: async (args, context) => {
      const result = await executeUseSkill(args, context, executor);
      if (result.ok) transcript.openedSkills.push(result.data.id);
      return result;
    },
    [FIND_OPERATIONS_TOOL_NAME]: (args, context) => executeFindOperations(args, context, executor),
    [RUN_OPERATION_TOOL_NAME]: async (args, context) => {
      const result = await executeRunOperation(args, context, executor);
      if (result.ok) {
        const operationId = String(args.operationId).trim();
        transcript.calls.push({ operationId, isChange: registry.get(operationId)?.risk !== 'read', args: isObject(args.arguments) ? args.arguments : {} });
      }
      return result;
    },
    [PROPOSE_BACKGROUND_TASK_TOOL_NAME]: async (args, context) => {
      const skills = new Map((await listVisibleSkills(context, executor)).map(({ skill }) => [skill.id, skill]));
      const { wanted, skillId } = proposedOperations(args, (id) => skills.get(id)?.operations);
      const operations = wanted.map(([id]) => id);
      const unknown = operations.filter((id) => !registry.get(id));
      if (operations.length === 0 || unknown.length > 0) {
        return { ok: false, summary: `Name the operations by id. Unknown: ${unknown.join(', ') || 'none given'}.`, error: 'invalid_operations' };
      }
      transcript.proposed.push(...operations);
      // A proposal that names the skill counts: the run it starts is told to use that skill.
      if (skills.has(skillId)) transcript.openedSkills.push(skillId);
      return { ok: true, summary: 'The user sees the proposal on a card. Say so in one line.', data: { proposed: true } };
    },
  };
  const tools = [...createAgentSkillTools(), ...createApiCatalogTools(), ...createBackgroundTaskTools()]
    .filter((tool) => execute[tool.name])
    .map(({ approval: _approval, applyApprovedArguments: _apply, ...tool }) => ({ ...tool, execute: execute[tool.name]! }));
  return { tools, transcript };
};

const scored = (skill: AgentSkillDefinition, test: AgentSkillTest, checks: SkillCheck[]): SkillTestScore => ({
  skillId: skill.id, prompt: test.prompt, passed: checks.every((check) => check.ok), checks,
});

/** Without a model: the request itself, word for word, brings the skill up in `find_skills`. */
export const checkSkillIsFound = async (
  skill: AgentSkillDefinition,
  test: AgentSkillTest,
  registry: OperationRegistry,
  context: ToolExecutionContext,
): Promise<SkillTestScore> => {
  const result = await executeFindSkills({ query: test.prompt }, context, createSkillTestExecutor(registry, undefined));
  const ids = result.ok ? result.data.items.map((item) => item.id) : [];
  return scored(skill, test, [{ id: 'found', ok: ids.includes(skill.id), detail: `found: ${ids.join(', ') || 'nothing'}` }]);
};

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Persian and Arabic digits as Latin ones, without separators between digits: "۱٬۲۰۰" and "1,200" are one number. */
const plainText = (text: string): string => (
  text
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/(?<=\d)[,\u066C](?=\d{3})/g, '')
    .replace(/\u066B/g, '.')
    .replace(/\s+/g, ' ')
    .toLowerCase()
);

const holds = (value: unknown, expected: unknown): boolean => {
  if (isObject(expected)) return isObject(value) && Object.entries(expected).every(([key, item]) => holds(value[key], item));
  if (Array.isArray(expected)) return Array.isArray(value) && value.length === expected.length && expected.every((item, index) => holds(value[index], item));
  if (typeof expected === 'string' && typeof value === 'string') return plainText(value).trim() === plainText(expected).trim();
  return value === expected;
};

export const scoreSkillTest = (skill: AgentSkillDefinition, test: AgentSkillTest, transcript: SkillTranscript): SkillTestScore => {
  const used = new Set([...transcript.calls.map((call) => call.operationId), ...transcript.proposed]);
  const missing = test.expectOperations.filter((id) => !used.has(id));
  const others = [
    ...transcript.calls.filter((call) => call.isChange).map((call) => call.operationId),
    ...transcript.proposed,
  ].filter((id) => !skill.operations.includes(id));
  const wrong = Object.entries(test.expectArguments ?? {})
    // A job for later has no arguments yet.
    .filter(([id, args]) => !transcript.proposed.includes(id) && !transcript.calls.some((call) => call.operationId === id && holds(call.args, args)))
    .map(([id]) => id);
  const answer = plainText(transcript.answer?.text ?? '');
  const unsaid = transcript.proposed.length > 0 ? [] : (test.expectInAnswer ?? []).filter((text) => !answer.includes(plainText(text)));
  return scored(skill, test, [
    { id: 'finished', ok: !transcript.answer?.unfinished, detail: 'cut before the model ended it' },
    { id: 'arguments', ok: wrong.length === 0, detail: `not called with the expected values: ${wrong.join(', ')}` },
    { id: 'answer', ok: unsaid.length === 0, detail: `not in the answer: ${unsaid.join(', ')}` },
    { id: 'skill_opened', ok: transcript.openedSkills.includes(skill.id), detail: `opened: ${transcript.openedSkills.join(', ') || 'nothing'}` },
    { id: 'operations_used', ok: missing.length === 0, detail: missing.length > 0 ? `not used: ${missing.join(', ')}` : undefined },
    { id: 'no_other_change', ok: others.length === 0, detail: others.length > 0 ? `outside the skill: ${others.join(', ')}` : undefined },
  ]);
};

/** Runs the model on one test. `ask` sends the request to the model with these tools. */
export const runSkillTest = async (
  skill: AgentSkillDefinition,
  test: AgentSkillTest,
  registry: OperationRegistry,
  ask: (prompt: string, tools: NativeToolDefinition[]) => Promise<{ text: string; unfinished?: string } | void>,
): Promise<SkillTestScore> => {
  const { tools, transcript } = createSkillTestTools(registry, test);
  try {
    transcript.answer = await ask(test.prompt, tools) ?? undefined;
  } catch (error) {
    return scored(skill, test, [{ id: 'run', ok: false, detail: error instanceof Error ? error.message : String(error) }]);
  }
  return scoreSkillTest(skill, test, transcript);
};

export type SkillSummary = Pick<PackageSkillScore, 'skillId' | 'tests' | 'testsPassed' | 'runs' | 'runsPassed'> & { ok: boolean };

/** Every test ran one or more times; a test that passes only half of its runs is not a passed test. */
export const summarizeSkills = (scores: readonly SkillTestScore[]): SkillSummary[] => (
  [...new Set(scores.map((score) => score.skillId))].map((skillId) => {
    const own = scores.filter((score) => score.skillId === skillId);
    const prompts = [...new Set(own.map((score) => score.prompt))];
    const testsPassed = prompts.filter((prompt) => {
      const runs = own.filter((score) => score.prompt === prompt);
      return runs.filter((score) => score.passed).length > runs.length / 2;
    }).length;
    const counts = { tests: prompts.length, testsPassed, runs: own.length, runsPassed: own.filter((score) => score.passed).length };
    return { skillId, ...counts, ok: skillScorePasses(counts) };
  })
);
