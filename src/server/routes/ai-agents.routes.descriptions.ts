import { AGENT_EXTRA_INSTRUCTIONS_MAX_CHARS } from '../../shared/api/contracts/ai/agentOverride';
import { AGENT_RUN_FILTERS } from '../../shared/api/contracts/ai/agentRunView';
import { AGENT_STOP_REASON_MAX_CHARS } from '../../shared/api/contracts/ai/agentStop';
import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/** #242 — description contract of ai-agents.routes.ts: the agents and skills and the admin's settings for them. */
export const AI_AGENTS_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.aiAgents.list', {
    routes: [{ method: 'GET', path: '/api/ai/agents' }],
    summary: 'Lists the AI agents and their skills on this platform, who brings each one, and the settings an admin gave it.',
    purpose: 'Answer "which agents do we have?", "what can the assistant of this app do?" or "is this skill on?", and read the current settings before changing them. For admins.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Agents and skills: targetKind (agent or skill), key, version, titleKey, packageId (null for the platform\'s own), canDisable, audience, portal, autonomyMax and limits from the definition, and override (the admin\'s settings: enabled, modelId, autonomyMax, extraInstructions, limits).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiAgents.saveSettings', {
    routes: [{ method: 'PUT', path: '/api/ai/agents/settings' }],
    summary: 'Saves the admin\'s settings of one AI agent or skill: on or off, model, highest autonomy, limits and extra instructions.',
    purpose: 'Turn a skill or an app\'s agent off or on, choose its model, lower how much it may do on its own, or add instructions. Send every setting that should hold: one that is left out goes back to the definition. Settings can only narrow an agent or add to it. For admins.',
    input: {
      type: 'object',
      properties: {
        targetKind: { type: 'string', enum: ['agent', 'skill'], description: 'What the settings are for.' },
        targetKey: { type: 'string', description: 'The key from the list of agents and skills.' },
        enabled: { type: 'boolean', description: 'False turns it off. The platform\'s own assistants cannot be turned off.' },
        modelId: { type: 'string', description: 'Agents only: the id of an enabled model with chat and tools, used when the user picks no model. Left out: the platform default.' },
        autonomyMax: { type: 'string', enum: ['ADVISOR_ONLY', 'CO_PILOT', 'AUTOPILOT'], description: 'Agents only: the most it may do on its own. It never goes above the definition. Left out: as the definition says.' },
        extraInstructions: { type: 'string', description: `Instructions added after the agent's or skill's own, at most ${AGENT_EXTRA_INSTRUCTIONS_MAX_CHARS} characters. Left out: none.` },
        limits: { type: 'object', description: 'Agents only: caps of one run, whole numbers above 0: maxIterations, maxToolCallsPerTurn, maxTokensPerRun. A lower cap elsewhere still applies. Left out: none.' },
      },
      required: ['targetKind', 'targetKey', 'enabled'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'settings', description: 'The saved settings.' }] },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiAgents.listStops', {
    routes: [{ method: 'GET', path: '/api/ai/agents/stops' }],
    summary: 'Lists the emergency stops of the assistant that hold now: for everyone, for a package or for a user.',
    purpose: 'Answer "is the assistant stopped?", "for whom and since when?", or find the id of a stop to lift it. For admins.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Stops that hold now: id, scope (all, package or user), targetKey (package id or user id), targetLabel (user name), reason, createdByLabel and createdAt.' },
        { name: 'packages', description: 'Ids of the packages that can be stopped.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiAgents.stop', {
    routes: [{ method: 'POST', path: '/api/ai/agents/stops' }],
    summary: 'Emergency stop: keeps the assistant from working for everyone, for one package or for one user.',
    purpose: 'Use when the assistant misbehaves and must stop now. Nothing new starts and running work ends before its next step; planned work waits until the stop is lifted. A stop for everyone also ends this chat\'s own run. For admins.',
    input: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['all', 'package', 'user'], description: 'Whom the stop is for.' },
        targetKey: { type: 'string', description: 'The package id or the user id. Left out for everyone.' },
        reason: { type: 'string', description: `Why, for other admins; users do not see it. At most ${AGENT_STOP_REASON_MAX_CHARS} characters.` },
      },
      required: ['scope'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: 'The stop that holds now.' }] },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiAgents.liftStop', {
    routes: [{ method: 'DELETE', path: '/api/ai/agents/stops/:id' }],
    summary: 'Lifts an emergency stop of the assistant; work that waited goes on.',
    purpose: 'Let the assistant work again for everyone, a package or a user after an emergency stop. For admins.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The id from the list of stops.' } },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.aiAgents.listRuns', {
    routes: [{ method: 'GET', path: '/api/ai/agents/runs' }],
    summary: 'Lists the runs of the AI agents with state, failure cause, duration and cost.',
    purpose: 'Find failed or cut-off agent runs and the runId to read their steps. Holds no messages or results. For admins.',
    input: {
      type: 'object',
      properties: {
        filter: { type: 'string', enum: [...AGENT_RUN_FILTERS], description: 'State: problem is failed or cut off by a server stop. Left out: all.' },
        work: { type: 'string', enum: ['chat', 'background'], description: 'Only chats or only background work. Left out: both.' },
        userId: { type: 'integer', description: 'Only the runs of this user.' },
        days: { type: 'integer', description: 'How many days back, 1 to 365. Left out: 7.' },
        page: { type: 'integer', description: 'Page number from 1.' },
        pageSize: { type: 'integer', description: 'Runs per page, 1 to 100. Left out: 25.' },
      },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'items', description: 'Runs, newest first: runId, status, origin (chat, task, schedule, event or workflow), agentKey, skillId, ownerUserId, ownerLabel, startedAt, endedAt, failure (code and the cleaned error text) and cost (modelCalls, inputTokens, outputTokens, costMicros in millionths of currency).' },
        { name: 'hasMore', description: 'True when there is a next page.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiAgents.readSteps', {
    routes: [{ method: 'GET', path: '/api/ai/agents/runs/:runId' }],
    summary: 'Reads the steps of one AI agent execution, with its failure cause, durations and cost.',
    purpose: 'Diagnose why an agent failed or was slow. Steps hold names, codes and costs, never arguments or results. For admins.',
    input: {
      type: 'object',
      properties: { runId: { type: 'string', description: 'The runId from core.aiAgents.listRuns.' } },
      required: ['runId'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'item', description: 'The same fields as in the list, with steps (oldest first) and hasEarlierSteps when only the last ones are here.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
];
