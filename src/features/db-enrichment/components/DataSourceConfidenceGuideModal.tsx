import React from 'react';
import { HelpCircle, X } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { DEFAULT_DB_ENRICHMENT_SETTINGS } from '../../../shared/api/contracts/db-enrichment';
import { useDbEnrichmentSettingsQuery } from '../../../shared/api/queries/dbEnrichment';
import { AppButton, CreateEditModalShell, FormSection } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { useDataSourceEnrichmentStats } from '../hooks/useDataSourceEnrichmentStats';

type DataSourceConfidenceGuideModalProps = {
  dataSource: DataSourceRecord | null;
  onClose: () => void;
  onOpenQuestions: (item: DataSourceRecord) => void;
};

const formatPercent = (value: number): string => `${Math.round(value * 100)}%`;

const EVIDENCE_ROWS = [
  {
    basis: 'human_answered' as const,
    titleKey: 'dbEnrichment.confidence.evidence.answerOpenQuestions.title',
    detailKey: 'dbEnrichment.confidence.evidence.answerOpenQuestions.detail',
  },
  {
    basis: 'human_authored' as const,
    titleKey: 'dbEnrichment.confidence.evidence.writeMeanings.title',
    detailKey: 'dbEnrichment.confidence.evidence.writeMeanings.detail',
  },
  {
    basis: 'fk_lookup_sampled' as const,
    titleKey: 'dbEnrichment.confidence.evidence.keepForeignKeys.title',
    detailKey: 'dbEnrichment.confidence.evidence.keepForeignKeys.detail',
  },
  {
    basis: 'value_sampled' as const,
    titleKey: 'dbEnrichment.confidence.evidence.sampleValues.title',
    detailKey: 'dbEnrichment.confidence.evidence.sampleValues.detail',
  },
  {
    basis: 'name_pattern_only' as const,
    titleKey: 'dbEnrichment.confidence.evidence.avoidNameOnly.title',
    detailKey: 'dbEnrichment.confidence.evidence.avoidNameOnly.detail',
  },
  {
    basis: 'unresolved' as const,
    titleKey: 'dbEnrichment.confidence.evidence.clearUnresolved.title',
    detailKey: 'dbEnrichment.confidence.evidence.clearUnresolved.detail',
  },
] as const;

export const DataSourceConfidenceGuideModal: React.FC<DataSourceConfidenceGuideModalProps> = ({
  dataSource,
  onClose,
  onOpenQuestions,
}) => {
  const t = useCultureT();
  const open = Boolean(dataSource);
  const stats = useDataSourceEnrichmentStats(dataSource?.id ?? '', { enabled: open });
  const settingsQuery = useDbEnrichmentSettingsQuery(dataSource?.id ?? '', { enabled: open });
  const confidenceByBasis = (settingsQuery.data ?? DEFAULT_DB_ENRICHMENT_SETTINGS).confidenceByBasis;

  if (!open || !dataSource) {
    return null;
  }

  const confidenceLabel = stats.confidence !== null
    ? formatPercent(stats.confidence)
    : '—';

  return (
    <CreateEditModalShell
      size="maximized"
      title={t('dbEnrichment.confidence.title').replace('{name}', dataSource.name)}
      ariaLabel={t('dbEnrichment.confidence.ariaLabel').replace('{name}', dataSource.name)}
      gradient={false}
      onClose={onClose}
      onBackdropClick={onClose}
      metaBandClassName="py-2.5"
      metaBand={(
        <div className="grid w-full min-w-0 flex-1 grid-cols-3 gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-600">{t('dbEnrichment.confidence.current')}</p>
            <p className="truncate text-sm font-semibold text-slate-800">{confidenceLabel}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-violet-500">{t('dbEnrichment.confidence.coverage')}</p>
            <p className="truncate text-sm font-semibold text-slate-800">
              {stats.itemsTotal > 0
                ? t('dbEnrichment.confidence.coverageValue')
                  .replace('{described}', String(stats.itemsDescribed))
                  .replace('{total}', String(stats.itemsTotal))
                : '—'}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-600">{t('dbEnrichment.confidence.openQuestions')}</p>
            <p className="truncate text-sm font-semibold text-slate-800">{stats.isReady ? stats.openQuestionCount : '—'}</p>
          </div>
        </div>
      )}
      footer={(
        <AppButton intent="secondary" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('dbEnrichment.confidence.close')}
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-1">
        <FormSection
          title={t('dbEnrichment.confidence.score.title')}
          ink="accent"
          hint={t('dbEnrichment.confidence.score.hint')}
        >
          <p className="text-sm leading-relaxed text-slate-600">
            {t('dbEnrichment.confidence.score.body')}
          </p>
        </FormSection>

        <FormSection
          title={t('dbEnrichment.confidence.evidence.title')}
          ink="complement"
          divided
          hint={t('dbEnrichment.confidence.evidence.hint')}
        >
          <ul className="flex flex-col gap-3">
            {EVIDENCE_ROWS.map((row) => (
              <li key={row.basis} className="flex items-start gap-3">
                <span className="w-12 shrink-0 pt-0.5 text-sm font-semibold tabular-nums text-slate-800">
                  {formatPercent(confidenceByBasis[row.basis])}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-800">{t(row.titleKey)}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{t(row.detailKey)}</p>
                </div>
              </li>
            ))}
          </ul>
        </FormSection>

        <FormSection
          title={t('dbEnrichment.confidence.next.title')}
          ink="contrast"
          divided
          hint={t('dbEnrichment.confidence.next.hint')}
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-slate-600">
              {stats.openQuestionCount > 0
                ? t('dbEnrichment.confidence.next.openQuestionsBody').replace('{count}', String(stats.openQuestionCount))
                : t('dbEnrichment.confidence.next.noOpenQuestionsBody')}
            </p>
            {stats.openQuestionCount > 0 ? (
              <div>
                <AppButton
                  intent="warning"
                  size="sm"
                  onClick={() => onOpenQuestions(dataSource)}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {t('dbEnrichment.confidence.openQuestions')}
                </AppButton>
              </div>
            ) : (
              <p className="text-xs font-medium text-slate-500">
                {t('dbEnrichment.confidence.next.enrichHint')}
              </p>
            )}
          </div>
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
