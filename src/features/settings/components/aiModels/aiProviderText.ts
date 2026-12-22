import {
  resolveEffectiveModelBaseUrl,
  type AiProviderHostKind,
} from '../../../../shared/api/contracts/ai/constants';
import type { AiProviderKind } from '../../../../shared/api/contracts/ai/types';
import { isolateText } from '../form/SettingsDialogParts';

/** Translated texts of the AI provider catalog and its endpoint hints. */

type ProviderTemplate = { id: string; label: string };

type Translate = (key: string, params?: Record<string, string | number>) => string;

const AZURE_EXAMPLE_URL = 'https://YOUR-RESOURCE.openai.azure.com';
const COMPATIBLE_EXAMPLE_URL = 'http://localhost:1234/v1';

/** Templates named after a product keep that name; only the two generic ones are translated. */
const TRANSLATED_LABEL_TEMPLATE_IDS = new Set(['other-cloud', 'other-local']);

export const providerTemplateLabel = (t: Translate, template: ProviderTemplate): string => (
  TRANSLATED_LABEL_TEMPLATE_IDS.has(template.id)
    ? t(`settings.ai.providerTemplate.${template.id}.label`)
    : template.label
);

export const providerTemplateDescription = (t: Translate, template: ProviderTemplate): string => (
  t(`settings.ai.providerTemplate.${template.id}.description`)
);

export const providerTemplateKeyHint = (t: Translate, template: ProviderTemplate): string => (
  t(`settings.ai.providerTemplate.${template.id}.keyHint`)
);

export const providerHostLabel = (t: Translate, hostKind: AiProviderHostKind): string => (
  t(hostKind === 'local' ? 'settings.ai.providerHostLocal' : 'settings.ai.providerHostCloud')
);

export const providerHostHint = (t: Translate, hostKind: AiProviderHostKind): string => (
  t(hostKind === 'local' ? 'settings.ai.providerHostLocalHint' : 'settings.ai.providerHostCloudHint')
);

export const providerEndpointHint = (
  t: Translate,
  provider: AiProviderKind,
  configured?: string | null,
): string => {
  const trimmed = configured?.trim();
  if (trimmed) return t('settings.ai.endpoint.requestsUse', { url: isolateText(trimmed) });
  const builtin = resolveEffectiveModelBaseUrl(provider);
  if (builtin) return t('settings.ai.endpoint.builtinDefault', { url: isolateText(builtin) });
  if (provider === 'google-gemini') return t('settings.ai.endpoint.gemini');
  if (provider === 'azure-openai') {
    return t('settings.ai.endpoint.noDefault', { url: isolateText(AZURE_EXAMPLE_URL) });
  }
  if (provider === 'openai-compatible') {
    return t('settings.ai.endpoint.noDefault', { url: isolateText(COMPATIBLE_EXAMPLE_URL) });
  }
  return t('settings.ai.endpoint.configure');
};

export const modelEndpointHint = (
  t: Translate,
  provider: AiProviderKind,
  modelBaseUrl?: string | null,
  providerBaseUrl?: string | null,
): string => {
  const modelTrimmed = modelBaseUrl?.trim();
  if (modelTrimmed) return t('settings.ai.endpoint.modelOverride', { url: isolateText(modelTrimmed) });
  const providerTrimmed = providerBaseUrl?.trim();
  if (providerTrimmed) return t('settings.ai.endpoint.inherits', { url: isolateText(providerTrimmed) });
  const effective = resolveEffectiveModelBaseUrl(provider);
  return effective
    ? t('settings.ai.endpoint.effective', { url: isolateText(effective) })
    : providerEndpointHint(t, provider, null);
};
