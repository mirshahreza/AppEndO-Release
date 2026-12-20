import React from 'react';
import { HelpCircle, MessageCircleQuestion, ShieldCheck, Sparkles } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { formatDbEnrichmentError, useDbEnrichmentMetricsQuery } from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import { QueryErrorPanel } from '../../../shared/ui';
import { DataSourceTypeIcon } from '../../../shared/data-sources/DataSourceTypeIcon';
import { formatEnrichedAtDate } from '../utils/formatEnrichedAtDate';
import {
  BADGE_BASE_CLASS,
  OBJECT_TYPE_LABEL_KEY,
  READINESS_BADGE_CLASS,
  READINESS_LABEL_KEY,
  RUN_MODE_LABEL_KEY,
  RUN_STATUS_BADGE_CLASS,
  RUN_STATUS_LABEL_KEY,
  formatDateTime,
  formatPercent,
} from '../utils/dbEnrichmentLabels';
import { DbEnrichmentResourceStatusList } from './DbEnrichmentResourceStatusList';

const CARD_CLASS = 'rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm';
const SECTION_TITLE_CLASS = 'text-xs font-semibold uppercase tracking-wide text-slate-500';

type MetricTileProps = {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  accentClassName: string;
  onClick?: () => void;
  ariaLabel?: string;
};

const MetricTile: React.FC<MetricTileProps> = ({ icon, label, value, detail, accentClassName, onClick, ariaLabel }) => {
  const body = (
    <>
      <p className={`flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide ${accentClassName}`}>
        {icon}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-slate-500">{detail}</p>
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-label={ariaLabel} className={`${CARD_CLASS} min-w-0 text-start hover:border-slate-300`}>
        {body}
      </button>
    );
  }
  return <div className={`${CARD_CLASS} min-w-0`}>{body}</div>;
};

type DbEnrichmentOverviewTabProps = {
  dataSource: DataSourceRecord;
  onOpenConfidence: () => void;
  onOpenQuestions: () => void;
};

/** #112 — the state of one data source's knowledge: readiness, the three numbers, objects by type and the last run. */
export const DbEnrichmentOverviewTab: React.FC<DbEnrichmentOverviewTabProps> = ({
  dataSource,
  onOpenConfidence,
  onOpenQuestions,
}) => {
  const t = useCultureT();
  const metricsQuery = useDbEnrichmentMetricsQuery(dataSource.id);
  const metrics = metricsQuery.data;

  if (metricsQuery.isError) {
    return (
      <QueryErrorPanel
        message={t('dbEnrichment.overview.loadFailed')}
        detail={formatDbEnrichmentError(metricsQuery.error)}
        onRetry={() => void metricsQuery.refetch()}
        isRetrying={metricsQuery.isFetching}
      />
    );
  }
  if (!metrics) {
    return <div className="flex h-40 items-center justify-center text-sm font-medium text-slate-400">{t('dbEnrichment.overview.loading')}</div>;
  }

  const hasItems = metrics.itemsTotal > 0;
  const lastRun = metrics.lastRun;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4" data-testid="db-enrichment-overview">
      <div className={`${CARD_CLASS} flex flex-wrap items-center gap-3`}>
        <DataSourceTypeIcon type={dataSource.type} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900" title={dataSource.name}>{dataSource.name}</h2>
          <p className="mt-0.5 text-xs text-slate-500" title={metrics.enrichedAt ?? undefined}>
            {t('dbEnrichment.card.enrichedAt').replace('{date}', formatEnrichedAtDate(metrics.enrichedAt) || '—')}
          </p>
        </div>
        <span className={`${BADGE_BASE_CLASS} ${READINESS_BADGE_CLASS[metrics.readiness]}`} data-testid="db-enrichment-readiness">
          {t(READINESS_LABEL_KEY[metrics.readiness])}
        </span>
      </div>

      {!hasItems ? (
        <div className={`${CARD_CLASS} text-sm text-slate-500`}>{t('dbEnrichment.overview.emptyHint')}</div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          icon={<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t('dbEnrichment.overview.coverage')}
          value={hasItems ? formatPercent(metrics.coverage) : '—'}
          detail={t('dbEnrichment.card.itemsDescribed').replace('{described}', String(metrics.itemsDescribed)).replace('{total}', String(metrics.itemsTotal))}
          accentClassName="text-violet-600"
        />
        <MetricTile
          icon={<HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t('dbEnrichment.overview.confidence')}
          value={formatPercent(metrics.confidence)}
          detail={t('dbEnrichment.overview.confidenceDetail')}
          accentClassName="text-emerald-600"
          onClick={onOpenConfidence}
          ariaLabel={t('dbEnrichment.card.confidenceHelp')}
        />
        <MetricTile
          icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t('dbEnrichment.overview.verified')}
          value={hasItems ? formatPercent(metrics.verified) : '—'}
          detail={t('dbEnrichment.overview.verifiedDetail').replace('{count}', String(metrics.itemsVerified))}
          accentClassName="text-sky-600"
        />
        <MetricTile
          icon={<MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t('dbEnrichment.openQuestions')}
          value={String(metrics.openQuestionCount)}
          detail={t('dbEnrichment.overview.blockingDetail').replace('{count}', String(metrics.blockingQuestionCount))}
          accentClassName="text-amber-600"
          onClick={onOpenQuestions}
          ariaLabel={t('dbEnrichment.openQuestions')}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section className={CARD_CLASS}>
          <h3 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.overview.byType')}</h3>
          {metrics.byObjectType.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">—</p>
          ) : (
            <table className="mt-2 w-full text-xs">
              <thead>
                <tr className="text-slate-400">
                  <th className="py-1 text-start font-medium">{t('dbEnrichment.overview.objectType')}</th>
                  <th className="py-1 text-end font-medium">{t('dbEnrichment.overview.objects')}</th>
                  <th className="py-1 text-end font-medium">{t('dbEnrichment.overview.described')}</th>
                  <th className="py-1 text-end font-medium">{t('dbEnrichment.overview.outOfScope')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.byObjectType.map((row) => (
                  <tr key={row.objectType} className="text-slate-700">
                    <td className="py-1.5 font-medium">{t(OBJECT_TYPE_LABEL_KEY[row.objectType])}</td>
                    <td className="py-1.5 text-end tabular-nums">{row.total}</td>
                    <td className="py-1.5 text-end tabular-nums">{row.described}</td>
                    <td className="py-1.5 text-end tabular-nums text-slate-400">{row.outOfScope}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className={CARD_CLASS}>
          <div className="flex items-center gap-2">
            <h3 className={`${SECTION_TITLE_CLASS} flex-1`}>{t('dbEnrichment.overview.lastRun')}</h3>
            {lastRun ? (
              <span className={`${BADGE_BASE_CLASS} ${RUN_STATUS_BADGE_CLASS[lastRun.status]}`}>{t(RUN_STATUS_LABEL_KEY[lastRun.status])}</span>
            ) : null}
          </div>
          {lastRun ? (
            <>
              <p className="mt-1 text-[11px] text-slate-500">
                {formatDateTime(lastRun.finishedAt ?? lastRun.startedAt ?? lastRun.createdAt)}
                {' · '}
                {t(RUN_MODE_LABEL_KEY[lastRun.mode])}
                {lastRun.modelId ? ` · ${lastRun.modelId}` : ''}
              </p>
              <p className="mt-3 text-[11px] font-semibold text-slate-500">{t('dbEnrichment.resource.title')}</p>
              <DbEnrichmentResourceStatusList items={lastRun.resourceStatus} />
            </>
          ) : (
            <p className="mt-2 text-xs text-slate-400">{t('dbEnrichment.overview.noRun')}</p>
          )}
        </section>
      </div>
    </div>
  );
};
