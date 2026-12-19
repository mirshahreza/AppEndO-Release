import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatQueryError } from '../../../../shared/api/client';
import {
  usePerformanceSettingsQuery,
  useSavePerformanceSettingsMutation,
  type PerformanceSettings,
} from '../../../../shared/api/queries/performanceSettings';

export function usePerformanceSettingsSection(options?: { enabled?: boolean }) {
  const enabled = options?.enabled ?? true;
  const query = usePerformanceSettingsQuery(enabled);
  const saveMutation = useSavePerformanceSettingsMutation();
  const [saved, setSaved] = useState<PerformanceSettings | null>(null);
  const [draft, setDraft] = useState<PerformanceSettings | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!query.data?.settings) return;
    setSaved(query.data.settings);
    setDraft(query.data.settings);
    setFormError(null);
  }, [query.data]);

  const isDirty = useMemo(() => {
    if (!saved || !draft) return false;
    return JSON.stringify(saved) !== JSON.stringify(draft);
  }, [draft, saved]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!draft) return false;
    setFormError(null);
    setIsSaving(true);
    try {
      const view = await saveMutation.mutateAsync(draft);
      setSaved(view.settings);
      setDraft(view.settings);
      return true;
    } catch (error) {
      setFormError(formatQueryError(error, 'Failed to save performance settings.'));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [draft, saveMutation]);

  return {
    isLoading: query.isLoading,
    isError: query.isError,
    loadError: query.isError
      ? formatQueryError(query.error, 'Failed to load performance settings.')
      : null,
    retryLoad: query.refetch,
    view: query.data ?? null,
    draft,
    setDraft,
    formError,
    isDirty,
    isSaving,
    handleSave,
  };
}

export type PerformanceSettingsSectionModel = ReturnType<typeof usePerformanceSettingsSection>;
