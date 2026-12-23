import { z } from 'zod';
import { AI_AUTONOMY_TIERS, type AiAutonomyTier } from './autonomyTiers';
import { AGENT_RUN_LIMIT_KEYS, type AgentRunLimits } from './agentDefinition';
import type { AssistantAudience } from './assistantAudience';

/** #242 — the admin's settings of an agent or a skill. They narrow or add; they never replace a definition. */

export const AGENT_OVERRIDE_TARGET_KINDS = ['agent', 'skill'] as const;
export type AgentOverrideTargetKind = typeof AGENT_OVERRIDE_TARGET_KINDS[number];

export const AGENT_EXTRA_INSTRUCTIONS_MAX_CHARS = 2000;

const limit = z.number().int().positive().max(10_000_000).optional();

export const agentOverrideInputSchema = z.object({
  targetKind: z.enum(AGENT_OVERRIDE_TARGET_KINDS),
  targetKey: z.string().trim().min(1).max(200),
  enabled: z.boolean(),
  modelId: z.string().trim().max(128).nullish(),
  autonomyMax: z.enum(AI_AUTONOMY_TIERS).nullish(),
  extraInstructions: z.string().trim().max(AGENT_EXTRA_INSTRUCTIONS_MAX_CHARS).nullish(),
  limits: z.object(Object.fromEntries(AGENT_RUN_LIMIT_KEYS.map((key) => [key, limit])) as Record<typeof AGENT_RUN_LIMIT_KEYS[number], typeof limit>)
    .strict()
    .nullish(),
}).strict();

export type AgentOverride = {
  targetKind: AgentOverrideTargetKind;
  targetKey: string;
  enabled: boolean;
  modelId: string | null;
  autonomyMax: AiAutonomyTier | null;
  extraInstructions: string | null;
  limits: AgentRunLimits;
};

export const defaultAgentOverride = (targetKind: AgentOverrideTargetKind, targetKey: string): AgentOverride => ({
  targetKind, targetKey, enabled: true, modelId: null, autonomyMax: null, extraInstructions: null, limits: {},
});

/** Whether the settings change nothing: then there is no row. */
export const isDefaultAgentOverride = (value: AgentOverride): boolean => (
  value.enabled && !value.modelId && !value.autonomyMax && !value.extraInstructions && Object.keys(value.limits).length === 0
);

/** One row of Settings → AI Models → Agents: what the definition says, and what the admin set. */
export type AgentCatalogItem = {
  targetKind: AgentOverrideTargetKind;
  key: string;
  version: number;
  titleKey: string;
  /** Core or the package that brings it. */
  packageId: string | null;
  /** Core agents always answer; they cannot be turned off here. */
  canDisable: boolean;
  /** Agents only. */
  audience: AssistantAudience | null;
  portal: string | null;
  autonomyMax: AiAutonomyTier | null;
  limits: AgentRunLimits;
  override: AgentOverride;
};
