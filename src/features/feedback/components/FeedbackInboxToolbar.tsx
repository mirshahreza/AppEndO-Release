import React from 'react';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  UiInput,
  UiSelect,
  ListPageToolbarFrame,
} from '../../../shared/ui';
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
      <div className="w-full min-w-0 sm:w-52 sm:shrink-0">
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
      <div className="w-36 shrink-0">
        <UiInput
          size="sm"
          className="w-full"
          value={searchParams.get('pageKey') ?? ''}
          onChange={(event) => setFilter('pageKey', event.target.value.trim())}
          placeholder={page.t('feedback.inbox.filter.pageKey')}
          aria-label={page.t('feedback.inbox.filter.pageKey')}
        />
      </div>
      <ToolbarSearchInput
        value={searchParams.get('search') ?? ''}
        onChange={(value) => setFilter('search', value.trim())}
        placeholder={page.t('feedback.inbox.toolbar.search')}
        ariaLabel={page.t('feedback.inbox.toolbar.search')}
        showClear
      />
      <UiSelect
        size="sm"
        className="w-40"
        value={searchParams.get('status') ?? ''}
        onChange={(event) => setFilter('status', event.target.value)}
        ariaLabel={page.t('feedback.my.toolbar.status')}
      >
        <option value="">{page.t('feedback.my.toolbar.statusAll')}</option>
        {FEEDBACK_STATUSES.map((value) => (
          <option key={value} value={value}>{feedbackStatusLabel(page.t, value)}</option>
        ))}
      </UiSelect>
      <UiSelect
        size="sm"
        className="w-28"
        value={searchParams.get('priority') ?? ''}
        onChange={(event) => setFilter('priority', event.target.value)}
        ariaLabel={page.t('feedback.inbox.column.priority')}
      >
        <option value="">{page.t('feedback.inbox.filter.priorityAll')}</option>
        {FEEDBACK_PRIORITIES.map((value) => (
          <option key={value} value={value}>{feedbackPriorityLabel(page.t, value)}</option>
        ))}
      </UiSelect>
      <span className="text-xs font-medium whitespace-nowrap text-slate-500">
        {page.t('feedback.inbox.toolbar.count').replace('{count}', String(page.totalCount))}
      </span>
    </div>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      <ToolbarActionGroupWithRefresh
        onRefresh={page.refresh}
        isRefreshing={page.isRefreshing && !page.isLoading}
        actions={[]}
      />
    </div>
  </ListPageToolbarFrame>
  );
};
