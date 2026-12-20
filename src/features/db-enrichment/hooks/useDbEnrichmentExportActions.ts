import { useState } from 'react';
import type { DbEnrichmentExportFormat, DbEnrichmentKnowledgeLanguage } from '../../../shared/api/contracts/db-enrichment';
import {
  fetchDbEnrichmentExport,
  formatDbEnrichmentError,
  saveDbEnrichmentExportFile,
  useDbEnrichmentTranslationStatusQuery,
  useTranslateDbEnrichmentMutation,
} from '../../../shared/api/queries/dbEnrichment';
import { showAppFeedbackToast } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';

type ExportActionsInput = {
  dataSourceId: string;
  /** The export language; null until the settings are known. */
  language: DbEnrichmentKnowledgeLanguage | null;
  knowledgeLanguage: DbEnrichmentKnowledgeLanguage | null;
  enabled: boolean;
};

/**
 * #112 Phase 4 — what the documentation dialog and the export panel share: downloading a file,
 * how much is translated into the chosen language, and starting a translation.
 */
export function useDbEnrichmentExportActions({ dataSourceId, language, knowledgeLanguage, enabled }: ExportActionsInput) {
  const t = useCultureT();
  const [downloading, setDownloading] = useState<DbEnrichmentExportFormat | null>(null);
  const translated = Boolean(language && knowledgeLanguage && language !== knowledgeLanguage);
  const statusQuery = useDbEnrichmentTranslationStatusQuery(dataSourceId, language, { enabled: enabled && translated });
  const translateMutation = useTranslateDbEnrichmentMutation(dataSourceId);
  const status = translated ? statusQuery.data ?? null : null;
  const missing = status ? status.total - status.translated : 0;

  const download = async (format: DbEnrichmentExportFormat) => {
    if (!language) return;
    setDownloading(format);
    try {
      saveDbEnrichmentExportFile(await fetchDbEnrichmentExport(dataSourceId, format, language));
    } catch (error) {
      showAppFeedbackToast(`${t('dbEnrichment.docs.downloadFailed')} ${formatDbEnrichmentError(error)}`, { type: 'error' });
    } finally {
      setDownloading(null);
    }
  };

  const translate = () => {
    if (!language) return;
    translateMutation.mutate(language, {
      onSuccess: ({ runId }) => {
        showAppFeedbackToast(t('dbEnrichment.docs.translationQueued').replace('{runId}', String(runId)), { type: 'success' });
      },
      onError: (error) => {
        showAppFeedbackToast(`${t('dbEnrichment.docs.translateFailed')} ${formatDbEnrichmentError(error)}`, { type: 'error' });
      },
    });
  };

  /** "1100 of 1100 texts translated" or "40 texts are not translated yet", when another language is chosen. */
  const statusText = status
    ? (missing > 0
      ? t('dbEnrichment.docs.untranslated').replace('{count}', String(missing))
      : t('dbEnrichment.docs.translationStatus').replace('{translated}', String(status.translated)).replace('{total}', String(status.total)))
    : null;

  return {
    downloading,
    download,
    translate,
    translating: translateMutation.isPending,
    canTranslate: translated && missing > 0,
    statusText,
  };
}
