import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { bootstrapCultureTranslationRuntime } from '../../core/culture/CultureTranslationOverrides';
import { loadMasterTranslationBundle } from '../../core/culture/TranslationRuntime';
import { apiPatch } from '../api/client';
import { fetchPlatformCultureTranslations } from '../api/queries/platformCrud';
import { platformQueryKeys } from '../api/queries/platform';
import type { UpsertPlatformCultureTranslationEntryResponse } from '../api/contracts/platform/cultureTranslations';

export function useFormHelpTranslationSave() {
  const queryClient = useQueryClient();

  return useCallback(async (key: string, masterValue: string) => {
    const trimmedKey = key.trim();
    if (!trimmedKey) {
      throw new Error('Translation key is required.');
    }

    const { data, response } = await apiPatch<UpsertPlatformCultureTranslationEntryResponse>(
      '/api/platform/culture-translations/entry',
      { key: trimmedKey, masterValue },
    );
    if (!response.ok || data?.success !== true) {
      throw new Error('Failed to save end-user help.');
    }

    const translations = await fetchPlatformCultureTranslations();
    bootstrapCultureTranslationRuntime({
      revision: translations.revision,
      cultureOverrides: translations.cultureOverrides,
    });
    await loadMasterTranslationBundle();
    await queryClient.invalidateQueries({ queryKey: platformQueryKeys.cultureTranslations() });
  }, [queryClient]);
}