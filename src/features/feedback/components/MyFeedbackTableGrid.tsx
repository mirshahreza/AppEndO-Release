import React from 'react';
import { X } from 'lucide-react';
import { TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import type { FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import { AppTableGrid } from '../../../shared/ui/AppTableGrid';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { AppButton, GridPagingFooter, QueryErrorPanel, SectionEmptyState } from '../../../shared/ui';
import type { MyFeedbackPageModel } from '../hooks/useMyFeedbackPage';

type MyFeedbackTableGridProps = {
  page: MyFeedbackPageModel;
  columns: ReadonlyArray<AppTableGridColumnDef<FeedbackTicketDto>>;
};

/** Empty list: clear the filters when any are set, else say how feedback gets here. */
const MyFeedbackEmpty: React.FC<{ page: MyFeedbackPageModel }> = ({ page }) => {
  const hasFilters = Boolean(page.searchInput.trim()) || page.statusFilter !== 'ALL' || page.subjectFilter !== 'ALL';
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
      <SectionEmptyState layout="inline">
        {hasFilters ? page.t('feedback.inbox.emptyFiltered') : page.t('feedback.my.empty')}
      </SectionEmptyState>
      {hasFilters ? (
        <AppButton
          intent="cancel"
          size="sm"
          onClick={() => {
            page.setSearchInput('');
            page.setStatusFilter('ALL');
            page.setSubjectFilter('ALL');
          }}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {page.t('feedback.inbox.clearFilters')}
        </AppButton>
      ) : (
        <p className={`max-w-sm text-xs ${TEXT_MUTED_CLASS}`}>{page.t('feedback.my.emptyHint')}</p>
      )}
    </div>
  );
};

export const MyFeedbackTableGrid: React.FC<MyFeedbackTableGridProps> = ({ page, columns }) => (
  <AppTableGrid
    presentation="auto"
    persistListKey={APP_LIST_PREFERENCE_KEYS.myFeedback}
    columns={columns}
    rows={page.items}
    getRowKey={(item) => item.id}
    onScroll={page.handleGridScroll}
    compact={{ tablet: { cardsPerRow: 2 } }}
    onRowClick={(item) => { void page.openTicket(item); }}
    getRowClassName={(item) => (
      page.selected?.id === item.id ? 'bg-slate-50' : undefined
    )}
    isLoading={page.isLoading}
    loadingMessage={page.t('feedback.inbox.loading')}
    errorContent={
      page.error ? (
        <QueryErrorPanel
          message={page.t('feedback.inbox.loadError')}
          detail={page.error}
          onRetry={page.refresh}
          isRetrying={page.isRefreshing}
        />
      ) : undefined
    }
    isEmpty={!page.isLoading && !page.error && page.items.length === 0}
    emptyMessage={page.t('feedback.my.empty')}
    emptyContent={<MyFeedbackEmpty page={page} />}
    footer={(
      <GridPagingFooter
        totalCount={page.totalCount}
        safePage={page.safePage}
        pageSize={page.pageSize}
        pageSizes={page.pageSizes}
        onPageSizeChange={page.setPageSize}
        sortBy={page.sortBy}
        sortOptions={[{ value: page.sortBy, label: page.t('feedback.my.column.updated') }]}
        onSortByChange={() => undefined}
        sortDirection={page.sortDirection}
        onToggleSortDirection={() => undefined}
        totalPages={page.totalPages}
        pageNumbers={page.pageNumbers}
        onPageChange={page.setPage}
        showSortControls={false}
      />
    )}
  />
);
