import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPut } from '../client';

export type PerformanceSettings = {
  sqlServerMaxMemoryMb: number | null;
  edgePoolMax: number | null;
  edgePoolMin: number | null;
  edgePoolIdleMs: number | null;
  edgePoolAcquireMs: number | null;
  mssqlPoolMax: number | null;
  mssqlPoolMin: number | null;
  mssqlPoolIdleMs: number | null;
  optimizeForAdHocWorkloads: boolean | null;
  memberDirectoryCountCacheTtlMs: number;
  dashboardWidgetCacheTtlMs: number;
  serverPerfHeaderDetail: boolean;
};

export type PerformanceSettingsFieldView = {
  key: keyof PerformanceSettings;
  configured: number | boolean | null;
  effective: number | boolean | null;
  recommended: number | boolean | null;
  ruleKey: string | null;
  warning: 'far' | null;
  apply: 'online-sql' | 'pool-restart' | 'immediate';
};

type PerformanceSettingsView = {
  settings: PerformanceSettings;
  fields: PerformanceSettingsFieldView[];
  physicalMemoryMb: number | null;
  cpuCount: number;
  maxWorkerThreads: number | null;
  sqlAvailable: boolean;
  poolsAppliedLive: { edge: boolean; controlPlane: boolean };
};

const performanceSettingsQueryKeys = {
  all: ['settings', 'performance'] as const,
};

export function usePerformanceSettingsQuery(enabled = true) {
  return useQuery({
    queryKey: performanceSettingsQueryKeys.all,
    queryFn: async () => {
      const { data, response } = await apiGet<PerformanceSettingsView & { success?: boolean; error?: string }>(
        '/api/settings/performance',
      );
      if (!response.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load performance settings.');
      }
      return data;
    },
    enabled,
    staleTime: 15_000,
  });
}

export function useSavePerformanceSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: PerformanceSettings) => {
      const { data, response } = await apiPut<PerformanceSettingsView & { success?: boolean; error?: string }>(
        '/api/settings/performance',
        settings,
      );
      if (!response.ok || data.success === false) {
        throw new Error(data.error || 'Failed to save performance settings.');
      }
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(performanceSettingsQueryKeys.all, data);
    },
  });
}
