import type { AiModelEntry, AiSettings } from '../../../../shared/api/contracts/ai/types';
import { PRESET_AI_MODELS } from '../../../../shared/api/contracts/ai/aiModelCatalog';
import { resolveAiModelProfile, type ResolvedAiModelProfile } from '../../../../shared/api/contracts/ai/modelProfile';
import { isLocalAiModel } from '../privacy/cloudModelPrivacy';

/**
 * #31 A5 — the profile in effect for a model at run time. Local or cloud is decided by
 * `isLocalAiModel` (the same rule as privacy toward cloud models), and a known cloud model takes
 * its catalog context size when the operator left the size empty.
 */
export const resolveRuntimeModelProfile = (
  settings: Pick<AiSettings, 'providers'> | null | undefined,
  entry: AiModelEntry,
): ResolvedAiModelProfile => {
  const providerBaseUrl = (settings?.providers ?? []).find((provider) => provider.provider === entry.provider)?.baseUrl;
  const preset = PRESET_AI_MODELS.find((model) => model.id === entry.id || model.modelId === entry.modelId);
  return resolveAiModelProfile(entry, {
    local: isLocalAiModel(entry, providerBaseUrl),
    catalogContextWindowTokens: preset?.contextWindowTokens,
  });
};

/** The profile of the model with this id (default model when empty); undefined for an unknown id. */
export const resolveRuntimeModelProfileById = (
  settings: AiSettings | null | undefined,
  modelId?: string,
): ResolvedAiModelProfile | undefined => {
  if (!settings) return undefined;
  const id = modelId?.trim() || settings.defaultModelId;
  const entry = (settings.models ?? []).find((model) => model.id === id);
  return entry ? resolveRuntimeModelProfile(settings, entry) : undefined;
};
