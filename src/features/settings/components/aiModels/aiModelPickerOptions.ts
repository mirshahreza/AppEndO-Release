import { PRESET_AI_MODELS } from '../../../../shared/api/contracts/ai/constants';
import type { AiProviderKind, AiRemoteModelSummary } from '../../../../shared/api/contracts/ai/types';

export type AiModelPickerOption = {
  id: string;
  title: string;
  subtitle: string;
  metaLines: string[];
  remote?: AiRemoteModelSummary;
};

const uniqueMetaLines = (lines: Array<string | undefined>): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const line of lines) {
    const trimmed = line?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
};

export const buildAiModelPickerOptions = (
  provider: AiProviderKind,
  remoteModels: AiRemoteModelSummary[],
): AiModelPickerOption[] => {
  const byId = new Map<string, AiModelPickerOption>();

  for (const preset of PRESET_AI_MODELS.filter((entry) => entry.provider === provider)) {
    byId.set(preset.modelId, {
      id: preset.modelId,
      title: preset.name || preset.modelId,
      subtitle: preset.modelId,
      metaLines: uniqueMetaLines([
        preset.note,
        preset.contextWindowTokens
          ? `${preset.contextWindowTokens.toLocaleString()} context window`
          : undefined,
      ]),
    });
  }

  for (const remote of remoteModels) {
    const existing = byId.get(remote.id);
    const pricing = [remote.pricingPrompt, remote.pricingCompletion].filter(Boolean).join(' / ');
    byId.set(remote.id, {
      id: remote.id,
      title: remote.name?.trim() || existing?.title || remote.id,
      subtitle: remote.id,
      metaLines: uniqueMetaLines([
        remote.description,
        remote.contextLength
          ? `${remote.contextLength.toLocaleString()} context window`
          : undefined,
        pricing ? `Pricing (prompt / completion): ${pricing}` : undefined,
        ...(existing?.metaLines ?? []),
      ]),
      remote,
    });
  }

  return [...byId.values()].sort((left, right) => left.id.localeCompare(right.id));
};