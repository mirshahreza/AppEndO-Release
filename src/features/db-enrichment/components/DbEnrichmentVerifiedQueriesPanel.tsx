import React, { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { formatApiErrorMessage } from '../../../shared/api/client';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import type { VerifiedQuery } from '../../../shared/api/contracts/verified-queries';
import { useDeleteVerifiedQueryMutation, useVerifiedQueriesQuery } from '../../../shared/api/queries/verifiedQueries';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import {
  AppButton,
  AppTableGrid,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  QueryErrorPanel,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  ToolbarSearchInput,
  showAppFeedbackToast,
} from '../../../shared/ui';
import { DbEnrichmentQuerySuggestions } from './DbEnrichmentQuerySuggestions';

type SqlVerifiedQuery = VerifiedQuery & { answer: { kind: 'sql'; dataSourceId: string; sql: string } };

const isSqlFor = (dataSourceId: string) => (item: VerifiedQuery): item is SqlVerifiedQuery => (
  item.answer.kind === 'sql' && item.answer.dataSourceId === dataSourceId
);

/** This data source's verified SQL queries, filtered by the question or the SQL. Exported for tests. */
export const filterVerifiedSqlQueries = (items: ReadonlyArray<VerifiedQuery>, dataSourceId: string, search: string): SqlVerifiedQuery[] => {
  const needle = search.trim().toLowerCase();
  return items.filter(isSqlFor(dataSourceId)).filter((item) => !needle
    || item.question.text.toLowerCase().includes(needle)
    || item.answer.sql.toLowerCase().includes(needle)
    || (item.alternateQuestions ?? []).some((text) => text.toLowerCase().includes(needle)));
};

const formatVerifiedAt = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString().slice(0, 10);
};

/**
 * #112 Phase 5c — the verified queries of one data source: questions approved in the SQL Console
 * with their SQL, which the SQL Console assistant uses as examples. Same library as Data Studio →
 * Verified queries, filtered to this database.
 */
export const DbEnrichmentVerifiedQueriesPanel: React.FC<{ dataSource: DataSourceRecord }> = ({ dataSource }) => {
  const t = useCultureT();
  const query = useVerifiedQueriesQuery();
  const deleteMutation = useDeleteVerifiedQueryMutation();
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SqlVerifiedQuery | null>(null);

  const all = query.data ?? [];
  const forSource = useMemo(() => all.filter(isSqlFor(dataSource.id)), [all, dataSource.id]);
  const rows = useMemo(() => filterVerifiedSqlQueries(all, dataSource.id, search), [all, dataSource.id, search]);

  const columns = useMemo<AppTableGridColumnDef<SqlVerifiedQuery>[]>(() => [
    {
      id: 'question',
      label: t('dataStudio.verifiedQueries.question'),
      width: 260,
      wrap: true,
      card: { role: 'title' },
      renderCell: (row) => <span className={`line-clamp-2 break-words text-sm font-semibold ${TEXT_STRONG_CLASS}`} dir="auto" title={row.question.text}>{row.question.text}</span>,
    },
    {
      id: 'sql',
      label: t('dataStudio.verifiedQueries.kindSql'),
      wrap: true,
      card: { role: 'subtitle' },
      renderCell: (row) => <code className={`line-clamp-2 break-all font-mono text-xs ${TEXT_DEFAULT_CLASS}`} dir="ltr" title={row.answer.sql}>{row.answer.sql}</code>,
    },
    {
      id: 'verified',
      label: t('dataStudio.verifiedQueries.verifiedBy'),
      width: 170,
      card: { role: 'field', label: t('dataStudio.verifiedQueries.verifiedBy') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.verifiedAt,
      renderCell: (row) => (
        <span className={`text-xs ${TEXT_MUTED_CLASS}`}>
          {row.verifiedByName ?? `#${row.verifiedBy}`} · {formatVerifiedAt(row.verifiedAt)}
        </span>
      ),
    },
    {
      id: 'actions',
      label: '',
      width: 56,
      card: { role: 'actions' },
      renderCell: (row) => (
        <AppButton
          intent="secondary"
          size="icon-sm"
          aria-label={t('dataStudio.verifiedQueries.delete')}
          title={t('dataStudio.verifiedQueries.delete')}
          onClick={(event) => { event.stopPropagation(); setDeleteTarget(row); }}
        >
          <Trash2 className={`h-3.5 w-3.5 ${TEXT_MUTED_CLASS} hover:text-rose-600`} />
        </AppButton>
      ),
    },
  ], [t]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
    } catch (error) {
      showAppFeedbackToast(`${t('dataStudio.verifiedQueries.deleteFailed')} ${formatApiErrorMessage(error)}`, { type: 'error' });
    }
    setDeleteTarget(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="db-enrichment-verified-queries">
      <div className="flex flex-wrap items-center gap-2">
        <p className={`min-w-0 flex-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.verifiedQueries.hint')}</p>
        <ToolbarSearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataStudio.verifiedQueries.search')}
          ariaLabel={t('dataStudio.verifiedQueries.search')}
          className="w-full sm:w-64"
        />
      </div>
      <DbEnrichmentQuerySuggestions dataSourceId={dataSource.id} />
      {query.isError ? (
        <QueryErrorPanel
          message={t('dataStudio.verifiedQueries.loadFailed')}
          detail={formatApiErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
        />
      ) : (
        <AppTableGrid
          presentation="auto"
          columns={columns}
          rows={rows}
          getRowKey={(row) => String(row.id)}
          isLoading={query.isLoading}
          loadingMessage={t('dataStudio.verifiedQueries.loading')}
          isEmpty={!query.isLoading && rows.length === 0}
          emptyMessage={forSource.length === 0 ? t('dbEnrichment.verifiedQueries.empty') : t('dbEnrichment.explorer.noMatch')}
        />
      )}
      {deleteTarget ? (
        <ConfirmDialogShell
          size="sm"
          title={t('dataStudio.verifiedQueries.deleteTitle')}
          icon={<Trash2 className="h-4 w-4" />}
          confirmIntent="destructive"
          closeOnEscape={!deleteMutation.isPending}
          onClose={deleteMutation.isPending ? () => undefined : () => setDeleteTarget(null)}
          onBackdropClick={deleteMutation.isPending ? () => undefined : () => setDeleteTarget(null)}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" disabled={deleteMutation.isPending} onClick={() => setDeleteTarget(null)}>
                <X className="h-3.5 w-3.5" />
                {t('dataStudio.verifiedQueries.cancel')}
              </AppButton>
              <AppButton intent="destructive" size="sm" disabled={deleteMutation.isPending} onClick={() => { void handleDelete(); }}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('dataStudio.verifiedQueries.delete')}
              </AppButton>
            </>
          )}
        >
          <DestructiveConfirmBody
            question={t('dataStudio.verifiedQueries.deleteQuestion')}
            warning={t('dataStudio.verifiedQueries.deleteWarning')}
            entityName={deleteTarget.question.text}
            entityDetail={deleteTarget.answer.sql.slice(0, 200)}
          />
        </ConfirmDialogShell>
      ) : null}
    </div>
  );
};
