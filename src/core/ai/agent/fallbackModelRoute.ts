import { isAiModelChatCapable } from '../../../shared/api/contracts/ai/constants';
import type { AiModelEntry } from '../../../shared/api/contracts/ai/types';

/**
 * #203 — the model an agent run goes on with when its own model fails (`agent.fallbackModelId`,
 * the admin's choice). Undefined when there is none that fits:
 * - it must be enabled, chat- and tools-capable, and see images when the chat has some;
 * - a run on a local model never moves to a cloud model: its data would leave the organization.
 */
export const resolveFallbackModelId = (input: {
  modelId: string;
  fallbackModelId?: string;
  models: readonly AiModelEntry[];
  isLocal: (modelId: string) => boolean;
  hasMedia: boolean;
}): string | undefined => {
  const entry = input.models.find((model) => model.id === input.fallbackModelId?.trim());
  if (!entry?.enabled || entry.id === input.modelId) return undefined;
  if (!isAiModelChatCapable(entry) || !entry.capabilities.tools) return undefined;
  if (input.hasMedia && !entry.capabilities.vision) return undefined;
  if (input.isLocal(input.modelId) && !input.isLocal(entry.id)) return undefined;
  return entry.id;
};
