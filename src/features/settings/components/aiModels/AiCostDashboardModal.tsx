import React, { useMemo, useState } from 'react';
import { Gauge, RefreshCw } from 'lucide-react';
import { useCulture } from '../../../../core/culture/CultureContext';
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
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS } from '../form/SettingsFormPrimitives';
import { SettingsDialogCancelButton, SettingsDialogError, SettingsDialogTitle } from '../form/SettingsDialogParts';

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

const formatTokens = (value: number, locale: string): string => value.toLocaleString(locale);
const formatCost = (micros: number, currency: string, locale: string): string => (
  `${microsToAmount(micros).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${currency}`
);

const formatRunTime = (value: string, locale: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
};

type Translate = (key: string) => string;

/** The token and cost columns, shared by every breakdown and the top runs. */
const totalsColumns = <T extends AiCostTotals & { priced?: boolean }>(t: Translate, currency: string, locale: string): AppTableGridColumnDef<T>[] => [
  { id: 'calls', label: t('settings.ai.cost.calls'), width: 90, sort: false, card: { role: 'meta' }, renderCell: (row) => formatTokens(row.calls, locale) },
  { id: 'input', label: t('settings.ai.cost.inputTokens'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => formatTokens(row.inputTokens, locale) },
  { id: 'cached', label: t('settings.ai.cost.cachedTokens'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => formatTokens(row.cachedInputTokens, locale) },
  { id: 'output', label: t('settings.ai.cost.outputTokens'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => formatTokens(row.outputTokens, locale) },
  {
    id: 'cost',
    label: t('settings.ai.cost.cost'),
    width: 140,
    sort: false, card: { role: 'meta' },
    renderCell: (row) => (
      row.priced === false && row.costMicros === 0
        ? <span className={TEXT_SUBTLE_CLASS}>{t('settings.ai.cost.noPrice')}</span>
        : <span className={cn('font-semibold', TEXT_STRONG_CLASS)}>{formatCost(row.costMicros, currency, locale)}</span>
    ),
  },
];

type AiCostDashboardModalProps = {
  open: boolean;
  onClose: () => void;
};

export const AiCostDashboardModal: React.FC<AiCostDashboardModalProps> = ({ open, onClose }) => {
  const { t, locale } = useCulture();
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
          {row.key ? <bdi>{row.label ?? row.key}</bdi> : <span className={TEXT_SUBTLE_CLASS}>{t('settings.ai.cost.none')}</span>}
        </span>
      ),
    },
    ...totalsColumns<AiCostBreakdownRow>(t, currency, locale),
  ], [breakdown, currency, locale, t]);

  const runColumns = useMemo((): AppTableGridColumnDef<AiCostRunRow>[] => [
    {
      id: 'run',
      label: t('settings.ai.cost.run'),
      isRowHeader: true,
      cellClassName: 'min-w-0',
      sort: false,
      renderCell: (row) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-mono text-xs"><bdi>{row.runKey}</bdi></span>
          <span className={cn('truncate text-xs', TEXT_MUTED_CLASS)}>
            {[row.userLabel, row.kind, formatRunTime(row.lastAt, locale)].filter(Boolean).join(' · ')}
          </span>
        </span>
      ),
    },
    ...totalsColumns<AiCostRunRow>(t, currency, locale),
  ], [currency, locale, t]);

  if (!open) return null;

  const rows = summary && breakdown !== 'topRuns' ? summary[breakdown] : [];

  return (
    <CreateEditModalShell
      size="5xl"
      title={(
        <SettingsDialogTitle icon={<Gauge className="h-4 w-4 text-violet-600" />}>
          {t('settings.ai.cost.title')}
        </SettingsDialogTitle>
      )}
      ariaLabel={t('settings.ai.cost.title')}
      onClose={onClose}
      footer={<SettingsDialogCancelButton onClick={onClose} label={t('actions.close')} />}
      headerExtra={(
        <AppButton
          intent="utility"
          size="icon-sm"
          onClick={() => void summaryQuery.refetch()}
          disabled={summaryQuery.isFetching || !validRange}
          aria-label={t('settings.ai.cost.refresh')}
          title={t('settings.ai.cost.refresh')}
        >
          <RefreshCw className={cn('h-3.5 w-3.5', summaryQuery.isFetching && 'animate-spin')} aria-hidden="true" />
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

        {!validRange ? (
          <SettingsDialogError message={t('settings.ai.cost.invalidRange')} />
        ) : summaryQuery.isError ? (
          <QueryErrorPanel
            message={t('settings.ai.cost.loadFailed')}
            onRetry={() => void summaryQuery.refetch()}
            isRetrying={summaryQuery.isFetching}
          />
        ) : !summary ? (
          <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.cost.loading')}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
              {[
                { id: 'cost', label: t('settings.ai.cost.cost'), value: formatCost(summary.totals.costMicros, currency, locale), accent: 'text-violet-700' },
                { id: 'calls', label: t('settings.ai.cost.calls'), value: formatTokens(summary.totals.calls, locale), accent: TEXT_STRONG_CLASS },
                { id: 'input', label: t('settings.ai.cost.inputTokens'), value: formatTokens(summary.totals.inputTokens, locale), accent: 'text-sky-700' },
                { id: 'cached', label: t('settings.ai.cost.cachedTokens'), value: formatTokens(summary.totals.cachedInputTokens, locale), accent: 'text-emerald-700' },
                { id: 'output', label: t('settings.ai.cost.outputTokens'), value: formatTokens(summary.totals.outputTokens, locale), accent: 'text-amber-700' },
              ].map((tile) => (
                <div key={tile.id} className={cn('rounded-md border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
                  <dt className={cn('text-xs', TEXT_MUTED_CLASS)}>{tile.label}</dt>
                  <dd className={cn('text-sm font-semibold', tile.accent)}>{tile.value}</dd>
                </div>
              ))}
            </dl>

            <div className="min-w-0 overflow-x-auto">
              <UiSegmentedControl
                className="min-w-max"
                ariaLabel={t('settings.ai.cost.breakdown')}
                selectedKey={breakdown}
                onSelectionChange={(key) => setBreakdown(key as Breakdown)}
                items={BREAKDOWNS.map((id) => ({ id, label: t(`settings.ai.cost.tab.${id}`) }))}
              />
            </div>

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
              ) : <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.cost.empty')}</p>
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
            ) : <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.cost.empty')}</p>}
          </>
        )}
      </div>
    </CreateEditModalShell>
  );
};
