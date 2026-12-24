import React, { useMemo, useState } from 'react';
import { DisplayDate } from '../../../core/culture/displayDate';
import { PlayCircle } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import type { DbEnrichmentRun } from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useDbEnrichmentRunsQuery,
  useResumeDbEnrichmentRunMutation,
} from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  AppTableGrid,
  QueryErrorPanel,
  showAppFeedbackToast,
  TEXT_MUTED_CLASS,
  TYPE_CAPTION_CLASS,
  TYPE_IDENTIFIER_CLASS,
} from '../../../shared/ui';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { cn } from '../../../lib/utils';
import {
  BADGE_BASE_CLASS,
  PAUSE_REASON_LABEL_KEY,
  RUN_MODE_LABEL_KEY,
  RUN_STAGE_LABEL_KEY,
  RUN_STATUS_BADGE_CLASS,
  RUN_STATUS_LABEL_KEY,
  formatCost,
  sumUsageCost,
  formatDuration,
  formatPercent,
} from '../utils/dbEnrichmentLabels';
import { DbEnrichmentResourceStatusList } from './DbEnrichmentResourceStatusList';
import { DbEnrichmentRunUsageList } from './DbEnrichmentEstimatePanel';
import { DbEnrichmentStopRunButton } from './DbEnrichmentStopRunButton';

const isActive = (run: DbEnrichmentRun | undefined): boolean => run?.status === 'pending' || run?.status === 'running';

type DbEnrichmentRunsTabProps = {
  dataSource: DataSourceRecord;
};

/** #112 — every run of one data source; the selected run shows which sources it could read and its log. */
export const DbEnrichmentRunsTab: React.FC<DbEnrichmentRunsTabProps> = ({ dataSource }) => {
  const t = useCultureT();
  const runsQuery = useDbEnrichmentRunsQuery(dataSource.id, {
    refetchInterval: (query) => (isActive(query.state.data?.[0]) ? 2000 : false),
  });
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const selectedRun = runs.find((run) => run.id === selectedRunId) ?? runs[0];
  const resumeMutation = useResumeDbEnrichmentRunMutation(dataSource.id);
  const anyActive = runs.some(isActive);
  const handleResume = (run: DbEnrichmentRun) => {
    resumeMutation.mutate(run.id, {
      onSuccess: (runId) => {
        setSelectedRunId(runId);
        showAppFeedbackToast(t('dbEnrichment.runs.resumed').replace('{id}', String(runId)), { type: 'success' });
      },
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };

  const columns = useMemo<AppTableGridColumnDef<DbEnrichmentRun>[]>(() => [
    {
      id: 'createdAt',
      label: t('dbEnrichment.runs.column.started'),
      width: 150,
      card: { role: 'title' },
      renderCell: (run) => <span className="text-xs tabular-nums text-slate-700"><DisplayDate value={run.startedAt ?? run.createdAt} withTime /></span>,
    },
    {
      id: 'status',
      label: t('dbEnrichment.runs.column.status'),
      width: 130,
      card: { role: 'field', label: t('dbEnrichment.runs.column.status') },
      renderCell: (run) => (
        <span className="inline-flex items-center gap-1.5">
          <span className={`${BADGE_BASE_CLASS} ${RUN_STATUS_BADGE_CLASS[run.status]}`}>{t(RUN_STATUS_LABEL_KEY[run.status])}</span>
          {isActive(run) && run.stage ? <span className={`${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t(RUN_STAGE_LABEL_KEY[run.stage])}</span> : null}
        </span>
      ),
    },
    {
      id: 'mode',
      label: t('dbEnrichment.runs.column.mode'),
      width: 110,
      card: { role: 'field', label: t('dbEnrichment.runs.column.mode') },
      renderCell: (run) => <span className="text-xs text-slate-600">{t(RUN_MODE_LABEL_KEY[run.mode])}</span>,
    },
    {
      id: 'model',
      label: t('dbEnrichment.runs.column.model'),
      width: 130,
      card: { role: 'field', label: t('dbEnrichment.runs.column.model') },
      renderCell: (run) => (
        <span className={`truncate ${TYPE_IDENTIFIER_CLASS}`}>{run.modelId ?? t('dbEnrichment.runs.noModel')}</span>
      ),
    },
    {
      id: 'questions',
      label: t('dbEnrichment.runs.column.questions'),
      width: 90,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.runs.column.questions') },
      renderCell: (run) => <span className="text-xs tabular-nums text-slate-600">{run.questionsCreated}</span>,
    },
    {
      id: 'confidence',
      label: t('dbEnrichment.runs.column.confidence'),
      width: 100,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.runs.column.confidence') },
      renderCell: (run) => <span className="text-xs tabular-nums text-slate-600">{formatPercent(run.overallConfidence)}</span>,
    },
    {
      id: 'cost',
      label: t('dbEnrichment.runs.column.cost'),
      width: 110,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.runs.column.cost') },
      renderCell: (run) => (
        <span className="text-xs tabular-nums text-slate-600">
          {formatCost(sumUsageCost(run.usage), run.usage[0]?.currency ?? '')}
        </span>
      ),
    },
    {
      id: 'duration',
      label: t('dbEnrichment.runs.column.duration'),
      width: 90,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.runs.column.duration') },
      renderCell: (run) => <span className="text-xs tabular-nums text-slate-500">{formatDuration(run.startedAt, run.finishedAt)}</span>,
    },
  ], [t]);

  if (runsQuery.isError) {
    return (
      <QueryErrorPanel
        message={t('dbEnrichment.runs.loadFailed')}
        detail={formatDbEnrichmentError(runsQuery.error)}
        onRetry={() => void runsQuery.refetch()}
        isRetrying={runsQuery.isFetching}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row" data-testid="db-enrichment-runs">
      <div className="flex min-h-[16rem] min-w-0 flex-1 flex-col">
        <AppTableGrid
          presentation="auto"
          columns={columns}
          rows={runs}
          getRowKey={(run) => run.id}
          onRowClick={(run) => setSelectedRunId(run.id)}
          getRowClassName={(run) => cn(run.id === selectedRun?.id ? 'bg-violet-50/60' : undefined)}
          isLoading={runsQuery.isLoading}
          loadingMessage={t('dbEnrichment.runs.loading')}
          isEmpty={!runsQuery.isLoading && runs.length === 0}
          emptyMessage={t('dbEnrichment.overview.noRun')}
        />
      </div>
      {selectedRun ? (
        <aside className="flex min-h-0 w-full shrink-0 flex-col gap-3 overflow-y-auto rounded-lg border border-slate-200 bg-white px-4 py-3 lg:w-80">
          {selectedRun.status === 'paused' ? (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800" data-testid="db-enrichment-run-paused">
              <p>
                {selectedRun.pauseReason
                  ? t('dbEnrichment.enrich.paused').replace('{reason}', t(PAUSE_REASON_LABEL_KEY[selectedRun.pauseReason]))
                  : t(RUN_STATUS_LABEL_KEY.paused)}
              </p>
              {selectedRun.resumedByRunId ? (
                <p className="mt-1 text-amber-700">{t('dbEnrichment.runs.resumedBy').replace('{id}', String(selectedRun.resumedByRunId))}</p>
              ) : (
                <AppButton
                  className="mt-1.5"
                  intent="primary"
                  size="sm"
                  disabled={resumeMutation.isPending || anyActive}
                  onClick={() => handleResume(selectedRun)}
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  {t('dbEnrichment.resume')}
                </AppButton>
              )}
            </div>
          ) : null}
          {isActive(selectedRun) ? (
            <DbEnrichmentStopRunButton key={selectedRun.id} className="self-start" dataSourceId={dataSource.id} runId={selectedRun.id} />
          ) : null}
          {selectedRun.resumedFromRunId ? (
            <p className={`${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.runs.resumesRun').replace('{id}', String(selectedRun.resumedFromRunId))}</p>
          ) : null}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t('dbEnrichment.usage.title')}</p>
            <DbEnrichmentRunUsageList usage={selectedRun.usage} />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t('dbEnrichment.resource.title')}</p>
            <DbEnrichmentResourceStatusList items={selectedRun.resourceStatus} />
          </div>
          {selectedRun.errorMessage ? (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-700">{selectedRun.errorMessage}</p>
          ) : null}
          {/* The run list carries the log of the live run only; finished runs keep it out of the list. */}
          {selectedRun.progressLog.length > 0 ? (
            <div className="min-h-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t('dbEnrichment.runs.log')}</p>
              <div className={`mt-1 max-h-80 overflow-y-auto rounded-md border border-slate-100 bg-slate-50 px-2 py-1.5 ${TYPE_IDENTIFIER_CLASS} leading-relaxed`} dir="ltr">
                {selectedRun.progressLog.map((entry, index) => (
                  <div key={`${entry.at}-${index}`}>{entry.message}</div>
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      ) : null}
    </div>
  );
};
