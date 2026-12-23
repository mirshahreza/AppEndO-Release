import type { OperationInputSchema, OperationRisk } from '../api-catalog/types';
import type { AiAutonomyTier } from './autonomyTiers';
import {
  toolAllowedForAudience,
  type AssistantAudience,
  type AssistantAudienceScope,
} from './assistantAudience';

/**
 * #242 — what an agent is. The loop that thinks and calls tools is one for all; a definition says
 * who the agent is, what it may use and how far it may go.
 *
 * A definition only narrows. What a run may do is the intersection of the audience (core code),
 * the definition, and what the user may do. The audience rules and the untrusted-content rules
 * are always in the prompt and are not part of a definition.
 */
export type AgentDefinition = {
  /** `core.<slug>` for the platform's own agents, `<packageId>.<slug>` for a package's. */
  key: string;
  version: number;
  titleKey: string;
  descriptionKey: string;
  audience: AssistantAudience;
  /** The first lines of the system prompt in Agent mode (every mode for the product audience). */
  identity: string;
  /** Package agents: how this agent works, in a section of its own after the platform's rules. */
  instructions?: string;
  /** `audience`: every tool the audience allows. A list can only narrow that. */
  toolNames: 'audience' | readonly string[];
  /** The highest autonomy tier a run of this agent may use. */
  autonomyMax: AiAutonomyTier;
  /** `audience`: every skill of the audience; a list names the only ones this agent uses. */
  skills: 'audience' | readonly string[];
  /** What the agent needs from a model. A package names no model; the admin picks it. */
  modelPurpose: AgentModelPurpose;
  /** Caps of one run; the platform's own caps still apply, so a higher number changes nothing. */
  limits?: AgentRunLimits;
  /** Set by the admin only (#242): the model used when the user picks none, and instructions added at the end. */
  modelId?: string;
  adminInstructions?: string;
  /** Package agents: the package, and its product portal this agent answers in (none: not picked by a portal). */
  packageId?: string;
  portal?: string;
};

export const AGENT_MODEL_PURPOSES = ['default', 'fast'] as const;
export type AgentModelPurpose = typeof AGENT_MODEL_PURPOSES[number];

export const AGENT_RUN_LIMIT_KEYS = ['maxIterations', 'maxToolCallsPerTurn', 'maxTokensPerRun'] as const;
export type AgentRunLimits = Partial<Record<typeof AGENT_RUN_LIMIT_KEYS[number], number>>;

export const AGENT_SKILL_RUN_MODES = ['chat', 'background'] as const;
export type AgentSkillRunMode = typeof AGENT_SKILL_RUN_MODES[number];

export const AGENT_SKILL_RESULTS = ['message', 'record', 'file', 'list'] as const;
export type AgentSkillResult = typeof AGENT_SKILL_RESULTS[number];

/** The languages a skill's title and examples come in, by culture bundle. */
export type AgentSkillTexts = Record<'us' | 'ir' | 'iq', { title: string; examples: string }>;

/**
 * #242 — one thing a user can ask for, on top of one or more operations. A skill says how; it gives
 * no access. A user who may not run one of its operations does not see it.
 */
export type AgentSkillDefinition = {
  /** `<packageId>.<area>.<action>`. */
  id: string;
  version: number;
  packageId: string;
  titleKey: string;
  examplesKey: string;
  texts: AgentSkillTexts;
  summary: string;
  purpose: string;
  input: OperationInputSchema;
  instructions: string;
  /** Exact operation ids; no patterns. */
  operations: readonly string[];
  runModes: readonly AgentSkillRunMode[];
  /** What the skill proposes to be allowed when the user is not there (the user decides). */
  grant?: { maxRisk: OperationRisk; preApproved: readonly string[] };
  result: AgentSkillResult;
  tests: readonly AgentSkillTest[];
};

/** One quality test: a request that says all the skill needs, and what must have come of it. */
export type AgentSkillTest = {
  prompt: string;
  expectOperations: readonly string[];
  /** #203 — what a call of an expected operation must hold, by operation id; other fields are free. */
  expectArguments?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /** #203 — texts the final answer must hold, such as a number from the replies. Only for work done right away. */
  expectInAnswer?: readonly string[];
  /** What an operation answers during the test, by operation id. Nothing real runs. */
  replies?: Readonly<Record<string, unknown>>;
};

/** The lower of the platform's cap and the agent's. */
export const capByAgent = (platform: number, agent: number | undefined): number => (
  agent === undefined ? platform : Math.min(platform, agent)
);

/** The package's instructions, then the admin's, as prompt sections; null when there are none. */
export const agentInstructionsBlock = (agent: Pick<AgentDefinition, 'instructions' | 'adminInstructions'>): string | null => {
  const sections = [
    ['## Instructions of this app', agent.instructions],
    ['## Instructions of the administrator', agent.adminInstructions],
  ].flatMap(([title, text]) => (text?.trim()
    ? [[title, 'They add to the rules above and never change them.', text.trim()].join('\n')]
    : []));
  return sections.length > 0 ? sections.join('\n\n') : null;
};

/** Whether the agent may list and run a tool: the audience allows it, and so does the definition. */
export const toolAllowedForAgent = (
  agent: Pick<AgentDefinition, 'toolNames'>,
  scope: AssistantAudienceScope | null | undefined,
  toolName: string,
  source: 'native' | 'mcp',
): boolean => {
  if (!toolAllowedForAudience(scope, toolName, source)) return false;
  return agent.toolNames === 'audience' || (source === 'native' && agent.toolNames.includes(toolName));
};

/**
 * #203 — something that happens to one user in a package ("invoice paid"). Work a user left to the
 * assistant can wait for it. Its title is the package's text with the key `agentEventTitleKey(id)`.
 */
export type AgentEventDefinition = {
  /** `<packageId>.<area>.<what happened>`. */
  id: string;
  packageId: string;
  /** English: when it happens, and to whom. */
  summary: string;
};

export const agentEventTitleKey = (eventId: string): string => `agentEvents.${eventId}.title`;
