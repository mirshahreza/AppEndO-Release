import type { AiModelEntry } from '../../../shared/api/contracts/ai/types';
import { isAiModelChatCapable } from '../../../shared/api/contracts/ai/constants';
import { resolvePreferredAgentModelId } from '../../../shared/lib/resolvePreferredAgentModel';
import type { AgentMode } from '../../../shared/api/contracts/ai/agentTypes';
import type { TurnExecutionProfile } from './turnExecutionProfile';

/**
 * #201 phase 2 — separate model config for coding. `agent.codingModelId` is used for EndO
 * coding runs (Agent mode, implement profiles) when the requested model is an automatic choice
 * (empty, the platform default, or the auto-picked preferred agent model). A model the user
 * picked explicitly always wins. The coding model must be enabled, chat- and tools-capable.
 */
export const resolveCodingModelId = (input: {
  mode: AgentMode;
  executionProfile?: TurnExecutionProfile;
  requestedModelId?: string;
  codingModelId?: string;
  defaultModelId: string;
  models: readonly AiModelEntry[];
}): string | undefined => {
  const requested = input.requestedModelId?.trim() || undefined;
  const coding = input.codingModelId?.trim();
  if (!coding || input.mode !== 'agent') return requested;
  if (input.executionProfile !== 'agent_implement' && input.executionProfile !== 'agent_implement_governed') return requested;
  const entry = input.models.find((model) => model.id === coding);
  if (!entry || !entry.enabled || !isAiModelChatCapable(entry) || !entry.capabilities.tools) return requested;
  return isAutomaticModelChoice(requested, input) ? coding : requested;
};

/** Empty, the platform default, or the auto-picked preferred agent model: the user picked nothing. */
const isAutomaticModelChoice = (
  requested: string | undefined,
  settings: { defaultModelId: string; models: readonly AiModelEntry[] },
): boolean => !requested
  || requested === settings.defaultModelId
  || requested === resolvePreferredAgentModelId(settings.models, settings.defaultModelId);

/**
 * #242 — the model the admin chose for the run's agent, used the same way: only when the user
 * picked nothing, and only while it is enabled and fits (`needsTools`: an agent run).
 */
export const resolveAgentModelId = (input: {
  requestedModelId?: string;
  agentModelId?: string;
  needsTools: boolean;
  defaultModelId: string;
  models: readonly AiModelEntry[];
}): string | undefined => {
  const requested = input.requestedModelId?.trim() || undefined;
  const entry = input.agentModelId ? input.models.find((model) => model.id === input.agentModelId) : undefined;
  if (!entry?.enabled || !isAiModelChatCapable(entry) || (input.needsTools && !entry.capabilities.tools)) return requested;
  return isAutomaticModelChoice(requested, input) ? entry.id : requested;
};
