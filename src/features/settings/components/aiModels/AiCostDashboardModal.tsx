import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCultureT } from '../../../../core/culture/CultureContext';
import {
  microsToAmount,
  type AiCostBreakdownRow,
  type AiCostRunRow,
  type AiCostTotals,
} from '../../../../shared/api/contracts/ai/aiCost';
import { useAiCostSummaryQuery } from '../../../../shared/api/queries/aiCost';
import {
  AppButton,
  AppTableGrid,
  QueryErrorPanel,
  ToolbarFilterDateInput,
  type AppTableGridColumnDef,
} from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { UiSegmentedControl } from '../../../../shared/ui/UiSegmentedControl';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS } from '../form/SettingsFormPrimitives';

/**
 * #31 decision 28 — the cost dashboard: what the assistant cost in a date range, by user, role,
 * model and kind of work, and the runs that cost the most (from the usage ledger).
 */

type Breakdown = 'byUser' | 'byRole' | 'byModel' | 'byKind' | 'topRuns';
const BREAKDOWNS: Breakdown[] = ['byUser', 'byRole', 'byModel', 'byKind', 'topRuns'];

const isoDay = (date: Date): string => date.toISOString().slice(0, 10);
const defaultRange = () => {
  const today = new Date();
  return { from: isoDay(new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000)), to: isoDay(today) };
};

const formatTokens = (value: number): string => value.toLocaleString('en-US');
const formatCost = (micros: number, currency: string): string => (
  `${microsToAmount(micros).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${currency}`
);

type Translate = (key: string) => string;

/** The token and cost columns, shared by every breakdown and the top runs. */
const totalsColumns = <T extends AiCostTotals & { priced?: boolean }>(t: Translate, currency: string): AppTableGridColumnDef<T>[] => [
  { id: 'calls', label: t('settings.ai.cost.calls'), width: 90, sort: false, renderCell: (row) => formatTokens(row.calls) },
  { id: 'input', label: t('settings.ai.cost.inputTokens'), width: 120, sort: false, renderCell: (row) => formatTokens(row.inputTokens) },
  { id: 'cached', label: t('settings.ai.cost.cachedTokens'), width: 120, sort: false, renderCell: (row) => formatTokens(row.cachedInputTokens) },
  { id: 'output', label: t('settings.ai.cost.outputTokens'), width: 120, sort: false, renderCell: (row) => formatTokens(row.outputTokens) },
  {
    id: 'cost',
    label: t('settings.ai.cost.cost'),
    width: 140,
    sort: false,
    renderCell: (row) => (
      row.priced === false && row.costMicros === 0
        ? <span className="text-slate-400">{t('settings.ai.cost.noPrice')}</span>
        : <span className="font-semibold text-slate-800">{formatCost(row.costMicros, currency)}</span>
    ),
  },
];

type AiCostDashboardModalProps = {
  open: boolean;
  onClose: () => void;
};

export const AiCostDashboardModal: React.FC<AiCostDashboardModalProps> = ({ open, onClose }) => {
  const t = useCultureT();
  const [range, setRange] = useState(defaultRange);
  const [breakdown, setBreakdown] = useState<Breakdown>('byUser');
  const validRange = /^\d{4}-\d{2}-\d{2}$/.test(range.from) && /^\d{4}-\d{2}-\d{2}$/.test(range.to);
  const summaryQuery = useAiCostSummaryQuery(range, { enabled: open && validRange });
  const summary = summaryQuery.data;
  const currency = summary?.currency ?? 'USD';

  const breakdownColumns = useMemo((): AppTableGridColumnDef<AiCostBreakdownRow>[] => [
    {
      id: 'key',
      label: t(`settings.ai.cost.key.${breakdown}`),
      isRowHeader: true,
      cellClassName: 'min-w-0',
      sort: false,
      renderCell: (row) => (
        <span className="truncate">
          {row.key ? (row.label ?? row.key) : <span className="text-slate-400">{t('settings.ai.cost.none')}</span>}
        </span>
      ),
    },
    ...totalsColumns<AiCostBreakdownRow>(t, currency),
  ], [breakdown, currency, t]);

  const runColumns = useMemo((): AppTableGridColumnDef<AiCostRunRow>[] => [
    {
      id: 'run',
      label: t('settings.ai.cost.run'),
      isRowHeader: true,
      cellClassName: 'min-w-0',
      sort: false,
      renderCell: (row) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-mono text-[11px]">{row.runKey}</span>
          <span className="truncate text-[11px] text-slate-500">
            {[row.userLabel, row.kind, row.lastAt.slice(0, 16).replace('T', ' ')].filter(Boolean).join(' · ')}
          </span>
        </span>
      ),
    },
    ...totalsColumns<AiCostRunRow>(t, currency),
  ], [currency, t]);

  if (!open) return null;

  const rows = summary && breakdown !== 'topRuns' ? summary[breakdown] : [];

  return (
    <CreateEditModalShell
      size="5xl"
      title={t('settings.ai.cost.title')}
      onClose={onClose}
      headerExtra={(
        <AppButton
          intent="utility"
          size="sm"
          onClick={() => void summaryQuery.refetch()}
          disabled={summaryQuery.isFetching || !validRange}
          aria-label={t('settings.ai.cost.refresh')}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        </AppButton>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarFilterDateInput
            ariaLabel={t('settings.ai.cost.from')}
            value={range.from}
            onChange={(from) => setRange((current) => ({ ...current, from }))}
          />
          <ToolbarFilterDateInput
            ariaLabel={t('settings.ai.cost.to')}
            value={range.to}
            onChange={(to) => setRange((current) => ({ ...current, to }))}
          />
        </div>

        {summaryQuery.isError ? (
          <QueryErrorPanel
            message={t('settings.ai.cost.loadFailed')}
            detail={summaryQuery.error instanceof Error ? summaryQuery.error.message : undefined}
            onRetry={() => void summaryQuery.refetch()}
            isRetrying={summaryQuery.isFetching}
          />
        ) : !summary ? (
          <p className="text-xs text-slate-500">{t('settings.ai.cost.loading')}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
              {[
                { id: 'cost', label: t('settings.ai.cost.cost'), value: formatCost(summary.totals.costMicros, currency), accent: 'text-violet-700' },
                { id: 'calls', label: t('settings.ai.cost.calls'), value: formatTokens(summary.totals.calls), accent: 'text-slate-800' },
                { id: 'input', label: t('settings.ai.cost.inputTokens'), value: formatTokens(summary.totals.inputTokens), accent: 'text-sky-700' },
                { id: 'cached', label: t('settings.ai.cost.cachedTokens'), value: formatTokens(summary.totals.cachedInputTokens), accent: 'text-emerald-700' },
                { id: 'output', label: t('settings.ai.cost.outputTokens'), value: formatTokens(summary.totals.outputTokens), accent: 'text-amber-700' },
              ].map((tile) => (
                <div key={tile.id} className="rounded-md border border-slate-200 bg-white px-3 py-2">
                  <dt className="text-[11px] font-medium text-slate-500">{tile.label}</dt>
                  <dd className={`text-sm font-semibold ${tile.accent}`}>{tile.value}</dd>
                </div>
              ))}
            </dl>

            <UiSegmentedControl
              ariaLabel={t('settings.ai.cost.breakdown')}
              selectedKey={breakdown}
              onSelectionChange={(key) => setBreakdown(key as Breakdown)}
              items={BREAKDOWNS.map((id) => ({ id, label: t(`settings.ai.cost.tab.${id}`) }))}
            />

            {breakdown === 'topRuns' ? (
              summary.topRuns.length > 0 ? (
                <AppTableGrid
                  chrome="hero"
                  size="xs"
                  ariaLabel={t('settings.ai.cost.tab.topRuns')}
                  scrollOwner="panel"
                  stickyHeader={false}
                  columns={runColumns}
                  rows={summary.topRuns}
                  getRowKey={(row) => row.runKey}
                />
              ) : <p className="text-xs text-slate-500">{t('settings.ai.cost.empty')}</p>
            ) : rows.length > 0 ? (
              <AppTableGrid
                chrome="hero"
                size="xs"
                ariaLabel={t(`settings.ai.cost.tab.${breakdown}`)}
                scrollOwner="panel"
                stickyHeader={false}
                columns={breakdownColumns}
                rows={rows}
                getRowKey={(row) => `${breakdown}:${row.key}`}
              />
            ) : <p className="text-xs text-slate-500">{t('settings.ai.cost.empty')}</p>}
          </>
        )}
      </div>
    </CreateEditModalShell>
  );
};
