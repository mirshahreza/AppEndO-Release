import type {
  FeedbackCapabilities,
  PlatformFeedbackPolicy,
} from '../../api/contracts/feedback/types';

const hasRole = (roles: string[], allowed: string[]): boolean => {
  if (allowed.length === 0) return true;
  return roles.some((role) => allowed.includes(role));
};

const isAdmin = (roles: string[]): boolean => roles.includes('ADMIN');

export const resolveFeedbackCapabilities = (
  policy: Pick<
    PlatformFeedbackPolicy,
    'enabled' | 'allowAuthenticated' | 'allowAnonymous' | 'widgetPlacement' | 'pageKeyDenylist' | 'roleAccess'
  > & Partial<Pick<PlatformFeedbackPolicy, 'showCommentAdd' | 'showCommentList'>>,
  context: { roles: string[]; userId?: number | null },
  options?: { pageKey?: string | null; viewportTier?: 'phone' | 'tablet' | 'desktop' },
): FeedbackCapabilities => {
  const denied = policy.pageKeyDenylist.includes(options?.pageKey?.trim() ?? '');
  const roles = context.roles;
  const admin = isAdmin(roles);
  const authenticated = Boolean(context.userId);
  const access = policy.roleAccess;

  const canSubmit = policy.enabled
    && !denied
    && (
      (authenticated && policy.allowAuthenticated && hasRole(roles, access.submitRoleNames))
      || (!authenticated && policy.allowAnonymous)
    );

  const inbox = policy.enabled && (admin || hasRole(roles, access.inboxRoleNames));
  const execution = policy.enabled && (admin || hasRole(roles, access.executionReviewRoleNames));
  const delivery = policy.enabled && (admin || hasRole(roles, access.deliveryRoleNames));
  const accept = policy.enabled && (admin || hasRole(roles, access.deliveryAcceptRoleNames));

  const placement = policy.widgetPlacement;
  const showCommentAdd = policy.showCommentAdd !== false;
  const showCommentList = policy.showCommentList !== false;
  const isPhone = options?.viewportTier === 'phone';

  return {
    canSubmit,
    canViewInbox: inbox,
    canTriage: inbox,
    canApproveExecution: execution,
    canManageDelivery: delivery,
    canAcceptDelivery: accept,
    showCommentAdd,
    showCommentList,
    showPageToolbar: canSubmit && (showCommentAdd || showCommentList) && (placement === 'page-toolbar' || placement === 'header-menu'),
    showShellHeader: canSubmit && showCommentAdd && !isPhone && (placement === 'header-menu' || placement === 'fab'),
    showShellFab: canSubmit && showCommentAdd && (isPhone || placement === 'fab'),
  };
};