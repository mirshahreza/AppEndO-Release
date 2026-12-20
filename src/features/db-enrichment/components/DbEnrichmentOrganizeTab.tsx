import React, { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, BookA, FileDown, FolderTree, Layers, Plus, Search } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import type { DbEnrichmentDomain, DbEnrichmentTerm } from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useDbEnrichmentDomainsQuery,
  useDbEnrichmentGlossaryQuery,
  useOrganizeDbEnrichmentMutation,
} from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  AppTableGrid,
  QueryErrorPanel,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  ToolbarSearchInput,
  UiChip,
  UiSegmentedControl,
  showAppFeedbackToast,
} from '../../../shared/ui';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { useCultureT } from '../../../core/culture/CultureContext';
import { DOMAIN_STATUS_CHIP_COLOR, DOMAIN_STATUS_LABEL_KEY, formatPercent } from '../utils/dbEnrichmentLabels';
import { DbEnrichmentDomainDialog } from './DbEnrichmentDomainDialog';
import { DbEnrichmentExportPanel } from './DbEnrichmentExportPanel';
import { DbEnrichmentSearchPanel } from './DbEnrichmentSearchPanel';
import { DbEnrichmentTermDialog } from './DbEnrichmentTermDialog';
import { DbEnrichmentVerifiedQueriesPanel } from './DbEnrichmentVerifiedQueriesPanel';

type OrganizeView = 'domains' | 'glossary' | 'search' | 'verified' | 'export';

type DbEnrichmentOrganizeTabProps = {
  dataSource: DataSourceRecord;
  /** Opens the documentation dialog with its preview. */
  onOpenDocumentation: () => void;
};

const matches = (needle: string, ...texts: ReadonlyArray<string | null | undefined>): boolean => (
  !needle || texts.some((text) => (text ?? '').toLowerCase().includes(needle))
);

/** Domains still in use (not removed), filtered by name, description or one of their objects. Exported for tests. */
export const filterDomains = (domains: ReadonlyArray<DbEnrichmentDomain>, search: string): DbEnrichmentDomain[] => {
  const needle = search.trim().toLowerCase();
  return domains.filter((domain) => domain.status !== 'dismissed'
    && (matches(needle, domain.name, domain.description, domain.key)
      || domain.members.some((member) => member.objectName.toLowerCase().includes(needle))));
};

/** Terms still in use, filtered by the word, its meaning or another word for it; sorted by the word. Exported for tests. */
export const filterTerms = (terms: ReadonlyArray<DbEnrichmentTerm>, search: string): DbEnrichmentTerm[] => {
  const needle = search.trim().toLowerCase();
  return terms
    .filter((term) => term.status !== 'dismissed' && matches(needle, term.term, term.definition, ...term.synonyms))
    .sort((a, b) => a.term.localeCompare(b.term));
};

const StatusChip: React.FC<{ status: DbEnrichmentDomain['status'] }> = ({ status }) => {
  const t = useCultureT();
  return <UiChip size="sm" variant="soft" color={DOMAIN_STATUS_CHIP_COLOR[status]}>{t(DOMAIN_STATUS_LABEL_KEY[status])}</UiChip>;
};

/**
 * #112 Phase 4c — the organized knowledge of a database: its business domains, its glossary, and
 * the search index (Phase 5a), the verified queries (Phase 5c) and the documentation files.
 */
export const DbEnrichmentOrganizeTab: React.FC<DbEnrichmentOrganizeTabProps> = ({ dataSource, onOpenDocumentation }) => {
  const t = useCultureT();
  const [view, setView] = useState<OrganizeView>('domains');
  const [search, setSearch] = useState('');
  const [openDomainId, setOpenDomainId] = useState<number | null>(null);
  const [termDialog, setTermDialog] = useState<{ term: DbEnrichmentTerm | null } | null>(null);
  const domainsQuery = useDbEnrichmentDomainsQuery(dataSource.id);
  const glossaryQuery = useDbEnrichmentGlossaryQuery(dataSource.id);
  const organizeMutation = useOrganizeDbEnrichmentMutation(dataSource.id);

  useEffect(() => {
    setOpenDomainId(null);
    setTermDialog(null);
    setSearch('');
  }, [dataSource.id]);

  const allDomains = domainsQuery.data ?? [];
  const domainRows = useMemo(() => filterDomains(allDomains, search), [allDomains, search]);
  const termRows = useMemo(() => filterTerms(glossaryQuery.data ?? [], search), [glossaryQuery.data, search]);
  const domainNames = useMemo(() => new Map(allDomains.map((domain) => [domain.key, domain.name])), [allDomains]);
  const openDomain = allDomains.find((domain) => domain.id === openDomainId) ?? null;

  const handleOrganize = () => {
    organizeMutation.mutate(undefined, {
      onSuccess: (runId) => {
        showAppFeedbackToast(t('dbEnrichment.organize.queued').replace('{runId}', String(runId)), { type: 'success' });
      },
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };

  const domainColumns = useMemo<AppTableGridColumnDef<DbEnrichmentDomain>[]>(() => [
    {
      id: 'name',
      label: t('dbEnrichment.organize.domain.name'),
      card: { role: 'title' },
      sort: { mode: 'client' },
      getSortValue: (row) => row.name,
      renderCell: (row) => (
        <div className="min-w-0">
          <p className={`truncate text-sm font-semibold ${TEXT_STRONG_CLASS}`}>{row.name}</p>
          {row.description ? <p className={`line-clamp-2 text-xs ${TEXT_MUTED_CLASS}`}>{row.description}</p> : null}
        </div>
      ),
    },
    {
      id: 'objects',
      label: t('dbEnrichment.organize.objectsHeader'),
      width: 90,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.organize.objectsHeader') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.members.length,
      renderCell: (row) => <span className={`text-xs tabular-nums ${TEXT_DEFAULT_CLASS}`}>{row.members.length}</span>,
    },
    {
      id: 'cohesion',
      label: t('dbEnrichment.export.cohesion'),
      width: 100,
      cellClassName: 'text-end',
      card: { role: 'field', label: t('dbEnrichment.export.cohesion') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.cohesion ?? -1,
      renderCell: (row) => <span className={`text-xs tabular-nums ${TEXT_DEFAULT_CLASS}`}>{formatPercent(row.cohesion)}</span>,
    },
    {
      id: 'status',
      label: t('dbEnrichment.explorer.column.status'),
      width: 120,
      card: { role: 'field', label: t('dbEnrichment.explorer.column.status') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.status,
      renderCell: (row) => <StatusChip status={row.status} />,
    },
  ], [t]);

  const termColumns = useMemo<AppTableGridColumnDef<DbEnrichmentTerm>[]>(() => [
    {
      id: 'term',
      label: t('dbEnrichment.export.termHeader'),
      width: 200,
      card: { role: 'title' },
      sort: { mode: 'client' },
      getSortValue: (row) => row.term,
      renderCell: (row) => <span className={`text-sm font-semibold ${TEXT_STRONG_CLASS}`}>{row.term}</span>,
    },
    {
      id: 'definition',
      label: t('dbEnrichment.organize.term.meaning'),
      card: { role: 'subtitle' },
      renderCell: (row) => <span className={`line-clamp-2 text-xs ${TEXT_DEFAULT_CLASS}`}>{row.definition}</span>,
    },
    {
      id: 'synonyms',
      label: t('dbEnrichment.export.synonymsHeader'),
      width: 200,
      card: { role: 'field', label: t('dbEnrichment.export.synonymsHeader') },
      renderCell: (row) => <span className={`line-clamp-2 text-xs ${TEXT_MUTED_CLASS}`}>{row.synonyms.join(', ') || '—'}</span>,
    },
    {
      id: 'domains',
      label: t('dbEnrichment.export.domainsHeader'),
      width: 180,
      card: { role: 'field', label: t('dbEnrichment.export.domainsHeader') },
      renderCell: (row) => (
        <span className={`line-clamp-2 text-xs ${TEXT_MUTED_CLASS}`}>
          {row.domainKeys.map((key) => domainNames.get(key) ?? key).join(' · ') || '—'}
        </span>
      ),
    },
    {
      id: 'status',
      label: t('dbEnrichment.explorer.column.status'),
      width: 120,
      card: { role: 'field', label: t('dbEnrichment.explorer.column.status') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.status,
      renderCell: (row) => <StatusChip status={row.status} />,
    },
  ], [domainNames, t]);

  const failed = view === 'domains' && domainsQuery.isError ? domainsQuery : view === 'glossary' && glossaryQuery.isError ? glossaryQuery : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="db-enrichment-organize">
      <div className="flex flex-wrap items-center gap-2">
        <UiSegmentedControl
          ariaLabel={t('dbEnrichment.organize.viewsAria')}
          width="fit"
          items={[
            { id: 'domains', label: t('dbEnrichment.export.domainsTitle'), icon: FolderTree },
            { id: 'glossary', label: t('dbEnrichment.export.glossaryTitle'), icon: BookA },
            { id: 'search', label: t('dbEnrichment.index.view'), icon: Search },
            { id: 'verified', label: t('dbEnrichment.verifiedQueries.title'), icon: BadgeCheck },
            { id: 'export', label: t('dbEnrichment.organize.exportView'), icon: FileDown },
          ]}
          selectedKey={view}
          onSelectionChange={(key) => setView(key as OrganizeView)}
        />
        {view === 'domains' || view === 'glossary' ? (
          <ToolbarSearchInput
            value={search}
            onChange={setSearch}
            placeholder={t(view === 'domains' ? 'dbEnrichment.organize.searchDomains' : 'dbEnrichment.organize.searchTerms')}
            ariaLabel={t(view === 'domains' ? 'dbEnrichment.organize.searchDomains' : 'dbEnrichment.organize.searchTerms')}
            className="w-full sm:w-64"
          />
        ) : null}
        <span className="flex-1" />
        {view === 'domains' ? (
          <AppButton intent="secondary" size="sm" disabled={organizeMutation.isPending} onClick={handleOrganize}>
            <Layers className="h-3.5 w-3.5" />
            {t('dbEnrichment.organize.regroup')}
          </AppButton>
        ) : null}
        {view === 'glossary' ? (
          <AppButton intent="create" size="sm" onClick={() => setTermDialog({ term: null })}>
            <Plus className="h-3.5 w-3.5" />
            {t('dbEnrichment.organize.term.add')}
          </AppButton>
        ) : null}
      </div>

      {view === 'domains' ? <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.organize.domainsHint')}</p> : null}
      {view === 'glossary' ? <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.organize.glossaryHint')}</p> : null}

      {failed ? (
        <QueryErrorPanel
          message={t('dbEnrichment.organize.loadFailed')}
          detail={formatDbEnrichmentError(failed.error)}
          onRetry={() => void failed.refetch()}
          isRetrying={failed.isFetching}
        />
      ) : view === 'domains' ? (
        <AppTableGrid
          presentation="auto"
          columns={domainColumns}
          rows={domainRows}
          getRowKey={(row) => String(row.id)}
          onRowClick={(row) => setOpenDomainId(row.id)}
          isLoading={domainsQuery.isLoading}
          loadingMessage={t('dbEnrichment.explorer.loading')}
          isEmpty={!domainsQuery.isLoading && domainRows.length === 0}
          emptyMessage={allDomains.length === 0 ? t('dbEnrichment.organize.noDomains') : t('dbEnrichment.explorer.noMatch')}
        />
      ) : view === 'glossary' ? (
        <AppTableGrid
          presentation="auto"
          columns={termColumns}
          rows={termRows}
          getRowKey={(row) => String(row.id)}
          onRowClick={(row) => setTermDialog({ term: row })}
          isLoading={glossaryQuery.isLoading}
          loadingMessage={t('dbEnrichment.explorer.loading')}
          isEmpty={!glossaryQuery.isLoading && termRows.length === 0}
          emptyMessage={(glossaryQuery.data ?? []).length === 0 ? t('dbEnrichment.organize.noTerms') : t('dbEnrichment.explorer.noMatch')}
        />
      ) : view === 'search' ? (
        <DbEnrichmentSearchPanel dataSource={dataSource} />
      ) : view === 'verified' ? (
        <DbEnrichmentVerifiedQueriesPanel dataSource={dataSource} />
      ) : (
        <DbEnrichmentExportPanel dataSource={dataSource} onPreview={onOpenDocumentation} />
      )}

      <DbEnrichmentDomainDialog
        dataSourceId={dataSource.id}
        domain={openDomain}
        domains={allDomains}
        onClose={() => setOpenDomainId(null)}
      />
      <DbEnrichmentTermDialog
        dataSourceId={dataSource.id}
        open={termDialog !== null}
        term={termDialog?.term ?? null}
        domainNames={domainNames}
        onClose={() => setTermDialog(null)}
      />
    </div>
  );
};
