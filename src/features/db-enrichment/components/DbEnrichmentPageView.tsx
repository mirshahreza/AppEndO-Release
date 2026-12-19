import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, HelpCircle, MessageCircleQuestion, Sparkles } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { useDataSourcesQuery } from '../../../shared/api/queries/data-sources';
import { dbEnrichmentQueryKeys } from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  ListPageShell,
  ListPageToolbarFrame,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
} from '../../../shared/ui';
import { ActionTooltip } from '../../../shared/ui/ActionTooltip';
import { DataSourceConnectionSelect } from '../../../shared/data-sources/DataSourceConnectionSelect';
import { useCultureT } from '../../../core/culture/CultureContext';
import { DataSourceTypeIcon } from '../../../shared/data-sources/DataSourceTypeIcon';
import { useDataSourceEnrichmentStats } from '../hooks/useDataSourceEnrichmentStats';
import { formatEnrichedAtDate } from '../utils/formatEnrichedAtDate';
import { DataEnrichmentModal } from './DataEnrichmentModal';
import { DataEnrichmentQuestionsPanel } from './DataEnrichmentQuestionsPanel';
import { DataSourceConfidenceGuideModal } from './DataSourceConfidenceGuideModal';
import { GenerateDocumentationModal } from './GenerateDocumentationModal';

const STAT_ROW_CLASS =
  'flex min-h-10 items-center justify-between gap-2 border-t border-slate-100 py-2 text-sm leading-5 text-slate-600 first:border-t-0';

type DbEnrichmentConnectionSummaryProps = {
  item: DataSourceRecord;
  onOpenConfidence: () => void;
};

const DbEnrichmentConnectionSummary: React.FC<DbEnrichmentConnectionSummaryProps> = ({
  item,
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
    <div className="mx-auto w-full max-w-2xl rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-start gap-2">
        <DataSourceTypeIcon type={item.type} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900" title={item.name}>
            {item.name}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-slate-500" title={stats.enrichedAt ?? undefined}>
            {t('dbEnrichment.card.enrichedAt').replace('{date}', enrichedAtLabel || '—')}
          </p>
        </div>
      </div>

      <div className="mt-3">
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
              onClick={onOpenConfidence}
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
    </div>
  );
};

function resolveDefaultDataSourceId(items: DataSourceRecord[], current: string): string {
  const trimmed = current.trim();
  if (trimmed && items.some((item) => item.id === trimmed)) {
    return trimmed;
  }
  const fallback = items.find((item) => item.isDefault) ?? items[0];
  return fallback?.id ?? '';
}

/** Standalone DB Enrichment page: one selected connection with toolbar actions and enrichment state. */
export const DbEnrichmentPageView: React.FC = () => {
  const t = useCultureT();
  const queryClient = useQueryClient();
  const listQuery = useDataSourcesQuery();
  const items = listQuery.data?.items ?? [];
  const listError = listQuery.data?.error ?? (listQuery.error instanceof Error ? listQuery.error.message : null);

  const [selectedDataSourceId, setSelectedDataSourceId] = useState('');
  const [enrichOpen, setEnrichOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [confidenceOpen, setConfidenceOpen] = useState(false);
  const [questionsOpen, setQuestionsOpen] = useState(false);

  useEffect(() => {
    if (items.length === 0) {
      return;
    }
    setSelectedDataSourceId((prev) => resolveDefaultDataSourceId(items, prev));
  }, [items]);

  const selectedDataSource = useMemo(
    () => items.find((item) => item.id === selectedDataSourceId) ?? null,
    [items, selectedDataSourceId],
  );

  const handleRefresh = () => {
    void listQuery.refetch();
    if (selectedDataSourceId) {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.all });
    }
  };

  if (questionsOpen && selectedDataSource) {
    return (
      <ListPageShell data-testid="db-enrichment-container" data-page="db-enrichment">
        <DataEnrichmentQuestionsPanel
          dataSource={selectedDataSource}
          active
          onBack={() => setQuestionsOpen(false)}
        />
      </ListPageShell>
    );
  }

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
  } else if (!selectedDataSource) {
    body = (
      <div className="flex h-40 items-center justify-center text-sm font-medium text-slate-400">
        {t('dbEnrichment.page.selectConnection')}
      </div>
    );
  } else {
    body = (
      <DbEnrichmentConnectionSummary
        item={selectedDataSource}
        onOpenConfidence={() => setConfidenceOpen(true)}
      />
    );
  }

  const actionsDisabled = !selectedDataSource;

  return (
    <ListPageShell data-testid="db-enrichment-container" data-page="db-enrichment">
      <ListPageToolbarFrame>
        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <div className="w-full min-w-0 sm:w-56">
            <DataSourceConnectionSelect
              size="sm"
              value={selectedDataSourceId}
              onChange={setSelectedDataSourceId}
              dataSources={items}
              disabled={listQuery.isLoading || items.length === 0}
              ariaLabel={t('dbEnrichment.page.connectionAria')}
            />
          </div>
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <AppButton
            intent="secondary"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => setEnrichOpen(true)}
            aria-label={t('dbEnrichment.card.enrichAria')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t('dbEnrichment.card.enrich')}
          </AppButton>
          <AppButton
            intent="secondary"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => setQuestionsOpen(true)}
            aria-label={t('dbEnrichment.openQuestions')}
          >
            <MessageCircleQuestion className="h-3.5 w-3.5" />
            {t('dbEnrichment.card.questions')}
          </AppButton>
          <AppButton
            intent="secondary"
            size="sm"
            disabled={actionsDisabled}
            onClick={() => setDocsOpen(true)}
            aria-label={t('dbEnrichment.card.docsAria')}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {t('dbEnrichment.card.docs')}
          </AppButton>
          <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
          <ToolbarActionGroupWithRefresh
            onRefresh={handleRefresh}
            isRefreshing={listQuery.isFetching}
            actions={[]}
          />
        </div>
      </ListPageToolbarFrame>

      <div className="min-h-0 flex-1 overflow-auto p-4">{body}</div>

      <DataEnrichmentModal
        dataSource={enrichOpen ? selectedDataSource : null}
        onClose={() => setEnrichOpen(false)}
        onOpenQuestions={() => {
          setEnrichOpen(false);
          setQuestionsOpen(true);
        }}
      />
      <GenerateDocumentationModal
        dataSource={docsOpen ? selectedDataSource : null}
        onClose={() => setDocsOpen(false)}
      />
      <DataSourceConfidenceGuideModal
        dataSource={confidenceOpen ? selectedDataSource : null}
        onClose={() => setConfidenceOpen(false)}
        onOpenQuestions={() => {
          setConfidenceOpen(false);
          setQuestionsOpen(true);
        }}
      />
    </ListPageShell>
  );
};