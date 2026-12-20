import React from 'react';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  UiSelect,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { resolveFeedbackSubjectLabel } from '../feedbackSubjectLabel';
import { feedbackStatusLabel } from '../feedbackDisplayLabels';
import type { MyFeedbackPageModel } from '../hooks/useMyFeedbackPage';

type MyFeedbackToolbarProps = {
  page: MyFeedbackPageModel;
};

export const MyFeedbackToolbar: React.FC<MyFeedbackToolbarProps> = ({ page }) => (
  <ListPageToolbarFrame>

    <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
      <ToolbarSearchInput
        value={page.searchInput}
        onChange={page.setSearchInput}
        placeholder={page.t('feedback.inbox.toolbar.search')}
        ariaLabel={page.t('feedback.inbox.toolbar.search')}
      />
      <div className="w-full min-w-0 sm:w-40 sm:shrink-0">
        <UiSelect
          size="sm"
          value={page.statusFilter}
          onChange={(event) => page.setStatusFilter(event.target.value as typeof page.statusFilter)}
          className="w-full"
          ariaLabel={page.t('feedback.my.toolbar.status')}
        >
          <option value="ALL">{page.t('feedback.my.toolbar.statusAll')}</option>
          {page.statusOptions.map((status) => (
            <option key={status} value={status}>
              {feedbackStatusLabel(page.t, status)}
            </option>
          ))}
        </UiSelect>
      </div>
      <div className="w-full min-w-0 sm:w-44 sm:shrink-0">
        <UiSelect
          size="sm"
          value={page.subjectFilter}
          onChange={(event) => page.setSubjectFilter(event.target.value)}
          className="w-full"
          ariaLabel={page.t('feedback.my.toolbar.subject')}
        >
          <option value="ALL">{page.t('feedback.my.toolbar.subjectAll')}</option>
          {page.subjectOptions.map((subject) => (
            <option key={subject.id} value={subject.id}>
              {resolveFeedbackSubjectLabel(page.t, subject.id, subject.label)}
            </option>
          ))}
        </UiSelect>
      </div>
    </div>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      <span className={`shrink-0 text-xs whitespace-nowrap ${TEXT_MUTED_CLASS}`} aria-live="polite">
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
