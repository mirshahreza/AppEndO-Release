import React, { useEffect, useMemo, useState } from 'react';
import { useDisplayDate } from '../../../core/culture/displayDate';
import { DatabaseZap, RefreshCw } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import {
  findDbEnrichmentEmbeddingModel,
  type DbEnrichmentIndexKind,
  type DbEnrichmentIndexStatus,
  type DbEnrichmentSearchHit,
} from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useDbEnrichmentIndexStatusQuery,
  useDbEnrichmentRunsQuery,
  useDbEnrichmentSearchQuery,
  useRebuildDbEnrichmentIndexMutation,
} from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  AppTableGrid,
  FormSection,
  QueryErrorPanel,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  ToolbarSearchInput,
  UiChip,
  showAppFeedbackToast,
} from '../../../shared/ui';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { useCultureT } from '../../../core/culture/CultureContext';

type DbEnrichmentSearchPanelProps = {
  dataSource: DataSourceRecord;
};

const KIND_CHIP_COLOR: Record<DbEnrichmentIndexKind, 'accent' | 'success' | 'warning'> = {
  object: 'accent',
  column: 'success',
  term: 'warning',
};

const MODEL_STATE_CHIP_COLOR: Record<DbEnrichmentIndexStatus['model']['state'], 'default' | 'accent' | 'success' | 'danger'> = {
  missing: 'default',
  downloading: 'accent',
  ready: 'success',
  error: 'danger',
};

/** What a hit names: the object, `object.column`, or the term. Exported for tests. */
export const searchHitName = (hit: DbEnrichmentSearchHit): string => (
  hit.kind === 'term' ? hit.term ?? '' : hit.columnName ? `${hit.objectName}.${hit.columnName}` : hit.objectName ?? ''
);

/**
 * #112 Phase 5a — the search index the SQL Console will find tables, columns and terms with: its
 * state, a rebuild, and a search to see what a question finds.
 */
export const DbEnrichmentSearchPanel: React.FC<DbEnrichmentSearchPanelProps> = ({ dataSource }) => {
  const t = useCultureT();
  const displayDate = useDisplayDate();
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 400);
  const runsQuery = useDbEnrichmentRunsQuery(dataSource.id);
  const indexing = (runsQuery.data ?? []).some((run) => (run.status === 'pending' || run.status === 'running') && run.stage !== 'finish'
    && (run.scope === 'INDEX' || run.stage === 'index'));
  const statusQuery = useDbEnrichmentIndexStatusQuery(dataSource.id, { poll: indexing });
  const searchQuery = useDbEnrichmentSearchQuery(dataSource.id, debounced);
  const rebuildMutation = useRebuildDbEnrichmentIndexMutation(dataSource.id);
  const status = statusQuery.data;

  useEffect(() => {
    setSearch('');
  }, [dataSource.id]);

  const handleRebuild = () => {
    rebuildMutation.mutate(undefined, {
      onSuccess: (runId) => {
        showAppFeedbackToast(t('dbEnrichment.index.queued').replace('{runId}', String(runId)), { type: 'success' });
      },
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };

  const columns = useMemo<AppTableGridColumnDef<DbEnrichmentSearchHit>[]>(() => [
    {
      id: 'kind',
      label: t('dbEnrichment.index.kindHeader'),
      width: 110,
      card: { role: 'field', label: t('dbEnrichment.index.kindHeader') },
      renderCell: (row) => <UiChip size="sm" variant="soft" color={KIND_CHIP_COLOR[row.kind]}>{t(`dbEnrichment.index.kind.${row.kind}`)}</UiChip>,
    },
    {
      id: 'name',
      label: t('dbEnrichment.index.nameHeader'),
      width: 260,
      card: { role: 'title' },
      renderCell: (row) => <span className={`break-all font-mono text-xs font-semibold ${TEXT_STRONG_CLASS}`}>{searchHitName(row)}</span>,
    },
    {
      id: 'text',
      label: t('dbEnrichment.index.textHeader'),
      card: { role: 'subtitle' },
      renderCell: (row) => <span className={`line-clamp-2 text-xs ${TEXT_DEFAULT_CLASS}`}>{row.text}</span>,
    },
    {
      id: 'score',
      label: t('dbEnrichment.index.scoreHeader'),
      width: 90,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.index.scoreHeader') },
      renderCell: (row) => <span className={`text-xs tabular-nums ${TEXT_DEFAULT_CLASS}`}>{Math.round(row.score * 100)}%</span>,
    },
  ], [t]);

  const modelLabel = status ? findDbEnrichmentEmbeddingModel(status.modelId)?.label ?? status.modelId : '';
  const modelState = status?.model.state === 'downloading' && status.model.progressPercent !== null
    ? t('dbEnrichment.index.modelState.downloadingPercent').replace('{percent}', String(status.model.progressPercent))
    : status ? t(`dbEnrichment.index.modelState.${status.model.state}`) : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" data-testid="db-enrichment-search-panel">
      <FormSection title={t('dbEnrichment.index.title')} tone="indigo">
        {statusQuery.isError ? (
          <QueryErrorPanel
            message={t('dbEnrichment.index.loadFailed')}
            detail={formatDbEnrichmentError(statusQuery.error)}
            onRetry={() => void statusQuery.refetch()}
            isRetrying={statusQuery.isFetching}
          />
        ) : status ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <DatabaseZap className={`h-4 w-4 ${TEXT_MUTED_CLASS}`} aria-hidden />
              <span className={`font-mono text-xs ${TEXT_STRONG_CLASS}`}>{modelLabel}</span>
              <UiChip size="sm" variant="soft" color={MODEL_STATE_CHIP_COLOR[status.model.state]}>{modelState}</UiChip>
              <span className="flex-1" />
              <AppButton
                intent="secondary"
                size="sm"
                disabled={!status.enabled || indexing || rebuildMutation.isPending}
                onClick={handleRebuild}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${indexing ? 'animate-spin' : ''}`} />
                {t(indexing ? 'dbEnrichment.index.updating' : 'dbEnrichment.index.update')}
              </AppButton>
            </div>
            <p className={`text-xs ${TEXT_DEFAULT_CLASS}`} data-testid="db-enrichment-index-summary">
              {status.enabled
                ? t('dbEnrichment.index.summary')
                  .replace('{count}', String(status.documents))
                  .replace('{updated}', displayDate.dateTime(status.updatedAt))
                : t('dbEnrichment.index.disabled')}
            </p>
            {status.staleDocuments > 0 ? (
              <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.index.stale').replace('{count}', String(status.staleDocuments))}</p>
            ) : null}
            {status.model.error ? <p className="text-xs text-rose-700">{status.model.error}</p> : null}
            <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.index.hint')}</p>
          </div>
        ) : null}
      </FormSection>

      <FormSection title={t('dbEnrichment.index.tryTitle')} tone="cyan">
        <div className="flex flex-col gap-3">
          <ToolbarSearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('dbEnrichment.index.searchPlaceholder')}
            ariaLabel={t('dbEnrichment.index.searchPlaceholder')}
            className="w-full sm:w-96"
          />
          {searchQuery.data ? (
            <p className={`text-xs ${TEXT_MUTED_CLASS}`} data-testid="db-enrichment-search-mode">
              {t(searchQuery.data.mode === 'hybrid' ? 'dbEnrichment.index.mode.hybrid' : 'dbEnrichment.index.mode.lexical')}
            </p>
          ) : null}
          {searchQuery.isError ? (
            <QueryErrorPanel
              message={t('dbEnrichment.index.searchFailed')}
              detail={formatDbEnrichmentError(searchQuery.error)}
              onRetry={() => void searchQuery.refetch()}
              isRetrying={searchQuery.isFetching}
            />
          ) : debounced.trim() ? (
            <AppTableGrid
              presentation="auto"
              columns={columns}
              rows={searchQuery.data?.hits ?? []}
              getRowKey={(row) => `${row.kind}:${searchHitName(row)}`}
              isLoading={searchQuery.isLoading}
              loadingMessage={t('dbEnrichment.index.searching')}
              isEmpty={!searchQuery.isLoading && (searchQuery.data?.hits.length ?? 0) === 0}
              emptyMessage={t('dbEnrichment.index.noHits')}
            />
          ) : null}
        </div>
      </FormSection>
    </div>
  );
};
