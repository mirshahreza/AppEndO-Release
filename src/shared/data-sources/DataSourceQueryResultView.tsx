import React, { useMemo, type UIEventHandler } from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import type { ExecuteDataSourceQueryResult } from '../api/contracts/data-sources/executeQuery';
import { formatDataSourceExplainPlan } from '../lib/formatDataSourceExplainPlan';
import { AppTableGrid } from '../ui/index';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../ui/neutralTones';
import { tierUsesCardLayout } from '../lib/appTableGridPresentation';
import { useViewportTier } from '../lib/useViewportTier';
import type { AppTableGridColumnDef } from '../lib/appTableGridQuery';
import { DataSourceExplainPlanView } from './DataSourceExplainPlanView';

const isRecordRow = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

/** Derives grid columns from the first 20 result rows — column set is unknown ahead of time. */
const buildDataSourceQueryResultColumns = (
  rows: Record<string, unknown>[],
  asCards: boolean,
): AppTableGridColumnDef<Record<string, unknown>>[] => {
  const keys = new Set<string>();
  for (const row of rows.slice(0, 20)) {
    for (const key of Object.keys(row)) {
      keys.add(key);
    }
  }

  return Array.from(keys).sort((left, right) => left.localeCompare(right)).map((key, index) => ({
    id: key,
    label: <bdi>{key}</bdi>,
    // Every result column stays on the card with its exact name, `id` included.
    card: {
      role: 'meta',
      label: <bdi className="text-xs normal-case tracking-normal">{key}</bdi>,
      priority: index,
    },
    cellClassName: asCards ? 'whitespace-normal break-words' : undefined,
    sort: false,
    filter: false,
    getSortValue: (row) => {
      const value = row[key];
      if (value === null || value === undefined) {
        return '';
      }
      if (typeof value === 'object') {
        return JSON.stringify(value);
      }
      return String(value);
    },
    renderCell: (row) => {
      const value = row[key];
      if (value === null || value === undefined) {
        return <span className={TEXT_MUTED_CLASS}>—</span>;
      }
      if (typeof value === 'object') {
        return (
          <span className={cn('block max-w-full font-mono text-xs', asCards ? 'break-words' : 'truncate', TEXT_DEFAULT_CLASS)}>
            <bdi>{JSON.stringify(value)}</bdi>
          </span>
        );
      }
      return (
        <span className={cn('block max-w-full text-xs', asCards ? 'break-words' : 'truncate', TEXT_STRONG_CLASS)}>
          <bdi>{String(value)}</bdi>
        </span>
      );
    },
  }));
};

type DataSourceQueryResultViewProps = {
  result: ExecuteDataSourceQueryResult | null;
  error: string | null;
  isSubmitting: boolean;
  idleMessage?: string;
  onScroll?: UIEventHandler<HTMLDivElement>;
};

export const DataSourceQueryResultView: React.FC<DataSourceQueryResultViewProps> = ({
  result,
  error,
  isSubmitting,
  idleMessage,
  onScroll,
}) => {
  const t = useOptionalCultureT();
  const asCards = tierUsesCardLayout(useViewportTier(), 'tablet');
  const resolvedIdleMessage = idleMessage ?? t('dataStudio.sqlPanel.runIdle');
  const gridRows = useMemo(() => {
    if (!result?.data?.length) {
      return [];
    }
    if (!result.data.every(isRecordRow)) {
      return [];
    }
    return result.data;
  }, [result]);

  const gridColumns = useMemo(
    () => buildDataSourceQueryResultColumns(gridRows, asCards),
    [asCards, gridRows],
  );

  const explainPlan = useMemo(
    () => (gridRows.length > 0 ? formatDataSourceExplainPlan(gridRows) : null),
    [gridRows],
  );

  if (isSubmitting) {
    return <p role="status" className={cn('p-3 text-xs', TEXT_MUTED_CLASS)}>{t('dataSources.queryResult.running')}</p>;
  }

  if (error) {
    return (
      <p role="alert" className="m-3 whitespace-pre-wrap break-words rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-700">
        <bdi>{error}</bdi>
      </p>
    );
  }

  if (!result) {
    if (!resolvedIdleMessage) {
      return null;
    }
    return <p className={cn('p-3 text-xs', TEXT_MUTED_CLASS)}>{resolvedIdleMessage}</p>;
  }

  if (explainPlan && explainPlan.length > 0) {
    return <DataSourceExplainPlanView items={explainPlan} truncated={result.truncated} />;
  }

  if (gridRows.length > 0 && gridColumns.length > 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {result.truncated ? (
          <p className="shrink-0 px-3 py-1.5 text-xs text-amber-700">{t('dataSources.queryResult.truncated')}</p>
        ) : null}
        <AppTableGrid
          presentation="auto"
          columns={gridColumns}
          rows={gridRows}
          getRowKey={(row) => JSON.stringify(row)}
          isEmpty={false}
          emptyMessage={t('dataSources.queryResult.empty')}
          onScroll={onScroll}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {result.truncated ? (
        <p className="shrink-0 px-3 py-1.5 text-xs text-amber-700">{t('dataSources.queryResult.truncated')}</p>
      ) : null}
      {result.data.length === 0 ? (
        <p className={cn('p-3 text-xs', TEXT_MUTED_CLASS)}>{t('dataSources.queryResult.empty')}</p>
      ) : (
        <pre
          dir="ltr"
          className={cn('min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words font-mono text-xs', TEXT_STRONG_CLASS)}
          onScroll={onScroll}
        >
          {JSON.stringify(result.data, null, 2)}
        </pre>
      )}
    </div>
  );
};
