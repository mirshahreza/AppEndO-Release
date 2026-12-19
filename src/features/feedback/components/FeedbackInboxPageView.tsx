import React, { useState } from 'react';
import {
  AppButton,
  DirectionalText,
  ListPageShell,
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

type FeedbackInboxPageViewProps = {
  page: FeedbackInboxPageModel;
};

export const FeedbackInboxPageView: React.FC<FeedbackInboxPageViewProps> = ({ page }) => {
  // A triage suggestion (#443) opens the status form of the ticket it was made for only.
  const [statusDraft, setStatusDraft] = useState<{ ticketId: string; draft: FeedbackStatusDraft } | null>(null);
  return (
    <ListPageShell onGridScroll={page.onGridScroll}>
      <FeedbackInboxToolbar page={page} />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col border-e border-slate-200">
          <FeedbackInboxTableGrid page={page} columns={page.gridColumns} />
        </div>

        <div className="flex w-[28rem] shrink-0 flex-col p-3">
          {page.isOpeningDetail ? (
            <p className="text-xs text-slate-500">{page.t('feedback.inbox.openingTicket')}</p>
          ) : !page.selected ? (
            <p className="text-xs text-slate-500">{page.t('feedback.inbox.selectTicket')}</p>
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
      </div>
    </ListPageShell>
  );
};
