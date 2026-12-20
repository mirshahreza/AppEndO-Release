import React, { useState } from 'react';
import {
  AppButton,
  DirectionalText,
  ListPageShell,
  WorkspaceBackIcon,
} from '../../../shared/ui';
import { resolveFeedbackSubjectLabel } from '../feedbackSubjectLabel';
import type { FeedbackInboxPageModel } from '../hooks/useFeedbackInboxPage';
import { FeedbackInboxTableGrid } from './FeedbackInboxTableGrid';
import { FeedbackInboxToolbar } from './FeedbackInboxToolbar';
import { FeedbackStatusActionBar, type FeedbackStatusDraft } from './FeedbackStatusActionBar';
import { FeedbackTextTools } from './FeedbackTextTools';
import { FeedbackTriageTools } from './FeedbackTriageTools';
import { FeedbackThreadPanel } from './FeedbackThreadPanel';
import { feedbackStatusLabel } from '../feedbackDisplayLabels';
import { cn } from '../../../lib/utils';

type FeedbackInboxPageViewProps = {
  page: FeedbackInboxPageModel;
};

export const FeedbackInboxPageView: React.FC<FeedbackInboxPageViewProps> = ({ page }) => {
  // A triage suggestion (#443) opens the status form of the ticket it was made for only.
  const [statusDraft, setStatusDraft] = useState<{ ticketId: string; draft: FeedbackStatusDraft } | null>(null);
  const ticketOpen = page.isOpeningDetail || Boolean(page.selected);
  return (
    <ListPageShell onGridScroll={page.onGridScroll}>
      <FeedbackInboxToolbar page={page} />
      <div className="flex min-h-0 flex-1">
        {/* The ticket pane opens only for a ticket. Below lg the grid and the ticket take turns. */}
        <div className={cn('flex min-w-0 flex-1 flex-col', ticketOpen && 'max-lg:hidden lg:border-e lg:border-slate-200')}>
          <FeedbackInboxTableGrid page={page} columns={page.gridColumns} />
        </div>

        {ticketOpen ? (
        <div className="flex w-full min-w-0 flex-col overflow-y-auto p-3 lg:w-[28rem] lg:shrink-0">
          <div className="mb-2 lg:hidden">
            <WorkspaceBackIcon
              ariaLabel={page.t('feedback.inbox.backToList')}
              title={page.t('feedback.inbox.backToList')}
              onClick={() => page.setSelected(null)}
            />
          </div>
          {page.isOpeningDetail || !page.selected ? (
            <p className="text-xs text-slate-500">{page.t('feedback.inbox.openingTicket')}</p>
          ) : (
            <>
              <div className="mb-3 w-full space-y-1 border-b border-slate-200 pb-3">
                <DirectionalText
                  as="h2"
                  text={page.selected.title}
                  className="text-sm font-semibold text-slate-900"
                />
                <p className="text-xs text-slate-500">
                  {feedbackStatusLabel(page.t, page.selected.status)}
                  {page.selected.submitterDisplayName ? ` · ${page.selected.submitterDisplayName}` : ''}
                  {page.selected.subjectId
                    ? ` · ${resolveFeedbackSubjectLabel(page.t, page.selected.subjectId, page.selected.subjectLabel)}`
                    : ''}
                </p>
                <div className="flex flex-wrap gap-1 pt-2">
                  <AppButton type="button" intent="utility" size="sm" disabled={page.busy} onClick={() => void page.claimTicket()}>
                    {page.t('feedback.inbox.claim')}
                  </AppButton>
                </div>
                <FeedbackStatusActionBar
                  ticket={page.selected}
                  busy={page.busy}
                  viewerIsSubmitter={page.viewerIsSubmitter}
                  onChangeStatus={page.changeStatus}
                  draft={statusDraft?.ticketId === page.selected.id ? statusDraft.draft : null}
                />
                <div className="flex flex-wrap gap-1">
                  <FeedbackTriageTools
                    ticket={page.selected}
                    disabled={page.busy}
                    onChangeStatus={page.changeStatus}
                    onDraftStatus={(draft) => setStatusDraft({ ticketId: page.selected!.id, draft })}
                  />
                  <FeedbackTextTools ticket={page.selected} disabled={page.busy} />
                </div>
                {page.detailError ? <p className="text-xs text-rose-600">{page.detailError}</p> : null}
              </div>
              <FeedbackThreadPanel
                ticket={page.selected}
                mode="staff"
                allowInternalNotes
                onUpdated={page.setSelected}
              />
            </>
          )}
        </div>
        ) : null}
      </div>
    </ListPageShell>
  );
};
