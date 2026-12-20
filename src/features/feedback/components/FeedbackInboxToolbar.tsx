import React from 'react';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarFilterSelect,
  ToolbarSearchInput,
  UiInput,
  UiSelect,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { FEEDBACK_PRIORITIES, FEEDBACK_STATUSES } from '../../../shared/api/contracts/feedback/constants';
import { feedbackPriorityLabel, feedbackStatusLabel } from '../feedbackDisplayLabels';
import { useSearchParams } from 'react-router-dom';
import type { FeedbackInboxBucket } from '../../../shared/api/contracts/feedback/types';
import type { FeedbackInboxPageModel } from '../hooks/useFeedbackInboxPage';

const BUCKET_LABEL_KEYS: Record<FeedbackInboxBucket, string> = {
  ASSIGNED_TO_ME: 'feedback.inbox.bucket.assignedToMe',
  MY_ROLE_QUEUE: 'feedback.inbox.bucket.myRoleQueue',
  UNASSIGNED: 'feedback.inbox.bucket.unassigned',
  ALL: 'feedback.inbox.bucket.all',
};

type FeedbackInboxToolbarProps = {
  page: FeedbackInboxPageModel;
};

export const FeedbackInboxToolbar: React.FC<FeedbackInboxToolbarProps> = ({ page }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageKeyFilter = searchParams.get('pageKey') ?? '';

  const setFilter = (key: string, value: string) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  };

  return (
  <ListPageToolbarFrame>
    <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
      <div className="w-full min-w-0 sm:w-36 sm:shrink-0 xl:w-44">
        <UiSelect
          size="sm"
          value={page.bucket}
          onChange={(event) => page.setBucket(event.target.value as FeedbackInboxBucket)}
          className="w-full"
          ariaLabel={page.t('feedback.inbox.toolbar.bucket')}
        >
          {page.bucketOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {page.t(BUCKET_LABEL_KEYS[option.value])}
            </option>
          ))}
        </UiSelect>
      </div>
      {/* Page-key filter arrives from page-comment deep links; it shows only while set, so the bar keeps room. */}
      {pageKeyFilter ? (
      <div className="w-32 shrink-0">
        <UiInput
          size="sm"
          className="w-full"
          value={pageKeyFilter}
          onChange={(event) => setFilter('pageKey', event.target.value.trim())}
          placeholder={page.t('feedback.inbox.filter.pageKey')}
          aria-label={page.t('feedback.inbox.filter.pageKey')}
          dir="ltr"
        />
      </div>
      ) : null}
      <ToolbarSearchInput
        value={searchParams.get('search') ?? ''}
        onChange={(value) => setFilter('search', value.trim())}
        placeholder={page.t('feedback.inbox.toolbar.search')}
        ariaLabel={page.t('feedback.inbox.toolbar.search')}
        showClear
      />
      <ToolbarFilterSelect
        value={searchParams.get('status') ?? ''}
        options={FEEDBACK_STATUSES.map((value) => ({ value, label: feedbackStatusLabel(page.t, value) }))}
        onChange={(value) => setFilter('status', value)}
        ariaLabel={page.t('feedback.my.toolbar.status')}
        allLabel={page.t('feedback.my.toolbar.statusAll')}
        allOptionPrefixWithAriaLabel={false}
        className="lg:min-w-[8rem] xl:min-w-[9rem]"
      />
      <ToolbarFilterSelect
        value={searchParams.get('priority') ?? ''}
        options={FEEDBACK_PRIORITIES.map((value) => ({ value, label: feedbackPriorityLabel(page.t, value) }))}
        onChange={(value) => setFilter('priority', value)}
        ariaLabel={page.t('feedback.inbox.column.priority')}
        allLabel={page.t('feedback.inbox.filter.priorityAll')}
        allOptionPrefixWithAriaLabel={false}
        className="lg:min-w-[8rem] xl:min-w-[9rem]"
      />
    </div>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      {/* Result count sits with the actions so it never reads as a filter or gets squeezed. */}
      <span className={`shrink-0 text-xs whitespace-nowrap max-xl:lg:sr-only ${TEXT_MUTED_CLASS}`} aria-live="polite">
        {page.t('feedback.inbox.toolbar.count').replace('{count}', String(page.totalCount))}
      </span>
      <ToolbarActionGroupWithRefresh
        onRefresh={page.refresh}
        isRefreshing={page.isRefreshing && !page.isLoading}
        actions={[]}
      />
    </div>
  </ListPageToolbarFrame>
  );
};
