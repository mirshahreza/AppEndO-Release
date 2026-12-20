import React, { useEffect, useState } from 'react';
import { Code2, Download, FileText, Languages, Loader2 } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import type { DbEnrichmentKnowledgeLanguage } from '../../../shared/api/contracts/db-enrichment';
import {
  AppButton,
  CreateEditModalShell,
  QueryErrorPanel,
  TEXT_MUTED_CLASS,
  UiSegmentedControl,
} from '../../../shared/ui';
import { useCulture } from '../../../core/culture/CultureContext';
import {
  formatDbEnrichmentError,
  useDbEnrichmentHtmlPreviewQuery,
  useDbEnrichmentSettingsQuery,
} from '../../../shared/api/queries/dbEnrichment';
import { useDbEnrichmentExportActions } from '../hooks/useDbEnrichmentExportActions';

type GenerateDocumentationModalProps = {
  dataSource: DataSourceRecord | null;
  onClose: () => void;
};

export const DB_ENRICHMENT_EXPORT_LANGUAGES: DbEnrichmentKnowledgeLanguage[] = ['en', 'fa', 'ar'];

/**
 * #112 Phase 4 — the documentation exports: an HTML preview, and Word, Markdown (zip) and HTML
 * files from the server, in the knowledge language or another one. Texts not translated yet are
 * counted, and a translate run fills them in the background.
 */
export const GenerateDocumentationModal: React.FC<GenerateDocumentationModalProps> = ({
  dataSource,
  onClose,
}) => {
  const { t } = useCulture();
  const dataSourceId = dataSource?.id ?? '';
  const open = Boolean(dataSource);
  const settingsQuery = useDbEnrichmentSettingsQuery(dataSourceId, { enabled: open });
  const [language, setLanguage] = useState<DbEnrichmentKnowledgeLanguage | null>(null);

  // Start in the knowledge language once the settings are known.
  useEffect(() => {
    if (!open) {
      setLanguage(null);
      return;
    }
    if (language === null && settingsQuery.data) setLanguage(settingsQuery.data.knowledgeLanguage);
  }, [open, language, settingsQuery.data]);

  const previewQuery = useDbEnrichmentHtmlPreviewQuery(dataSourceId, language, { enabled: open });
  const exportActions = useDbEnrichmentExportActions({
    dataSourceId,
    language,
    knowledgeLanguage: settingsQuery.data?.knowledgeLanguage ?? null,
    enabled: open,
  });
  const { downloading, download: handleDownload } = exportActions;

  if (!open || !dataSource) {
    return null;
  }

  const loading = settingsQuery.isLoading || previewQuery.isLoading || language === null;
  const failed = settingsQuery.isError ? settingsQuery : previewQuery.isError ? previewQuery : null;

  return (
    <CreateEditModalShell
      size="maximized"
      title={<span className="truncate">{t('dbEnrichment.docs.title').replace('{name}', dataSource.name)}</span>}
      ariaLabel={t('dbEnrichment.docs.ariaLabel').replace('{name}', dataSource.name)}
      gradient={false}
      onClose={onClose}
      onBackdropClick={onClose}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      headerExtra={language ? (
        <div className="flex items-center gap-2" data-testid="db-enrichment-docs-language">
          <Languages className={`h-4 w-4 ${TEXT_MUTED_CLASS}`} aria-hidden />
          <UiSegmentedControl
            ariaLabel={t('dbEnrichment.docs.language')}
            width="fit"
            items={DB_ENRICHMENT_EXPORT_LANGUAGES.map((id) => ({ id, label: t(`dbEnrichment.settings.language.${id}`) }))}
            selectedKey={language}
            onSelectionChange={(key) => {
              if (key === 'en' || key === 'fa' || key === 'ar') setLanguage(key);
            }}
          />
        </div>
      ) : null}
      footer={(
        <div className="flex w-full flex-wrap items-center gap-2">
          {exportActions.statusText ? (
            <span className={`me-auto text-xs ${TEXT_MUTED_CLASS}`} data-testid="db-enrichment-docs-translation">
              {exportActions.statusText}
            </span>
          ) : <span className="me-auto" />}
          {exportActions.canTranslate ? (
            <AppButton intent="secondary" size="sm" disabled={exportActions.translating} onClick={exportActions.translate}>
              <Languages className="h-3.5 w-3.5" />
              {t('dbEnrichment.docs.translateNow')}
            </AppButton>
          ) : null}
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            {t('dbEnrichment.docs.close')}
          </AppButton>
          <AppButton intent="secondary" size="sm" disabled={!language || downloading !== null} onClick={() => { void handleDownload('markdown'); }}>
            {downloading === 'markdown' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Code2 className="h-3.5 w-3.5" />}
            {t('dbEnrichment.docs.saveAsMarkdown')}
          </AppButton>
          <AppButton intent="secondary" size="sm" disabled={!language || downloading !== null} onClick={() => { void handleDownload('html'); }}>
            {downloading === 'html' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {t('dbEnrichment.docs.saveAsHtml')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={!language || downloading !== null} onClick={() => { void handleDownload('word'); }}>
            {downloading === 'word' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            {t('dbEnrichment.docs.saveAsWord')}
          </AppButton>
        </div>
      )}
    >
      {failed ? (
        <div className="p-4">
          <QueryErrorPanel
            message={t('dbEnrichment.docs.loadFailed')}
            detail={formatDbEnrichmentError(failed.error)}
            onRetry={() => { void failed.refetch(); }}
            isRetrying={failed.isFetching}
          />
        </div>
      ) : loading || !previewQuery.data ? (
        <div className={`flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-sm ${TEXT_MUTED_CLASS}`}>
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('dbEnrichment.docs.loading')}
        </div>
      ) : (
        <iframe
          title={t('dbEnrichment.docs.previewTitle').replace('{name}', dataSource.name)}
          srcDoc={previewQuery.data.html}
          sandbox="allow-scripts"
          className="h-full min-h-0 w-full flex-1 border-0"
        />
      )}
    </CreateEditModalShell>
  );
};
