import React, { useEffect, useMemo, useState } from 'react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import type {
  DbEnrichmentObjectRef,
  DbEnrichmentObjectSummary,
  DbEnrichmentObjectType,
} from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useDbEnrichmentObjectQuery,
  useDbEnrichmentObjectsQuery,
} from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppTableGrid,
  QueryErrorPanel,
  TOOLBAR_FILTER_RADIO_ALL_VALUE,
  ToolbarFilterRadioGroup,
  ToolbarSearchInput,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  TYPE_CAPTION_CLASS,
  TYPE_IDENTIFIER_CLASS,
} from '../../../shared/ui';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { cn } from '../../../lib/utils';
import {
  BADGE_BASE_CLASS,
  ITEM_STATUS_BADGE_CLASS,
  ITEM_STATUS_LABEL_KEY,
  OBJECT_TYPE_LABEL_KEY,
  formatPercent,
} from '../utils/dbEnrichmentLabels';
import { DbEnrichmentObjectDetail } from './DbEnrichmentObjectDetail';

const OBJECT_TYPES: DbEnrichmentObjectType[] = ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'];

const objectKey = (ref: DbEnrichmentObjectRef): string => `${ref.objectType}:${ref.objectName}`;

type ObjectFilter = DbEnrichmentObjectType | typeof TOOLBAR_FILTER_RADIO_ALL_VALUE;

/** #112 — filters the explorer list by name or purpose and by object type. Exported for tests. */
export const filterEnrichmentObjects = (
  items: ReadonlyArray<DbEnrichmentObjectSummary>,
  search: string,
  type: ObjectFilter,
): DbEnrichmentObjectSummary[] => {
  const needle = search.trim().toLowerCase();
  return items.filter((item) => (
    (type === TOOLBAR_FILTER_RADIO_ALL_VALUE || item.objectType === type)
    && (!needle
      || item.objectName.toLowerCase().includes(needle)
      || (item.tablePurpose ?? '').toLowerCase().includes(needle))
  ));
};

type DbEnrichmentExplorerTabProps = {
  dataSource: DataSourceRecord;
};

/** #112 — browse everything the engine knows: objects on the start side, the selected object's knowledge beside it. */
export const DbEnrichmentExplorerTab: React.FC<DbEnrichmentExplorerTabProps> = ({ dataSource }) => {
  const t = useCultureT();
  const objectsQuery = useDbEnrichmentObjectsQuery(dataSource.id);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ObjectFilter>(TOOLBAR_FILTER_RADIO_ALL_VALUE);
  const [selected, setSelected] = useState<DbEnrichmentObjectRef | null>(null);

  useEffect(() => {
    setSelected(null);
  }, [dataSource.id]);

  const rows = useMemo(
    () => filterEnrichmentObjects(objectsQuery.data ?? [], search, typeFilter),
    [objectsQuery.data, search, typeFilter],
  );
  const detailQuery = useDbEnrichmentObjectQuery(dataSource.id, selected?.objectType ?? null, selected?.objectName ?? null);

  // The filter group draws its own "All" option.
  const typeOptions = useMemo(() => OBJECT_TYPES
    .filter((type) => (objectsQuery.data ?? []).some((item) => item.objectType === type))
    .map((type) => ({ value: type, label: t(OBJECT_TYPE_LABEL_KEY[type]) })), [objectsQuery.data, t]);

  const columns = useMemo<AppTableGridColumnDef<DbEnrichmentObjectSummary>[]>(() => [
    {
      id: 'objectName',
      label: t('dbEnrichment.explorer.column.name'),
      card: { role: 'title' },
      sort: { mode: 'client' },
      getSortValue: (row) => row.objectName,
      renderCell: (row) => (
        <div className="min-w-0">
          <p className={`truncate ${TYPE_IDENTIFIER_CLASS} ${TEXT_STRONG_CLASS}`} dir="ltr">{row.objectName}</p>
          {row.tablePurpose ? <p className={`truncate ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{row.tablePurpose}</p> : null}
        </div>
      ),
    },
    {
      id: 'objectType',
      label: t('dbEnrichment.explorer.column.type'),
      width: 100,
      card: { role: 'subtitle' },
      sort: { mode: 'client' },
      getSortValue: (row) => row.objectType,
      renderCell: (row) => <span className="text-xs text-slate-600">{t(OBJECT_TYPE_LABEL_KEY[row.objectType])}</span>,
    },
    {
      id: 'described',
      label: t('dbEnrichment.explorer.column.described'),
      width: 90,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.explorer.column.described') },
      sort: { mode: 'client' },
      getSortValue: (row) => (row.childCount > 0 ? row.childDescribedCount / row.childCount : -1),
      renderCell: (row) => (
        <span className="text-xs tabular-nums text-slate-600">{row.childCount > 0 ? `${row.childDescribedCount}/${row.childCount}` : '—'}</span>
      ),
    },
    {
      id: 'importance',
      label: t('dbEnrichment.explorer.column.importance'),
      width: 90,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.explorer.column.importance') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.importance ?? -1,
      renderCell: (row) => <span className="text-xs tabular-nums text-slate-600">{formatPercent(row.importance)}</span>,
    },
    {
      id: 'status',
      label: t('dbEnrichment.explorer.column.status'),
      width: 110,
      card: { role: 'field', label: t('dbEnrichment.explorer.column.status') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.status,
      renderCell: (row) => (
        <span className={`${BADGE_BASE_CLASS} ${ITEM_STATUS_BADGE_CLASS[row.status]}`}>{t(ITEM_STATUS_LABEL_KEY[row.status])}</span>
      ),
    },
  ], [t]);

  if (objectsQuery.isError) {
    return (
      <QueryErrorPanel
        message={t('dbEnrichment.explorer.loadFailed')}
        detail={formatDbEnrichmentError(objectsQuery.error)}
        onRetry={() => void objectsQuery.refetch()}
        isRetrying={objectsQuery.isFetching}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row" data-testid="db-enrichment-explorer">
      <div className="flex min-h-[20rem] min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ToolbarSearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('dbEnrichment.explorer.search')}
            ariaLabel={t('dbEnrichment.explorer.search')}
            className="w-full sm:w-64"
          />
          <ToolbarFilterRadioGroup
            value={typeFilter}
            onChange={(value) => setTypeFilter(value as ObjectFilter)}
            options={typeOptions}
            ariaLabel={t('dbEnrichment.explorer.column.type')}
          />
        </div>
        <AppTableGrid
          presentation="auto"
          columns={columns}
          rows={rows}
          getRowKey={(row) => objectKey(row)}
          onRowClick={(row) => setSelected({ objectType: row.objectType, objectName: row.objectName })}
          getRowClassName={(row) => cn(selected && objectKey(row) === objectKey(selected) ? 'bg-violet-50/60' : undefined)}
          isLoading={objectsQuery.isLoading}
          loadingMessage={t('dbEnrichment.explorer.loading')}
          isEmpty={!objectsQuery.isLoading && rows.length === 0}
          emptyMessage={(objectsQuery.data ?? []).length === 0 ? t('dbEnrichment.overview.emptyHint') : t('dbEnrichment.explorer.noMatch')}
        />
      </div>
      <aside className="flex min-h-0 w-full shrink-0 flex-col overflow-y-auto rounded-lg border border-slate-200 bg-white px-4 py-3 lg:w-[28rem]">
        {!selected ? (
          <p className="m-auto text-xs text-slate-400">{t('dbEnrichment.explorer.selectObject')}</p>
        ) : detailQuery.isError ? (
          <QueryErrorPanel
            message={t('dbEnrichment.explorer.detailFailed')}
            detail={formatDbEnrichmentError(detailQuery.error)}
            onRetry={() => void detailQuery.refetch()}
            isRetrying={detailQuery.isFetching}
          />
        ) : !detailQuery.data ? (
          <p className="m-auto text-xs text-slate-400">{t('dbEnrichment.explorer.loading')}</p>
        ) : (
          <DbEnrichmentObjectDetail
            dataSourceId={dataSource.id}
            item={detailQuery.data}
            objects={objectsQuery.data ?? []}
            onOpen={setSelected}
          />
        )}
      </aside>
    </div>
  );
};
