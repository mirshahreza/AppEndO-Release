import React, { useState } from 'react';
import { BookOpen, HelpCircle, MessageCircleQuestion, Sparkles } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { useDataSourcesQuery } from '../../../shared/api/queries/data-sources';
import {
  AppButton,
  DevelopmentCatalogCard,
  DevelopmentCatalogCardGrid,
  ListPageShell,
  QueryErrorPanel,
} from '../../../shared/ui';
import { ActionTooltip } from '../../../shared/ui/ActionTooltip';
import { useCultureT } from '../../../core/culture/CultureContext';
import { DataSourceTypeIcon } from '../../../shared/data-sources/DataSourceTypeIcon';
import { useDataSourceEnrichmentStats } from '../hooks/useDataSourceEnrichmentStats';
import { formatEnrichedAtDate } from '../utils/formatEnrichedAtDate';
import { DataEnrichmentModal } from './DataEnrichmentModal';
import { DataEnrichmentQuestionsPanel } from './DataEnrichmentQuestionsPanel';
import { DataSourceConfidenceGuideModal } from './DataSourceConfidenceGuideModal';
import { GenerateDocumentationModal } from './GenerateDocumentationModal';

const STAT_ROW_CLASS =
  'flex min-h-10 items-center justify-between gap-2 border-t border-slate-100 py-2 text-sm leading-5 text-slate-600';

type DbEnrichmentCardProps = {
  item: DataSourceRecord;
  onEnrich: (item: DataSourceRecord) => void;
  onGenerateDocs: (item: DataSourceRecord) => void;
  onOpenQuestions: (item: DataSourceRecord) => void;
  onOpenConfidence: (item: DataSourceRecord) => void;
};

const DbEnrichmentCard: React.FC<DbEnrichmentCardProps> = ({
  item,
  onEnrich,
  onGenerateDocs,
  onOpenQuestions,
  onOpenConfidence,
}) => {
  const t = useCultureT();
  const stats = useDataSourceEnrichmentStats(item.id);
  const enrichedAtLabel = formatEnrichedAtDate(stats.enrichedAt);
  const coverageLabel = stats.tablesTotal > 0 ? `${Math.round(stats.coverage * 100)}%` : '—';
  const confidenceLabel = stats.overallConfidence !== null
    ? `${Math.round(stats.overallConfidence * 100)}%`
    : '—';

  return (
    <DevelopmentCatalogCard className="!px-3 !py-2.5">
      <div className="flex items-start gap-2">
        <DataSourceTypeIcon type={item.type} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-slate-900" title={item.name}>
            {item.name}
          </h3>
          <p className="mt-0.5 truncate text-xs font-medium text-slate-500" title={stats.enrichedAt ?? undefined}>
            {t('dbEnrichment.card.enrichedAt').replace('{date}', enrichedAtLabel || '—')}
          </p>
        </div>
      </div>

      <div className="mt-2">
        <div className={STAT_ROW_CLASS}>
          <ActionTooltip content={t('dbEnrichment.card.tablesEnriched').replace('{enriched}', String(stats.tablesEnriched)).replace('{total}', String(stats.tablesTotal))}>
            <span className="inline-flex items-center gap-1 font-medium">
              <Sparkles className="h-4 w-4 shrink-0 text-violet-500" aria-hidden="true" />
              {t('dbEnrichment.card.coverage').replace('{value}', coverageLabel)}
            </span>
          </ActionTooltip>
          <ActionTooltip content={t('dbEnrichment.card.confidenceHelp')}>
            <button
              type="button"
              onClick={() => onOpenConfidence(item)}
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
              aria-label={t('dbEnrichment.card.confidenceHelp')}
            >
              <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('dbEnrichment.card.confidence').replace('{value}', confidenceLabel)}
            </button>
          </ActionTooltip>
        </div>
        <div className={STAT_ROW_CLASS}>
          <span className={stats.openQuestionCount > 0 ? 'font-semibold text-amber-600' : 'text-slate-400'}>
            {t('dbEnrichment.card.openQuestions').replace('{count}', String(stats.openQuestionCount))}
          </span>
        </div>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
        <AppButton intent="secondary" size="sm" onClick={() => onEnrich(item)} aria-label={t('dbEnrichment.card.enrichAria')}>
          <Sparkles className="h-3.5 w-3.5" />
          {t('dbEnrichment.card.enrich')}
        </AppButton>
        <AppButton intent="secondary" size="sm" onClick={() => onOpenQuestions(item)} aria-label={t('dbEnrichment.openQuestions')}>
          <MessageCircleQuestion className="h-3.5 w-3.5" />
          {t('dbEnrichment.card.questions')}
        </AppButton>
        <AppButton intent="secondary" size="sm" onClick={() => onGenerateDocs(item)} aria-label={t('dbEnrichment.card.docsAria')}>
          <BookOpen className="h-3.5 w-3.5" />
          {t('dbEnrichment.card.docs')}
        </AppButton>
      </div>
    </DevelopmentCatalogCard>
  );
};

/** Standalone DB Enrichment page: every data source with its enrichment state and actions. */
export const DbEnrichmentPageView: React.FC = () => {
  const t = useCultureT();
  const listQuery = useDataSourcesQuery();
  const [enrichTarget, setEnrichTarget] = useState<DataSourceRecord | null>(null);
  const [docsTarget, setDocsTarget] = useState<DataSourceRecord | null>(null);
  const [confidenceTarget, setConfidenceTarget] = useState<DataSourceRecord | null>(null);
  const [questionsTarget, setQuestionsTarget] = useState<DataSourceRecord | null>(null);

  if (questionsTarget) {
    return (
      <ListPageShell>
        <DataEnrichmentQuestionsPanel
          dataSource={questionsTarget}
          active
          onBack={() => setQuestionsTarget(null)}
        />
      </ListPageShell>
    );
  }

  const items = listQuery.data?.items ?? [];
  const listError = listQuery.data?.error ?? (listQuery.error instanceof Error ? listQuery.error.message : null);

  let body: React.ReactNode;
  if (listQuery.isLoading) {
    body = (
      <div className="flex h-40 items-center justify-center text-sm font-medium text-slate-400">
        {t('dbEnrichment.page.loading')}
      </div>
    );
  } else if (listError) {
    body = (
      <QueryErrorPanel
        message={t('dbEnrichment.page.loadFailed')}
        detail={listError}
        onRetry={() => void listQuery.refetch()}
        isRetrying={listQuery.isFetching}
      />
    );
  } else if (items.length === 0) {
    body = (
      <div className="flex h-40 items-center justify-center text-sm font-medium text-slate-400">
        {t('dbEnrichment.page.empty')}
      </div>
    );
  } else {
    body = (
      <DevelopmentCatalogCardGrid density="informational">
        {items.map((item) => (
          <DbEnrichmentCard
            key={item.id}
            item={item}
            onEnrich={setEnrichTarget}
            onGenerateDocs={setDocsTarget}
            onOpenQuestions={setQuestionsTarget}
            onOpenConfidence={setConfidenceTarget}
          />
        ))}
      </DevelopmentCatalogCardGrid>
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-white" id="db-enrichment-container">
      <div className="min-h-0 flex-1 overflow-auto">{body}</div>
      <DataEnrichmentModal
        dataSource={enrichTarget}
        onClose={() => setEnrichTarget(null)}
        onOpenQuestions={() => {
          const target = enrichTarget;
          setEnrichTarget(null);
          if (target) setQuestionsTarget(target);
        }}
      />
      <GenerateDocumentationModal dataSource={docsTarget} onClose={() => setDocsTarget(null)} />
      <DataSourceConfidenceGuideModal
        dataSource={confidenceTarget}
        onClose={() => setConfidenceTarget(null)}
        onOpenQuestions={(item) => {
          setConfidenceTarget(null);
          setQuestionsTarget(item);
        }}
      />
    </div>
  );
};
