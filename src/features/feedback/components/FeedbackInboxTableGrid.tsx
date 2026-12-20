import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { ListFilter, X } from 'lucide-react';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import type { FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import { AppTableGrid } from '../../../shared/ui/AppTableGrid';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { AppButton, QueryErrorPanel, SectionEmptyState } from '../../../shared/ui';
import type { FeedbackInboxPageModel } from '../hooks/useFeedbackInboxPage';

type FeedbackInboxTableGridProps = {
  page: FeedbackInboxPageModel;
  columns: ReadonlyArray<AppTableGridColumnDef<FeedbackTicketDto>>;
};

const FILTER_PARAMS = ['search', 'status', 'priority', 'pageKey'] as const;

/** Empty inbox: says what to do next — clear the filters, or widen the queue. */
const FeedbackInboxEmpty: React.FC<{ page: FeedbackInboxPageModel }> = ({ page }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const hasFilters = FILTER_PARAMS.some((key) => Boolean(searchParams.get(key)));
  const bucketIndex = page.bucketOptions.findIndex((option) => option.value === page.bucket);
  const wider = page.bucketOptions[bucketIndex + 1]?.value;
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
      <SectionEmptyState layout="inline">
        {hasFilters ? page.t('feedback.inbox.emptyFiltered') : page.t('feedback.inbox.empty')}
      </SectionEmptyState>
      {hasFilters ? (
        <AppButton
          intent="cancel"
          size="sm"
          onClick={() => setSearchParams((current) => {
            const next = new URLSearchParams(current);
            FILTER_PARAMS.forEach((key) => next.delete(key));
            return next;
          }, { replace: true })}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {page.t('feedback.inbox.clearFilters')}
        </AppButton>
      ) : wider ? (
        <AppButton intent="utility" size="sm" onClick={() => page.setBucket(wider)}>
          <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
          {page.t('feedback.inbox.widenQueue')}
        </AppButton>
      ) : null}
    </div>
  );
};

export const FeedbackInboxTableGrid: React.FC<FeedbackInboxTableGridProps> = ({ page, columns }) => (
  <AppTableGrid
    presentation="auto"
    persistListKey={APP_LIST_PREFERENCE_KEYS.feedbackInbox}
    columns={columns}
    rows={page.items}
    getRowKey={(item) => item.id}
    onScroll={page.onGridScroll}
    onRowClick={page.openTicket}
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
    isEmpty={!page.isLoading && !page.error && page.items.length === 0 && !page.deepLinkTicketId}
    emptyMessage={page.t('feedback.inbox.empty')}
    emptyContent={<FeedbackInboxEmpty page={page} />}
  />
);
