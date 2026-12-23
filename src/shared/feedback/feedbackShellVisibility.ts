import type { FeedbackBootPolicy } from '../api/contracts/feedback/types';
import type { ViewportTier } from '../lib/viewportTokens';

type FeedbackShellVisibility = {
  isVisibleOnPage: boolean;
  canSubmit: boolean;
  showHeaderButton: boolean;
  showFab: boolean;
  showPageToolbar: boolean;
};

function isFeedbackDeniedOnPage(
  policy: Pick<FeedbackBootPolicy, 'pageKeyDenylist'>,
  pageKey?: string | null,
): boolean {
  const key = pageKey?.trim();
  return Boolean(key && policy.pageKeyDenylist.includes(key));
}

export function resolveFeedbackShellVisibility(
  policy: FeedbackBootPolicy,
  pageKey?: string | null,
  options?: { isAuthenticated?: boolean; viewportTier?: ViewportTier },
): FeedbackShellVisibility {
  const deniedOnPage = isFeedbackDeniedOnPage(policy, pageKey);
  const isVisibleOnPage = policy.enabled && !deniedOnPage;
  const authKnown = options?.isAuthenticated != null;
  const canSubmit = authKnown
    ? policy.enabled && (
      (policy.allowAuthenticated && options.isAuthenticated)
      || (policy.allowAnonymous && !options.isAuthenticated)
    )
    : policy.enabled && (policy.allowAuthenticated || policy.allowAnonymous);
  const canShowShellEntry = isVisibleOnPage && canSubmit;
  const isPhone = options?.viewportTier === 'phone';

  const canShowAdd = canShowShellEntry && policy.showCommentAdd !== false;

  const pageToolbar = canShowShellEntry && (canShowAdd || policy.showCommentList !== false) && (
    policy.widgetPlacement === 'page-toolbar' || policy.widgetPlacement === 'header-menu'
  );

  return {
    isVisibleOnPage,
    canSubmit,
    showPageToolbar: pageToolbar,
    showHeaderButton: canShowAdd && !isPhone && (
      policy.widgetPlacement === 'header-menu' || policy.widgetPlacement === 'fab'
    ),
    showFab: canShowAdd && (isPhone || policy.widgetPlacement === 'fab'),
  };
}
