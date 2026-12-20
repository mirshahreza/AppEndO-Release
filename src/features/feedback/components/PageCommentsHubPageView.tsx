import React from 'react';
import { MessagesSquare } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  ListPageShell,
  QueryErrorPanel,
  WorkspaceBackIcon,
} from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { FeedbackPageCommentCard } from './FeedbackPageCommentCard';
import { FeedbackPageCommentThread } from './FeedbackPageCommentThread';
import { PageCommentsHubToolbar } from './PageCommentsHubToolbar';
import type { PageCommentsHubPageModel } from '../hooks/usePageCommentsHubPage';

type PageCommentsHubPageViewProps = {
  page: PageCommentsHubPageModel;
};

/** First-use / off empty state (Base Components › Loading, error, empty: first use). */
const HubEmptyState: React.FC<{ title: string; hint: string }> = ({ title, hint }) => (
  <div role="status" className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-12">
    <div className="max-w-md text-center">
      <MessagesSquare className="mx-auto h-9 w-9 text-sky-600" aria-hidden />
      <h2 className={`mt-3 text-base font-bold ${TEXT_STRONG_CLASS}`}>{title}</h2>
      <p className={`mt-1 text-sm ${TEXT_SECONDARY_CLASS}`}>{hint}</p>
    </div>
  </div>
);

export const PageCommentsHubPageView: React.FC<PageCommentsHubPageViewProps> = ({ page }) => {
  if (!page.enabled) {
    return (
      <ListPageShell>
        <HubEmptyState
          title={page.t('feedback.pageComments.hub.disabledTitle')}
          hint={page.t('feedback.pageComments.hub.disabledHint')}
        />
      </ListPageShell>
    );
  }

  const isEmpty = !page.error && !page.loading && page.items.length === 0;

  return (
    <ListPageShell>
      <PageCommentsHubToolbar page={page} />
      {isEmpty ? (
        <HubEmptyState
          title={page.t('feedback.pageComments.hub.empty')}
          hint={page.t('feedback.pageComments.hub.emptyHint')}
        />
      ) : (
      <div className="flex min-h-0 flex-1">
        {/* Below lg the list and the open thread take turns; from lg they sit side by side. */}
        <div className={cn(`flex min-w-0 flex-1 flex-col overflow-y-auto p-3 lg:border-e ${BORDER_DEFAULT_CLASS}`, page.selected && 'max-lg:hidden')}>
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
            <p className={`text-sm ${TEXT_MUTED_CLASS}`}>{page.t('shell.inbox.loading')}</p>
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

        <div className={cn('flex w-full min-w-0 flex-col overflow-y-auto p-3 lg:w-[28rem] lg:shrink-0', !page.selected && 'max-lg:hidden', (page.loading || page.error) && !page.selected && 'hidden')}>
          {!page.selected ? (
            <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{page.t('feedback.pageComments.hub.selectComment')}</p>
          ) : (
            <>
              <div className="mb-3 lg:hidden">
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
      )}
    </ListPageShell>
  );
};