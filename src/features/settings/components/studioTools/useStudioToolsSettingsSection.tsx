import { useCallback, useEffect, useState } from 'react';
import { formatQueryError } from '../../../../shared/api/client';
import type { PlatformStudioToolsConfig } from '../../../../shared/api/contracts/studioTools/config';
import {
  useSaveStudioToolsSettingsConfigMutation,
  useStudioToolsSettingsConfigQuery,
} from '../../../../shared/api/queries/studioTools';

export function useStudioToolsSettingsSection(options?: { enabled?: boolean }) {
  const configQuery = useStudioToolsSettingsConfigQuery(options?.enabled ?? true);
  const saveMutation = useSaveStudioToolsSettingsConfigMutation();
  const [draftConfig, setDraftConfig] = useState<PlatformStudioToolsConfig | null>(null);

  useEffect(() => {
    if (configQuery.data) setDraftConfig(configQuery.data);
  }, [configQuery.data]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!draftConfig) return false;
    try {
      await saveMutation.mutateAsync(draftConfig);
      return true;
    } catch {
      return false; // shown through formError
    }
  }, [draftConfig, saveMutation]);

  return {
    isLoading: configQuery.isLoading,
    loadError: configQuery.isError
      ? formatQueryError(configQuery.error, 'Failed to load Studio tools settings.')
      : null,
    retryLoad: configQuery.refetch,
    draftConfig,
    setDraftConfig,
    formError: saveMutation.isError
      ? formatQueryError(saveMutation.error, 'Failed to save Studio tools settings.')
      : null,
    isDirty: Boolean(configQuery.data && draftConfig)
      && JSON.stringify(configQuery.data) !== JSON.stringify(draftConfig),
    isSaving: saveMutation.isPending,
    handleSave,
  };
}

export type StudioToolsSettingsSectionModel = ReturnType<typeof useStudioToolsSettingsSection>;
