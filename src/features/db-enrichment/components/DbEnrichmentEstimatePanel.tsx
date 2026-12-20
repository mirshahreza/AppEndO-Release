import React from 'react';
import { Calculator } from 'lucide-react';
import type { DbEnrichmentEstimate, DbEnrichmentModelUsage } from '../../../shared/api/contracts/db-enrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import { formatCost, formatSeconds, formatTokens, sumUsageCost } from '../utils/dbEnrichmentLabels';

type DbEnrichmentEstimatePanelProps = {
  estimate: DbEnrichmentEstimate | undefined;
  isLoading: boolean;
  error: string | null;
};

const Figure: React.FC<{ label: string; value: string; hint?: string; testId?: string }> = ({ label, value, hint, testId }) => (
  <div className="min-w-0" data-testid={testId}>
    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className="truncate text-sm font-semibold tabular-nums text-slate-800">{value}</p>
    {hint ? <p className="text-[10px] leading-snug text-slate-500">{hint}</p> : null}
  </div>
);

/** #112 Phase 2 — what the run would cost and take, shown before it starts. */
export const DbEnrichmentEstimatePanel: React.FC<DbEnrichmentEstimatePanelProps> = ({ estimate, isLoading, error }) => {
  const t = useCultureT();
  return (
    <div className="w-full max-w-sm rounded-lg border border-sky-200 bg-white px-3 py-2.5 text-start" data-testid="db-enrichment-estimate">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
        <Calculator className="h-3.5 w-3.5" />
        {t('dbEnrichment.estimate.title')}
      </p>
      {isLoading ? (
        <p className="mt-1 text-xs text-slate-400">{t('dbEnrichment.estimate.loading')}</p>
      ) : error ? (
        <p className="mt-1 text-xs text-rose-600">{error}</p>
      ) : estimate ? (
        <>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
            <Figure
              label={t('dbEnrichment.estimate.objects')}
              value={String(estimate.objects)}
              hint={t('dbEnrichment.estimate.objectsHint')
                .replace('{tables}', String(estimate.tables))
                .replace('{definitions}', String(estimate.definitions))}
            />
            <Figure
              label={t('dbEnrichment.estimate.calls')}
              value={String(estimate.modelCalls)}
              hint={`${formatTokens(estimate.inputTokens)} ↑ · ${formatTokens(estimate.outputTokens)} ↓`}
            />
            <Figure
              testId="db-enrichment-estimate-cost"
              label={t('dbEnrichment.estimate.cost')}
              value={formatCost(estimate.cost, estimate.currency)}
              hint={estimate.costMax !== null && estimate.costMax !== estimate.cost
                ? t('dbEnrichment.estimate.costMax').replace('{value}', formatCost(estimate.costMax, estimate.currency))
                : estimate.cost === null ? t('dbEnrichment.estimate.noPrice') : undefined}
            />
            <Figure label={t('dbEnrichment.estimate.time')} value={formatSeconds(estimate.seconds)} />
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            {estimate.modelId
              ? (estimate.upgradeModelId
                ? t('dbEnrichment.estimate.models').replace('{first}', estimate.modelId).replace('{last}', estimate.upgradeModelId)
                : t('dbEnrichment.estimate.model').replace('{model}', estimate.modelId))
              : t('dbEnrichment.estimate.noModel')}
            {' · '}
            {t(estimate.basis === 'history' ? 'dbEnrichment.estimate.basisHistory' : 'dbEnrichment.estimate.basisSettings')}
            {estimate.harvested ? '' : ` · ${t('dbEnrichment.estimate.notHarvested')}`}
          </p>
        </>
      ) : null}
    </div>
  );
};

/** #112 Phase 2 — model use of one run, per model. */
export const DbEnrichmentRunUsageList: React.FC<{ usage: DbEnrichmentModelUsage[] }> = ({ usage }) => {
  const t = useCultureT();
  if (usage.length === 0) {
    return <p className="mt-1 text-xs text-slate-400">{t('dbEnrichment.usage.none')}</p>;
  }
  const currency = usage[0]?.currency ?? '';
  const total = sumUsageCost(usage);
  return (
    <ul className="mt-1 space-y-1.5" data-testid="db-enrichment-run-usage">
      {usage.map((row) => (
        <li key={row.modelId} className="flex items-start justify-between gap-2 text-xs">
          <span className="min-w-0 truncate font-mono text-[11px] text-slate-700">{row.modelId}</span>
          <span className="shrink-0 text-end tabular-nums text-slate-600">
            {t('dbEnrichment.usage.calls').replace('{count}', String(row.calls))}
            <span className="block text-[10px] text-slate-500">
              {`${formatTokens(row.inputTokens)} ↑ · ${formatTokens(row.outputTokens)} ↓ · ${row.cost === null ? t('dbEnrichment.estimate.noPrice') : formatCost(row.cost, row.currency)}`}
            </span>
          </span>
        </li>
      ))}
      {usage.length > 1 ? (
        <li className="flex justify-between border-t border-slate-100 pt-1 text-xs font-semibold text-slate-700">
          <span>{t('dbEnrichment.usage.total')}</span>
          <span className="tabular-nums">{formatCost(total, currency)}</span>
        </li>
      ) : null}
    </ul>
  );
};
