import React, { useEffect, useState } from 'react';
import { Code2, Download, Eye, FileText, Languages, Loader2 } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import type { DbEnrichmentExportFormat, DbEnrichmentKnowledgeLanguage } from '../../../shared/api/contracts/db-enrichment';
import { useDbEnrichmentSettingsQuery } from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  FormSection,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  UiSegmentedControl,
} from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { useDbEnrichmentExportActions } from '../hooks/useDbEnrichmentExportActions';
import { DB_ENRICHMENT_EXPORT_LANGUAGES } from './GenerateDocumentationModal';

type DbEnrichmentExportPanelProps = {
  dataSource: DataSourceRecord;
  /** Opens the documentation dialog with its preview. */
  onPreview: () => void;
};

const FORMATS: { format: DbEnrichmentExportFormat; icon: React.ElementType; titleKey: string; hintKey: string }[] = [
  { format: 'word', icon: FileText, titleKey: 'dbEnrichment.docs.saveAsWord', hintKey: 'dbEnrichment.organize.export.wordHint' },
  { format: 'markdown', icon: Code2, titleKey: 'dbEnrichment.docs.saveAsMarkdown', hintKey: 'dbEnrichment.organize.export.markdownHint' },
  { format: 'html', icon: Download, titleKey: 'dbEnrichment.docs.saveAsHtml', hintKey: 'dbEnrichment.organize.export.htmlHint' },
];

/** #112 Phase 4c — the documentation files in one place: pick a language, see what is translated, download. */
export const DbEnrichmentExportPanel: React.FC<DbEnrichmentExportPanelProps> = ({ dataSource, onPreview }) => {
  const t = useCultureT();
  const settingsQuery = useDbEnrichmentSettingsQuery(dataSource.id);
  const knowledgeLanguage = settingsQuery.data?.knowledgeLanguage ?? null;
  const [language, setLanguage] = useState<DbEnrichmentKnowledgeLanguage | null>(null);

  useEffect(() => {
    setLanguage(null);
  }, [dataSource.id]);
  useEffect(() => {
    if (language === null && knowledgeLanguage) setLanguage(knowledgeLanguage);
  }, [language, knowledgeLanguage]);

  const actions = useDbEnrichmentExportActions({ dataSourceId: dataSource.id, language, knowledgeLanguage, enabled: true });

  return (
    <div className="flex max-w-3xl flex-col gap-5" data-testid="db-enrichment-export-panel">
      <FormSection title={t('dbEnrichment.docs.language')} tone="violet">
        <div className="flex flex-wrap items-center gap-3">
          <Languages className={`h-4 w-4 ${TEXT_MUTED_CLASS}`} aria-hidden />
          {language ? (
            <UiSegmentedControl
              ariaLabel={t('dbEnrichment.docs.language')}
              width="fit"
              items={DB_ENRICHMENT_EXPORT_LANGUAGES.map((id) => ({ id, label: t(`dbEnrichment.settings.language.${id}`) }))}
              selectedKey={language}
              onSelectionChange={(key) => {
                if (key === 'en' || key === 'fa' || key === 'ar') setLanguage(key);
              }}
            />
          ) : <Loader2 className={`h-4 w-4 animate-spin ${TEXT_MUTED_CLASS}`} />}
          {actions.canTranslate ? (
            <AppButton intent="secondary" size="sm" disabled={actions.translating} onClick={actions.translate}>
              <Languages className="h-3.5 w-3.5" />
              {t('dbEnrichment.docs.translateNow')}
            </AppButton>
          ) : null}
        </div>
        <p className={`mt-2 text-xs ${TEXT_MUTED_CLASS}`} data-testid="db-enrichment-export-translation">
          {actions.statusText ?? t('dbEnrichment.organize.export.knowledgeLanguage')}
        </p>
      </FormSection>

      <FormSection title={t('dbEnrichment.organize.export.files')} tone="cyan">
        <ul className="flex flex-col gap-3">
          {FORMATS.map(({ format, icon: Icon, titleKey, hintKey }) => (
            <li key={format} className="flex flex-wrap items-center gap-3">
              <AppButton
                intent={format === 'word' ? 'primary' : 'secondary'}
                size="sm"
                className="w-48 justify-start"
                disabled={!language || actions.downloading !== null}
                onClick={() => { void actions.download(format); }}
              >
                {actions.downloading === format ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
                {t(titleKey)}
              </AppButton>
              <span className={`min-w-0 flex-1 text-xs ${TEXT_DEFAULT_CLASS}`}>{t(hintKey)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <AppButton intent="utility" size="sm" onClick={onPreview}>
            <Eye className="h-3.5 w-3.5" />
            {t('dbEnrichment.organize.export.preview')}
          </AppButton>
        </div>
      </FormSection>
    </div>
  );
};
