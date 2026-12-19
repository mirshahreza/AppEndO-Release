import type { AiModelEntry, AiProviderConfig } from '../../../shared/api/contracts/ai/types';
import {
  resolveAiProviderConfig,
  resolveModelRuntimeBaseUrl,
} from '../../../shared/api/contracts/ai/validators';
import type { AiSettings } from '../../../shared/api/contracts/ai/types';
import type { IAiProvider } from '../IAiProvider';
import { createAiSdkProvider } from '../aiSdk/aiSdkProviders';
import type { ProviderRuntimeConfig } from './providerUtils';
import { resolveEffectiveRequestParams } from './modelRequestParams';

const toRuntimeConfig = (
  entry: AiModelEntry,
  providerConfig?: AiProviderConfig,
): ProviderRuntimeConfig => ({
  displayName: entry.name,
  modelId: entry.modelId,
  baseUrl: resolveModelRuntimeBaseUrl(entry, providerConfig),
  apiKey: providerConfig?.apiKey,
  apiVersion: entry.apiVersion,
  deploymentName: entry.deploymentName,
  organizationId: providerConfig?.organizationId,
  timeoutMs: entry.timeoutMs,
  requestParams: resolveEffectiveRequestParams(entry),
  usageModelId: entry.id,
});

export const createProviderForModel = (
  entry: AiModelEntry,
  providerConfig?: AiProviderConfig,
): IAiProvider => {
  // #31 Phase 1 — every chat model runs through the AI SDK adapter.
  return createAiSdkProvider(entry.provider, toRuntimeConfig(entry, providerConfig));
};

export const createProviderForSettingsModel = (
  settings: AiSettings,
  entry: AiModelEntry,
): IAiProvider => {
  const providerConfig = resolveAiProviderConfig(settings, entry.provider);
  return createProviderForModel(entry, providerConfig);
};

const testProviderConnection = async (provider: IAiProvider): Promise<string> => {
  if ('testConnection' in provider && typeof provider.testConnection === 'function') {
    return provider.testConnection();
  }
  return provider.chat([{ role: 'user', content: 'ping' }]);
};
