import React from 'react';
import {
  DirectionalText,
  ListPageShell,
  WorkspaceBackIcon,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { resolveFeedbackSubjectLabel } from '../feedbackSubjectLabel';
import type { MyFeedbackPageModel } from '../hooks/useMyFeedbackPage';
import { FeedbackStatusActionBar } from './FeedbackStatusActionBar';
import { FeedbackThreadPanel } from './FeedbackThreadPanel';
import { feedbackStatusLabel } from '../feedbackDisplayLabels';
import { MyFeedbackTableGrid } from './MyFeedbackTableGrid';
import { MyFeedbackToolbar } from './MyFeedbackToolbar';

type MyFeedbackPageViewProps = {
  page: MyFeedbackPageModel;
};

export const MyFeedbackPageView: React.FC<MyFeedbackPageViewProps> = ({ page }) => (
  <ListPageShell onGridScroll={page.onGridScroll}>
    <MyFeedbackToolbar page={page} />
    <div className="flex min-h-0 flex-1">
      {/* The ticket pane opens only for a ticket. Below lg the grid and the ticket take turns. */}
      <div className={cn('flex min-w-0 flex-1 flex-col', page.selected && 'max-lg:hidden lg:border-e lg:border-slate-200')}>
        <MyFeedbackTableGrid page={page} columns={page.gridColumns} />
      </div>

      {page.selected ? (
      <div className="flex w-full min-w-0 flex-col overflow-y-auto p-3 lg:w-[28rem] lg:shrink-0">
        <div className="mb-2 lg:hidden">
          <WorkspaceBackIcon
            ariaLabel={page.t('feedback.inbox.backToList')}
            title={page.t('feedback.inbox.backToList')}
            onClick={() => page.setSelected(null)}
          />
        </div>
          <>
            <div className="mb-3 w-full space-y-1 border-b border-slate-200 pb-3">
              <DirectionalText
                as="h2"
                text={page.selected.title}
                className="text-sm font-semibold text-slate-900"
              />
              <p className="text-xs text-slate-500">
                {feedbackStatusLabel(page.t, page.selected.status)}
                {page.selected.subjectId
                  ? ` · ${resolveFeedbackSubjectLabel(page.t, page.selected.subjectId, page.selected.subjectLabel)}`
                  : ''}
              </p>
              <FeedbackStatusActionBar
                ticket={page.selected}
                busy={page.statusBusy}
                viewerIsSubmitter
                onChangeStatus={page.changeStatus}
              />
              {page.detailError ? <p className="text-xs text-rose-600">{page.detailError}</p> : null}
            </div>
            <FeedbackThreadPanel
              ticket={page.selected}
              mode="mine"
              allowInternalNotes={false}
              onUpdated={page.setSelected}
            />
          </>
      </div>
      ) : null}
    </div>
  </ListPageShell>
);
