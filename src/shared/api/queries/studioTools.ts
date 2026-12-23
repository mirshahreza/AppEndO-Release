import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPut } from '../client';
import {
  normalizePlatformStudioToolsConfig,
  type PlatformStudioToolsConfig,
} from '../contracts/studioTools/config';
import { patchBootQueries } from './boot';

const STUDIO_TOOLS_CONFIG_PATH = '/api/settings/studio-tools/config';
const studioToolsConfigQueryKey = ['studio-tools', 'config'] as const;

type StudioToolsConfigResponse = { success: boolean; config?: PlatformStudioToolsConfig };

export function useStudioToolsSettingsConfigQuery(enabled = true) {
  return useQuery({
    queryKey: studioToolsConfigQueryKey,
    queryFn: async ({ signal }) => {
      const { data, response } = await apiGet<StudioToolsConfigResponse>(STUDIO_TOOLS_CONFIG_PATH, { signal });
      if (!response.ok || data?.success !== true || !data.config) {
        throw new Error('Failed to load Studio tools settings.');
      }
      return normalizePlatformStudioToolsConfig(data.config);
    },
    enabled,
  });
}

export function useSaveStudioToolsSettingsConfigMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (config: PlatformStudioToolsConfig) => {
      const { data, response } = await apiPut<StudioToolsConfigResponse>(STUDIO_TOOLS_CONFIG_PATH, config);
      if (!response.ok || data?.success !== true || !data.config) {
        throw new Error('Failed to save Studio tools settings.');
      }
      return normalizePlatformStudioToolsConfig(data.config);
    },
    onSuccess: (config) => {
      queryClient.setQueryData(studioToolsConfigQueryKey, config);
      // The open shell reads the boot payload, so the menu follows the switches without a reload.
      patchBootQueries(queryClient, (current) => (current ? { ...current, studioTools: config } : current));
    },
  });
}
