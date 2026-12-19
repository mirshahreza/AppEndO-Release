import React from 'react';
import { MessagesSquare } from 'lucide-react';
import {
  ListPageShell,
  QueryErrorPanel,
  WorkspaceBackIcon,
} from '../../../shared/ui';
import { FeedbackPageCommentCard } from './FeedbackPageCommentCard';
import { FeedbackPageCommentThread } from './FeedbackPageCommentThread';
import { PageCommentsHubToolbar } from './PageCommentsHubToolbar';
import type { PageCommentsHubPageModel } from '../hooks/usePageCommentsHubPage';

type PageCommentsHubPageViewProps = {
  page: PageCommentsHubPageModel;
};

export const PageCommentsHubPageView: React.FC<PageCommentsHubPageViewProps> = ({ page }) => {
  if (!page.enabled) {
    return (
      <ListPageShell>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50 shadow-sm">
            <MessagesSquare className="h-7 w-7 text-slate-300" aria-hidden />
          </span>
          <p className="text-base font-semibold text-slate-900">
            {page.t('feedback.pageComments.hub.disabledTitle')}
          </p>
          <p className="max-w-md text-sm leading-relaxed text-slate-500">
            {page.t('feedback.pageComments.hub.disabledHint')}
          </p>
        </div>
      </ListPageShell>
    );
  }

  return (
    <ListPageShell>
      <PageCommentsHubToolbar page={page} />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto border-e border-slate-200 p-3">
          {page.actionError ? (
            <p role="alert" className="mb-2 text-xs font-semibold text-rose-700">{page.actionError}</p>
          ) : null}
          {page.error ? (
            <QueryErrorPanel
              message={page.t('feedback.pageComments.loadError')}
              detail={page.error}
              onRetry={() => void page.load('refresh')}
            />
          ) : page.loading ? (
            <p className="text-sm text-slate-500">{page.t('shell.inbox.loading')}</p>
          ) : page.items.length === 0 ? (
            <p className="text-sm text-slate-500">{page.t('feedback.pageComments.hub.empty')}</p>
          ) : (
            <ul className="flex w-full flex-col gap-4">
              {page.items.map((item) => (
                <li key={item.id} className="w-full">
                  <FeedbackPageCommentCard
                    item={item}
                    t={page.t}
                    locale={page.culture.locale}
                    isOwn={page.isOwn(item)}
                    canVote={page.canVote(item)}
                    voteBusy={page.voteBusyId === item.id}
                    onVote={(voted) => void page.vote(item.id, voted)}
                    onOpen={() => void page.openThread(item.id)}
                    showPageKey={page.showCrossPageMeta}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex w-[28rem] shrink-0 flex-col p-3">
          {!page.selected ? (
            <p className="text-xs text-slate-500">{page.t('feedback.pageComments.hub.selectComment')}</p>
          ) : (
            <>
              <div className="mb-3">
                <WorkspaceBackIcon
                  ariaLabel={page.t('feedback.pageComments.back')}
                  title={page.t('feedback.pageComments.back')}
                  onClick={() => page.setSelected(null)}
                />
              </div>
              <FeedbackPageCommentThread
                ticket={page.selected}
                t={page.t}
                locale={page.culture.locale}
                canParticipate={page.selectedAccess.canSubmit}
                isOwn={page.isOwn(page.selected)}
                voteBusy={page.voteBusyId === page.selected.id}
                onVote={(voted) => void page.vote(page.selected!.id, voted)}
                onReply={page.reply}
              />
            </>
          )}
        </div>
      </div>
    </ListPageShell>
  );
};